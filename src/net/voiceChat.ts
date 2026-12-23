import type { ServerIceConfig, VoicePeerState } from '../game/types';
import type { MultiplayerClient } from './multiplayerClient';

interface PeerEntry {
  pc: RTCPeerConnection;
  audioEl: HTMLAudioElement;
  muted: boolean;
  distance: number;
  volume: number;
  speaking: boolean;
}

/**
 * Real WebRTC proximity voice chat manager.
 * Uses server-configured STUN/TURN servers and room-isolated WebSocket signaling.
 * Attenuates peer audio smoothly based on 3D distance in the campus.
 */
export class ProximityVoiceManager {
  private client: MultiplayerClient;
  private localStream: MediaStream | null = null;
  private peers = new Map<string, PeerEntry>();
  private iceConfig: ServerIceConfig = {
    iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
    hasTurn: false,
  };
  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private analyserData = new Uint8Array(64);
  private micMuted = true;
  private pushToTalk = false;
  private pttHeld = false;
  private masterVoiceVolume = 0.9;
  private unsubSignal: (() => void) | null = null;
  public statusMessage = 'Microphone off';
  public hasTurn = false;
  public localSpeaking = false;

  constructor(client: MultiplayerClient) {
    this.client = client;
    this.unsubSignal = this.client.onMessage((msg) => {
      if (msg.type === 'rtc:offer' || msg.type === 'rtc:answer' || msg.type === 'rtc:ice') {
        void this.handleSignal(
          msg.type as 'rtc:offer' | 'rtc:answer' | 'rtc:ice',
          String(msg.fromId || ''),
          msg.payload,
        );
      }
    });
  }

  public async loadIceConfig(): Promise<ServerIceConfig> {
    try {
      const resp = await fetch('/api/ice-config');
      if (resp.ok) {
        const data = (await resp.json()) as ServerIceConfig;
        this.iceConfig = data;
        this.hasTurn = data.hasTurn;
      }
    } catch {
      this.hasTurn = false;
    }
    return this.iceConfig;
  }

  public async enableMicrophone(deviceId?: string): Promise<boolean> {
    await this.loadIceConfig();
    if (!navigator.mediaDevices?.getUserMedia) {
      this.statusMessage = 'Microphone API unavailable in this browser.';
      return false;
    }
    try {
      this.stopMicrophone();
      this.localStream = await navigator.mediaDevices.getUserMedia({
        audio: deviceId
          ? { deviceId: { exact: deviceId }, echoCancellation: true, noiseSuppression: true }
          : { echoCancellation: true, noiseSuppression: true },
        video: false,
      });
      this.audioCtx = new AudioContext();
      const source = this.audioCtx.createMediaStreamSource(this.localStream);
      this.analyser = this.audioCtx.createAnalyser();
      this.analyser.fftSize = 128;
      source.connect(this.analyser);
      this.micMuted = this.pushToTalk;
      this.applyTrackEnabled();
      for (const [id, entry] of this.peers) {
        for (const track of this.localStream.getAudioTracks()) {
          const sender = entry.pc.getSenders().find(s => s.track?.kind === 'audio');
          if (sender) await sender.replaceTrack(track);
          else entry.pc.addTrack(track, this.localStream);
        }
        if (entry.pc.signalingState === 'stable') {
          try {
            const offer = await entry.pc.createOffer();
            await entry.pc.setLocalDescription(offer);
            this.client.sendSignal('rtc:offer', id, offer);
          } catch { /* peer may have left */ }
        }
      }
      this.statusMessage = this.hasTurn
        ? 'Voice active (STUN + TURN relay)'
        : 'Voice active (STUN only — TURN not configured)';
      return true;
    } catch (err) {
      this.statusMessage =
        err instanceof Error ? `Microphone permission denied: ${err.message}` : 'Microphone denied';
      return false;
    }
  }

  public async listInputDevices(): Promise<MediaDeviceInfo[]> {
    if (!navigator.mediaDevices?.enumerateDevices) return [];
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices.filter((d) => d.kind === 'audioinput');
  }

  public setMuted(muted: boolean): void {
    this.micMuted = muted;
    this.applyTrackEnabled();
  }

  public setPushToTalk(enabled: boolean): void {
    this.pushToTalk = enabled;
    this.applyTrackEnabled();
  }

  public setPttHeld(held: boolean): void {
    this.pttHeld = held;
    this.applyTrackEnabled();
  }

  public setMasterVoiceVolume(vol: number): void {
    this.masterVoiceVolume = Math.max(0, Math.min(1, vol));
  }

  public setPeerMuted(peerId: string, muted: boolean): void {
    const entry = this.peers.get(peerId);
    if (entry) {
      entry.muted = muted;
      entry.audioEl.muted = muted;
    }
  }

  private applyTrackEnabled(): void {
    if (!this.localStream) return;
    const enabled = this.pushToTalk ? this.pttHeld && !this.micMuted : !this.micMuted;
    for (const track of this.localStream.getAudioTracks()) {
      track.enabled = enabled;
    }
  }

