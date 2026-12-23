import { blocked, WardenNavigator } from './src/game/navigation.ts';
import { FLOORS, initialLift, advanceLift, requestLift, inLiftCab, inLiftThreshold, nearLiftCall, isFloorIndex, type LiftState } from './src/game/buildingLayout.ts';
import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import type {
  CharacterAppearance,
  DeveloperStatsSnapshot,
  DifficultyLevel,
  MonsterAIState,
  NetDoorState,
  NetMonsterState,
  NetPlayerState,
  ObjectiveState,
  RoomSnapshot,
} from './src/game/types.ts';
import { atEmergencyExit, canRestorePower, canUnlockExit, isNearGroundInteraction, isNearFloorInteraction } from './src/game/missionRules.ts';
import { CAMPUS_DOORS, PATROL_WAYPOINTS, STATION_POSITIONS, WORLD_ITEMS } from './src/game/campusLayout.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const HOST = '0.0.0.0';
const DEVELOPER_EMAIL = (process.env.DEVELOPER_EMAIL || 'joshuacondes61@gmail.com').toLowerCase();
const MAX_ROOM_PLAYERS = 8;

interface ServerLogEntry {
  time: string;
  level: 'info' | 'warn' | 'error';
  message: string;
}

interface InternalPlayer extends NetPlayerState {
  socket: WebSocket | null;
  lastHeartbeat: number;
  resumeToken: string;
  lastPingSent: number;
  noiseLevel: number;
  collectedCards: Set<string>;
  collectedFuses: number;
  hasExitKey: boolean;
}

interface InternalRoom {
  lift:LiftState;
  roomCode: string;
  hostId: string;
  status: 'waiting' | 'countdown' | 'in_progress' | 'victory' | 'defeat';
  countdownSec: number;
  difficulty: DifficultyLevel;
  isPrivate: boolean;
  players: Map<string, InternalPlayer>;
  doors: Map<string, NetDoorState>;
  collectedItemIds: Set<string>;
  switchesOn: Set<string>;
  powerRestored: boolean;
  circuitSolved: boolean;
  securityUnlocked: boolean;
  exitUnlocked: boolean;
  monster: NetMonsterState;
  monsterWaypointIdx: number;
  monsterStateTimer: number;
  monsterAttackCooldown: number;
  lastInvestigatePos: { x: number; z: number } | null;
  startedAtMs: number;
  elapsedSec: number;
  createdAtMs: number;
  lastActiveMs: number;
  tickCounter: number;
}

const rooms = new Map<string, InternalRoom>();
const socketMeta = new WeakMap<WebSocket, { roomCode: string; playerId: string }>();
const recentLogs: ServerLogEntry[] = [];
const serverStartedAt = Date.now();
let maintenanceMode = false;
let defaultDifficulty: DifficultyLevel = 'normal';

function logEvent(level: 'info' | 'warn' | 'error', message: string): void {
  const entry: ServerLogEntry = {
    time: new Date().toISOString(),
    level,
    message: message.slice(0, 240),
  };
  recentLogs.unshift(entry);
  if (recentLogs.length > 60) recentLogs.length = 60;
  if (level === 'error') console.error(`[SERVER] ${entry.message}`);
}

function defaultAppearance(): CharacterAppearance {
  return {
    skinTone: '#d6a485',
    hairStyle: 'short',
    hairColor: '#1f1b18',
    outfitType: 'uniform',
    outfitColor: '#e5e7eb',
    backpackStyle: 'canvas',
    accessory: 'id_lanyard',
  };
}

function sanitizeAppearance(raw: unknown): CharacterAppearance {
  const base = defaultAppearance();
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Record<string, unknown>;
  const hexOk = (v: unknown, fb: string) =>
    typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) ? v : fb;
  const hairStyles = ['short', 'parted', 'bob', 'tied', 'buzz', 'curly'];
  const outfits = ['uniform', 'hoodie', 'labcoat', 'jacket'];
  const packs = ['canvas', 'tactical', 'satchel', 'none'];
  const accs = ['glasses', 'id_lanyard', 'headphones', 'cap', 'none'];
  return {
    skinTone: hexOk(obj.skinTone, base.skinTone),
    hairStyle: (hairStyles.includes(String(obj.hairStyle)) ? obj.hairStyle : base.hairStyle) as CharacterAppearance['hairStyle'],
    hairColor: hexOk(obj.hairColor, base.hairColor),
    outfitType: (outfits.includes(String(obj.outfitType)) ? obj.outfitType : base.outfitType) as CharacterAppearance['outfitType'],
    outfitColor: hexOk(obj.outfitColor, base.outfitColor),
    backpackStyle: (packs.includes(String(obj.backpackStyle)) ? obj.backpackStyle : base.backpackStyle) as CharacterAppearance['backpackStyle'],
    accessory: (accs.includes(String(obj.accessory)) ? obj.accessory : base.accessory) as CharacterAppearance['accessory'],
  };
}

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 20; attempt++) {
    let code = '';
    const bytes = crypto.randomBytes(6);
    for (let i = 0; i < 6; i++) {
      code += chars[bytes[i] % chars.length];
    }
    if (!rooms.has(code)) return code;
  }
  return `BL${Date.now().toString(36).slice(-4).toUpperCase()}`;
}

