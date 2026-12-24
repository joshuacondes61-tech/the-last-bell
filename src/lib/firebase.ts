import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged,
  type User,
} from 'firebase/auth';
import {
  initializeFirestore,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  setDoc,
  updateDoc,
  collection,
  query,
  where,
  orderBy,
  limit,
  serverTimestamp,
  type DocumentData,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type { CharacterAppearance } from '../game/types';

export const DEVELOPER_EMAIL = 'joshuacondes61@gmail.com';

export const app = initializeApp(firebaseConfig);
export const db = initializeFirestore(
  app,
  {
    experimentalForceLongPolling: true,
  },
  firebaseConfig.firestoreDatabaseId,
);
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

let connectionCheckPromise: Promise<boolean> | null = null;
async function probeFirestoreReachable(timeoutMs = 4000): Promise<boolean> {
  if (typeof fetch !== 'function') return true;
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const database = `projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}`;
    const url =
      `https://firestore.googleapis.com/google.firestore.v1.Firestore/Listen/channel` +
      `?VER=8&database=${encodeURIComponent(database)}&RID=1&CVER=22&X-HTTP-Session-Id=gsessionid&zx=${Date.now().toString(36)}&t=1`;
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'count=0',
      cache: 'no-store',
      signal: controller.signal,
    });
    return response.ok;
  } catch {
    return false;
  } finally {
    globalThis.clearTimeout(timer);
  }
}

export function testConnection(): Promise<boolean> {
  if (connectionCheckPromise) return connectionCheckPromise;
  connectionCheckPromise = (async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return false;
    }
    const reachable = await probeFirestoreReachable();
    if (!reachable) {
      return false;
    }
    try {
      await getDocFromServer(doc(db, 'test', 'connection'));
      return true;
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      if (msg.includes('permission-denied') || msg.includes('Missing or insufficient permissions')) {
        return true; // rules are active & backend is reachable
      }
      if (msg.includes('the client is offline')) {
        return false;
      }
      return true;
    }
  })();
  return connectionCheckPromise;
}

export interface StoredPlayerProfile {
  uid: string;
  displayName: string;
  section: string;
  isPublic: boolean;
  selfieConsentGranted: boolean;
  shareFaceWithTeam: boolean;
  appearance: CharacterAppearance;
  xp: number;
  escapes: number;
  matchesPlayed: number;
  fastestEscapeSec: number;
  achievements: string[];
}

export interface MatchHistoryItem {
  id: string;
  ownerUid: string;
  roomCode: string;
  mode: 'escape' | 'solo';
  outcome: 'escaped' | 'eliminated' | 'abandoned';
  durationSec: number;
  objectivesCompleted: number;
  totalObjectives: number;
  playersCount: number;
  xpEarned: number;
  createdAt?: string;
}

export interface LeaderboardRow {
  uid: string;
  displayName: string;
  section: string;
  xp: number;
  escapes: number;
  fastestEscapeSec: number;
}

export const DEFAULT_APPEARANCE: CharacterAppearance = {
  skinTone: '#d6a485',
  hairStyle: 'short',
  hairColor: '#1f1b18',
  outfitType: 'uniform',
  outfitColor: '#e5e7eb',
  backpackStyle: 'canvas',
  accessory: 'id_lanyard',
};

function sanitizeDisplayName(raw: string): string {
  const clean = raw.replace(/\s+/g, ' ').trim();
  return (clean || 'Survivor').slice(0, 40);
}

function sanitizeHex(hex: string, fallback: string): string {
  return /^#[0-9a-fA-F]{6}$/.test(hex) ? hex : fallback;
}