  private ensurePeer(peerId: string): PeerEntry {
    const existing = this.peers.get(peerId);
    if (existing) return existing;

    const pc = new RTCPeerConnection({ iceServers: this.iceConfig.iceServers });
    const audioEl = document.createElement('audio');
    audioEl.autoplay = true;
    audioEl.setAttribute('playsinline', 'true');
    audioEl.volume = 0.8;

    if (this.localStream) {
      for (const track of this.localStream.getTracks()) {
        pc.addTrack(track, this.localStream);
      }
    }

    pc.onicecandidate = (evt) => {
      if (evt.candidate) {
        this.client.sendSignal('rtc:ice', peerId, evt.candidate);
      }
    };

    pc.ontrack = (evt) => {
      if (evt.streams[0]) {
        audioEl.srcObject = evt.streams[0];
        audioEl.play().catch(() => {});
      }
    };

    const entry: PeerEntry = {
      pc,
      audioEl,
      muted: false,
      distance: 0,
      volume: 1,
      speaking: false,
    };
    this.peers.set(peerId, entry);
    return entry;
  }

  public async connectToPeer(peerId: string): Promise<void> {
    if (!this.localStream || peerId === this.client.playerId) return;
    if (this.peers.has(peerId)) return;
    const entry = this.ensurePeer(peerId);
    try {
      const offer = await entry.pc.createOffer();
      await entry.pc.setLocalDescription(offer);
      this.client.sendSignal('rtc:offer', peerId, offer);
    } catch { this.removePeer(peerId); }
  }

  private async handleSignal(
    type: 'rtc:offer' | 'rtc:answer' | 'rtc:ice',
    fromId: string,
    payload: unknown,
  ): Promise<void> {
    if (!fromId) return;
    const entry = this.ensurePeer(fromId);
    try {
      if (type === 'rtc:offer') {
        await entry.pc.setRemoteDescription(new RTCSessionDescription(payload as RTCSessionDescriptionInit));
        const answer = await entry.pc.createAnswer();
        await entry.pc.setLocalDescription(answer);
        this.client.sendSignal('rtc:answer', fromId, answer);
      } else if (type === 'rtc:answer') {
        await entry.pc.setRemoteDescription(new RTCSessionDescription(payload as RTCSessionDescriptionInit));
      } else if (type === 'rtc:ice') {
        await entry.pc.addIceCandidate(new RTCIceCandidate(payload as RTCIceCandidateInit));
      }
    } catch {
      // ignore transient ICE/SDP race
    }
  }

  public updateProximity(
    selfPos: { x: number; y: number; z: number },
    remotePositions: Array<{ id: string; x: number; y: number; z: number; speaking: boolean }>,
  ): void {
    // Check local voice activity
    if (this.analyser && this.localStream && this.localStream.getAudioTracks()[0]?.enabled) {
      this.analyser.getByteFrequencyData(this.analyserData);
      let sum = 0;
      for (let i = 0; i < this.analyserData.length; i++) sum += this.analyserData[i];
      const avg = sum / this.analyserData.length;
      this.localSpeaking = avg > 14;
    } else {
      this.localSpeaking = false;
    }

    const maxRange = 22;
    const minRange = 2.5;
    for (const remote of remotePositions) {
      const entry = this.peers.get(remote.id);
      if (!entry) continue;
      const dist = Math.hypot(
        remote.x - selfPos.x,
        remote.y - selfPos.y,
        remote.z - selfPos.z,
      );
      entry.distance = dist;
      entry.speaking = remote.speaking;
      const factor = dist <= minRange ? 1 : Math.max(0, 1 - (dist - minRange) / (maxRange - minRange));
      const vol = entry.muted ? 0 : factor * factor * this.masterVoiceVolume;
      entry.volume = vol;
      entry.audioEl.volume = vol;
    }
  }

  public getPeerStates(): VoicePeerState[] {
    return Array.from(this.peers.entries()).map(([peerId, entry]) => ({
      peerId,
      speaking: entry.speaking,
      muted: entry.muted,
      distance: entry.distance,
      volume: entry.volume,
      connectionState: entry.pc.connectionState,
    }));
  }

  public stopMicrophone(): void {
    if (this.localStream) {
      for (const t of this.localStream.getTracks()) t.stop();
      this.localStream = null;
    }
    this.audioCtx?.close().catch(() => {});
    this.audioCtx = null;
    this.analyser = null;
    this.localSpeaking = false;
    this.statusMessage = 'Microphone off';
  }

  public removePeer(peerId: string): void {
    const entry = this.peers.get(peerId);
    if (!entry) return;
    entry.pc.close();
    entry.audioEl.srcObject = null;
    this.peers.delete(peerId);
  }

  public resetRoom(): void {
    this.stopMicrophone();
    this.micMuted = true;
    this.pttHeld = false;
    for (const entry of this.peers.values()) {
      entry.pc.close();
      entry.audioEl.srcObject = null;
    }
    this.peers.clear();
  }

  public dispose(): void {
    this.unsubSignal?.();
    this.resetRoom();
  }
}
