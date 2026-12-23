import type { CharacterAppearance, DifficultyLevel, RoomSnapshot } from '../game/types';

export type ServerMessageHandler = (msg: Record<string, unknown>) => void;

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private listeners = new Set<ServerMessageHandler>();
  private reconnectTimer: number | null = null;
  private manualClose = false;
  public connected = false;
  public playerId: string;
  public roomCode: string | null = null;
  public lastPingMs = 0;

  constructor(initialPlayerId?: string) {
    const stored =
      initialPlayerId ||
      sessionStorage.getItem('tlb_player_id') ||
      `p_${Math.random().toString(36).slice(2, 10)}`;
    this.playerId = stored;
    sessionStorage.setItem('tlb_player_id', stored);
  }

  public onMessage(fn: ServerMessageHandler): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(msg: Record<string, unknown>): void {
    for (const fn of this.listeners) fn(msg);
  }

  public connect(): Promise<void> {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      return Promise.resolve();
    }
    this.manualClose = false;
    return new Promise((resolve, reject) => {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${protocol}//${window.location.host}/ws`;
      const socket = new WebSocket(url);
      this.ws = socket;

      const onOpen = () => {
        this.connected = true;
        this.emit({ type: 'ws:connected' });
        resolve();
      };

      socket.addEventListener('open', onOpen, { once: true });
      socket.addEventListener(
        'error',
        () => {
          this.connected = false;
          this.emit({ type: 'ws:error', message: 'Unable to reach multiplayer server.' });
          reject(new Error('WebSocket connection failed'));
        },
        { once: true },
      );

      socket.addEventListener('message', (evt) => {
        try {
          const msg = JSON.parse(String(evt.data)) as Record<string, unknown>;
          if (msg.type === 'ping') {
            this.send({ type: 'pong', ts: msg.ts });
            return;
          }
          if (msg.type === 'room:joined' || msg.type === 'room:state') {
            const state = msg.state as RoomSnapshot | undefined;
            if (state?.roomCode) {
              this.roomCode = state.roomCode;
              const me = state.players.find((p) => p.id === this.playerId);
              if (me) this.lastPingMs = me.pingMs;
            }
          }
          this.emit(msg);
        } catch {
          // ignore malformed packet
        }
      });

      socket.addEventListener('close', () => {
        this.connected = false;
        this.emit({ type: 'ws:closed' });
        if (!this.manualClose && this.roomCode) {
          this.reconnectTimer = window.setTimeout(() => {
            this.connect().catch(() => {});
          }, 2200);
        }
      });
    });
  }

  public send(payload: Record<string, unknown>): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  public async createRoom(name: string, appearance: CharacterAppearance, isPrivate = true): Promise<void> {
    await this.connect();
    this.send({ type: 'room:create', playerId: this.playerId, name, appearance, isPrivate });
  }

  public async joinRoom(roomCode: string, name: string, appearance: CharacterAppearance): Promise<void> {
    await this.connect();
    this.send({
      type: 'room:join',
      playerId: this.playerId,
      roomCode: roomCode.trim().toUpperCase(),
      name,
      appearance,
    });
  }

  public setReady(ready: boolean): void {
    this.send({ type: 'room:ready', ready });
  }

  public setDifficulty(difficulty: DifficultyLevel): void {
    this.send({ type: 'room:config', difficulty });
  }

  public setPrivate(isPrivate: boolean): void {
    this.send({ type: 'room:config', isPrivate });
  }

  public startMatch(): void {
    this.send({ type: 'room:start' });
  }

  public kickPlayer(targetId: string): void {
    this.send({ type: 'room:kick', targetId });
  }

  public sendAppearance(appearance: CharacterAppearance): void {
    this.send({ type: 'room:appearance', appearance });
  }

  public sendMove(payload: {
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
    speaking: boolean;
  }): void {
    this.send({ type: 'player:move', ...payload });
  }

  public sendAction(action: string, extra?: Record<string, unknown>): void {
    this.send({ type: 'player:action', action, ...(extra || {}) });
  }

  public sendSignal(type: 'rtc:offer' | 'rtc:answer' | 'rtc:ice', targetId: string, payload: unknown): void {
    this.send({ type, targetId, payload });
  }

  public disconnect(): void {
    this.manualClose = true;
    this.roomCode = null;
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.ws?.close();
    this.ws = null;
    this.connected = false;
  }
}