export async function signInWithGooglePopup(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signOutAccount(): Promise<void> {
  await signOut(auth);
}

export { onAuthStateChanged, type User };

export async function loadOrCreatePlayerProfile(user: User): Promise<StoredPlayerProfile> {
  const uid = user.uid;
  const fallbackName = sanitizeDisplayName(user.displayName || user.email?.split('@')[0] || 'Survivor');
  let privateData: DocumentData | null = null;
  let publicData: DocumentData | null = null;

  try {
    const privSnap = await getDoc(doc(db, 'users', uid));
    if (privSnap.exists()) privateData = privSnap.data();
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `users/${uid}`);
  }

  try {
    const pubSnap = await getDoc(doc(db, 'publicProfiles', uid));
    if (pubSnap.exists()) publicData = pubSnap.data();
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `publicProfiles/${uid}`);
  }

  if (!privateData) {
    try {
      await setDoc(doc(db, 'users', uid), {
        uid,
        email: (user.email || '').slice(0, 160),
        displayName: fallbackName,
        section: 'BSEE 1B',
        profileVisibility: 'class',
        selfieConsentGranted: false,
        shareFaceWithTeam: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `users/${uid}`);
    }
  }

  if (!publicData) {
    try {
      await setDoc(doc(db, 'publicProfiles', uid), {
        uid,
        displayName: fallbackName,
        section: 'BSEE 1B',
        isPublic: true,
        ...DEFAULT_APPEARANCE,
        xp: 0,
        escapes: 0,
        matchesPlayed: 0,
        fastestEscapeSec: 0,
        achievements: [],
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `publicProfiles/${uid}`);
    }
  }

  return {
    uid,
    displayName: sanitizeDisplayName(publicData?.displayName || privateData?.displayName || fallbackName),
    section: String(publicData?.section || privateData?.section || 'BSEE 1B').slice(0, 32),
    isPublic: publicData?.isPublic ?? true,
    selfieConsentGranted: Boolean(privateData?.selfieConsentGranted),
    shareFaceWithTeam: Boolean(privateData?.shareFaceWithTeam),
    appearance: {
      skinTone: sanitizeHex(publicData?.skinTone || '', DEFAULT_APPEARANCE.skinTone),
      hairStyle: publicData?.hairStyle || DEFAULT_APPEARANCE.hairStyle,
      hairColor: sanitizeHex(publicData?.hairColor || '', DEFAULT_APPEARANCE.hairColor),
      outfitType: publicData?.outfitType || DEFAULT_APPEARANCE.outfitType,
      outfitColor: sanitizeHex(publicData?.outfitColor || '', DEFAULT_APPEARANCE.outfitColor),
      backpackStyle: publicData?.backpackStyle || DEFAULT_APPEARANCE.backpackStyle,
      accessory: publicData?.accessory || DEFAULT_APPEARANCE.accessory,
    },
    xp: Number(publicData?.xp || 0),
    escapes: Number(publicData?.escapes || 0),
    matchesPlayed: Number(publicData?.matchesPlayed || 0),
    fastestEscapeSec: Number(publicData?.fastestEscapeSec || 0),
    achievements: Array.isArray(publicData?.achievements) ? publicData.achievements.slice(0, 16) : [],
  };
}

export async function savePlayerProfile(profile: StoredPlayerProfile): Promise<void> {
  const user = auth.currentUser;
  if (!user || user.uid !== profile.uid) return;
  const displayName = sanitizeDisplayName(profile.displayName);
  const section = profile.section.trim().slice(0, 32) || 'BSEE 1B';
  try {
    await updateDoc(doc(db, 'users', profile.uid), {
      displayName,
      section,
      profileVisibility: profile.isPublic ? 'class' : 'private',
      selfieConsentGranted: Boolean(profile.selfieConsentGranted),
      shareFaceWithTeam: Boolean(profile.shareFaceWithTeam),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${profile.uid}`);
  }

  try {
    await updateDoc(doc(db, 'publicProfiles', profile.uid), {
      displayName,
      section,
      isPublic: Boolean(profile.isPublic),
      skinTone: sanitizeHex(profile.appearance.skinTone, DEFAULT_APPEARANCE.skinTone),
      hairStyle: profile.appearance.hairStyle,
      hairColor: sanitizeHex(profile.appearance.hairColor, DEFAULT_APPEARANCE.hairColor),
      outfitType: profile.appearance.outfitType,
      outfitColor: sanitizeHex(profile.appearance.outfitColor, DEFAULT_APPEARANCE.outfitColor),
      backpackStyle: profile.appearance.backpackStyle,
      accessory: profile.appearance.accessory,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `publicProfiles/${profile.uid}`);
  }
}

export async function recordMatchResult(params: {
  profile: StoredPlayerProfile;
  roomCode: string;
  mode: 'escape' | 'solo';
  outcome: 'escaped' | 'eliminated' | 'abandoned';
  durationSec: number;
  objectivesCompleted: number;
  totalObjectives: number;
  playersCount: number;
}): Promise<StoredPlayerProfile> {
  const user = auth.currentUser;
  const xpEarned =
    params.outcome === 'escaped'
      ? Math.min(5000, 350 + params.objectivesCompleted * 50)
      : Math.min(5000, params.objectivesCompleted * 40 + 25);

  const nextAchievements = new Set<string>(params.profile.achievements);
  if (params.outcome === 'escaped') nextAchievements.add('First Escape');
  if (params.outcome === 'escaped' && params.durationSec < 300) nextAchievements.add('Beat the Bell');
  if (params.objectivesCompleted >= params.totalObjectives) nextAchievements.add('Chief Engineer');
  if (params.playersCount >= 2 && params.outcome === 'escaped') nextAchievements.add('BSEE 1B Survivor');

  const updated: StoredPlayerProfile = {
    ...params.profile,
    xp: Math.min(10000000, params.profile.xp + xpEarned),
    escapes: params.profile.escapes + (params.outcome === 'escaped' ? 1 : 0),
    matchesPlayed: params.profile.matchesPlayed + 1,
    fastestEscapeSec:
      params.outcome === 'escaped'
        ? params.profile.fastestEscapeSec === 0
          ? Math.round(params.durationSec)
          : Math.min(params.profile.fastestEscapeSec, Math.round(params.durationSec))
        : params.profile.fastestEscapeSec,
    achievements: Array.from(nextAchievements).slice(0, 16),
  };

  if (!user || user.uid !== params.profile.uid || !user.emailVerified) {
    return updated;
  }

  const safeCode = params.roomCode.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 12) || 'SOLO';
  const matchId = `m_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  try {
    await setDoc(doc(db, 'matches', matchId), {
      ownerUid: user.uid,
      roomCode: safeCode,
      mode: params.mode,
      outcome: params.outcome,
      durationSec: Math.max(0, Math.min(14400, Math.round(params.durationSec))),
      objectivesCompleted: Math.max(0, Math.min(20, params.objectivesCompleted)),
      totalObjectives: Math.max(1, Math.min(20, params.totalObjectives)),
      playersCount: Math.max(1, Math.min(8, params.playersCount)),
      xpEarned,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `matches/${matchId}`);
  }

  try {
    await updateDoc(doc(db, 'publicProfiles', user.uid), {
      xp: updated.xp,
      escapes: updated.escapes,
      matchesPlayed: updated.matchesPlayed,
      fastestEscapeSec: updated.fastestEscapeSec,
      achievements: updated.achievements,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `publicProfiles/${user.uid}`);
  }

  if (updated.isPublic) {
    try {
      await setDoc(doc(db, 'leaderboard', user.uid), {
        uid: user.uid,
        displayName: sanitizeDisplayName(updated.displayName),
        section: updated.section.slice(0, 32) || 'BSEE 1B',
        xp: updated.xp,
        escapes: updated.escapes,
        fastestEscapeSec: updated.fastestEscapeSec,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `leaderboard/${user.uid}`);
    }
  }

  return updated;
}

export async function fetchMatchHistory(uid: string): Promise<MatchHistoryItem[]> {
  if (!auth.currentUser || auth.currentUser.uid !== uid) return [];
  try {
    const q = query(
      collection(db, 'matches'),
      where('ownerUid', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(12),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerUid: String(data.ownerUid || ''),
        roomCode: String(data.roomCode || 'SOLO'),
        mode: data.mode === 'escape' ? 'escape' : 'solo',
        outcome: data.outcome || 'abandoned',
        durationSec: Number(data.durationSec || 0),
        objectivesCompleted: Number(data.objectivesCompleted || 0),
        totalObjectives: Number(data.totalObjectives || 1),
        playersCount: Number(data.playersCount || 1),
        xpEarned: Number(data.xpEarned || 0),
        createdAt: data.createdAt?.toDate?.()?.toISOString?.(),
      };
    });
  } catch (err) {
    console.warn('Match history query failed (may need index):', err);
    return [];
  }
}

export async function fetchLeaderboard(): Promise<LeaderboardRow[]> {
  if (!auth.currentUser) return [];
  try {
    const q = query(
      collection(db, 'leaderboard'),
      where('xp', '>=', 0),
      orderBy('xp', 'desc'),
      limit(20),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        uid: String(data.uid || d.id),
        displayName: String(data.displayName || 'Survivor'),
        section: String(data.section || 'BSEE 1B'),
        xp: Number(data.xp || 0),
        escapes: Number(data.escapes || 0),
        fastestEscapeSec: Number(data.fastestEscapeSec || 0),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'leaderboard');
  }
}

export async function syncLobbyMetadata(params: {
  roomCode: string;
  hostName: string;
  status: 'waiting' | 'in_progress' | 'closed';
  playerCount: number;
  maxPlayers: number;
  isPrivate: boolean;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;
  const code = params.roomCode.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
  if (code.length < 4) return;
  const ref = doc(db, 'lobbies', code);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        roomCode: code,
        hostUid: user.uid,
        hostName: sanitizeDisplayName(params.hostName),
        mode: 'escape',
        status: params.status === 'closed' ? 'waiting' : params.status,
        playerCount: Math.max(1, Math.min(8, params.playerCount)),
        maxPlayers: Math.max(2, Math.min(8, params.maxPlayers)),
        isPrivate: params.isPrivate,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else if (snap.data().status !== 'closed' && snap.data().hostUid === user.uid) {
      await updateDoc(ref, {
        status: params.status,
        playerCount: Math.max(1, Math.min(8, params.playerCount)),
        hostName: sanitizeDisplayName(params.hostName),
        isPrivate: params.isPrivate,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    console.warn('Lobby metadata sync skipped:', err);
  }
}
