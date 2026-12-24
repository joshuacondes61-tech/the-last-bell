import { RetroScreen } from './components/RetroScreen';
import { isMobileDevice } from './game/performanceProfile';
import { Component, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Backpack,
  Check,
  Copy,
  Eye,
  Flashlight,
  Map as MapIcon,
  Mic,
  MicOff,
  Pause,
  Play,
  Settings,
  Shield,
  User as UserIcon,
  Users,
  X,
} from 'lucide-react';
import { FLOORS } from './game/buildingLayout';
import { CAMERA_FEEDS } from './game/surveillance';
import { CampusGameEngine } from './game/GameEngine';
import {
  DEFAULT_SETTINGS,
  type DifficultyLevel, type SoloMode,
  type GamePhase,
  type GameSettings,
  type PlayerHudState,
  type RoomSnapshot,
} from './game/types';
import {
  DEFAULT_APPEARANCE,
  DEVELOPER_EMAIL,
  auth,
  loadOrCreatePlayerProfile,
  onAuthStateChanged,
  recordMatchResult,
  savePlayerProfile,
  signInWithGooglePopup,
  signOutAccount,
  syncLobbyMetadata,
  testConnection,
  type StoredPlayerProfile,
  type User,
} from './lib/firebase';
import { MultiplayerClient } from './net/multiplayerClient';
import { ProximityVoiceManager } from './net/voiceChat';
import { CampusMapModal } from './components/CampusMapModal';
import { CharacterModal } from './components/CharacterModal';
import { CircuitPuzzleModal } from './components/CircuitPuzzleModal';
import { DeveloperConsoleModal } from './components/DeveloperConsoleModal';
import { InfoModal } from './components/InfoModal';
import { MobileControls } from './components/MobileControls';
import { DroneHud } from './components/DroneHud';
import { OfflineIndicator } from './components/OfflineIndicator';
import { ProfileModal } from './components/ProfileModal';
import { PWAInstallButton } from './components/PWAInstallButton';
import { SettingsModal } from './components/SettingsModal';

type OverlayModal =
  | 'none'
  | 'character'
  | 'settings'
  | 'profile'
  | 'howto'
  | 'credits'
  | 'join'
  | 'map'
  | 'inventory'
  | 'dev';

interface EndResult {
  outcome: 'victory' | 'defeat';
  durationSec: number;
  objectivesCompleted: number;
  totalObjectives: number;
  playersCount: number;
}

const INITIAL_HUD: PlayerHudState = {
  health: 100,
  stamina: 100,
  sanity: 100,
  battery: 100,
  flashlightOn: true,
  crouching: false,
  sprinting: false,
  hiding: false,
  injured: false,
  incapacitated: false,
  currentZone: 'Main University Entrance',
  interactionPrompt: null,
  inventory: [],
  objectives: [],
  powerRestored: false,
  circuitSolved: false,
  securityUnlocked: false,
  exitUnlocked: false,
  monsterDistance: 30,
  monsterState: 'patrol',
  fps: 60,
  rendererType: 'WebGL 2',
  perspective: 'first',
  elapsedSec: 0,
  activeNote: null,
  circuitPuzzleOpen: false,
};

function createGuestProfile(): StoredPlayerProfile {
  try {
    const saved = localStorage.getItem('tlb_guest_profile');
    if (saved) return JSON.parse(saved) as StoredPlayerProfile;
  } catch {
    // ignore corrupt localStorage
  }
  return {
    uid: 'guest',
    displayName: 'BSEE Student',
    section: 'BSEE 1B',
    isPublic: false,
    selfieConsentGranted: false,
    shareFaceWithTeam: false,
    appearance: { ...DEFAULT_APPEARANCE },
    xp: 0,
    escapes: 0,
    matchesPlayed: 0,
    fastestEscapeSec: 0,
    achievements: [],
  };
}

function detectDefaultGraphics(): GameSettings['graphics'] {
  if (typeof window === 'undefined') return 'medium';
  const nav = navigator as Navigator & { deviceMemory?: number };
  const mem = nav.deviceMemory ?? 8;
  const cores = navigator.hardwareConcurrency ?? 4;
  const isMobile = isMobileDevice();
  if (mem <= 3 || cores <= 2) return 'low';
  if (isMobile || mem <= 4 || cores <= 4) return 'low';
  if (mem <= 6 || cores <= 6) return 'medium';
  return 'high';
}

function loadSettings(): GameSettings {
  try {
    const saved = localStorage.getItem('tlb_settings');
    if (saved) {
      const next = { ...DEFAULT_SETTINGS, ...(JSON.parse(saved) as Partial<GameSettings>) };
      // One-time migration from the old high-cost mobile defaults; preferences remain editable.
      if (isMobileDevice() && !localStorage.getItem('tlb_mobile_performance_v2')) {
        next.graphics = 'low';
        next.adaptiveQuality = true;
        localStorage.setItem('tlb_settings', JSON.stringify(next));
        localStorage.setItem('tlb_mobile_performance_v2', '1');
      }
      return next;
    }
    if (isMobileDevice()) localStorage.setItem('tlb_mobile_performance_v2', '1');
  } catch {
    // ignore
  }
  return { ...DEFAULT_SETTINGS, graphics: detectDefaultGraphics() };
}