function buildInitialDoors(): Map<string, NetDoorState> {
  const map = new Map<string, NetDoorState>();
  for (const d of CAMPUS_DOORS) {
    map.set(d.id, { id: d.id, open: false, locked: d.locked });
  }
  return map;
}

function computeObjectives(room: InternalRoom): ObjectiveState[] {
  const cardsCollected = ['item_card_eng', 'item_card_lab', 'item_card_admin'].filter((id) =>
    room.collectedItemIds.has(id),
  ).length;
  const fusesCollected = ['item_fuse_1', 'item_fuse_2'].filter((id) =>
    room.collectedItemIds.has(id),
  ).length;
  const breakersDone = room.switchesOn.size;
  const hasExitKey = room.collectedItemIds.has('item_exit_key');
  return [
    {
      id: 'obj_cards',
      label: 'Find 3 campus access cards',
      completed: cardsCollected >= 3,
      progress: cardsCollected,
      target: 3,
    },
    {
      id: 'obj_fuses',
      label: 'Collect 2 high-voltage fuses',
      completed: fusesCollected >= 2,
      progress: fusesCollected,
      target: 2,
    },
    {
      id: 'obj_circuit',
      label: 'Balance EE Lab circuit panel',
      completed: room.circuitSolved,
    },
    {
      id: 'obj_power',
      label: 'Restore generator & 2 wing breakers',
      completed: room.powerRestored && breakersDone >= 2,
      progress: (room.powerRestored ? 1 : 0) + breakersDone,
      target: 3,
    },
    {
      id: 'obj_key',
      label: 'Retrieve emergency exit key from Security',
      completed: hasExitKey,
    },
    {
      id: 'obj_escape',
      label: 'Unlock North Emergency Exit & escape',
      completed: room.status === 'victory',
    },
  ];
}

function serializeRoom(room: InternalRoom): RoomSnapshot {
  const players: NetPlayerState[] = Array.from(room.players.values()).map((p) => ({
    id: p.id,
    name: p.name,
    toolIds:p.toolIds??[],
    ready: p.ready,
    isHost: p.isHost,
    x: Number(p.x.toFixed(3)),
    y: Number(p.y.toFixed(3)),
    z: Number(p.z.toFixed(3)),
    yaw: Number(p.yaw.toFixed(3)),
    pitch: Number(p.pitch.toFixed(3)),
    crouching: p.crouching,
    sprinting: p.sprinting,
    moving: p.moving,
    hiding: p.hiding,
    flashlightOn: p.flashlightOn,
    health: Math.round(p.health),
    incapacitated: p.incapacitated,
    eliminated: p.eliminated,
    escaped: p.escaped,
    speaking: p.speaking,
    appearance: p.appearance,
    pingMs: p.pingMs,
    connected: p.connected,
  }));
  return {
    roomCode: room.roomCode,
    hostId: room.hostId,
    status: room.status,
    countdownSec: room.countdownSec,
    difficulty: room.difficulty,
    isPrivate: room.isPrivate,
    players,
    doors: Array.from(room.doors.values()),
    collectedItemIds: Array.from(room.collectedItemIds),
    switchesOn: Array.from(room.switchesOn),
    powerRestored: room.powerRestored,
    circuitSolved: room.circuitSolved,
    securityUnlocked: room.securityUnlocked,
    exitUnlocked: room.exitUnlocked,
    lift:room.lift,
    monster: {
      x: Number(room.monster.x.toFixed(3)),
      y: Number(room.monster.y.toFixed(3)),
      z: Number(room.monster.z.toFixed(3)),
      yaw: Number(room.monster.yaw.toFixed(3)),
      state: room.monster.state,
      targetPlayerId: room.monster.targetPlayerId,
    },
    objectives: computeObjectives(room),
    startedAtMs: room.startedAtMs,
    elapsedSec: Math.round(room.elapsedSec),
  };
}

function broadcast(room: InternalRoom, payload: Record<string, unknown>, excludeId?: string): void {
  const data = JSON.stringify(payload);
  for (const player of room.players.values()) {
    if (excludeId && player.id === excludeId) continue;
    if (player.socket && player.socket.readyState === WebSocket.OPEN) {
      player.socket.send(data);
    }
  }
}

