import type {Conversation} from './campusPeople.ts';
import type { FloorIndex, LiftState } from './buildingLayout.ts';
export type GraphicsPreset = 'low' | 'medium' | 'high' | 'ultra';
export type CameraPerspective = 'first' | 'third';
export type GamePhase = 'menu' | 'lobby' | 'playing' | 'spectating' | 'paused' | 'victory' | 'defeat';
export type DifficultyLevel = 'normal' | 'hard' | 'nightmare';
export type HairStyle = 'short' | 'parted' | 'bob' | 'tied' | 'buzz' | 'curly';
export type OutfitType = 'uniform' | 'hoodie' | 'labcoat' | 'jacket';
export type BackpackStyle = 'canvas' | 'tactical' | 'satchel' | 'none';
export type AccessoryType = 'glasses' | 'id_lanyard' | 'headphones' | 'cap' | 'none';

export interface CharacterAppearance {
  skinTone: string;
  hairStyle: HairStyle;
  hairColor: string;
  outfitType: OutfitType;
  outfitColor: string;
  backpackStyle: BackpackStyle;
  accessory: AccessoryType;
}

export type SoloMode = 'survival' | 'practice' | 'explore';
export interface GameSettings {
  stickSize: number;
  buttonSize: number;
  graphics: GraphicsPreset;
  mouseSensitivity: number;
  touchSensitivity: number;
  fov: number;
  cameraBob: boolean;
  retroScreen: boolean;
  reducedMotion: boolean;
  reducedFlashing: boolean;
  reducedJumpscare: boolean;
  masterVolume: number;
  ambientVolume: number;
  voiceVolume: number;
  vibration: boolean;
  pushToTalk: boolean;
  adaptiveQuality: boolean;
}

export const DEFAULT_SETTINGS: GameSettings = {
  graphics: 'high',
  stickSize: 100,
  buttonSize: 100,
  mouseSensitivity: 1.0,
  touchSensitivity: 1.0,
  fov: 72,
  cameraBob: true,
  retroScreen: false,
  reducedMotion: false,
  reducedFlashing: false,
  reducedJumpscare: false,
  masterVolume: 0.8,
  ambientVolume: 0.65,
  voiceVolume: 0.9,
  vibration: true,
  pushToTalk: false,
  adaptiveQuality: true,
};

export interface InventoryItem {
  id: string;
  type:
    | 'rfid'
    | 'keycard_eng'
    | 'keycard_lab'
    | 'keycard_admin'
    | 'fuse'
    | 'battery'
    | 'medkit'
    | 'security_key'
    | 'exit_key'
    | 'note'
    | 'drone'
    | 'scanner';
  name: string;
  description: string;
  count: number;
  noteText?: string;
}

export interface ObjectiveState {
  id: string;
  label: string;
  completed: boolean;
  progress?: number;
  target?: number;
}

export interface PlayerHudState {
  floor?:FloorIndex;
  surveillance?:{mode:'cctv'|'drone';cameraIndex:number;droneBattery:number;droneDistance:number;droneAltitude:number;droneSpeed:number;droneStatus:string;droneLightOn:boolean};
  droneBattery?:number;
  scanSeconds?:number;
  lift?:{floor:FloorIndex;target:FloorIndex;phase:LiftState['phase'];aboard:boolean};
  health: number;
  stamina: number;
  sanity: number;
  battery: number;
  flashlightOn: boolean;
  crouching: boolean;
  sprinting: boolean;
  hiding: boolean;
  injured: boolean;
  incapacitated: boolean;
  currentZone: string;
  interactionPrompt: string | null;
  inventory: InventoryItem[];
  objectives: ObjectiveState[];
  powerRestored: boolean;
  circuitSolved: boolean;
  securityUnlocked: boolean;
  exitUnlocked: boolean;
  monsterDistance: number;
  monsterState: MonsterAIState;
  fps: number;
  rendererType: string;
  perspective: CameraPerspective;
  elapsedSec: number;
  activeNote: { title: string; body: string } | Conversation | null;
  circuitPuzzleOpen: boolean;
}

export type MonsterAIState =
  | 'idle'
  | 'patrol'
  | 'investigate'
  | 'search'
  | 'strike'
  | 'retreat'
  | 'chase'
  | 'lost'
  | 'check_hiding';

export interface NetPlayerState {
  id: string;
  name: string;
  toolIds?:string[];
  ready: boolean;
  isHost: boolean;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  crouching: boolean;
  sprinting: boolean;
  moving: boolean;
  hiding: boolean;
  flashlightOn: boolean;
  health: number;
  incapacitated: boolean;
  eliminated: boolean;
  escaped: boolean;
  speaking: boolean;
  appearance: CharacterAppearance;
  pingMs: number;
  connected: boolean;
}

export interface NetDoorState {
  id: string;
  open: boolean;
  locked: boolean;
}

export interface NetMonsterState {
  x: number;
  y: number;
  z: number;
  yaw: number;
  state: MonsterAIState;
  targetPlayerId: string | null;
}

export interface RoomSnapshot {
  roomCode: string;
  hostId: string;
  status: 'waiting' | 'countdown' | 'in_progress' | 'victory' | 'defeat';
  countdownSec: number;
  difficulty: DifficultyLevel;
  isPrivate: boolean;
  players: NetPlayerState[];
  doors: NetDoorState[];
  collectedItemIds: string[];
  switchesOn: string[];
  powerRestored: boolean;
  circuitSolved: boolean;
  securityUnlocked: boolean;
  exitUnlocked: boolean;
  lift:LiftState;
  monster: NetMonsterState;
  hunters?: NetMonsterState[];
  objectives: ObjectiveState[];
  startedAtMs: number;
  elapsedSec: number;
}

export interface WorldItemDef {
  id: string;
  type: InventoryItem['type'];
  name: string;
  description: string;
  x: number;
  y: number;
  z: number;
  zone: string;
  noteText?: string;
}

export interface DoorDef {
  id: string;
  label: string;
  x: number;
  y: number;
  z: number;
  width: number;
  height: number;
  rotationY: number;
  locked: boolean;
  requiresItem?: InventoryItem['type'];
  requiresPower?: boolean;
  isExit?: boolean;
}

export interface HidingSpotDef {
  id: string;
  kind: 'locker' | 'desk';
  label: string;
  x: number;
  y: number;
  z: number;
  rotationY: number;
  zone: string;
}

export interface RoomZoneDef {
  id: string;
  name: string;
  x: number;
  z: number;
  w: number;
  d: number;
  floorY: number;
  ceilingY: number;
  wallColor: string;
  floorType: 'tile' | 'concrete' | 'wood' | 'asphalt' | 'metal';
  lightColor: string;
  lightIntensity: number;
  flicker?: boolean;
  outdoor?: boolean;
}

export interface ServerIceConfig {
  iceServers: RTCIceServer[];
  hasTurn: boolean;
}

export interface VoicePeerState {
  peerId: string;
  speaking: boolean;
  muted: boolean;
  distance: number;
  volume: number;
  connectionState: string;
}

export interface DeveloperStatsSnapshot {
  status: string;
  uptimeSec: number;
  maintenanceMode: boolean;
  activeRoomsCount: number;
  connectedPlayersCount: number;
  defaultDifficulty: DifficultyLevel;
  hasTurnServer: boolean;
  rooms: Array<{
    roomCode: string;
    status: string;
    playerCount: number;
    difficulty: DifficultyLevel;
    elapsedSec: number;
    isPrivate: boolean;
  }>;
  recentLogs: Array<{
    time: string;
    level: 'info' | 'warn' | 'error';
    message: string;
  }>;
  memoryMb: number;
}