function formatClock(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

class ErrorBoundary extends Component<{ children: ReactNode }, { hasError: boolean; message: string }> {
  state = { hasError: false, message: '' };

  static getDerivedStateFromError(err: Error) {
    return { hasError: true, message: err.message };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#07080a] text-stone-200 p-6">
          <div className="max-w-md border border-white/10 bg-[#111318] p-6 space-y-3">
            <h1 className="font-display text-xl text-red-400">Runtime Recovery</h1>
            <p className="text-sm text-stone-400 break-words">{this.state.message || 'An unexpected error occurred.'}</p>
            <button
              onClick={() => window.location.reload()}
              className="px-4 py-2 bg-red-700 hover:bg-red-600 text-sm text-white"
            >
              Reload Game
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function GameShell() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<CampusGameEngine | null>(null);
  const mpRef = useRef<MultiplayerClient | null>(null);
  const voiceRef = useRef<ProximityVoiceManager | null>(null);

  const [engineStatus, setEngineStatus] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [engineError, setEngineError] = useState('');
  const [networkStatus, setNetworkStatus] = useState<'idle' | 'connecting' | 'online' | 'reconnecting'>('idle');
  const pendingRoom = useRef(false);
  const activeMatch = useRef<string | null>(null);
  const [soloMode,setSoloMode]=useState<SoloMode>('survival');
  const currentMode=useRef<SoloMode>('survival');
  const [soloDifficulty, setSoloDifficulty] = useState<DifficultyLevel>('normal');
  const [phase, setPhase] = useState<GamePhase>('menu');
  const [modal, setModal] = useState<OverlayModal>('none');
  const [settings, setSettings] = useState<GameSettings>(loadSettings);
  const [profile, setProfile] = useState<StoredPlayerProfile>(createGuestProfile);
  const [faceDataUrl, setFaceDataUrl] = useState<string | null>(() => {
    try {
      return localStorage.getItem('tlb_face_local');
    } catch {
      return null;
    }
  });
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [rendererType, setRendererType] = useState('WebGL 2');
  const [hud, setHud] = useState<PlayerHudState>(INITIAL_HUD);
  const [toast, setToast] = useState<string | null>(null);
  const [joinCode, setJoinCode] = useState('');
  const [roomState, setRoomState] = useState<RoomSnapshot | null>(null);
  const [lobbyError, setLobbyError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [micMuted, setMicMuted] = useState(true);
  const [voiceNotice, setVoiceNotice] = useState('Microphone off');
  const [endResult, setEndResult] = useState<EndResult | null>(null);
  const profileRef = useRef(profile);
  profileRef.current = profile;
  const [jumpscare, setJumpscare] = useState<{ id: number; intensity: number } | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
  };

  useEffect(() => {
    if (!jumpscare) return;
    const t = window.setTimeout(() => setJumpscare(null), 1150);
    return () => clearTimeout(t);
  }, [jumpscare]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), phase === 'playing' ? 1800 : 4200);
    return () => clearTimeout(t);
  }, [toast, phase]);

  // Boot Firebase auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setAuthUser(user);
      if (user) {
        void loadOrCreatePlayerProfile(user)
          .then((loaded) => setProfile(loaded))
          .catch((err) => console.warn('Profile load error:', err));
      } else {
        setProfile(createGuestProfile());
      }
    });
    return () => unsub();
  }, []);

  // Run Firestore connectivity check after 3D engine boot so heavy scene setup does not starve the 10s watch timer
  useEffect(() => {
    if (engineStatus === 'loading') return;
    void testConnection();
  }, [engineStatus]);

  // Unlock Web Audio on first user interaction so menu music box & rain start right away
  useEffect(() => {
    const unlockOnGesture = () => {
      engineRef.current?.unlockAudio();
      window.removeEventListener('pointerdown', unlockOnGesture);
      window.removeEventListener('keydown', unlockOnGesture);
    };
    window.addEventListener('pointerdown', unlockOnGesture, { passive: true });
    window.addEventListener('keydown', unlockOnGesture);
    return () => {
      window.removeEventListener('pointerdown', unlockOnGesture);
      window.removeEventListener('keydown', unlockOnGesture);
    };
  }, []);

  // Initialize Babylon.js live 3D campus engine
  useEffect(() => {
    if (!canvasRef.current) return;
    const engine = new CampusGameEngine(canvasRef.current, settings, profile.appearance, faceDataUrl, {
      onHudUpdate: (nextHud) => setHud(nextHud),
      onEventToast: (msg) => showToast(msg),
      onJumpscare: (intensity) => setJumpscare({ id: Date.now(), intensity }),
      onGameEnd: (outcome, stats) => {
        setModal('none');
        setHud(INITIAL_HUD);
        setToast(null);
        setEndResult({ outcome, ...stats });
        setPhase(outcome);
        if (document.pointerLockElement === canvasRef.current) {
          document.exitPointerLock?.();
        }
        if(currentMode.current!=='survival')return;
        void recordMatchResult({
          profile: profileRef.current,
          roomCode: mpRef.current?.roomCode || 'SOLO',
          mode: mpRef.current?.roomCode ? 'escape' : 'solo',
          outcome: outcome === 'victory' ? 'escaped' : 'eliminated',
          durationSec: stats.durationSec,
          objectivesCompleted: stats.objectivesCompleted,
          totalObjectives: stats.totalObjectives,
          playersCount: stats.playersCount,
        }).then((updated) => {
          setProfile(updated);
          if (!auth.currentUser) {
            localStorage.setItem('tlb_guest_profile', JSON.stringify(updated));
          }
        }).catch(() => showToast('Match completed, but profile syncing failed.'));
      },
    });
    engineRef.current = engine;
    let disposed = false;
    void engine.init().then((rType) => {
      if (!disposed) { setRendererType(rType); setEngineStatus('ready'); }
    }).catch((err) => {
      if (!disposed) {
        setEngineStatus('failed');
        setEngineError(err instanceof Error ? err.message : 'Unable to initialize graphics.');
        engine.dispose();
      }
    });

    const mp = new MultiplayerClient();
    mpRef.current = mp;
    const voice = new ProximityVoiceManager(mp);
    voiceRef.current = voice;
    voice.setMasterVoiceVolume(settings.voiceVolume);
    voice.setPushToTalk(settings.pushToTalk);

    const unsubMp = mp.onMessage((msg) => {
      if (msg.type === 'ws:connected') {
        if (mp.roomCode) setNetworkStatus('reconnecting');
      } else if (msg.type === 'ws:closed' && mp.roomCode) {
        setNetworkStatus('reconnecting');
        showToast('Connection interrupted. Rejoining your room…');
      } else if (msg.type === 'room:kicked' || msg.type === 'ws:resume_failed') {
        pendingRoom.current = false;
        activeMatch.current = null;
        mp.disconnect();
        voice.resetRoom();
        setMicMuted(true);
        setVoiceNotice('Microphone off');
        engine.returnToMenu();
        setHud(INITIAL_HUD);
        setModal('none');
        setRoomState(null);
        setPhase('menu');
        setNetworkStatus('idle');
        setLobbyError(String(msg.message || 'Room disconnected.'));
      } else if (msg.type === 'room:joined' || msg.type === 'room:state') {
        pendingRoom.current = false;
        setNetworkStatus('online');
        const snap = msg.state as RoomSnapshot;
        setRoomState(snap);
        setLobbyError(null);
        if (snap.status === 'waiting' || snap.status === 'countdown') {
          setPhase('lobby');
        } else if (snap.status === 'in_progress') {
          const matchKey = snap.roomCode + ':' + snap.startedAtMs;
          if (activeMatch.current !== matchKey) {
            activeMatch.current = matchKey;
            setHud(INITIAL_HUD);
            setModal('none');
            currentMode.current='survival';
            engine.startMultiplayer(mp, voice, snap);
            setPhase('playing');
          }
        }
        if (auth.currentUser && snap.hostId === mp.playerId) {
          void syncLobbyMetadata({
            roomCode: snap.roomCode,
            hostName: profileRef.current.displayName,
            status: snap.status === 'victory' || snap.status === 'defeat' ? 'closed' : snap.status === 'in_progress' ? 'in_progress' : 'waiting',
            playerCount: snap.players.filter((p) => p.connected).length,
            maxPlayers: 8,
            isPrivate: snap.isPrivate,
          });
        }
      } else if (msg.type === 'error' && typeof msg.message === 'string') {
        pendingRoom.current = false;
        setNetworkStatus(mp.roomCode ? 'online' : 'idle');
        setLobbyError(msg.message);
        showToast(msg.message);
      }
    });

    return () => {
      disposed = true;
      unsubMp();
      voice.dispose();
      mp.disconnect();
      engine.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    engineRef.current?.setInputBlocked(modal !== 'none' || networkStatus === 'reconnecting');
  }, [modal, networkStatus]);
  useEffect(() => {
    engineRef.current?.updateAppearance(profile.appearance, faceDataUrl);
  }, [profile.appearance, faceDataUrl]);

  // Keyboard shortcuts for UI panels (Esc, M, Tab)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || (e.code !== 'Escape' && e.target instanceof HTMLElement && e.target.matches('input, textarea, select'))) return;
      if (phase === 'playing' || phase === 'paused') {
        if (e.code === 'Escape') {
          if (modal !== 'none') {
            setModal('none');
          } else if (engineRef.current?.isSurveillanceActive()) {
            engineRef.current?.exitSurveillance();
          } else if (hud.activeNote || hud.circuitPuzzleOpen) {
            engineRef.current?.closeOverlays();
          } else {
            const next = phase === 'playing' ? 'paused' : 'playing';
            setPhase(next);
            engineRef.current?.setPaused(next === 'paused');
          }
        } else if (engineRef.current?.isSurveillanceActive() || hud.activeNote || hud.circuitPuzzleOpen) {
          return;
        } else if (e.code === 'KeyM' && phase === 'playing') {
          setModal((prev) => (prev === 'map' ? 'none' : 'map'));
        } else if (e.code === 'Tab' && phase === 'playing') {
          e.preventDefault();
          setModal((prev) => (prev === 'inventory' ? 'none' : 'inventory'));
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase, modal, hud.activeNote, hud.circuitPuzzleOpen, hud.surveillance]);

  const handleSettingsChange = (next: GameSettings) => {
    setSettings(next);
    localStorage.setItem('tlb_settings', JSON.stringify(next));
    engineRef.current?.applyGraphicsSettings(next);
    voiceRef.current?.setMasterVoiceVolume(next.voiceVolume);
    voiceRef.current?.setPushToTalk(next.pushToTalk);
  };

  const handleSaveCharacter = (data: {
    displayName: string;
    section: string;
    appearance: StoredPlayerProfile['appearance'];
    faceDataUrl: string | null;
    selfieConsentGranted: boolean;
    shareFaceWithTeam: boolean;
  }) => {
    const next: StoredPlayerProfile = {
      ...profile,
      displayName: data.displayName,
      section: data.section,
      appearance: data.appearance,
      selfieConsentGranted: data.selfieConsentGranted,
      shareFaceWithTeam: data.shareFaceWithTeam,
    };
    setProfile(next);
    setFaceDataUrl(data.faceDataUrl);
    if (data.faceDataUrl) {
      localStorage.setItem('tlb_face_local', data.faceDataUrl);
    } else {
      localStorage.removeItem('tlb_face_local');
    }
    engineRef.current?.updateAppearance(data.appearance, data.faceDataUrl);
    mpRef.current?.sendAppearance(data.appearance);
    if (authUser) {
      void savePlayerProfile(next);
    } else {
      localStorage.setItem('tlb_guest_profile', JSON.stringify(next));
    }
    setModal('none');
    showToast('Survivor appearance saved.');
  };

  const handlePlaySolo = () => {
    if (engineStatus !== 'ready') return;
    mpRef.current?.disconnect();
    voiceRef.current?.resetRoom();
    setMicMuted(true);
    setVoiceNotice('Microphone off');
    engineRef.current?.returnToMenu();
    activeMatch.current = null;
    pendingRoom.current = false;
    setRoomState(null);
    setNetworkStatus('idle');
    setModal('none');
    setEndResult(null);
    setHud(INITIAL_HUD);
    setPhase('playing');
    currentMode.current=soloMode;
    engineRef.current?.startSolo(soloDifficulty,soloMode);
  };

  const handleCreateRoom = async () => {
    if (engineStatus !== 'ready' || pendingRoom.current) return;
    pendingRoom.current = true;
    setNetworkStatus('connecting');
    setLobbyError(null);
    try {
      await mpRef.current?.createRoom(profile.displayName, profile.appearance, true);
    } catch {
      pendingRoom.current = false;
      setNetworkStatus('idle');
      setLobbyError('Unable to connect to multiplayer server.');
    }
  };

  const handleJoinRoom = async () => {
    if (engineStatus !== 'ready' || pendingRoom.current) return;
    if (joinCode.trim().length < 4) {
      setLobbyError('Enter a valid room code.');
      return;
    }
    pendingRoom.current = true;
    setNetworkStatus('connecting');
    setLobbyError(null);
    setModal('none');
    try {
      await mpRef.current?.joinRoom(joinCode, profile.displayName, profile.appearance);
    } catch {
      pendingRoom.current = false;
      setNetworkStatus('idle');
      setLobbyError('Unable to connect to multiplayer server.');
    }
  };

  const handleToggleMic = async () => {
    const v = voiceRef.current;
    if (!v || !mpRef.current?.roomCode) { showToast('Voice chat is available in multiplayer rooms.'); return; }
    if (micMuted) {
      const ok = await v.enableMicrophone();
      setVoiceNotice(v.statusMessage);
      if (ok) {
        v.setMuted(false);
        setMicMuted(false);
        for (const peer of roomState?.players || []) if (peer.connected && peer.id !== mpRef.current?.playerId) void v.connectToPeer(peer.id);
      }
    } else {
      v.setMuted(true);
      setMicMuted(true);
      setVoiceNotice('Microphone muted');
    }
  };

  const handleLeaveLobby = () => {
    mpRef.current?.disconnect();
    voiceRef.current?.resetRoom();
    setMicMuted(true);
    setVoiceNotice('Microphone off');
    pendingRoom.current = false;
    activeMatch.current = null;
    setNetworkStatus('idle');
    setRoomState(null);
    setPhase('menu');
  };

  const handleReturnMenu = () => {
    mpRef.current?.disconnect();
    voiceRef.current?.resetRoom();
    setMicMuted(true);
    setVoiceNotice('Microphone off');
    pendingRoom.current = false;
    activeMatch.current = null;
    setNetworkStatus('idle');
    setRoomState(null);
    setModal('none');
    setEndResult(null);
    setHud(INITIAL_HUD);
    setPhase('menu');
    engineRef.current?.returnToMenu();
  };

  const handleGoogleSignIn = async () => {
    try {
      await signInWithGooglePopup();
      showToast('Signed in with Google.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Google Sign-In cancelled.');
    }
  };

  const isOwnerAdmin = Boolean(
    authUser?.emailVerified && authUser.email?.toLowerCase() === DEVELOPER_EMAIL,
  );
  const myRoomPlayer = roomState?.players.find((p) => p.id === mpRef.current?.playerId);
  const isRoomHost = Boolean(roomState && roomState.hostId === mpRef.current?.playerId);

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#07080a] text-[#ece9e4]"
      style={{'--stick-size':settings.stickSize/100,'--action-size':settings.buttonSize/100} as React.CSSProperties}>
      {/* Live 3D Campus Viewport (always mounted behind menus and during play) */}
      <canvas ref={canvasRef} tabIndex={-1} className="w-full h-full block outline-none touch-none" />

      {settings.retroScreen && phase==='playing' && <RetroScreen still={settings.reducedMotion||settings.reducedFlashing}/>}
      {/* Subtle atmospheric vignette & low-sanity creeping shadows */}
      <div
        className="pointer-events-none fixed inset-0 transition-opacity duration-300"
        style={{
          background:
            hud.surveillance ? 'none' : phase === 'menu'
              ? 'linear-gradient(90deg, rgba(6,7,10,0.88) 0%, rgba(6,7,10,0.48) 44%, rgba(6,7,10,0.28) 100%)'
              : hud.sanity < 60
                ? (() => {
                    const dread = Math.max(0, Math.min(1, (60 - hud.sanity) / 60));
                    const innerStop = Math.round(58 - dread * 24);
                    const crimsonAlpha = (dread * dread * 0.48).toFixed(3);
                    const inkAlpha = (0.52 + dread * 0.4).toFixed(3);
                    return `radial-gradient(circle at center, transparent ${innerStop}%, rgba(92,16,22,${crimsonAlpha}) 78%, rgba(4,4,8,${inkAlpha}) 100%)`;
                  })()
                : 'radial-gradient(circle, transparent 62%, rgba(0,0,0,0.52) 100%)',
        }}
      />

      {/* Organic creeping peripheral shadow tendrils & subtle chromatic fringe at low sanity */}
      {phase === 'playing' && !hud.surveillance && hud.sanity < 58 && (() => {
        const dread = Math.max(0, Math.min(1, (58 - hud.sanity) / 58));
        const motionOk = !settings.reducedMotion && !settings.reducedFlashing;
        const lowTier = settings.graphics === 'low' || isMobileDevice();
        return (
          <div className="pointer-events-none fixed inset-0 overflow-hidden z-10" aria-hidden="true">
            {/* Subtle edge chromatic split ring */}
            <div
              className="absolute inset-0"
              style={{
                opacity: dread * (lowTier ? 0.52 : 0.45),
                boxShadow: `inset ${Math.round(dread * 14)}px 0 ${Math.round(dread * 28)}px rgba(220,38,38,0.28), inset -${Math.round(dread * 14)}px 0 ${Math.round(dread * 28)}px rgba(34,211,238,0.22)`,
              }}
            />
            {lowTier ? (
              /* GPU-cheap radial corner creeping shadows for low-end & mobile devices */
              <div
                className="absolute inset-0"
                style={{
                  opacity: dread * 0.82,
                  background:
                    'radial-gradient(ellipse at 0% 0%, rgba(4,4,8,0.9) 0%, transparent 48%), radial-gradient(ellipse at 100% 0%, rgba(4,4,8,0.9) 0%, transparent 48%), radial-gradient(ellipse at 0% 100%, rgba(4,4,8,0.92) 0%, transparent 50%), radial-gradient(ellipse at 100% 100%, rgba(4,4,8,0.92) 0%, transparent 50%)',
                }}
              />
            ) : (
              <>
                <svg
                  viewBox="0 0 1000 600"
                  preserveAspectRatio="none"
                  className={`absolute inset-0 w-full h-full ${motionOk ? 'animate-shadow-creep-a' : ''}`}
                  style={{ opacity: dread * 0.72 }}
                >
                  <defs>
                    <filter id="sanity-blur" x="-15%" y="-15%" width="130%" height="130%">
                      <feGaussianBlur stdDeviation="16" />
                    </filter>
                  </defs>
                  <g filter="url(#sanity-blur)" fill="#050508">
                    <path d="M-40,-30 L280,-30 Q180,65 135,140 Q95,90 40,185 Q15,245 -40,310 Z" />
                    <path d="M-40,630 L290,630 Q190,545 145,465 Q80,505 35,415 Q12,350 -40,295 Z" />
                    <path d="M1040,-30 L720,-30 Q810,70 865,135 Q915,85 955,190 Q985,255 1040,315 Z" />
                    <path d="M1040,630 L710,630 Q805,535 860,460 Q920,515 960,410 Q990,340 1040,290 Z" />
                  </g>
                </svg>
                {hud.sanity < 38 && (
                  <svg
                    viewBox="0 0 1000 600"
                    preserveAspectRatio="none"
                    className={`absolute inset-0 w-full h-full ${motionOk ? 'animate-shadow-creep-b' : ''}`}
                    style={{ opacity: Math.min(1, (38 - hud.sanity) / 38) * 0.58 }}
                  >
                    <g filter="url(#sanity-blur)" fill="#070306">
                      <path d="M0,-25 L1000,-25 L1000,72 Q820,42 660,96 Q500,32 330,92 Q170,40 0,76 Z" />
                      <path d="M0,625 L1000,625 L1000,528 Q840,560 675,504 Q500,568 320,508 Q160,558 0,522 Z" />
                    </g>
                  </svg>
                )}
              </>
            )}
          </div>
        );
      })()}

      {/* Cinematic 5m Warden Proximity Jumpscare Overlay using the uploaded monster design */}
      {jumpscare && phase === 'playing' && !hud.surveillance && (
        <div
          key={jumpscare.id}
          className="pointer-events-none fixed inset-0 z-30 overflow-hidden flex items-center justify-center"
        >
          <div
            className={settings.reducedFlashing ? 'absolute inset-0 transition-opacity duration-500' : 'absolute inset-0 animate-jumpscare-flash'}
            style={{
              opacity: settings.reducedFlashing ? jumpscare.intensity * 0.35 : 1,
              background:
                'radial-gradient(circle at center, rgba(127,29,29,0.12) 15%, rgba(153,27,27,0.62) 68%, rgba(4,1,2,0.96) 100%)',
            }}
          />

          <div
            className={settings.reducedMotion || settings.reducedJumpscare ? 'relative opacity-40' : 'relative animate-jumpscare-warden'}
            style={{ opacity: jumpscare.intensity }}
          >
            <img
              src="/assets/warden_jumpscare.jpg"
              alt=""
              aria-hidden="true"
              className="w-[82vw] max-w-[540px] h-auto object-contain select-none"
              style={{
                mixBlendMode: 'lighten',
                maskImage: 'radial-gradient(ellipse at center, black 55%, transparent 96%)',
                WebkitMaskImage: 'radial-gradient(ellipse at center, black 55%, transparent 96%)',
                filter: 'drop-shadow(0 0 38px rgba(185,28,28,0.75)) contrast(1.08)',
              }}
            />
          </div>
        </div>
      )}

      {/* Event Toast */}
      {toast && !hud.surveillance && !hud.activeNote && !hud.circuitPuzzleOpen && (
        <div role="status" className="game-toast pointer-events-none fixed top-14 left-1/2 -translate-x-1/2 z-50 px-2.5 py-1.5 bg-[#111318]/85 border border-white/15 text-[11px] sm:text-xs text-stone-100 max-w-[65vw] text-center line-clamp-2">
          {toast}
        </div>
      )}

      {/* CINEMATIC MAIN MENU */}
      {phase === 'menu' && (
        <div className="fixed inset-0 z-20 flex flex-col justify-between gap-5 overflow-y-auto p-5 sm:p-10 lg:p-14 pointer-events-auto">
          {/* Top bar */}
          <div className="flex items-center justify-between pointer-events-auto">
            <div className="text-xs tracking-[0.22em] text-stone-400">
              BSEE 1B · Cooperative Survival Horror
            </div>
            <div className="flex items-center gap-3">
              <PWAInstallButton />
              {isOwnerAdmin && (
                <button
                  onClick={() => setModal('dev')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs text-stone-300 hover:text-white border border-white/15 bg-black/40"
                >
                  <Shield className="w-3.5 h-3.5 text-red-400" /> Console
                </button>
              )}
              <button
                onClick={() => setModal('profile')}
                className="inline-flex items-center gap-2 px-3.5 py-1.5 text-xs text-stone-200 hover:text-white border border-white/15 bg-black/40"
              >
                <UserIcon className="w-3.5 h-3.5" />
                <span>{authUser ? profile.displayName : 'Sign In / Profile'}</span>
              </button>
            </div>
          </div>

          {/* Main Left Focal Title & Menu Actions */}
          <div className="max-w-lg pointer-events-auto">
            <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl font-bold text-stone-100 tracking-wide leading-[1.06]">
              THE LAST BELL
            </h1>
            <p className="font-display text-lg sm:text-xl text-red-500 tracking-[0.2em] mt-2">
              CAMPUS NIGHTMARE
            </p>
            <p className="text-sm text-stone-300/90 mt-4 leading-relaxed max-w-md">
              {{survival:'Survive the blackout. Restore power and escape the hunters.',practice:'No monsters. Ask the guard for an RFID pass, meet Mika and borrow a drone from Prof. Santos.',explore:'No monsters or mission timer. Explore all 24 floors with power, drone and scanner ready.'}[soloMode]}
            </p>

            <nav className="mt-5 sm:mt-6 flex flex-col items-start gap-2">
              <div className="flex flex-wrap gap-1" aria-label="Solo mode">
                {(['survival','practice','explore'] as const).map(id=><button key={id} aria-pressed={soloMode===id} onClick={()=>setSoloMode(id)}
                  className={'px-3 py-2 text-xs border rounded '+(soloMode===id?'bg-red-950 border-red-400 text-white':'bg-black/60 border-white/20 text-stone-300')}>
                  {{survival:'Survival',practice:'Practice',explore:'Free Explore'}[id]}
                </button>)}
              </div>
              {soloMode==='survival'&&<label className="w-64 flex items-center justify-between gap-3 bg-black/50 border border-white/15 px-4 py-2 text-xs text-stone-300">
                Solo difficulty
                <select aria-label="Solo difficulty" value={soloDifficulty} onChange={(e) => setSoloDifficulty(e.target.value as DifficultyLevel)} className="bg-[#111318] text-stone-100 py-1">
                  <option value="normal">Normal</option><option value="hard">Hard</option><option value="nightmare">Nightmare</option>
                </select>
              </label>}
              <button
                disabled={engineStatus !== 'ready' || networkStatus === 'connecting'}
                onClick={handlePlaySolo}
                className="w-64 flex items-center justify-between px-5 py-3 disabled:opacity-40 disabled:cursor-not-allowed bg-red-800 hover:bg-red-700 text-stone-50 text-sm font-medium tracking-wide transition-colors"
              >
                <span>{engineStatus === 'loading' ? 'Loading campus…' : {survival:'Play Solo',practice:'Start Practice',explore:'Free Explore'}[soloMode]}</span>
                <Play className="w-4 h-4" />
              </button>
              <button
                disabled={engineStatus !== 'ready' || networkStatus === 'connecting'}
                onClick={() => void handleCreateRoom()}
                className="w-64 flex items-center justify-between px-5 py-2.5 disabled:opacity-40 disabled:cursor-not-allowed bg-black/55 hover:bg-white/10 border border-white/20 text-stone-100 text-sm transition-colors"
              >
                <span>{networkStatus === 'connecting' ? 'Connecting…' : 'Create Multiplayer Room'}</span>
                <Users className="w-4 h-4 text-stone-400" />
              </button>
              <button
                disabled={engineStatus !== 'ready' || networkStatus === 'connecting'}
                onClick={() => setModal('join')}
                className="w-64 text-left px-5 py-2 text-sm text-stone-300 hover:text-white transition-colors"
              >
                Join Multiplayer Room
              </button>
              <button
                onClick={() => setModal('character')}
                className="w-64 text-left px-5 py-2 text-sm text-stone-300 hover:text-white transition-colors"
              >
                Character Customization
              </button>
              <button
                onClick={() => setModal('settings')}
                className="w-64 text-left px-5 py-2 text-sm text-stone-300 hover:text-white transition-colors"
              >
                Game Settings
              </button>
              <div className="flex items-center gap-6 px-5 pt-2 text-xs text-stone-400">
                <button onClick={() => setModal('howto')} className="hover:text-stone-100 transition-colors">
                  How to Play
                </button>
                <button onClick={() => setModal('credits')} className="hover:text-stone-100 transition-colors">
                  Credits
                </button>
              </div>
            </nav>
            {engineStatus === 'failed' && <div className="mt-3 text-xs text-red-300 max-w-sm" role="alert">Graphics initialization failed: {engineError} <button className="underline" onClick={() => location.reload()}>Retry</button></div>}
            {lobbyError && <p className="mt-3 text-xs text-red-400">{lobbyError}</p>}
          </div>

          {/* Quiet Developer Credit Footer */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-stone-400 pointer-events-auto">
            <span>
              Developer · <strong className="text-stone-200 font-medium">JOSHUA B CONDES</strong>
            </span>
            <span className="font-mono-tabular text-stone-500">{rendererType}</span>
          </div>
        </div>
      )}

      {/* MULTIPLAYER LOBBY */}
      {phase === 'lobby' && roomState && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className="w-full max-h-[calc(100dvh-2rem)] overflow-y-auto touch-pan-y max-w-2xl bg-[#111318] border border-white/10 shadow-2xl p-6 space-y-5">
            <div className="flex items-start justify-between border-b border-white/10 pb-4">
              <div>
                <p className="text-xs text-stone-400">Cooperative Escape Room · 2–8 Players</p>
                <div className="flex items-center gap-3 mt-1">
                  <h2 className="font-mono-tabular text-3xl font-semibold text-stone-100 tracking-widest">
                    {roomState.roomCode}
                  </h2>
                  <button
                    onClick={() => {
                      void navigator.clipboard?.writeText(roomState.roomCode);
                      setCopiedCode(true);
                      setTimeout(() => setCopiedCode(false), 1800);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs border border-white/15 text-stone-300 hover:text-white"
                  >
                    {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedCode ? 'Copied' : 'Copy'}
                  </button>
                </div>
              </div>
              <button onClick={handleLeaveLobby} className="text-xs text-stone-400 hover:text-white">
                Leave Room
              </button>
            </div>

            {roomState.status === 'countdown' && (
              <div className="bg-red-950/40 border border-red-500/50 px-4 py-3 text-center text-sm text-red-200">
                Match starting in <span className="font-mono-tabular font-semibold">{roomState.countdownSec}s</span>…
              </div>
            )}

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-stone-400">
                <span>Connected Classmates ({roomState.players.filter((p) => p.connected).length}/8)</span>
                <button onClick={() => void handleToggleMic()} className="inline-flex items-center gap-1.5 text-stone-300 hover:text-white">
                  {micMuted ? <MicOff className="w-3.5 h-3.5 text-red-400" /> : <Mic className="w-3.5 h-3.5 text-emerald-400" />}
                  {voiceNotice}
                </button>
              </div>
              <div className="divide-y divide-white/10 border border-white/10 bg-[#090b0f]">
                {roomState.players.map((p) => (
                  <div key={p.id} className="flex items-center justify-between px-4 py-3 text-sm">
                    <div className="flex items-center gap-2.5">
                      <span className="text-stone-100 font-medium">{p.name}</span>
                      {p.isHost && <span className="text-xs text-amber-400">Host</span>}
                    </div>
                    <div className="flex items-center gap-4 text-xs">
                      <span className="font-mono-tabular text-stone-400">
                        {p.connected ? `${p.pingMs || 1}ms` : 'Reconnecting'}
                      </span>
                      <span className={p.ready ? 'text-emerald-400' : 'text-stone-500'}>
                        {p.ready ? 'Ready' : 'Not Ready'}
                      </span>
                      {isRoomHost && !p.isHost && (
                        <button
                          onClick={() => mpRef.current?.kickPlayer(p.id)}
                          className="text-red-400 hover:text-red-300"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
              {roomState.players.length < 2 && (
                <p className="text-xs text-stone-400">
                  Share room code <span className="font-mono-tabular text-stone-200">{roomState.roomCode}</span> with a classmate to begin cooperative play, or use Play Solo for offline practice.
                </p>
              )}
            </div>

            {isRoomHost && (
              <div className="flex flex-wrap items-center justify-between gap-4 border-t border-white/10 pt-4 text-xs text-stone-300">
                <div className="flex items-center gap-2">
                  <span>Difficulty:</span>
                  {(['normal', 'hard', 'nightmare'] as DifficultyLevel[]).map((d) => (
                    <button
                      key={d}
                      onClick={() => mpRef.current?.setDifficulty(d)}
                      className={`px-3 py-1 border capitalize ${
                        roomState.difficulty === d
                          ? 'bg-red-950/50 border-red-500 text-white'
                          : 'border-white/15 text-stone-400'
                      }`}
                    >
                      {d}
                    </button>
                  ))}
                </div>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={roomState.isPrivate}
                    onChange={(e) => mpRef.current?.setPrivate(e.target.checked)}
                    className="accent-red-600"
                  />
                  Private room
                </label>
              </div>
            )}

            {lobbyError && <p className="text-xs text-red-400">{lobbyError}</p>}

            <div className="flex items-center justify-between pt-2 border-t border-white/10">
              <button
                onClick={() => setModal('character')}
                className="px-4 py-2 text-xs text-stone-300 border border-white/15 hover:text-white"
              >
                Customize Survivor
              </button>
              <div className="flex items-center gap-3">
                {!isRoomHost && (
                  <button
                    onClick={() => mpRef.current?.setReady(!myRoomPlayer?.ready)}
                    className="px-4 py-2 text-sm border border-white/20 text-stone-100 hover:bg-white/10"
                  >
                    {myRoomPlayer?.ready ? 'Cancel Ready' : 'Ready Up'}
                  </button>
                )}
                {isRoomHost && (
                  <button
                    disabled={roomState.status !== 'waiting' || roomState.players.filter((p) => p.connected).length < 2 || roomState.players.some((p) => p.connected && !p.ready)}
                    onClick={() => mpRef.current?.startMatch()}
                    className="px-5 py-2 text-sm font-medium bg-red-700 hover:bg-red-600 text-white disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    Start Cooperative Match
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* IN-GAME HUD */}
      {phase === 'playing' && (
        <>
          {!hud.surveillance && !hud.activeNote && !hud.circuitPuzzleOpen && modal === 'none' && <>
          {/* Center crosshair dot */}
          <div className="pointer-events-none fixed inset-0 flex items-center justify-center z-10">
            <div className="w-1.5 h-1.5 rounded-full bg-white/70" />
          </div>

          {/* Interaction Prompt */}
          {hud.interactionPrompt && !hud.lift?.aboard && (
            <div className="pointer-events-none player-interaction fixed bottom-28 sm:bottom-24 left-1/2 -translate-x-1/2 z-20 px-2.5 py-1.5 bg-black/65 border border-white/20 text-[11px] text-stone-100 rounded max-w-[75vw] text-center">
              <span className="desktop-vitals">{hud.interactionPrompt}</span><span className="touch-controls">{hud.interactionPrompt.replace(/^\[E\] /,'')}</span>
            </div>
          )}

          {hud.lift?.aboard && !hud.surveillance && (
            <div className="lift-panel fixed z-40 top-1/2 -translate-y-1/2 left-1/2 -translate-x-1/2 bg-[#10171c]/95 border border-teal-400/35 px-3 py-2 text-center shadow-xl">
              <div className="text-[10px] uppercase tracking-widest text-teal-300">Service lift · {hud.lift.phase==='idle'?'Select floor':hud.lift.phase+' to '+FLOORS[hud.lift.target].label}</div>
              {hud.lift.phase==='idle'&&<div className="grid grid-cols-6 gap-1 mt-2">
                {FLOORS.map(f=><button key={f.index} onClick={()=>engineRef.current?.selectElevatorFloor(f.index)}
                  disabled={hud.lift?.floor===f.index} className={'w-10 h-9 rounded border text-xs font-semibold '+(hud.lift?.floor===f.index?'border-teal-300 bg-teal-700 text-white':'border-white/25 bg-black/60 text-white hover:bg-teal-900')}
                  title={f.name}>{f.label}</button>)}
              </div>}
            </div>
          )}
          {!hud.surveillance&&!hud.lift?.aboard&&<div className="player-tools fixed z-40 top-[4.5rem] right-4 flex flex-wrap justify-end gap-1.5 max-w-[52vw]">
            {hud.inventory.some(i=>i.type==='drone')&&<button className="px-2.5 py-2 bg-black/75 border border-teal-400/40 text-teal-200 text-xs" onClick={()=>engineRef.current?.toggleDrone()}>Drone {hud.droneBattery}%<span className="desktop-vitals"> · R</span></button>}
            {hud.inventory.some(i=>i.type==='scanner')&&<button className="px-2.5 py-2 bg-black/75 border border-teal-400/40 text-teal-200 text-xs" disabled={Boolean(hud.scanSeconds)} onClick={()=>engineRef.current?.scanMotion()}>Scan {hud.scanSeconds?hud.scanSeconds+'s':<span className="desktop-vitals">· G</span>}</button>}
          </div>}
          {/* Compact objectives, expanded only on request. */}
          <div className="player-objectives fixed top-3 left-3 z-20 max-w-[43vw] sm:max-w-[230px]">
            <div className="bg-black/50 border border-white/10 rounded px-2 py-1.5 pointer-events-none">
              <div className="text-[11px] text-stone-200 font-medium truncate">{hud.currentZone}</div>
              {currentMode.current!=='survival'&&<div className="text-[10px] text-teal-300">{currentMode.current==='practice'?'Practice':'Free Explore'}</div>}
              {hud.hiding && <div className="text-[10px] text-amber-300">Hidden</div>}
            </div>
            <div className="touch-controls touch-vitals pointer-events-none mt-1">
              <div className="flex flex-wrap gap-1">
                {[
                  ['HP',hud.health,'text-red-300'],
                  ['STA',hud.stamina,'text-amber-300'],
                  ['SAN',hud.sanity,'text-sky-300'],
                  ['BAT',hud.battery,'text-emerald-300'],
                ].map(([label,value,color]) => <span key={label} className={String(color)+' bg-black/65 px-1 py-0.5 rounded text-[9px] font-mono-tabular'}>{label} {value}</span>)}
              </div>
            </div>
            {hud.objectives.length>0&&<details className="mt-1 bg-black/50 border border-white/10 rounded text-[11px] text-stone-200">
              <summary className="cursor-pointer px-2 py-1.5 select-none">{hud.objectives.filter(o=>o.completed).length}/{hud.objectives.length} objectives</summary>
              <div className="max-h-[24dvh] overflow-auto touch-pan-y px-2 pb-2 space-y-1">
                {hud.objectives.map(o=><div key={o.id} className={`flex items-center justify-between gap-2 ${o.completed?'text-emerald-400 line-through':'text-stone-300'}`}><span>{o.label}</span>{o.target&&<span className="shrink-0">{o.progress}/{o.target}</span>}</div>)}
              </div>
            </details>}
          </div>

          {/* Top-right Utility Strip */}
          <div className="player-utilities fixed top-4 right-4 z-20 flex items-center gap-2">
            <span className="desktop-vitals hidden sm:inline-block px-2.5 py-1.5 bg-black/50 border border-white/10 text-xs font-mono-tabular text-stone-300">
              {formatClock(hud.elapsedSec)} · {hud.fps} FPS
            </span>
            <span className="touch-controls px-1 py-1 bg-black/55 rounded text-[10px] font-mono-tabular text-stone-200">{hud.fps} FPS</span>
            <OfflineIndicator compact />
            <button
              onClick={() => engineRef.current?.togglePerspective()}
              aria-label="Toggle camera perspective"
              title="Perspective (V)"
              className="p-2 bg-black/55 border border-white/15 text-stone-200 hover:text-white"
            >
              <Eye className="w-4 h-4" />
            </button>
            <button
              onClick={() => setModal('map')}
              aria-label="Open map"
              title="Map (M)"
              className="p-2 bg-black/55 border border-white/15 text-stone-200 hover:text-white"
            >
              <MapIcon className="w-4 h-4" />
            </button>
            <button
              onClick={() => setModal('inventory')}
              aria-label="Open inventory"
              title="Inventory (Tab)"
              className="p-2 bg-black/55 border border-white/15 text-stone-200 hover:text-white"
            >
              <Backpack className="w-4 h-4" />
            </button>
            <button
              onClick={() => {
                setPhase('paused');
                engineRef.current?.setPaused(true);
              }}
              aria-label="Pause"
              className="p-2 bg-black/55 border border-white/15 text-stone-200 hover:text-white"
            >
              <Pause className="w-4 h-4" />
            </button>
          </div>

          {/* Bottom-left Survival Vitals (color + explicit numeric value) */}
          <div className="desktop-vitals flex fixed bottom-5 left-5 z-20 bg-black/55 backdrop-blur-sm border border-white/10 px-4 py-3 gap-5 pointer-events-none">
            {[
              { label: 'Health', value: hud.health, color: 'bg-red-600' },
              { label: 'Stamina', value: hud.stamina, color: 'bg-amber-400' },
              { label: 'Sanity', value: hud.sanity, color: 'bg-sky-400' },
              { label: 'Battery', value: hud.battery, color: 'bg-emerald-400' },
            ].map((bar) => (
              <div key={bar.label} className="w-24">
                <div className="flex justify-between text-[11px] text-stone-300 mb-1">
                  <span>{bar.label}</span>
                  <span className="font-mono-tabular">{bar.value}</span>
                </div>
                <div className="h-1.5 bg-white/10 overflow-hidden">
                  <div className={`h-full ${bar.color}`} style={{ width: `${bar.value}%` }} />
                </div>
              </div>
            ))}
            <div className="flex items-center gap-1.5 text-xs text-stone-300 pl-2 border-l border-white/10">
              <Flashlight className={`w-4 h-4 ${hud.flashlightOn ? 'text-amber-300' : 'text-stone-600'}`} />
              <span>{hud.flashlightOn ? 'On' : 'Off'}</span>
            </div>
          </div>

          {/* Dedicated landscape mobile player controls */}
          {modal === 'none' && !hud.activeNote && !hud.circuitPuzzleOpen && networkStatus !== 'reconnecting' && <MobileControls
            onInput={(p) => engineRef.current?.setMobileInput(p)}
            onInteract={() => engineRef.current?.triggerInteract()}
            onFlashlight={() => engineRef.current?.toggleFlashlight()}
            onToggleMic={roomState ? () => void handleToggleMic() : undefined}
            flashlightOn={hud.flashlightOn}
            micMuted={micMuted}
            crouching={hud.crouching}
          />}
          </>}
          {hud.surveillance?.mode==='drone'&&<DroneHud telemetry={hud.surveillance} health={hud.health}
            onInput={p=>engineRef.current?.setMobileInput(p)}
            onLight={()=>engineRef.current?.toggleDroneLight()}
            onRecall={()=>engineRef.current?.exitSurveillance()}/>}
          {hud.surveillance?.mode==='cctv'&&<div className="pointer-events-none fixed inset-1 border border-teal-400/30 z-30">
            <div className="pointer-events-auto absolute top-2 left-2 flex flex-wrap gap-1 items-center bg-black/70 rounded px-2 py-1.5 max-w-[75vw] text-teal-100">
              <span className="text-[10px] text-teal-300">● LIVE</span>
              <button aria-label="Previous camera" onClick={()=>engineRef.current?.selectCamera(hud.surveillance!.cameraIndex-1)} className="px-2 py-1 border border-teal-700 rounded">‹</button>
              <select aria-label="CCTV camera" value={hud.surveillance.cameraIndex} onChange={e=>engineRef.current?.selectCamera(Number(e.target.value))} className="min-w-0 max-w-[48vw] bg-[#0a2320] border border-teal-700 p-1 text-xs rounded">{CAMERA_FEEDS.map((c,i)=><option key={c.id} value={i}>{FLOORS[c.floor].label} · {c.name}</option>)}</select>
              <button aria-label="Next camera" onClick={()=>engineRef.current?.selectCamera(hud.surveillance!.cameraIndex+1)} className="px-2 py-1 border border-teal-700 rounded">›</button>
            </div>
            <button onClick={()=>engineRef.current?.exitSurveillance()} className="pointer-events-auto absolute right-2 top-2 p-2 bg-black/65 border border-white/20 rounded text-xs">Exit · R</button>
          </div>}
          {networkStatus === 'reconnecting' && <div role="status" className="fixed top-20 left-1/2 -translate-x-1/2 z-40 px-4 py-2 bg-black/90 border border-amber-500/60 text-amber-200 text-xs">Reconnecting to your room…</div>}
          {hud.incapacitated && <div className="fixed top-1/3 left-1/2 -translate-x-1/2 z-20 px-4 py-2 bg-red-950/90 border border-red-500 text-red-100 text-sm pointer-events-none">Downed — wait for a teammate to revive you.</div>}

          {/* Readable Note Overlay */}
          {hud.activeNote && 'person' in hud.activeNote && (
            <div className="fixed inset-0 z-50 flex items-end justify-center bg-gradient-to-t from-black/90 via-black/15 to-transparent p-3">
              <section role="dialog" aria-label="Campus conversation" className="w-full max-w-xl max-h-[90dvh] overflow-auto touch-pan-y rounded-xl bg-[#0c141a]/95 border border-teal-200/30 p-3 sm:p-5 shadow-xl">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="font-semibold text-sm text-teal-200">{hud.activeNote.title}</h3>
                  <button onClick={()=>engineRef.current?.closeOverlays()} className="px-3 py-2 text-xs text-stone-300">End conversation ×</button>
                </div>
                {hud.activeNote.said&&<p className="ml-auto w-fit max-w-[90%] bg-teal-900 text-teal-50 rounded-lg rounded-br-none px-3 py-1.5 text-sm">{hud.activeNote.said}</p>}
                <p aria-live="polite" className="max-w-[96%] my-2 text-sm text-stone-100 leading-relaxed">{hud.activeNote.body}</p>
                <div className="grid gap-1.5">
                  {hud.activeNote.choices.map((choice,i)=><button key={choice.id} onClick={()=>engineRef.current?.reply(choice.id)}
                    className="text-left text-sm rounded-md px-3 py-2.5 border border-white/15 hover:bg-teal-800/50 active:bg-teal-800 bg-white/5">
                    <span className="mr-3 font-mono text-teal-300">0{i+1}</span>{choice.label}
                  </button>)}
                </div>
              </section>
            </div>
          )}
          {hud.activeNote && !('person' in hud.activeNote) && (
            <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-4">
              <div className="w-full max-h-[calc(100dvh-2rem)] overflow-y-auto touch-pan-y max-w-md bg-[#ebe3d0] text-stone-900 p-6 shadow-2xl space-y-4">
                <h3 className="font-display text-xl font-bold">{hud.activeNote.title}</h3>
                <p className="text-sm leading-relaxed whitespace-pre-line">{hud.activeNote.body}</p>
                <div className="flex justify-end">
                  <button
                    onClick={() => engineRef.current?.closeOverlays()}
                    className="px-4 py-2 bg-stone-900 text-stone-100 text-xs font-medium"
                  >
                    Close Note
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Electrical Circuit Puzzle */}
          {hud.circuitPuzzleOpen && (
            <CircuitPuzzleModal
              onSolve={() => engineRef.current?.setCircuitSolved()}
              onClose={() => engineRef.current?.closeOverlays()}
            />
          )}
        </>
      )}

      {/* PAUSE MENU */}
      {phase === 'paused' && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className="w-full max-h-[calc(100dvh-2rem)] overflow-y-auto touch-pan-y max-w-xs bg-[#111318] border border-white/10 p-6 space-y-3">
            <h2 className="font-display text-2xl text-stone-100 mb-4">{roomState ? 'Match Menu' : 'Paused'}</h2>
            {roomState && <p className="text-xs text-amber-300">Online matches continue while this menu is open.</p>}
            <button
              onClick={() => {
                setPhase('playing');
                engineRef.current?.setPaused(false);
              }}
              className="w-full py-2.5 bg-red-700 hover:bg-red-600 text-sm font-medium text-white"
            >
              Resume
            </button>
            {engineRef.current?.audio.announcing&&<button
              onClick={()=>{engineRef.current?.audio.skipAnnouncement();setPhase('playing');engineRef.current?.setPaused(false);}}
              className="w-full py-2.5 bg-black border border-white/20 text-sm text-stone-200">
              Skip announcement and resume
            </button>}
            <button
              onClick={() => setModal('settings')}
              className="w-full py-2.5 bg-[#0a0c10] border border-white/15 hover:bg-white/10 text-sm text-stone-200 flex items-center justify-center gap-2"
            >
              <Settings className="w-4 h-4" /> Settings
            </button>
            <button
              onClick={() => setModal('howto')}
              className="w-full py-2.5 bg-[#0a0c10] border border-white/15 hover:bg-white/10 text-sm text-stone-200"
            >
              Controls & Guide
            </button>
            <button
              onClick={handleReturnMenu}
              className="w-full py-2.5 text-sm text-stone-400 hover:text-white"
            >
              Quit to Main Menu
            </button>
          </div>
        </div>
      )}

      {/* VICTORY / DEFEAT RESULTS */}
      {(phase === 'victory' || phase === 'defeat') && endResult && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4">
          <div className="w-full max-h-[calc(100dvh-2rem)] overflow-y-auto touch-pan-y max-w-md bg-[#111318] border border-white/10 p-8 text-center space-y-5">
            <p className="text-xs tracking-[0.2em] text-stone-400 uppercase">
              {endResult.outcome === 'victory' ? 'Dawn Breaks Over Campus' : 'The Last Bell Claimed You'}
            </p>
            <h2
              className={`font-display text-4xl font-bold ${
                endResult.outcome === 'victory' ? 'text-emerald-400' : 'text-red-500'
              }`}
            >
              {endResult.outcome === 'victory' ? 'ESCAPED' : 'ELIMINATED'}
            </h2>
            <div className="grid grid-cols-3 gap-3 border-y border-white/10 py-4 text-xs">
              <div>
                <div className="text-stone-400">Time</div>
                <div className="font-mono-tabular text-base text-stone-100 mt-0.5">
                  {formatClock(endResult.durationSec)}
                </div>
              </div>
              <div>
                <div className="text-stone-400">Objectives</div>
                <div className="font-mono-tabular text-base text-stone-100 mt-0.5">
                  {endResult.objectivesCompleted}/{endResult.totalObjectives}
                </div>
              </div>
              <div>
                <div className="text-stone-400">Players</div>
                <div className="font-mono-tabular text-base text-stone-100 mt-0.5">
                  {endResult.playersCount}
                </div>
              </div>
            </div>
            <div className="flex flex-col gap-2">
              <button onClick={handlePlaySolo} className="w-full py-2.5 bg-red-700 hover:bg-red-600 text-sm text-white">
                Play Again
              </button>
              <button onClick={handleReturnMenu} className="w-full py-2.5 text-sm text-stone-300 hover:text-white">
                Return to Main Menu
              </button>
            </div>
          </div>
        </div>
      )}

      {/* JOIN ROOM MODAL */}
      {modal === 'join' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
          <div className="w-full max-h-[calc(100dvh-2rem)] overflow-y-auto touch-pan-y max-w-sm bg-[#111318] border border-white/10 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-xl text-stone-100">Join Room</h2>
              <button onClick={() => setModal('none')} className="text-stone-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <label className="block">
              <span className="text-xs text-stone-400 block mb-1">Room Code</span>
              <input
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                placeholder="e.g. A7K2MP"
                maxLength={12}
                className="w-full bg-[#090b0f] border border-white/15 px-3 py-2.5 text-center font-mono-tabular text-lg tracking-widest text-stone-100 focus:outline-none focus:border-red-500"
              />
            </label>
            <button
              onClick={() => void handleJoinRoom()}
              className="w-full py-2.5 bg-red-700 hover:bg-red-600 text-sm font-medium text-white"
            >
              Connect to Room
            </button>
          </div>
        </div>
      )}

      {/* INVENTORY MODAL */}
      {modal === 'inventory' && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className="w-full max-h-[calc(100dvh-2rem)] overflow-y-auto touch-pan-y max-w-md bg-[#111318] border border-white/10 p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h2 className="font-display text-xl text-stone-100">Inventory</h2>
              <button onClick={() => setModal('none')} className="text-stone-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            {hud.inventory.length === 0 ? (
              <p className="text-sm text-stone-500">Your backpack is empty. Explore the campus to collect keycards, fuses, and tools.</p>
            ) : (
              <div className="space-y-2">
                {hud.inventory.map((item) => (
                  <div key={item.id} className="bg-[#090b0f] border border-white/10 px-4 py-3">
                    <div className="flex justify-between text-sm text-stone-100">
                      <span>{item.name}</span>
                      <span className="font-mono-tabular text-stone-400">×{item.count}</span>
                    </div>
                    <p className="text-xs text-stone-400 mt-1">{item.description}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {modal === 'map' && engineRef.current && (
        <CampusMapModal
          practice={currentMode.current==='practice'}
          playerPos={engineRef.current.getPlayerMapPosition()}
          powerRestored={hud.powerRestored}
          exitUnlocked={hud.exitUnlocked}
          onClose={() => setModal('none')}
        />
      )}

      {modal === 'character' && (
        <CharacterModal
          appearance={profile.appearance}
          displayName={profile.displayName}
          section={profile.section}
          faceDataUrl={faceDataUrl}
          selfieConsentGranted={profile.selfieConsentGranted}
          shareFaceWithTeam={profile.shareFaceWithTeam}
          onSave={handleSaveCharacter}
          onClose={() => setModal('none')}
        />
      )}

      {modal === 'settings' && (
        <SettingsModal
          settings={settings}
          rendererType={rendererType}
          onChange={handleSettingsChange}
          onClose={() => setModal('none')}
        />
      )}

      {modal === 'profile' && (
        <ProfileModal
          signedInEmail={authUser?.email ?? null}
          profile={profile}
          onGoogleSignIn={() => void handleGoogleSignIn()}
          onSignOut={() => void signOutAccount()}
          onTogglePublic={(isPublic) => {
            const next = { ...profile, isPublic };
            setProfile(next);
            if (authUser) void savePlayerProfile(next);
          }}
          onClose={() => setModal('none')}
        />
      )}

      {(modal === 'howto' || modal === 'credits') && (
        <InfoModal mode={modal} onClose={() => setModal('none')} />
      )}

      {modal === 'dev' && <DeveloperConsoleModal onClose={() => setModal('none')} />}

      {phase === 'menu' && modal === 'none' && <OfflineIndicator />}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <GameShell />
    </ErrorBoundary>
  );
}