function sendTo(ws: WebSocket | null, payload: Record<string, unknown>): void {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function resetRoomForMatch(room: InternalRoom): void {
  room.lift=initialLift();
  room.doors = buildInitialDoors();
  room.collectedItemIds.clear();
  room.switchesOn.clear();
  room.powerRestored = false;
  room.circuitSolved = false;
  room.securityUnlocked = false;
  room.exitUnlocked = false;
  room.monster = {
    x: STATION_POSITIONS.wardenSpawn.x,
    y: STATION_POSITIONS.wardenSpawn.y,
    z: STATION_POSITIONS.wardenSpawn.z,
    yaw: 0,
    state: 'patrol',
    targetPlayerId: null,
  };
  room.monsterWaypointIdx = 6;
  room.monsterStateTimer = 0;
  room.monsterAttackCooldown = 0;
  room.lastInvestigatePos = null;
  room.startedAtMs = Date.now();
  room.elapsedSec = 0;

  let slot = 0;
  for (const p of room.players.values()) {
    const offsetX = ((slot % 4) - 1.5) * 1.1;
    const offsetZ = Math.floor(slot / 4) * 1.1;
    p.x = STATION_POSITIONS.playerSpawn.x + offsetX;
    p.y = 0;
    p.z = STATION_POSITIONS.playerSpawn.z + offsetZ;
    p.yaw = 0;
    p.pitch = 0;
    p.crouching = false;
    p.sprinting = false;
    p.moving = false;
    p.hiding = false;
    p.flashlightOn = true;
    p.health = 100;
    p.incapacitated = false;
    p.eliminated = false;
    p.escaped = false;
    p.noiseLevel = 0;
    p.toolIds=[];
    p.collectedCards.clear();
    p.collectedFuses = 0;
    p.hasExitKey = false;
    slot++;
  }
}

const navigators = new WeakMap<InternalRoom,WardenNavigator>();
function stepMonsterAI(room: InternalRoom, dt: number): void {
  const speedMul =
    room.difficulty === 'nightmare' ? 1.38 : room.difficulty === 'hard' ? 1.18 : 1.0;
  const activePlayers = Array.from(room.players.values()).filter(
    (p) => p.connected && !p.eliminated && !p.escaped,
  );
  if (activePlayers.length === 0) {
    if (Array.from(room.players.values()).some((p) => p.escaped)) {
      room.status = 'victory';
      broadcast(room, { type: 'room:state', state: serializeRoom(room) });
    }
    return;
  }
  room.monsterAttackCooldown = Math.max(0, room.monsterAttackCooldown - dt);

  // Detect nearest visible/noisy player
  let bestChase: InternalPlayer | null = null;
  let bestChaseDist = Infinity;
  let bestNoise: InternalPlayer | null = null;
  let bestNoiseDist = Infinity;

  for (const p of activePlayers) {
    if (p.incapacitated || Math.abs(p.y - room.monster.y) >= 2.2) continue;
    const dx = p.x - room.monster.x;
    const dz = p.z - room.monster.z;
    const dist = Math.hypot(dx, dz);
    const sightRange = (p.flashlightOn ? 16 : 9) * speedMul;
    const heardRange = p.sprinting ? 20 : p.moving ? (p.crouching ? 3.5 : 10) : 0;

    if (!p.hiding && dist < sightRange && dist < bestChaseDist && !blocked(room.monster,p,room.doors)) {
      bestChase = p;
      bestChaseDist = dist;
    } else if (!p.hiding && dist < heardRange && dist < bestNoiseDist) {
      bestNoise = p;
      bestNoiseDist = dist;
    }
  }

  let targetX = room.monster.x;
  let targetZ = room.monster.z;
  let moveSpeed = 2.4 * speedMul;
  let nextState: MonsterAIState = room.monster.state;

  if (bestChase) {
    nextState = 'chase';
    room.monster.targetPlayerId = bestChase.id;
    targetX = bestChase.x;
    targetZ = bestChase.z;
    room.lastInvestigatePos = { x: bestChase.x, z: bestChase.z };
    moveSpeed = 4.6 * speedMul;
    room.monsterStateTimer = 4.0;

    // Catch check
    if (room.monsterAttackCooldown <= 0 && bestChaseDist < 1.35 && Math.abs(bestChase.y - room.monster.y) < 1.8) {
      room.monsterAttackCooldown = 2.6;
      bestChase.health = Math.max(0, bestChase.health - 34);
      if (bestChase.health <= 0) {
        bestChase.incapacitated = true;
        broadcast(room, { type: 'event', message: `${bestChase.name} was incapacitated by The Warden!` });
      } else {
        broadcast(room, { type: 'event', message: `The Warden struck ${bestChase.name}!` });
      }
      // Slight knockback cooldown via lost state timer
      const retreat={x:room.monster.x-(bestChase.x-room.monster.x)*1.6,z:room.monster.z-(bestChase.z-room.monster.z)*1.6};
      if(!blocked(room.monster,retreat,room.doors,.29))Object.assign(room.monster,retreat);
      room.monsterStateTimer = 2.2;
      nextState = 'search';
      sendTo(bestChase.socket, { type: 'player:damaged', health: bestChase.health, incapacitated: bestChase.incapacitated });
    }
  } else if (bestNoise) {
    nextState = 'investigate';
    room.monster.targetPlayerId = null;
    room.lastInvestigatePos = { x: bestNoise.x, z: bestNoise.z };
    targetX = bestNoise.x;
    targetZ = bestNoise.z;
    moveSpeed = 3.2 * speedMul;
    room.monsterStateTimer = 5.0;
  } else if (room.lastInvestigatePos && room.monsterStateTimer > 0) {
    room.monsterStateTimer -= dt;
    nextState = room.monsterStateTimer < 2.2 ? 'search' : 'investigate';
    targetX = room.lastInvestigatePos.x;
    targetZ = room.lastInvestigatePos.z;
    moveSpeed = 2.8 * speedMul;
    if (room.monsterStateTimer <= 0) {
      room.lastInvestigatePos = null;
      nextState = 'patrol';
    }
  } else {
    nextState = 'patrol';
    room.monster.targetPlayerId = null;
    const wp = PATROL_WAYPOINTS[room.monsterWaypointIdx % PATROL_WAYPOINTS.length];
    targetX = wp.x;
    targetZ = wp.z;
    if (Math.hypot(targetX - room.monster.x, targetZ - room.monster.z) < 1.2) {
      room.monsterWaypointIdx = (room.monsterWaypointIdx + 1) % PATROL_WAYPOINTS.length;
    }
  }

  const dx = targetX - room.monster.x;
  const dz = targetZ - room.monster.z;
  const dist = Math.hypot(dx, dz);
  if (dist > 0.15) {
    const step = Math.min(dist, moveSpeed * dt);
    let nav=navigators.get(room);
    if(!nav){nav=new WardenNavigator();navigators.set(room,nav);}
    const x=room.monster.x,z=room.monster.z;
    if(nav.move(room.monster,{x:targetX,z:targetZ},step,dt,room.doors)){
      room.monster.yaw=Math.atan2(room.monster.x-x,room.monster.z-z);
    }else if(nextState==='patrol'){
      room.monsterWaypointIdx=(room.monsterWaypointIdx+1)%PATROL_WAYPOINTS.length;
    }
  }
  room.monster.state = nextState;

  // Check if all players are down/eliminated/escaped
  const stillStanding = activePlayers.filter((p) => !p.incapacitated);
  const anyEscaped = Array.from(room.players.values()).some((p) => p.escaped);
  if (stillStanding.length === 0) {
    if (anyEscaped) {
      room.status = 'victory';
      broadcast(room, { type: 'room:state', state: serializeRoom(room) });
    } else {
      room.status = 'defeat';
      broadcast(room, { type: 'room:state', state: serializeRoom(room) });
    }
    logEvent('info', `Room ${room.roomCode} ended with status: ${room.status}`);
  }
}

// Server authoritative simulation loop (10Hz state broadcast, 20Hz lightweight ticks)
const TICK_MS = 100;
setInterval(() => {
  const now = Date.now();
  const dt = TICK_MS / 1000;
  for (const [code, room] of rooms.entries()) {
    // Cleanup idle empty rooms after 2 minutes
    const connectedCount = Array.from(room.players.values()).filter((p) => p.connected).length;
    if (connectedCount === 0 && now - room.lastActiveMs > 120_000) {
      rooms.delete(code);
      logEvent('info', `Cleaned up idle room ${code}`);
      continue;
    }

    if (room.status === 'countdown') {
      if (connectedCount < 2 || Array.from(room.players.values()).some((p) => p.connected && !p.ready)) {
        room.status = 'waiting';
        room.countdownSec = 0;
        broadcast(room, { type: 'room:state', state: serializeRoom(room) });
        continue;
      }
      room.tickCounter++;
      if (room.tickCounter % 10 === 0) {
        room.countdownSec = Math.max(0, room.countdownSec - 1);
        if (room.countdownSec <= 0) {
          room.status = 'in_progress';
          resetRoomForMatch(room);
          logEvent('info', `Room ${code} match started (${room.players.size} players)`);
        }
        broadcast(room, { type: 'room:state', state: serializeRoom(room) });
      }
      continue;
    }

    if (room.status === 'in_progress') {
      room.elapsedSec += dt;
      const before=room.lift;
      const connected=Array.from(room.players.values()).filter(p=>p.connected);
      const riders=connected.filter(p=>inLiftCab(p,before.y));
      room.lift=advanceLift(before,dt,connected.some(p=>inLiftThreshold(p,before.floor)));
      if(before.y!==room.lift.y)for(const rider of riders)rider.y=room.lift.y;
      stepMonsterAI(room, dt);
      room.tickCounter++;
      if (room.tickCounter % 2 === 0) {
        broadcast(room, {
          type: 'room:tick',
          lift:room.lift,
          elapsedSec: Math.round(room.elapsedSec),
          monster: room.monster,
          players: Array.from(room.players.values()).map((p) => ({
            id: p.id,
            x: Number(p.x.toFixed(3)),
            y: Number(p.y.toFixed(3)),
            z: Number(p.z.toFixed(3)),
            yaw: Number(p.yaw.toFixed(3)),
            pitch: Number(p.pitch.toFixed(3)),
            crouching: p.crouching,
            sprinting: p.sprinting,
            moving: p.moving,
            hiding: p.hiding,
            flashlightOn: p.flashlightOn,
            health: Math.round(p.health),
            incapacitated: p.incapacitated,
            eliminated: p.eliminated,
            escaped: p.escaped,
            speaking: p.speaking,
            pingMs: p.pingMs,
          })),
        });
      }
      // Periodic ping every 3s
      if (room.tickCounter % 30 === 0) {
        for (const p of room.players.values()) {
          if (p.socket && p.socket.readyState === WebSocket.OPEN) {
            p.lastPingSent = now;
            sendTo(p.socket, { type: 'ping', ts: now });
          }
        }
      }
    }
  }
}, TICK_MS);

async function verifyDeveloperToken(authHeader: string | undefined): Promise<{ ok: boolean; email?: string }> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return { ok: false };
  }
  const token = authHeader.slice(7).trim();
  if (!token) return { ok: false };
  try {
    // Verify Firebase ID token via Google's Identity Toolkit lookup endpoint
    const fbConfigPath = path.resolve(__dirname, 'firebase-applet-config.json');
    const fbConfig = JSON.parse(fs.readFileSync(fbConfigPath, 'utf-8')) as { apiKey?: string };
    if (!fbConfig.apiKey) return { ok: false };
    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(fbConfig.apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken: token }),
      },
    );
    if (!resp.ok) return { ok: false };
    const data = (await resp.json()) as {
      users?: Array<{ email?: string; emailVerified?: boolean }>;
    };
    const user = data.users?.[0];
    if (!user || !user.email || !user.emailVerified) return { ok: false };
    if (user.email.toLowerCase() !== DEVELOPER_EMAIL) return { ok: false };
    return { ok: true, email: user.email };
  } catch {
    return { ok: false };
  }
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '128kb' }));
  app.set('trust proxy', 1);

  // Health check for Cloud Run & monitoring
  app.get('/api/health', (_req, res) => {
    res.json({
      status: maintenanceMode ? 'maintenance' : 'ok',
      uptimeSec: Math.floor((Date.now() - serverStartedAt) / 1000),
      activeRooms: rooms.size,
      timestamp: new Date().toISOString(),
    });
  });

  // WebRTC ICE server config (configurable via server env vars)
  app.get('/api/ice-config', (_req, res) => {
    const iceServers: RTCIceServer[] = [
      { urls: process.env.WEBRTC_STUN_URL || 'stun:stun.l.google.com:19302' },
    ];
    const hasTurn = Boolean(
      process.env.WEBRTC_TURN_URL &&
        process.env.WEBRTC_TURN_USERNAME &&
        process.env.WEBRTC_TURN_CREDENTIAL,
    );
    if (hasTurn) {
      iceServers.push({
        urls: process.env.WEBRTC_TURN_URL as string,
        username: process.env.WEBRTC_TURN_USERNAME as string,
        credential: process.env.WEBRTC_TURN_CREDENTIAL as string,
      });
    }
    res.json({ iceServers, hasTurn });
  });

  // Public waiting rooms list (zero PII)
  app.get('/api/rooms', (_req, res) => {
    const list = Array.from(rooms.values())
      .filter((r) => !r.isPrivate && r.status === 'waiting')
      .map((r) => ({
        roomCode: r.roomCode,
        playerCount: Array.from(r.players.values()).filter((p) => p.connected).length,
        maxPlayers: MAX_ROOM_PLAYERS,
        difficulty: r.difficulty,
      }));
    res.json({ rooms: list, maintenanceMode });
  });

  // Protected developer console endpoints (strict Firebase verified owner check)
  app.get('/api/admin/stats', async (req, res) => {
    const check = await verifyDeveloperToken(req.headers.authorization);
    if (!check.ok) {
      res.status(403).json({ error: 'Developer access requires verified owner sign-in.' });
      return;
    }
    let connectedPlayersCount = 0;
    const roomList = Array.from(rooms.values()).map((r) => {
      const count = Array.from(r.players.values()).filter((p) => p.connected).length;
      connectedPlayersCount += count;
      return {
        roomCode: r.roomCode,
        status: r.status,
        playerCount: count,
        difficulty: r.difficulty,
        elapsedSec: Math.round(r.elapsedSec),
        isPrivate: r.isPrivate,
      };
    });
    const snapshot: DeveloperStatsSnapshot = {
      status: maintenanceMode ? 'maintenance' : 'healthy',
      uptimeSec: Math.floor((Date.now() - serverStartedAt) / 1000),
      maintenanceMode,
      activeRoomsCount: rooms.size,
      connectedPlayersCount,
      defaultDifficulty,
      hasTurnServer: Boolean(process.env.WEBRTC_TURN_URL),
      rooms: roomList,
      recentLogs: recentLogs.slice(0, 30),
      memoryMb: Math.round(process.memoryUsage().rss / (1024 * 1024)),
    };
    res.json(snapshot);
  });

  app.post('/api/admin/config', async (req, res) => {
    const check = await verifyDeveloperToken(req.headers.authorization);
    if (!check.ok) {
      res.status(403).json({ error: 'Developer access requires verified owner sign-in.' });
      return;
    }
    const body = req.body as { maintenanceMode?: unknown; defaultDifficulty?: unknown };
    if (typeof body.maintenanceMode === 'boolean') {
      maintenanceMode = body.maintenanceMode;
      logEvent('info', `Maintenance mode set to ${maintenanceMode} by ${check.email}`);
    }
    if (
      body.defaultDifficulty === 'normal' ||
      body.defaultDifficulty === 'hard' ||
      body.defaultDifficulty === 'nightmare'
    ) {
      defaultDifficulty = body.defaultDifficulty;
      logEvent('info', `Default difficulty set to ${defaultDifficulty} by ${check.email}`);
    }
    res.json({ ok: true, maintenanceMode, defaultDifficulty });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 32 * 1024 });

  wss.on('connection', (ws) => {
    ws.on('message', (rawBuf) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(rawBuf.toString('utf-8')) as Record<string, unknown>;
      } catch {
        return;
      }

      if (!msg || typeof msg !== 'object' || Array.isArray(msg)) return;
      const type = String(msg.type || '');
      if (type === 'pong') {
        const meta = socketMeta.get(ws);
        if (!meta) return;
        const room = rooms.get(meta.roomCode);
        const player = room?.players.get(meta.playerId);
        if (player && player.lastPingSent > 0) {
          player.pingMs = Math.max(1, Math.min(999, Date.now() - player.lastPingSent));
          player.lastHeartbeat = Date.now();
        }
        return;
      }

      if (type === 'room:create' || type === 'room:join') {
        if (socketMeta.has(ws)) {
          sendTo(ws, { type: 'error', message: 'You already joined a room on this connection.' });
          return;
        }
        if (maintenanceMode) {
          sendTo(ws, { type: 'error', message: 'Server is currently in maintenance mode.' });
          return;
        }
        const playerId = String(msg.playerId || crypto.randomUUID()).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
        const name = String(msg.name || 'Student').replace(/\s+/g, ' ').trim().slice(0, 28) || 'Student';
        const appearance = sanitizeAppearance(msg.appearance);

        let room: InternalRoom | undefined;
        if (type === 'room:create') {
          const roomCode = generateRoomCode();
          room = {
            roomCode,
            lift:initialLift(),
            hostId: playerId,
            status: 'waiting',
            countdownSec: 0,
            difficulty: defaultDifficulty,
            isPrivate: msg.isPrivate !== false,
            players: new Map(),
            doors: buildInitialDoors(),
            collectedItemIds: new Set(),
            switchesOn: new Set(),
            powerRestored: false,
            circuitSolved: false,
            securityUnlocked: false,
            exitUnlocked: false,
            monster: {
              x: STATION_POSITIONS.wardenSpawn.x,
              y: STATION_POSITIONS.wardenSpawn.y,
              z: STATION_POSITIONS.wardenSpawn.z,
              yaw: 0,
              state: 'patrol',
              targetPlayerId: null,
            },
            monsterWaypointIdx: 6,
            monsterStateTimer: 0,
            monsterAttackCooldown: 0,
            lastInvestigatePos: null,
            startedAtMs: 0,
            elapsedSec: 0,
            createdAtMs: Date.now(),
            lastActiveMs: Date.now(),
            tickCounter: 0,
          };
          rooms.set(roomCode, room);
          logEvent('info', `Room ${roomCode} created by ${name}`);
        } else {
          const requestedCode = String(msg.roomCode || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
          room = rooms.get(requestedCode);
          if (!room) {
            sendTo(ws, { type: 'error', message: `Room "${requestedCode}" not found.` });
            return;
          }
          const existingPlayer = room.players.get(playerId);
          if (!existingPlayer && room.players.size >= MAX_ROOM_PLAYERS) {
            sendTo(ws, { type: 'error', message: 'This room is full (max 8 players).' });
            return;
          }
          if (!existingPlayer && room.status !== 'waiting') {
            sendTo(ws, { type: 'error', message: 'This room is no longer accepting new players.' });
            return;
          }
        }

        const existing = room.players.get(playerId);
        if (existing) {
          if (msg.resumeToken !== existing.resumeToken) {
            sendTo(ws, { type: 'error', message: 'Unable to restore this player session.' });
            return;
          }
          existing.socket?.close(4001, 'Session restored elsewhere');
          existing.socket = ws;
          existing.connected = true;
          existing.name = name;
          existing.appearance = appearance;
          existing.lastHeartbeat = Date.now();
        } else {
          const isHost = room.hostId === playerId;
          room.players.set(playerId, {
            id: playerId,
            name,
            ready: isHost,
            isHost,
            x: STATION_POSITIONS.playerSpawn.x,
            y: 0,
            z: STATION_POSITIONS.playerSpawn.z,
            yaw: 0,
            pitch: 0,
            crouching: false,
            sprinting: false,
            moving: false,
            hiding: false,
            flashlightOn: true,
            health: 100,
            incapacitated: false,
            eliminated: false,
            escaped: false,
            speaking: false,
            appearance,
            pingMs: 0,
            connected: true,
            socket: ws,
            lastHeartbeat: Date.now(),
            resumeToken: crypto.randomBytes(24).toString('hex'),
            lastPingSent: 0,
            noiseLevel: 0,
            toolIds:[],
            collectedCards: new Set(),
            collectedFuses: 0,
            hasExitKey: false,
          });
        }

        room.lastActiveMs = Date.now();
        socketMeta.set(ws, { roomCode: room.roomCode, playerId });
        sendTo(ws, { type: 'room:joined', playerId, resumeToken: room.players.get(playerId)?.resumeToken, state: serializeRoom(room) });
        broadcast(room, { type: 'room:state', state: serializeRoom(room) }, playerId);
        return;
      }

      const meta = socketMeta.get(ws);
      if (!meta) return;
      const room = rooms.get(meta.roomCode);
      if (!room) return;
      const player = room.players.get(meta.playerId);
      if (!player || player.socket !== ws) return;
      room.lastActiveMs = Date.now();
      player.lastHeartbeat = Date.now();

      if (type === 'room:ready' && room.status === 'waiting') {
        player.ready = Boolean(msg.ready);
        broadcast(room, { type: 'room:state', state: serializeRoom(room) });
        return;
      }

      if (type === 'room:appearance') {
        player.appearance = sanitizeAppearance(msg.appearance);
        broadcast(room, { type: 'room:state', state: serializeRoom(room) });
        return;
      }

      if (type === 'room:config' && room.hostId === player.id && room.status === 'waiting') {
        if (msg.difficulty === 'normal' || msg.difficulty === 'hard' || msg.difficulty === 'nightmare') {
          room.difficulty = msg.difficulty;
        }
        if (typeof msg.isPrivate === 'boolean') {
          room.isPrivate = msg.isPrivate;
        }
        broadcast(room, { type: 'room:state', state: serializeRoom(room) });
        return;
      }

      if (type === 'room:start' && room.hostId === player.id && room.status === 'waiting') {
        const connected = Array.from(room.players.values()).filter((p) => p.connected);
        if (connected.length < 2) {
          sendTo(ws, { type: 'error', message: 'Cooperative rooms require at least 2 connected players. Use Play Solo for offline practice.' });
          return;
        }
        if (!connected.every((p) => p.ready)) {
          sendTo(ws, { type: 'error', message: 'Wait until every teammate is ready.' });
          return;
        }
        room.tickCounter = 0;
        room.status = 'countdown';
        room.countdownSec = 4;
        broadcast(room, { type: 'room:state', state: serializeRoom(room) });
        return;
      }

      if (type === 'room:kick' && room.hostId === player.id && room.status === 'waiting') {
        const targetId = String(msg.targetId || '');
        if (targetId && targetId !== player.id) {
          const target = room.players.get(targetId);
          if (target) {
            sendTo(target.socket, { type: 'room:kicked', message: 'Removed from room by host.' });
            target.socket?.close(4003, 'Removed by host');
            room.players.delete(targetId);
            broadcast(room, { type: 'room:state', state: serializeRoom(room) });
          }
        }
        return;
      }

      if (type === 'player:move' && room.status === 'in_progress' && !player.eliminated && !player.escaped && !player.incapacitated) {
        const x = Number(msg.x);
        const y = Number(msg.y);
        const z = Number(msg.z);
        if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) {
          // Basic server-side sanity clamp inside campus bounds
          if(room.lift.phase==='moving'&&inLiftCab(player,room.lift.y)){player.y=room.lift.y;}
          else {player.x = Math.max(-34, Math.min(34, x));
          player.y = Math.max(0, Math.min(FLOORS[3].y+2, y));
          player.z = Math.max(-25, Math.min(34, z));}
        }
        if (Number.isFinite(Number(msg.yaw))) player.yaw = Number(msg.yaw);
        if (Number.isFinite(Number(msg.pitch))) player.pitch = Math.max(-1.5, Math.min(1.5, Number(msg.pitch)));
        player.crouching = Boolean(msg.crouching);
        player.sprinting = Boolean(msg.sprinting);
        player.moving = Boolean(msg.moving);
        player.hiding = Boolean(msg.hiding);
        player.flashlightOn = Boolean(msg.flashlightOn);
        player.speaking = Boolean(msg.speaking);
        return;
      }

      if (type === 'player:action' && room.status === 'in_progress' && !player.incapacitated && !player.eliminated && !player.escaped) {
        const action = String(msg.action || '');
        if(action==='elevator_call'||action==='elevator_ride'){
          const floor=msg.floor;
          if(isFloorIndex(floor) && (action==='elevator_ride'?inLiftCab(player,room.lift.y):nearLiftCall(player,floor,3))){
            room.lift=requestLift(room.lift,floor);
            broadcast(room,{type:'room:state',state:serializeRoom(room)});
          }
        } else if (action === 'collect_item') {
          const itemId = String(msg.itemId || '');
          const def = WORLD_ITEMS.find((i) => i.id === itemId);
          if (def && isNearFloorInteraction(player, def, 3.4,0.9) && !room.collectedItemIds.has(itemId) && (itemId !== 'item_exit_key' || room.securityUnlocked)) {
            room.collectedItemIds.add(itemId);
            if(def.type==='drone'||def.type==='scanner')player.toolIds=[...(player.toolIds??[]),itemId];
            if (def.type === 'medkit') player.health = Math.min(100, player.health + 50);
            broadcast(room, { type: 'room:state', state: serializeRoom(room) });
            broadcast(room, { type: 'event', message: `${player.name} found ${def.name}.` });
          }
        } else if (action === 'toggle_door') {
          const doorId = String(msg.doorId || '');
          const door = room.doors.get(doorId);
          const def = CAMPUS_DOORS.find((d) => d.id === doorId);
          if (door && def && isNearFloorInteraction(player, def, 3.6)) {
            if (door.locked) {
              if (def.isExit && canUnlockExit(room.collectedItemIds, room.powerRestored, room.switchesOn)) {
                door.locked = false;
                door.open = true;
                room.exitUnlocked = true;
                broadcast(room, { type: 'event', message: 'North Emergency Exit unlocked!' });
              } else if (def.requiresPower && room.powerRestored && !def.isExit) {
                door.locked = false;
                door.open = true;
                if (doorId === 'door_security') room.securityUnlocked = true;
                broadcast(room, { type: 'event', message: `${def.label} unlocked!` });
              }
            } else if(!door.open||!Array.from(room.players.values()).some(p=>p.connected&&Math.abs(p.y-def.y)<1.6&&Math.hypot(p.x-def.x,p.z-def.z)<0.7)) {
              door.open = !door.open;
            }
            broadcast(room, { type: 'room:state', state: serializeRoom(room) });
          }
        } else if (action === 'solve_circuit' && isNearGroundInteraction(player, STATION_POSITIONS.circuitPanel, 3.4)) {
          room.circuitSolved = true;
          broadcast(room, { type: 'event', message: `${player.name} balanced the Electrical Lab circuit!` });
          broadcast(room, { type: 'room:state', state: serializeRoom(room) });
        } else if (action === 'restore_generator') {
          if (canRestorePower(room.collectedItemIds, room.circuitSolved) && isNearGroundInteraction(player, STATION_POSITIONS.generator, 3.8)) {
            room.powerRestored = true;
            const secDoor = room.doors.get('door_security');
            if (secDoor) secDoor.locked = false;
            room.securityUnlocked = true;
            broadcast(room, { type: 'event', message: 'Campus backup power restored! Security Office unlocked.' });
            broadcast(room, { type: 'room:state', state: serializeRoom(room) });
          }
        } else if (action === 'toggle_switch') {
          const switchId = String(msg.switchId || '');
          if ((switchId === 'breakerNorth' || switchId === 'breakerEast') && isNearGroundInteraction(player, STATION_POSITIONS[switchId], 3.2)) {
            room.switchesOn.add(switchId);
            broadcast(room, { type: 'event', message: `${player.name} engaged a wing breaker switch.` });
            broadcast(room, { type: 'room:state', state: serializeRoom(room) });
          }
        } else if (action === 'revive') {
          const targetId = String(msg.targetId || '');
          const target = room.players.get(targetId);
          if (target && target.connected && target.incapacitated && !target.eliminated && Math.hypot(player.x - target.x, player.y - target.y, player.z - target.z) < 3.5) {
            target.incapacitated = false;
            target.health = 50;
            broadcast(room, { type: 'event', message: `${player.name} revived ${target.name}!` });
            broadcast(room, { type: 'room:state', state: serializeRoom(room) });
          }
        } else if (action === 'escape') {
          if (room.exitUnlocked && atEmergencyExit(player)) {
            player.escaped = true;
            broadcast(room, { type: 'event', message: `${player.name} escaped the campus!` });
            const remaining = Array.from(room.players.values()).filter(
              (p) => p.connected && !p.escaped && !p.eliminated && !p.incapacitated,
            );
            if (remaining.length === 0) {
              room.status = 'victory';
            }
            broadcast(room, { type: 'room:state', state: serializeRoom(room) });
          }
        }
        sendTo(ws, { type: 'room:state', state: serializeRoom(room) });
        return;
      }

      // Real WebRTC proximity voice signaling relay (room-isolated)
      if (type === 'rtc:offer' || type === 'rtc:answer' || type === 'rtc:ice') {
        const targetId = String(msg.targetId || '');
        const target = room.players.get(targetId);
        if (target && target.socket && target.socket.readyState === WebSocket.OPEN) {
          sendTo(target.socket, {
            type,
            fromId: player.id,
            payload: msg.payload,
          });
        }
        return;
      }

      if (type === 'chat:speaking') {
        player.speaking = Boolean(msg.speaking);
      }
    });

    ws.on('close', () => {
      const meta = socketMeta.get(ws);
      if (!meta) return;
      const room = rooms.get(meta.roomCode);
      if (!room) return;
      const player = room.players.get(meta.playerId);
      if (player && player.socket === ws) {
        player.connected = false;
        player.socket = null;
        if (room.status === 'waiting' || room.status === 'countdown') {
          room.status = 'waiting';
          room.countdownSec = 0;
          room.players.delete(meta.playerId);
          if (room.hostId === meta.playerId) {
            const nextHost = Array.from(room.players.values())[0];
            if (nextHost) {
              room.hostId = nextHost.id;
              nextHost.isHost = true;
              nextHost.ready = true;
            }
          }
        }
        room.lastActiveMs = Date.now();
        broadcast(room, { type: 'room:state', state: serializeRoom(room) });
      }
    });
  });

  // Frontend Vite middleware in development, static dist serving in production
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    // Serve a no-WebSocket /@vite/client shim when HMR/WS are disabled so proxied
    // previews never emit "[vite] Error: WebSocket closed without opened." while
    // keeping CSS injection (updateStyle/removeStyle) and our /ws multiplayer socket intact.
    app.get('/@vite/client', (_req, res) => {
      res.type('application/javascript');
      res.send(`
const sheetsMap = new Map();
export class ErrorOverlay extends HTMLElement {}
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  }
  style.textContent = content;
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
export function injectQuery(url, queryToInject) {
  if (!url.startsWith('.') && !url.startsWith('/')) return url;
  const [pathname, hash] = url.split('#');
  const [base, search] = pathname.split('?');
  return \`\${base}?\${queryToInject}\${search ? '&' + search : ''}\${hash ? '#' + hash : ''}\`;
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
`);
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir, { maxAge: '1h' }));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, HOST, () => {
    logEvent('info', `THE LAST BELL server listening on http://${HOST}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
