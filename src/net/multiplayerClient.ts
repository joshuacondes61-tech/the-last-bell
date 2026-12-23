import type { CharacterAppearance, DifficultyLevel, RoomSnapshot } from '../game/types';

export type ServerMessageHandler = (msg: Record<string, unknown>) => void;

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private listeners = new Set<ServerMessageHandler>();
  private reconnectTimer: number | null = null;
  private manualClose = false;
  private connecting: Promise<void> | null = null;
  private resumeToken: string | null = null;
  private identity: { name: string; appearance: CharacterAppearance } | null = null;
  private rejoinAttempts = 0;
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
    if (this.connecting) return this.connecting;
    this.manualClose = false;
    const attempt = new Promise<void>((resolve, reject) => {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${protocol}//${window.location.host}/ws`;
      const socket = new WebSocket(url);
      this.ws = socket;

      const timeout = window.setTimeout(() => {
        if (socket.readyState !== WebSocket.OPEN) {
          socket.close();
          reject(new Error('Multiplayer connection timed out'));
        }
      }, 10000);
      const onOpen = () => {
        clearTimeout(timeout);
        if (this.ws !== socket) { socket.close(); reject(new Error('Connection cancelled')); return; }
        this.connected = true;
        this.emit({ type: 'ws:connected' });
        resolve();
      };

      socket.addEventListener('open', onOpen, { once: true });
      socket.addEventListener(
        'error',
        () => {
          clearTimeout(timeout);
          if (this.ws !== socket) return;
          this.connected = false;
          this.emit({ type: 'ws:error', message: 'Unable to reach multiplayer server.' });
          reject(new Error('WebSocket connection failed'));
        },
        { once: true },
      );

      socket.addEventListener('message', (evt) => {
        if (this.ws !== socket) return;
        try {
          const msg = JSON.parse(String(evt.data)) as Record<string, unknown>;
          if (msg.type === 'ping') {
            this.send({ type: 'pong', ts: msg.ts });
            return;
          }
          if (msg.type === 'room:kicked') {
            this.roomCode = null;
            this.resumeToken = null;
            this.manualClose = true;
          }
          if (msg.type === 'error' && this.rejoinAttempts > 0) {
            this.roomCode = null;
            this.resumeToken = null;
            this.manualClose = true;
            this.rejoinAttempts = 0;
            this.emit({ type: 'ws:resume_failed', message: msg.message });
          }
          if (msg.type === 'room:joined') {
            this.resumeToken = typeof msg.resumeToken === 'string' ? msg.resumeToken : null;
            this.rejoinAttempts = 0;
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

      socket.addEventListener('close', (event) => {
        clearTimeout(timeout);
        reject(new Error('Multiplayer connection closed'));
        if (this.ws !== socket) return;
        this.ws = null;
        this.connected = false;
        this.emit({ type: 'ws:closed' });
        if (event.code === 4003 || event.code === 4001) {
          this.roomCode = null;
          this.resumeToken = null;
          this.manualClose = true;
          this.emit({ type: 'ws:resume_failed', message: 'Room session ended.' });
          return;
        }
        if (!this.manualClose && this.roomCode) this.scheduleResume();
      });
    });
    this.connecting = attempt;
    void attempt.finally(() => {
      if (this.connecting === attempt) this.connecting = null;
    }).catch(() => {});
    return attempt;
  }

  private scheduleResume(): void {
    if (this.reconnectTimer !== null || this.manualClose) return;
    if (this.rejoinAttempts >= 4) {
      this.roomCode = null;
      this.resumeToken = null;
      this.emit({ type: 'ws:resume_failed', message: 'Connection lost. Please join the room again.' });
      return;
    }
    this.rejoinAttempts++;
    this.reconnectTimer = window.setTimeout(async () => {
      this.reconnectTimer = null;
      if (this.manualClose || !this.roomCode || !this.identity) return;
      try {
        await this.connect();
        this.send({ type: 'room:join', roomCode: this.roomCode, playerId: this.playerId,
          ...this.identity, resumeToken: this.resumeToken });
      } catch {
        this.scheduleResume();
      }
    }, Math.min(8000, 1200 * 2 ** (this.rejoinAttempts - 1)));
  }

  public send(payload: Record<string, unknown>): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  public async createRoom(name: string, appearance: CharacterAppearance, isPrivate = true): Promise<void> {
    this.identity = { name, appearance };
    this.rejoinAttempts = 0;
    await this.connect();
    this.send({ type: 'room:create', playerId: this.playerId, name, appearance, isPrivate });
  }

  public async joinRoom(roomCode: string, name: string, appearance: CharacterAppearance): Promise<void> {
    this.identity = { name, appearance };
    this.rejoinAttempts = 0;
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
    if (this.identity) this.identity.appearance = appearance;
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
    this.resumeToken = null;
    this.identity = null;
    this.rejoinAttempts = 0;
    this.connecting = null;
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    const socket = this.ws;
    this.ws = null;
    socket?.close();
    this.connected = false;
  }
}
