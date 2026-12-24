/**
 * Hybrid Web Audio API horror sound engine.
 * Combines the 6 custom uploaded SFX MP3 tracks (gapless looping beds + screech stings)
 * with dynamic line-of-sight chase music filtering/pitching, synthesized tension ostinato,
 * eerie environmental cues (creaks, water drips, storm wind gusts), elevator mechanics,
 * surface-aware player footsteps, and directional stereo Warden stomps + bell chain rattle.
 */

import { CampusAudio } from './campusAudio';
import type { FloorSurface } from './campusLayout';

export type AudioSceneMode = 'menu' | 'playing' | 'paused';

export interface AudioSceneState {
  mode: AudioSceneMode;
  flying?: boolean;
  outdoor: boolean;
  chasing: boolean;
  inSight: boolean;
  sightIntensity: number; // 0..1 smooth LOS tension factor
  monsterDistance: number;
  sanity: number;
  hiding: boolean;
  zone: string;
}

const SFX_URLS = {
  chase: '/assets/aistudio/soundreality-horror-thriller-action-247745_8416ffd0.mp3',
  mirrorDread: '/assets/aistudio/soundreality-horror-mirror-room-249033_e629a766.mp3',
  musicBox: '/assets/aistudio/universfield-scary-music-box-165983_453d2f99.mp3',
  jumpscareSting: '/assets/aistudio/dragon-studio-spooky-scary-sound-410563_83064f85.mp3',
  soundscape: '/assets/aistudio/freesound_community-creepy-soundscape-7036_d090b364.mp3',
  rain: '/assets/aistudio/jci-21-rain-and-thunder-sfx-12820_2627630a.mp3',
} as const;

type SfxKey = keyof typeof SFX_URLS;

interface LoopTrack {
  source: AudioBufferSourceNode;
  gain: GainNode;
  filter?: BiquadFilterNode;
}

export class HorrorAudioEngine {
  private campus?:CampusAudio;
  public get announcing(){return !!this.campus?.announcing;}
  public skipAnnouncement(){this.campus?.skip();}
  public resetCampus(){this.campus?.reset();}
  public playAnnouncement(){this.campus?.startIntro();}

  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private ambientGain: GainNode | null = null;
  private fallbackRainSource: AudioBufferSourceNode | null = null;
  private fallbackRainGain: GainNode | null = null;
  private humOsc: OscillatorNode | null = null;
  private humGain: GainNode | null = null;

  // Dynamic LOS tension ostinato (bowed dissonant string pulse)
  private tensionOscA: OscillatorNode | null = null;
  private tensionOscB: OscillatorNode | null = null;
  private tensionFilter: BiquadFilterNode | null = null;
  private tensionGain: GainNode | null = null;
  private tensionLfo: OscillatorNode | null = null;

  // Elevator motor hum
  private elevatorOsc: OscillatorNode | null = null;
  private elevatorGain: GainNode | null = null;

  // Cached short white-noise buffer for realistic footsteps, splashes, wind, and scrapes
  private noiseBuffer: AudioBuffer | null = null;

  private buffers: Partial<Record<SfxKey, AudioBuffer>> = {};
  private loops: Partial<Record<Exclude<SfxKey, 'jumpscareSting'>, LoopTrack>> = {};
  private loadingStarted = false;
  private disposed = false;

  private masterVol = 0.8;
  private ambientVol = 0.65;
  private unlocked = false;

  private sceneState: AudioSceneState = {
    mode: 'menu',
    outdoor: true,
    chasing: false,
    inSight: false,
    sightIntensity: 0,
    monsterDistance: 30,
    sanity: 100,
    hiding: false,
    zone: 'Outdoor Courtyard',
  };

  private lastFootstepAt = 0;
  private footstepSide = 1;
  private lastHeartbeatAt = 0;
  private lastMonsterStepAt = 0;
  private monsterStepSide = 1;
  private lastBellAt = 0;
  private lastSightStingAt = -10;

  public unlock(): void {
    if (this.disposed) return;
    if (this.unlocked) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      if (!this.loadingStarted) {
        this.loadAllSamples();
      }
      return;
    }
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.masterVol;
      this.masterGain.connect(this.ctx.destination);

      this.ambientGain = this.ctx.createGain();
      this.ambientGain.gain.value = this.ambientVol * 0.78;
      this.ambientGain.connect(this.masterGain);

      this.campus=new CampusAudio(this.ctx,this.masterGain);
      this.createNoiseBuffer();
      this.startFallbackRainBed();
      this.startSubDrone();
      this.startTensionLayer();
      this.startElevatorMotorHum();
      this.unlocked = true;
      this.loadAllSamples();
    } catch {
      // Web Audio blocked or unavailable
    }
  }

  private createNoiseBuffer(): void {
    if (!this.ctx) return;
    const len = Math.floor(this.ctx.sampleRate * 1.0);
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
  }

  public setVolumes(master: number, ambient: number): void {
    this.masterVol = Math.max(0, Math.min(1, master));
    this.ambientVol = Math.max(0, Math.min(1, ambient));
    if (this.ctx) {
      const now = this.ctx.currentTime;
      this.masterGain?.gain.setTargetAtTime(this.masterVol, now, 0.05);
      this.ambientGain?.gain.setTargetAtTime(this.ambientVol * 0.78, now, 0.05);
    }
  }

  public setSceneState(next: AudioSceneState): void {
    this.sceneState = { ...next };
    if(next.mode==='menu')this.campus?.reset();
    else this.campus?.setScene(next.mode==='playing',!!next.flying);
    this.applySceneMix();
  }

  private loadAllSamples(): void {
    if (this.loadingStarted || !this.ctx || this.disposed) return;
    this.loadingStarted = true;
    const keys = Object.keys(SFX_URLS) as SfxKey[];
    keys.forEach((key) => {
      void this.loadSample(key, SFX_URLS[key]);
    });
  }

  private async loadSample(key: SfxKey, url: string): Promise<void> {
    if (!this.ctx || this.disposed) return;
    try {
      const res = await fetch(url);
      if (!res.ok) return;
      const arrayBuffer = await res.arrayBuffer();
      if (!this.ctx || this.disposed) return;
      const decoded = await this.ctx.decodeAudioData(arrayBuffer);
      if (!this.ctx || this.disposed) return;
      this.buffers[key] = decoded;

      if (key !== 'jumpscareSting') {
        this.startLoopTrack(key, decoded);
        if (key === 'rain') {
          this.stopFallbackRainBed();
        }
        this.applySceneMix();
      }
    } catch {
      // Keep procedural fallback active if an audio file cannot load or decode
    }
  }

  private startLoopTrack(key: Exclude<SfxKey, 'jumpscareSting'>, buffer: AudioBuffer): void {
    if (!this.ctx || !this.masterGain || !this.ambientGain || this.disposed) return;
    if (this.loops[key]) return;

    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;

    const gain = this.ctx.createGain();
    gain.gain.value = 0.0001;

    let filter: BiquadFilterNode | undefined;
    if (key === 'rain') {
      filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = this.sceneState.outdoor || this.sceneState.mode === 'menu' ? 18000 : 850;
      source.connect(filter);
      filter.connect(gain);
      gain.connect(this.ambientGain);
    } else if (key === 'chase') {
      // Chase track routes through a dynamic low-pass filter so direct LOS snaps the music wide open
      filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 720;
      filter.Q.value = 1.2;
      source.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
    } else {
      source.connect(gain);
      gain.connect(this.ambientGain);
    }

    source.start(0);
    this.loops[key] = { source, gain, filter };
  }

  private startTensionLayer(): void {
    if (!this.ctx || !this.masterGain) return;
    const oscA = this.ctx.createOscillator();
    const oscB = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();

    // Tritone bowed-metal dissonance (F#2 + C3) that swells when The Warden is in direct sight
    oscA.type = 'sawtooth';
    oscA.frequency.value = 92.5;
    oscB.type = 'sawtooth';
    oscB.frequency.value = 130.81;

    filter.type = 'bandpass';
    filter.frequency.value = 460;
    filter.Q.value = 2.8;

    lfo.type = 'sine';
    lfo.frequency.value = 4.2;
    lfoGain.gain.value = 180;
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);

    gain.gain.value = 0.0001;

    oscA.connect(filter);
    oscB.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    oscA.start();
    oscB.start();
    lfo.start();

    this.tensionOscA = oscA;
    this.tensionOscB = oscB;
    this.tensionFilter = filter;
    this.tensionGain = gain;
    this.tensionLfo = lfo;
  }

  private startElevatorMotorHum(): void {
    if (!this.ctx || !this.masterGain) return;
    const osc = this.ctx.createOscillator();
    const lpf = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.value = 58;
    lpf.type = 'lowpass';
    lpf.frequency.value = 165;
    gain.gain.value = 0.0001;
    osc.connect(lpf);
    lpf.connect(gain);
    gain.connect(this.masterGain);
    osc.start();
    this.elevatorOsc = osc;
    this.elevatorGain = gain;
  }

  public setElevatorHum(moving: boolean, goingUp: boolean): void {
    if (!this.ctx || !this.elevatorOsc || !this.elevatorGain) return;
    const now = this.ctx.currentTime;
    this.elevatorOsc.frequency.setTargetAtTime(moving ? (goingUp ? 68 : 54) : 48, now, 0.25);
    this.elevatorGain.gain.setTargetAtTime(moving ? 0.14 : 0.0001, now, moving ? 0.2 : 0.35);
  }

  private applySceneMix(): void {
    if (!this.ctx || this.disposed) return;
    const now = this.ctx.currentTime;
    const { mode, outdoor, chasing, inSight, sightIntensity, monsterDistance, sanity, hiding, zone } =
      this.sceneState;

    const prox = Math.max(0, Math.min(1, 1 - monsterDistance / 28));

    let rainTarget = 0;
    let rainCutoff = 18000;
    let soundscapeTarget = 0;
    let musicBoxTarget = 0;
    let chaseTarget = 0;
    let chaseCutoff = 650;
    let chaseRate = 0.96;
    let tensionTarget = 0;
    let dreadTarget = 0;

    if (mode === 'menu') {
      rainTarget = 0.5;
      rainCutoff = 18000;
      soundscapeTarget = 0.18;
      musicBoxTarget = 0.56;
    } else if (mode === 'paused') {
      rainTarget = 0.14;
      rainCutoff = outdoor ? 4200 : 700;
      soundscapeTarget = 0.08;
      musicBoxTarget = 0.12;
    } else {
      rainTarget = outdoor ? 0.72 : 0.2;
      rainCutoff = outdoor ? 18000 : 800;
      // Slightly duck ambient beds during intense direct-LOS chases so chase music hits harder
      const chaseDuck = 1 - Math.min(0.45, sightIntensity * 0.35 + (chasing ? 0.15 : 0));
      soundscapeTarget = (outdoor ? 0.28 : 0.68) * chaseDuck;

      if (zone === 'University Library') {
        musicBoxTarget = 0.32 * chaseDuck;
      } else if (zone === 'Haunted Restrooms') {
        musicBoxTarget = 0.16 * chaseDuck;
      }

      if (chasing || sightIntensity > 0.04) {
        const baseChase = chasing ? 0.42 + prox * 0.18 : 0.18;
        const losBoost = sightIntensity * (0.28 + prox * 0.16);
        chaseTarget = Math.min(0.95, Math.max(baseChase * (chasing ? 1 : 0.4), baseChase + losBoost));
        chaseCutoff = inSight ? 1800 + sightIntensity * 14500 : 620 + prox * 700;
        chaseRate = 0.95 + sightIntensity * 0.12 + prox * (inSight ? 0.07 : 0.02);
        tensionTarget = sightIntensity * (0.1 + prox * 0.09);
      }

      const sanityFactor = sanity < 55 ? Math.min(1, (55 - sanity) / 55) : 0;
      const sanityDread = sanityFactor * 0.58;
      const hidingDread = hiding ? 0.46 : 0;
      const mirrorRoomDread = zone === 'Haunted Restrooms' ? 0.52 : 0;
      dreadTarget = Math.max(sanityDread, hidingDread, mirrorRoomDread);
    }

    if(this.announcing){
      rainTarget*=.3;
      soundscapeTarget*=.25;
      musicBoxTarget*=.2;
      chaseTarget*=.4;
      tensionTarget*=.4;
      dreadTarget*=.25;
    }
    const rainTrack = this.loops.rain;
    if (rainTrack) {
      rainTrack.gain.gain.setTargetAtTime(Math.max(0.0001, rainTarget), now, 0.5);
      rainTrack.filter?.frequency.setTargetAtTime(rainCutoff, now, 0.42);
    }

    const soundscapeTrack = this.loops.soundscape;
    if (soundscapeTrack) {
      soundscapeTrack.gain.gain.setTargetAtTime(Math.max(0.0001, soundscapeTarget), now, 0.6);
    }

    const musicBoxTrack = this.loops.musicBox;
    if (musicBoxTrack) {
      musicBoxTrack.gain.gain.setTargetAtTime(Math.max(0.0001, musicBoxTarget), now, 0.65);
    }

    const chaseTrack = this.loops.chase;
    if (chaseTrack) {
      const chaseTC = inSight ? 0.14 : chasing ? 0.28 : 1.45;
      chaseTrack.gain.gain.setTargetAtTime(Math.max(0.0001, chaseTarget), now, chaseTC);
      chaseTrack.filter?.frequency.setTargetAtTime(chaseCutoff, now, inSight ? 0.18 : 0.55);
      chaseTrack.source.playbackRate.setTargetAtTime(chaseRate, now, 0.35);
    }

    if (this.tensionGain && this.tensionFilter && this.tensionLfo && this.tensionOscA && this.tensionOscB) {
      this.tensionGain.gain.setTargetAtTime(Math.max(0.0001, tensionTarget), now, inSight ? 0.16 : 0.7);
      this.tensionFilter.frequency.setTargetAtTime(360 + sightIntensity * 980, now, 0.22);
      this.tensionLfo.frequency.setTargetAtTime(3.2 + sightIntensity * 5.2, now, 0.25);
      // Subtle pitch bend upward as The Warden gets dangerously close in LOS
      const bend = 1 + sightIntensity * prox * 0.055;
      this.tensionOscA.frequency.setTargetAtTime(92.5 * bend, now, 0.25);
      this.tensionOscB.frequency.setTargetAtTime(130.81 * bend, now, 0.25);
    }

    const dreadTrack = this.loops.mirrorDread;
    if (dreadTrack) {
      dreadTrack.gain.gain.setTargetAtTime(Math.max(0.0001, dreadTarget), now, 0.52);
    }
  }

  public playSightSting(reduced: boolean): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    if (now - this.lastSightStingAt < 6.0) return;
    this.lastSightStingAt = now;
    const scale = reduced ? 0.28 : 1.0;

    // Tense sharp bowed-brass shriek when locking eyes with The Warden
    for (const [idx, freq] of [185, 261.63, 392.0].entries()) {
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq * 0.96, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.08, now + 0.18);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.88, now + 1.05);
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(950 + idx * 320, now);
      filter.Q.value = 3.2;
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime((0.095 * scale) / (idx * 0.35 + 1), now + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.15);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 1.2);
    }
  }

  private startFallbackRainBed(): void {
    if (!this.ctx || !this.ambientGain) return;
    const sampleRate = this.ctx.sampleRate;
    const length = sampleRate * 3;
    const buffer = this.ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.04 * white) / 1.04;
      data[i] = lastOut * 2.2 + white * 0.14;
    }
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1100;
    filter.Q.value = 0.55;

    const gain = this.ctx.createGain();
    gain.gain.value = 0.45;

    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.ambientGain);
    source.start();
    this.fallbackRainSource = source;
    this.fallbackRainGain = gain;
  }

  private stopFallbackRainBed(): void {
    if (!this.ctx || !this.fallbackRainSource || !this.fallbackRainGain) return;
    const now = this.ctx.currentTime;
    const src = this.fallbackRainSource;
    this.fallbackRainGain.gain.setTargetAtTime(0.0001, now, 0.25);
    this.fallbackRainSource = null;
    this.fallbackRainGain = null;
    window.setTimeout(() => {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // already stopped
      }
    }, 900);
  }

  private startSubDrone(): void {
    if (!this.ctx || !this.ambientGain) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.value = 41.2;
    const lpf = this.ctx.createBiquadFilter();
    lpf.type = 'lowpass';
    lpf.frequency.value = 95;
    gain.gain.value = 0.045;
    osc.connect(lpf);
    lpf.connect(gain);
    gain.connect(this.ambientGain);
    osc.start();
    this.humOsc = osc;
    this.humGain = gain;
  }

  public setPowerHum(active: boolean): void {
    if (!this.humOsc || !this.humGain || !this.ctx) return;
    this.humOsc.frequency.setTargetAtTime(active ? 60 : 41.2, this.ctx.currentTime, 0.4);
    this.humGain.gain.setTargetAtTime(active ? 0.09 : 0.045, this.ctx.currentTime, 0.4);
  }

  // Enhanced eerie environmental SFX
  public playEerieCreak(): void {
    if (!this.ctx || !this.ambientGain) return;
    const now = this.ctx.currentTime;
    const pan = this.createPanner((Math.random() - 0.5) * 1.4);
    const osc = this.ctx.createOscillator();
    const bpf = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    const base = 78 + Math.random() * 55;
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(base * 0.62, now + 1.8);
    bpf.type = 'bandpass';
    bpf.frequency.setValueAtTime(280 + Math.random() * 190, now);
    bpf.frequency.linearRampToValueAtTime(160, now + 1.8);
    bpf.Q.value = 8;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.09, now + 0.35);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 2.0);
    osc.connect(bpf);
    bpf.connect(gain);
    gain.connect(pan);
    pan.connect(this.ambientGain);
    osc.start(now);
    osc.stop(now + 2.1);
  }

  public playWaterDrip(strong = false): void {
    if (!this.ctx || !this.ambientGain) return;
    const now = this.ctx.currentTime;
    const pan = this.createPanner((Math.random() - 0.5) * 1.5);
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const f = 920 + Math.random() * 420;
    osc.type = 'sine';
    osc.frequency.setValueAtTime(f, now);
    osc.frequency.exponentialRampToValueAtTime(f * 1.55, now + 0.055);
    const vol = strong ? 0.14 : 0.075;
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
    osc.connect(gain);
    gain.connect(pan);
    pan.connect(this.ambientGain);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  public playWindGust(outdoor: boolean): void {
    if (!this.ctx || !this.ambientGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    const bpf = this.ctx.createBiquadFilter();
    bpf.type = 'bandpass';
    bpf.frequency.setValueAtTime(outdoor ? 260 : 180, now);
    bpf.frequency.exponentialRampToValueAtTime(outdoor ? 680 : 320, now + 1.4);
    bpf.frequency.exponentialRampToValueAtTime(outdoor ? 210 : 140, now + 3.4);
    bpf.Q.value = outdoor ? 2.4 : 3.6;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(outdoor ? 0.22 : 0.08, now + 1.2);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 3.5);
    src.connect(bpf);
    bpf.connect(gain);
    gain.connect(this.ambientGain);
    src.start(now);
    src.stop(now + 3.6);
  }

  public playElevatorDoor(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bpf = this.ctx.createBiquadFilter();
    bpf.type = 'bandpass';
    bpf.frequency.setValueAtTime(520, now);
    bpf.frequency.linearRampToValueAtTime(340, now + 0.7);
    bpf.Q.value = 3.0;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.16, now + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.8);
    src.connect(bpf);
    bpf.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.85);
    // Steel track clunk
    const clunk = this.ctx.createOscillator();
    const cGain = this.ctx.createGain();
    clunk.type = 'triangle';
    clunk.frequency.setValueAtTime(118, now + 0.62);
    clunk.frequency.exponentialRampToValueAtTime(42, now + 0.78);
    cGain.gain.setValueAtTime(0.18, now + 0.62);
    cGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.8);
    clunk.connect(cGain);
    cGain.connect(this.masterGain);
    clunk.start(now + 0.62);
    clunk.stop(now + 0.82);
  }

  public playElevatorChime(): void {
    if(this.campus?.chime())return;
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    // Slightly eerie weathered two-tone university lift chime
    [
      { f: 778, t: 0 },
      { f: 652, t: 0.24 },
    ].forEach(({ f, t }) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now + t);
      gain.gain.setValueAtTime(0.0001, now + t);
      gain.gain.linearRampToValueAtTime(0.12, now + t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + t + 0.85);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now + t);
      osc.stop(now + t + 0.9);
    });
  }

  private createPanner(panValue: number): AudioNode {
    if (this.ctx && typeof this.ctx.createStereoPanner === 'function') {
      const p = this.ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, panValue));
      return p;
    }
    return this.ctx!.createGain();
  }

  public playSchoolBell(intensity = 0.55): void {
    if(this.announcing)return;
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    if (now - this.lastBellAt < 4) return;
    this.lastBellAt = now;
    const freqs = [246.9, 493.8, 740.0, 991.5];
    freqs.forEach((f, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(f + (idx === 2 ? -8 : 0), now);
      osc.frequency.exponentialRampToValueAtTime(f * 0.992, now + 4.5);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime((intensity * 0.14) / (idx + 1), now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 4.6 - idx * 0.5);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 4.8);
    });
  }

  public playThunder(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const len = this.ctx.sampleRate * 2.8;
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
      const env = Math.pow(1 - i / len, 1.8);
      data[i] = last * 5.2 * env;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const lpf = this.ctx.createBiquadFilter();
    lpf.type = 'lowpass';
    lpf.frequency.setValueAtTime(200, now);
    lpf.frequency.exponentialRampToValueAtTime(52, now + 2.5);
    const gain = this.ctx.createGain();
    gain.gain.value = this.loops.rain ? (this.sceneState.outdoor ? 0.38 : 0.2) : 0.55;
    src.connect(lpf);
    lpf.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
  }

  /**
   * Enhanced surface-aware player footsteps:
   * wet asphalt splash, echoing tile clack, hollow creaky wood, gritty concrete, ringing metal.
   */
  public playFootstep(sprinting: boolean, crouching: boolean, surface: FloorSurface = 'tile'): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const interval = sprinting ? 0.3 : crouching ? 0.66 : 0.46;
    if (now - this.lastFootstepAt < interval) return;
    this.lastFootstepAt = now;
    this.footstepSide *= -1;
    if(this.campus?.footstep(sprinting,crouching,this.footstepSide))return;

    const baseVol = sprinting ? 0.28 : crouching ? 0.075 : 0.16;
    const jitter = 0.88 + Math.random() * 0.24;
    const pan = this.createPanner(this.footstepSide * 0.16);
    pan.connect(this.masterGain);

    // 1. Heel/sole body thud tuned to surface
    const osc = this.ctx.createOscillator();
    const tGain = this.ctx.createGain();
    if (surface === 'wood') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(128 * jitter, now);
      osc.frequency.exponentialRampToValueAtTime(48, now + 0.12);
    } else if (surface === 'metal') {
      osc.type = 'square';
      osc.frequency.setValueAtTime(195 * jitter, now);
      osc.frequency.exponentialRampToValueAtTime(72, now + 0.15);
    } else if (surface === 'asphalt') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(86 * jitter, now);
      osc.frequency.exponentialRampToValueAtTime(34, now + 0.09);
    } else {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(106 * jitter, now);
      osc.frequency.exponentialRampToValueAtTime(38, now + 0.085);
    }
    tGain.gain.setValueAtTime(baseVol * (surface === 'metal' ? 0.52 : 0.9), now);
    tGain.gain.exponentialRampToValueAtTime(0.0001, now + (surface === 'metal' ? 0.16 : 0.11));
    osc.connect(tGain);
    tGain.connect(pan);
    osc.start(now);
    osc.stop(now + 0.18);

    // 2. Surface grit / wet splash / scrape noise transient
    if (this.noiseBuffer) {
      const nSrc = this.ctx.createBufferSource();
      nSrc.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      const nGain = this.ctx.createGain();

      if (surface === 'asphalt') {
        // Wet rain-slick splash
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(2100 * jitter, now);
        filter.frequency.exponentialRampToValueAtTime(980, now + 0.14);
        filter.Q.value = 1.4;
        nGain.gain.setValueAtTime(baseVol * 0.95, now);
        nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.15);
      } else if (surface === 'tile') {
        // Crisp corridor heel click
        filter.type = 'bandpass';
        filter.frequency.value = 1650 * jitter;
        filter.Q.value = 3.2;
        nGain.gain.setValueAtTime(baseVol * 0.72, now);
        nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.075);
      } else if (surface === 'metal') {
        // Industrial steel grating clank
        filter.type = 'bandpass';
        filter.frequency.value = 1120 * jitter;
        filter.Q.value = 4.6;
        nGain.gain.setValueAtTime(baseVol * 0.85, now);
        nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
      } else if (surface === 'wood') {
        // Warm soft scuff
        filter.type = 'bandpass';
        filter.frequency.value = 620 * jitter;
        filter.Q.value = 1.8;
        nGain.gain.setValueAtTime(baseVol * 0.45, now);
        nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
      } else {
        // Gritty concrete drag
        filter.type = 'bandpass';
        filter.frequency.value = 920 * jitter;
        filter.Q.value = 1.9;
        nGain.gain.setValueAtTime(baseVol * 0.68, now);
        nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
      }

      nSrc.connect(filter);
      filter.connect(nGain);
      nGain.connect(pan);
      nSrc.start(now, Math.random() * 0.4, 0.2);
    }

    // 3. Occasional subtle floorboard creak on wood or echoing slapback on tile
    if (surface === 'wood' && Math.random() < 0.28) {
      const creak = this.ctx.createOscillator();
      const cGain = this.ctx.createGain();
      creak.type = 'sawtooth';
      creak.frequency.setValueAtTime(210 + Math.random() * 80, now + 0.03);
      creak.frequency.linearRampToValueAtTime(145, now + 0.18);
      const cBpf = this.ctx.createBiquadFilter();
      cBpf.type = 'bandpass';
      cBpf.frequency.value = 480;
      cBpf.Q.value = 6;
      cGain.gain.setValueAtTime(0.035, now + 0.03);
      cGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);
      creak.connect(cBpf);
      cBpf.connect(cGain);
      cGain.connect(pan);
      creak.start(now + 0.03);
      creak.stop(now + 0.21);
    } else if ((surface === 'tile' || surface === 'metal') && !crouching) {
      // Faint hallway slapback echo
      const echo = this.ctx.createOscillator();
      const eGain = this.ctx.createGain();
      echo.type = 'triangle';
      echo.frequency.setValueAtTime(surface === 'metal' ? 240 : 140, now + 0.13);
      echo.frequency.exponentialRampToValueAtTime(55, now + 0.21);
      eGain.gain.setValueAtTime(baseVol * 0.16, now + 0.13);
      eGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
      echo.connect(eGain);
      eGain.connect(pan);
      echo.start(now + 0.13);
      echo.stop(now + 0.23);
    }
  }

  /**
   * Directional menacing Warden proximity:
   * faster heartbeat + stereo-panned heavy boot stomps + sub-bass shockwave + brass bell-chain rattle.
   */
  public playMonsterProximity(distance: number, chasing: boolean, relAngleRad = 0, inSight = false): void {
    if (!this.ctx || !this.masterGain || distance > 28) return;
    const now = this.ctx.currentTime;
    const prox = Math.max(0, 1 - distance / 28);

    if(chasing||inSight||distance<4)this.campus?.growl(distance,relAngleRad);
    // Heartbeat speeds up sharply when monster is close or in direct LOS
    const hbInterval =
      chasing || inSight
        ? Math.max(0.28, 0.68 - prox * 0.42)
        : Math.max(0.55, 1.15 - prox * 0.55);
    if (now - this.lastHeartbeatAt > hbInterval && prox > 0.18) {
      this.lastHeartbeatAt = now;
      this.playBeat(prox * (inSight ? 0.46 : chasing ? 0.36 : 0.2));
    }

    // Stereo-panned heavy Warden footsteps
    const msInterval = chasing ? 0.4 : 0.8;
    if (now - this.lastMonsterStepAt > msInterval && prox > 0.12) {
      this.lastMonsterStepAt = now;
      this.monsterStepSide *= -1;
      const panVal = Math.sin(relAngleRad) * 0.88;
      const pan = this.createPanner(panVal);
      pan.connect(this.masterGain);

      const stompVol = Math.pow(prox, 1.35) * (chasing ? 0.56 : 0.38);

      // Sub-bass heavy boot impact
      const sub = this.ctx.createOscillator();
      const sGain = this.ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(64 + this.monsterStepSide * 4, now);
      sub.frequency.exponentialRampToValueAtTime(22, now + 0.26);
      sGain.gain.setValueAtTime(stompVol, now);
      sGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
      sub.connect(sGain);
      sGain.connect(pan);
      sub.start(now);
      sub.stop(now + 0.3);

      // Heavy dragging leather/gravel scrape
      if (this.noiseBuffer) {
        const scrape = this.ctx.createBufferSource();
        scrape.buffer = this.noiseBuffer;
        const sBpf = this.ctx.createBiquadFilter();
        sBpf.type = 'bandpass';
        sBpf.frequency.setValueAtTime(480 + Math.random() * 160, now);
        sBpf.frequency.exponentialRampToValueAtTime(220, now + 0.18);
        sBpf.Q.value = 1.6;
        const nGain = this.ctx.createGain();
        nGain.gain.setValueAtTime(stompVol * 0.6, now);
        nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.19);
        scrape.connect(sBpf);
        sBpf.connect(nGain);
        nGain.connect(pan);
        scrape.start(now, Math.random() * 0.4, 0.22);
      }

      // Cracked brass bell-chain clink synced to each stride
      if (prox > 0.25) {
        const chain = this.ctx.createOscillator();
        const chGain = this.ctx.createGain();
        chain.type = 'triangle';
        chain.frequency.setValueAtTime(1480 + Math.random() * 340, now + 0.04);
        chain.frequency.exponentialRampToValueAtTime(980, now + 0.18);
        chGain.gain.setValueAtTime(stompVol * 0.12, now + 0.04);
        chGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);
        chain.connect(chGain);
        chGain.connect(pan);
        chain.start(now + 0.04);
        chain.stop(now + 0.21);
      }
    }
  }

  private playBeat(vol: number): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    for (const offset of [0, 0.16]) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(offset === 0 ? 54 : 46, now + offset);
      osc.frequency.exponentialRampToValueAtTime(28, now + offset + 0.12);
      gain.gain.setValueAtTime(offset === 0 ? vol : vol * 0.65, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.13);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now + offset);
      osc.stop(now + offset + 0.14);
    }
  }

  public playClick(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(980, now);
    osc.frequency.exponentialRampToValueAtTime(320, now + 0.04);
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.05);
  }

  public playPickup(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(780, now + 0.14);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  public playDoorCreak(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.linearRampToValueAtTime(95, now + 0.36);
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 320;
    filter.Q.value = 6;
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.45);
  }

  private playStingSample(volume: number): boolean {
    const buffer = this.buffers.jumpscareSting;
    if (!this.ctx || !this.masterGain || !buffer) return false;
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const gain = this.ctx.createGain();
    gain.gain.value = volume;
    src.connect(gain);
    gain.connect(this.masterGain);
    src.start(0);
    return true;
  }

  public playScareSting(reduced: boolean): void {
    if (!this.ctx || !this.masterGain) return;
    const playedSample = this.playStingSample(reduced ? 0.2 : 0.65);

    const now = this.ctx.currentTime;
    const vol = reduced ? 0.08 : 0.28;

    if (playedSample) {
      const sub = this.ctx.createOscillator();
      const subGain = this.ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(110, now);
      sub.frequency.exponentialRampToValueAtTime(30, now + 0.45);
      subGain.gain.setValueAtTime(reduced ? 0.14 : 0.34, now);
      subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
      sub.connect(subGain);
      subGain.connect(this.masterGain);
      sub.start(now);
      sub.stop(now + 0.52);
      return;
    }

    for (const f of [185, 277, 466]) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, now);
      osc.frequency.exponentialRampToValueAtTime(f * 0.72, now + 0.65);
      const lpf = this.ctx.createBiquadFilter();
      lpf.type = 'lowpass';
      lpf.frequency.value = 920;
      gain.gain.setValueAtTime(vol * 0.45, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.72);
      osc.connect(lpf);
      lpf.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.75);
    }
  }

  public playProximityJumpscare(reduced: boolean): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const scale = reduced ? 0.3 : 1.0;

    const playedSample = this.playStingSample(reduced ? 0.25 : 0.9);

    const sub = this.ctx.createOscillator();
    const subGain = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(125, now);
    sub.frequency.exponentialRampToValueAtTime(26, now + 0.85);
    subGain.gain.setValueAtTime(0.0001, now);
    subGain.gain.linearRampToValueAtTime(0.52 * scale, now + 0.015);
    subGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.95);
    sub.connect(subGain);
    subGain.connect(this.masterGain);
    sub.start(now);
    sub.stop(now + 1.0);

    const freqs = [207.65, 293.66, 415.3, 622.25];
    const clusterScale = playedSample ? 0.07 : 0.16;
    freqs.forEach((f, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const bpf = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      osc.type = idx % 2 === 0 ? 'sawtooth' : 'square';
      osc.frequency.setValueAtTime(f * (1 + (idx - 1.5) * 0.012), now);
      osc.frequency.exponentialRampToValueAtTime(f * (0.86 + idx * 0.015), now + 1.05);
      bpf.type = 'bandpass';
      bpf.frequency.setValueAtTime(reduced ? 700 : 1850, now);
      bpf.frequency.exponentialRampToValueAtTime(420, now + 1.0);
      bpf.Q.value = 2.4;
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime((clusterScale * scale) / (1 + idx * 0.25), now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.15);
      osc.connect(bpf);
      bpf.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 1.2);
    });

    const bell = this.ctx.createOscillator();
    const bellMod = this.ctx.createOscillator();
    const bellModGain = this.ctx.createGain();
    const bellGain = this.ctx.createGain();
    bell.type = 'triangle';
    bell.frequency.setValueAtTime(493.8, now);
    bell.frequency.exponentialRampToValueAtTime(466.1, now + 1.4);
    bellMod.type = 'sine';
    bellMod.frequency.value = 742.0;
    bellModGain.gain.setValueAtTime(140 * scale, now);
    bellModGain.gain.exponentialRampToValueAtTime(12, now + 1.1);
    bellGain.gain.setValueAtTime(0.0001, now);
    bellGain.gain.linearRampToValueAtTime(0.18 * scale, now + 0.012);
    bellGain.gain.exponentialRampToValueAtTime(0.0001, now + 1.45);
    bellMod.connect(bellModGain);
    bellModGain.connect(bell.frequency);
    bell.connect(bellGain);
    bellGain.connect(this.masterGain);
    bell.start(now);
    bellMod.start(now);
    bell.stop(now + 1.5);
    bellMod.stop(now + 1.5);

    if (!playedSample && this.noiseBuffer) {
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const hpf = this.ctx.createBiquadFilter();
      hpf.type = 'bandpass';
      hpf.frequency.setValueAtTime(2200, now);
      hpf.frequency.exponentialRampToValueAtTime(640, now + 0.6);
      hpf.Q.value = 1.6;
      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.26 * scale, now);
      nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.65);
      noise.connect(hpf);
      hpf.connect(nGain);
      nGain.connect(this.masterGain);
      noise.start(now);
      noise.stop(now + 0.66);
    }

    if (!reduced) {
      const ring = this.ctx.createOscillator();
      const ringGain = this.ctx.createGain();
      ring.type = 'sine';
      ring.frequency.setValueAtTime(3080, now);
      ring.frequency.exponentialRampToValueAtTime(2640, now + 1.75);
      ringGain.gain.setValueAtTime(0.0001, now);
      ringGain.gain.linearRampToValueAtTime(0.04, now + 0.08);
      ringGain.gain.exponentialRampToValueAtTime(0.0001, now + 1.85);
      ring.connect(ringGain);
      ringGain.connect(this.masterGain);
      ring.start(now);
      ring.stop(now + 1.9);
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.campus?.dispose();
    try {
      this.fallbackRainSource?.stop();
      this.fallbackRainSource?.disconnect();
    } catch {
      // ignore
    }
    Object.values(this.loops).forEach((track) => {
      if (!track) return;
      try {
        track.source.stop();
        track.source.disconnect();
        track.gain.disconnect();
        track.filter?.disconnect();
      } catch {
        // ignore
      }
    });
    this.loops = {};
    try {
      this.tensionOscA?.stop();
      this.tensionOscB?.stop();
      this.tensionLfo?.stop();
      this.elevatorOsc?.stop();
      this.humOsc?.stop();
      void this.ctx?.close();
    } catch {
      // ignore cleanup error
    }
    this.ctx = null;
  }
}
