import {answers,dialogue,gate,people,type Conversation,type Person,type Reply} from './campusPeople';
import { EAST,NORTH,sites,walks } from './grounds';
import { GROUND_WALLS } from './groundPlan';
import { createHunters, stepHunters } from './hunters';
import { segmentHitsBox } from './navigation';
import {
  Color3,
  Color4,
  DefaultRenderingPipeline,
  DirectionalLight,
  DynamicTexture,
  Engine,
  FreeCamera,
  HemisphericLight,
  ImageProcessingConfiguration,
  Mesh,
  MeshBuilder,
  ParticleSystem,
  PBRMaterial,
  PointLight,
  Scene,
  ShadowGenerator,
  SpotLight,
  StandardMaterial,
  type BaseTexture,
  Texture,
  TransformNode,
  Vector2,
  Vector3,
  WebGPUEngine,
} from '@babylonjs/core';
import {
  CAMPUS_DOORS,
  CAMPUS_ZONES,
  ELEVATOR_CONFIG,
  HIDING_SPOTS,
  STATION_POSITIONS,
  WORLD_ITEMS,
  resolveFloorSurface,
  resolveZoneName,
} from './campusLayout';
import { BUILDING_BOUNDS, FLOORS, TOP_FLOOR, FLOOR_HEIGHT, LIFT, LIFT_CALL_X, LIFT_CALL_Z, SHAFT_BOUNDS, STAIR_BOUNDS, STAIR_FLIGHTS, STAIR_LANDINGS, STAIR_STEPS, STAIR_WIDTH, UPPER_ROOMS, advanceLift, closestFloor, inLiftCab, inLiftThreshold, initialLift, isFloorIndex, liftDoorPassable, nearLiftCall, requestLift, walkableHeight, wallRectangles, type FloorIndex, type LiftState, type WallOpening } from './buildingLayout';
import { atEmergencyExit, canRestorePower, canUnlockExit, isNearGroundInteraction, isNearFloorInteraction } from './missionRules';
import { advanceDroneFlight, findDroneLaunch, readFlightInput, DRONE_RADIUS, DRONE_HALF_HEIGHT, type DronePoint, type FlightResult } from './droneFlight';
import { isMobileDevice, renderScale } from './performanceProfile';
import { batchStaticArchitecture } from './staticBatch';
import { CAMERA_FEEDS, CCTV_CONSOLE, DRONE_SECONDS } from './surveillance';
import { HorrorAudioEngine } from './audioEngine';
import { buildSurvivorRig, buildWardenRig, type HumanoidRig, type WardenRig } from './characterBuilder';
import { buildCampusMaterials, type CampusMaterialLibrary } from './pbrTextures';
import type {
  CameraPerspective,
  CharacterAppearance,
  DifficultyLevel,
  GameSettings,
  InventoryItem,
  MonsterAIState, NetMonsterState, SoloMode,
  NetPlayerState,
  ObjectiveState,
  PlayerHudState,
  RoomSnapshot,
} from './types';
import type { MultiplayerClient } from '../net/multiplayerClient';
import type { ProximityVoiceManager } from '../net/voiceChat';

interface BoxCollider {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  doorId?: string;
  elevatorFloor?: FloorIndex;
}

interface DoorVisual {
  id: string;
  pivot: TransformNode;
  open: boolean;
  locked: boolean;
  targetAngle: number;
}

interface ItemVisual {
  id: string;
  mesh: Mesh;
  light: PointLight | null;
  collected: boolean;
}

interface RemotePeerVisual {
  id: string;
  rig: HumanoidRig;
  targetPos: Vector3;
  targetYaw: number;
  spot: SpotLight;
  state: NetPlayerState;
}

export interface MobileInputState {
  moveX: number;
  moveZ: number;
  lookDeltaX: number;
  lookDeltaY: number;
  sprint: boolean;
  crouch: boolean;
  jumpQueued: boolean;
  droneLift: number;
}

export interface GameEngineCallbacks {
  onHudUpdate: (hud: PlayerHudState) => void;
  onGameEnd: (outcome: 'victory' | 'defeat', stats: { durationSec: number; objectivesCompleted: number; totalObjectives: number; playersCount: number }) => void;
  onEventToast: (message: string) => void;
  onJumpscare?: (intensity: number) => void;
}

function createSoftParticleTexture(scene: Scene, name: string): Texture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255,255,255,0.9)');
  grad.addColorStop(0.5, 'rgba(210,225,245,0.35)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  return new Texture(canvas.toDataURL('image/png'), scene, false, false);
}

export class CampusGameEngine {
  private canvas: HTMLCanvasElement;
  private engine: Engine | WebGPUEngine | null = null;
  private scene: Scene | null = null;
  private materials: CampusMaterialLibrary | null = null;
  private camera: FreeCamera | null = null;
  private flashlight: SpotLight | null = null;
  private flashlightShadows: ShadowGenerator | null = null;
  private hemiLight: HemisphericLight | null = null;
  private moonLight: DirectionalLight | null = null;
  private sanityPipeline: DefaultRenderingPipeline | null = null;
  private smoothedDread = 0;
  private lightCullTimer = 0;
  private rainSystem: ParticleSystem | null = null;
  private dustSystem: ParticleSystem | null = null;
  private zoneLights: Array<{ light: PointLight; baseIntensity: number; flicker: boolean; indoor: boolean; phase: number }> = [];
  private exitBeaconLight: PointLight | null = null;
  private colliders: BoxCollider[] = [];
  private collisionGrid = new Map<number,BoxCollider[]>();
  private indexedCount = -1;
  private readonly emptyCell: BoxCollider[] = [];
  private doors = new Map<string, DoorVisual>();
  private items = new Map<string, ItemVisual>();
  private remotePeers = new Map<string, RemotePeerVisual>();
  private surveillance:'cctv'|'drone'|null=null;
  private cameraIndex=0;
  private dronePosition=new Vector3();
  private droneYaw=0;
  private droneOrigin:DronePoint={x:0,y:0,z:0};
  private droneFloorY=0;
  private droneSpeed=0;
  private droneStatus:FlightResult['status']='Hovering';
  private droneLightOn=true;
  private dronePitch=0;
  private droneCharge=DRONE_SECONDS;
  private scanCooldown=0;
  private surveillanceLight:SpotLight|null=null;
  private droneVisual:TransformNode|null=null;
  private droneRotors:Mesh[]=[];
  private selfRig: HumanoidRig | null = null;
  private wardenRig: WardenRig | null = null;
  private swayTrees: Array<{ node: TransformNode; phase: number }> = [];
  private customAssets: Array<{ dispose: () => void }> = [];
  private tvStaticLights: Array<{ light: PointLight; phase: number }> = [];
  // Working Service Elevator (G to 24F)
  private elevatorCab: TransformNode | null = null;
  private elevatorCabLight: PointLight | null = null;
  private elevatorCabDoors: { left: Mesh; right: Mesh } | null = null;
  private elevatorLandingDoors = new Map<FloorIndex, {left:Mesh;right:Mesh}>();
  private elevatorIndicatorMats = new Map<FloorIndex,PBRMaterial>();
  private lift: LiftState = initialLift();
  private get elevatorY(){return this.lift.y;}
  private get elevatorState(){return this.lift.phase;}
  private liftLockedIn(){return this.isPlayerInElevatorCab() && (this.lift.phase==='closing'||this.lift.phase==='moving');}
  public audio = new HorrorAudioEngine();
  public rendererType = 'WebGL 2';

  private settings: GameSettings;
  private appearance: CharacterAppearance;
  private faceDataUrl: string | null;
  private callbacks: GameEngineCallbacks;
  private multiplayer: MultiplayerClient | null = null;
  private voice: ProximityVoiceManager | null = null;

  // Mode & state
  private active = false;
  private paused = false;
  private isMenuOrbit = true;
  private isMultiplayer = false;
  private difficulty: DifficultyLevel = 'normal';
  private disposed = false;
  private inputBlocked = false;
  private escaped = false;
  private escapeRetrySec = 0;
  private mobileDevice = isMobileDevice();
  private emergencyQuality = false;
  private slowFrameTime = 0;
  private staticArchitecture: Mesh[] = [];
  private originalArchitectureMaterials = new Map<Mesh, PBRMaterial>();
  private liteMaterials = new Map<PBRMaterial, StandardMaterial>();
  private originalBumps = new Map<PBRMaterial, BaseTexture>();
  private adaptiveScale = 1;
  private qualityTimer = 0;

  // Player physics & vitals
  private pos = new Vector3(STATION_POSITIONS.playerSpawn.x, 0, STATION_POSITIONS.playerSpawn.z);
  private velY = 0;
  private grounded = true;
  private yaw = 0;
  private pitch = 0;
  private health = 100;
  private stamina = 100;
  private sanity = 100;
  private battery = 100;
  private flashlightOn = true;
  private crouching = false;
  private sprinting = false;
  private hidingSpotId: string | null = null;
  private preHidePos: Vector3 | null = null;
  private incapacitated = false;
  private perspective: CameraPerspective = 'first';
  private bobTimer = 0;

  // Local objective & inventory state (mirrors server in MP)
  private inventory: InventoryItem[] = [];
  private collectedItemIds = new Set<string>();
  private switchesOn = new Set<string>();
  private circuitSolved = false;
  private powerRestored = false;
  private securityUnlocked = false;
  private exitUnlocked = false;
  private activeNote: {title:string;body:string}|Conversation|null=null;
  private residents=new Map<Person,HumanoidRig>();
  private barrier?:Mesh;
  private reader?:PBRMaterial;
  private gateTime=0;
  private gateSide=0;
  private get hasPass(){return this.inventory.some(i=>i.type==='rfid');}
  private circuitPuzzleOpen = false;
  private elapsedSec = 0;

  // Local solo Warden AI
  private monsterPos = new Vector3(STATION_POSITIONS.wardenSpawn.x, 0, STATION_POSITIONS.wardenSpawn.z);
  private monsterYaw = 0;
  private monsterState: MonsterAIState = 'patrol';
  private mode:SoloMode='survival';
  private hunters:NetMonsterState[]=createHunters();
  private otherRig:WardenRig|null=null;
  private rigOwners=new WeakMap<WardenRig,number>();
  private dragPointer: { id:number; x:number; y:number } | null = null;
  private jumpscareCooldown = 0;
  private jumpscareArmed = true;
  private jumpscareShakeTimer = 0;
  private jumpscareDuration = 0.65;

  // Lightning, LOS & atmospheric timers
  private lightningTimer = 7;
  private lightningFlash = 0;
  private bellTimer = 18;
  private eerieCreakTimer = 11;
  private waterDripTimer = 4.5;
  private windGustTimer = 9;
  private wardenInSight = false;
  private sightIntensity = 0;
  private audioMixTimer = 0;
  private netSendTimer = 0;
  private hudEmitTimer = 0;
  private orbitAngle = 0;
  private fpsSamples: number[] = [];

  // Input
  private keys = new Set<string>();
  private mobileInput: MobileInputState = {
    moveX: 0,
    moveZ: 0,
    lookDeltaX: 0,
    lookDeltaY: 0,
    sprint: false,
    crouch: false,
    jumpQueued: false,
    droneLift:0,
  };
  private unsubMp: (() => void) | null = null;

  constructor(
    canvas: HTMLCanvasElement,
    settings: GameSettings,
    appearance: CharacterAppearance,
    faceDataUrl: string | null,
    callbacks: GameEngineCallbacks,
  ) {
    this.canvas = canvas;
    this.settings = { ...settings };
    this.appearance = { ...appearance };
    this.faceDataUrl = faceDataUrl;
    this.callbacks = callbacks;
  }

  public async init(): Promise<string> {
    // WebGPU first with automatic WebGL 2 fallback
    let engine: Engine | WebGPUEngine | null = null;
    const wantAA = !this.mobileDevice && this.settings.graphics !== 'low';
    if (!this.mobileDevice && typeof navigator !== 'undefined' && 'gpu' in navigator && navigator.gpu) {
      let wgpu: WebGPUEngine | null = null;
      try {
        wgpu = new WebGPUEngine(this.canvas, { antialias: wantAA, adaptToDeviceRatio: false });
        await wgpu.initAsync();
        engine = wgpu;
        this.rendererType = 'WebGPU';
      } catch {
        wgpu?.dispose();
        engine = null;
      }
    }
    if (!engine) {
      engine = new Engine(this.canvas, wantAA, {
        preserveDrawingBuffer: false,
        stencil: true,
        adaptToDeviceRatio: false,
        powerPreference: 'high-performance',
      });
      this.rendererType = engine.webGLVersion >= 2 ? 'WebGL 2' : 'WebGL 1';
    }
    if (this.disposed) { engine.dispose(); return this.rendererType; }
    this.engine = engine;
    this.canvas.addEventListener('webglcontextlost', this.handleContextLost);

    const scene = new Scene(engine);
    scene.clearColor = new Color4(0.025, 0.032, 0.048, 1);
    scene.fogMode = Scene.FOGMODE_EXP2;
    scene.fogColor = new Color3(0.035, 0.042, 0.058);
    scene.fogDensity = 0.028;
    scene.ambientColor = new Color3(0.14, 0.16, 0.2);
    this.scene = scene;
    scene.skipPointerMovePicking = true;
    scene.skipPointerDownPicking = true;
    scene.skipPointerUpPicking = true;

    // Materials
    this.materials = buildCampusMaterials(scene, this.settings.graphics);

    // Base readable moonlight & ambient hemisphere lighting
    this.hemiLight = new HemisphericLight('hemi_campus', new Vector3(0, 1, 0), scene);
    this.hemiLight.diffuse = new Color3(0.32, 0.39, 0.5);
    this.hemiLight.groundColor = new Color3(0.14, 0.13, 0.12);
    this.hemiLight.intensity = 0.55;

    this.moonLight = new DirectionalLight('moon_dir', new Vector3(-0.35, -0.85, 0.4), scene);
    this.moonLight.diffuse = new Color3(0.55, 0.68, 0.88);
    this.moonLight.intensity = 0.42;

    // Main camera (tighter minZ/maxZ dramatically improves depth buffer precision and kills z-fighting)
    const camera = new FreeCamera('player_cam', new Vector3(0, 2.2, -18), scene);
    camera.minZ = 0.22;
    camera.maxZ = 82;
    camera.fov = (this.settings.fov * Math.PI) / 180;
    this.camera = camera;

    // Native WebGPU/WebGL2 post-processing pipeline for low-sanity chromatic aberration, grain & creeping shadows
    try {
      const pipeline = new DefaultRenderingPipeline('campus_sanity_pipeline', false, scene, [camera]);
      pipeline.chromaticAberrationEnabled = true;
      pipeline.chromaticAberration.radialIntensity = 1.65;
      pipeline.chromaticAberration.direction = new Vector2(0, 0);
      pipeline.chromaticAberration.aberrationAmount = 0;

      pipeline.imageProcessingEnabled = true;
      pipeline.imageProcessing.vignetteEnabled = true;
      pipeline.imageProcessing.vignetteBlendMode = ImageProcessingConfiguration.VIGNETTEMODE_MULTIPLY;
      pipeline.imageProcessing.vignetteColor = new Color4(0.02, 0.015, 0.025, 1);
      pipeline.imageProcessing.vignetteWeight = 1.2;
      pipeline.imageProcessing.vignetteStretch = 0;

      pipeline.grainEnabled = true;
      pipeline.grain.animated = true;
      pipeline.grain.intensity = 2;
      this.sanityPipeline = pipeline;
    } catch {
      this.sanityPipeline = null;
    }

    // Dynamic player flashlight beam illuminating real geometry
    const fl = new SpotLight(
      'player_flashlight',
      camera.position.clone(),
      new Vector3(0, 0, 1),
      Math.PI / 3.4,
      8,
      scene,
    );
    fl.diffuse = new Color3(1.0, 0.94, 0.82);
    fl.specular = new Color3(0.95, 0.92, 0.85);
    fl.intensity = 0;
    fl.angle=Math.PI/3.1;
    fl.innerAngle=.38;
    fl.exponent=2;
    fl.falloffType=SpotLight.FALLOFF_STANDARD;
    fl.range = 22;
    fl.renderPriority = 10;
    this.flashlight = fl;

    this.buildCampusGeometry(scene);
    // Other frozen, unparented leaves (floors, ceilings, rails and static decor)
    // are also safe to batch. Never absorb interactive rigs or parented meshes.
    const candidates = new Set(this.staticArchitecture);
    for (const mesh of scene.meshes) {
      if (mesh instanceof Mesh && mesh.isWorldMatrixFrozen && !mesh.parent && mesh.getChildren().length === 0) candidates.add(mesh);
    }
    this.staticArchitecture = batchStaticArchitecture([...candidates]);
    for (const mesh of this.staticArchitecture) {
      if (mesh.material instanceof PBRMaterial && mesh.material.alpha === 1 && !mesh.material.needAlphaBlending()) {
        this.originalArchitectureMaterials.set(mesh, mesh.material);
      }
    }
    this.installFloorCulling(scene);
    this.renderReady=true;
    this.buildParticles(scene);

    // Local player 3D rig (visible in third-person view)
    this.selfRig = buildSurvivorRig(scene, 'self', this.appearance, this.faceDataUrl);
    this.selfRig.root.setEnabled(false);

    // The Warden 3D supernatural rig
    this.wardenRig = buildWardenRig(scene);
    this.wardenRig.root.position.copyFrom(this.monsterPos);

    // Realtime flashlight shadows on high presets; avoid a full extra scene pass on phones.
    try {
      this.flashlightShadows = new ShadowGenerator(512, fl);
      this.flashlightShadows.usePoissonSampling = true;
      this.flashlightShadows.bias = 0.002;
      this.flashlightShadows.normalBias = 0.015;
      for (const mesh of this.wardenRig.root.getChildMeshes()) this.flashlightShadows.addShadowCaster(mesh);
      for (const door of this.doors.values()) for (const mesh of door.pivot.getChildMeshes()) this.flashlightShadows.addShadowCaster(mesh);
    } catch {
      this.flashlightShadows?.dispose();
      this.flashlightShadows = null;
    }

    this.applyGraphicsSettings(this.settings);
    this.bindInputEvents();

    let lastMenuFrame = 0;
    engine.runRenderLoop(() => {
      if (this.disposed || document.hidden || this.paused || (!this.active && !this.isMenuOrbit)) return;
      if (this.mobileDevice && this.isMenuOrbit) {
        const now=performance.now();
        if(now-lastMenuFrame<65)return;
        lastMenuFrame=now;
      }
      const frameTime = Math.max(0, engine.getDeltaTime() / 1000);
      const dt = Math.min(0.12, frameTime);
      this.updateAdaptiveQuality(Math.min(0.25, frameTime), engine.getFps());
      this.update(dt);
      scene.render();
    });

    window.addEventListener('resize', this.handleResize);
    return this.rendererType;
  }

  private handleContextLost = (event: Event): void => {
    event.preventDefault();
    this.clearInput();
    this.callbacks.onEventToast('Graphics context lost. The browser is attempting recovery.');
  };

  private baseScale(): number {
    return renderScale(this.canvas.clientWidth || 800, this.canvas.clientHeight || 450, this.settings.graphics, this.mobileDevice, this.emergencyQuality);
  }

  private liteMode(): boolean {
    return this.emergencyQuality || (this.mobileDevice && this.settings.graphics === 'low');
  }

  private updateAdaptiveQuality(dt: number, fps: number): void {
    if (!this.settings.adaptiveQuality || !this.active || this.paused || !this.engine) return;
    if (dt > 1 / 18) this.slowFrameTime += dt;
    else this.slowFrameTime = Math.max(0, this.slowFrameTime - dt * 2);
    if (!this.emergencyQuality && this.slowFrameTime >= 1.2) {
      this.emergencyQuality = true;
      this.applyRenderTier();
      this.adaptiveScale = Math.max(this.adaptiveScale, this.baseScale());
      this.engine.setHardwareScalingLevel(this.adaptiveScale);
    }
    this.qualityTimer += dt;
    if (this.qualityTimer < 2) return;
    this.qualityTimer = 0;
    if (!Number.isFinite(fps) || fps <= 0) return;
    // Stop downscaling once the short side reaches roughly 144 pixels.
    const shortSide=Math.min(this.canvas.clientWidth || 800,this.canvas.clientHeight || 450);
    const limit = Math.max(this.baseScale(), this.mobileDevice || this.emergencyQuality ? Math.min(4,shortSide/144) : 2.5);
    const next = fps < 25 ? Math.min(limit, this.adaptiveScale + (fps < 18 ? 0.5 : 0.25))
      : fps > 52 ? Math.max(this.baseScale(), this.adaptiveScale - 0.125) : this.adaptiveScale;
    if (next !== this.adaptiveScale) {
      this.adaptiveScale = next;
      this.engine.setHardwareScalingLevel(next);
    }
  }

  private handleResize = (): void => {
    if (!this.engine) return;
    this.adaptiveScale = this.baseScale();
    this.engine.setHardwareScalingLevel(this.adaptiveScale);
    this.engine.resize();
  };

  private addWallBox(
    scene: Scene,
    name: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    mat: PBRMaterial,
    collide = true,
  ): Mesh {
    const mesh = MeshBuilder.CreateBox(name, { width: w, height: h, depth: d }, scene);
    mesh.position.set(x, y, z);
    mesh.material = mat;
    mesh.receiveShadows = true;
    mesh.freezeWorldMatrix();
    this.staticArchitecture.push(mesh);
    if (collide) {
      this.colliders.push({
        minX: x - w / 2,
        maxX: x + w / 2,
        minY: y - h / 2,
        maxY: y + h / 2,
        minZ: z - d / 2,
        maxZ: z + d / 2,
      });
    }
    return mesh;
  }

  private buildCampusGeometry(scene: Scene): void {
    const mats = this.materials!;

    this.addWallBox(scene,'campus_foundation',0,-.22,.9,62.6,.32,44.4,mats.floorConcrete,false);
    // Build each zone floor, ceiling, and subtle zone lighting
    for (const z of CAMPUS_ZONES) {
      if(z.floorY<0) continue; // inaccessible legacy basement geometry intersected the ground slab
      const floorMat =
        z.floorType === 'asphalt'
          ? mats.floorAsphaltWet
          : z.floorType === 'wood'
            ? mats.floorWood
            : z.floorType === 'concrete'
              ? mats.floorConcrete
              : z.floorType === 'metal'
                ? mats.floorMetal
                : mats.floorTile;

      const floor = MeshBuilder.CreateBox(`floor_${z.id}`, { width: z.w, height: 0.2, depth: z.d }, scene);
      floor.position.set(z.x, z.floorY - 0.1, z.z);
      floor.material = floorMat;
      floor.receiveShadows = true;
      floor.freezeWorldMatrix();

      if (!z.outdoor) {
        if (z.id === 'entrance') {
          // Split Entrance ceiling around the open vertical elevator shaft
          const shMinX = ELEVATOR_CONFIG.centerX - ELEVATOR_CONFIG.width / 2;
          const shMaxX = ELEVATOR_CONFIG.centerX + ELEVATOR_CONFIG.width / 2;
          const shMinZ = ELEVATOR_CONFIG.centerZ - ELEVATOR_CONFIG.depth / 2;
          const shMaxZ = ELEVATOR_CONFIG.centerZ + ELEVATOR_CONFIG.depth / 2;
          const minX = z.x - z.w / 2;
          const maxX = z.x + z.w / 2;
          const minZ = z.z - z.d / 2;
          const maxZ = z.z + z.d / 2;
          const addCeilSlice = (id: string, x0: number, x1: number, z0: number, z1: number) => {
            const s = MeshBuilder.CreateBox(`ceil_ent_${id}`, { width: x1 - x0, height: 0.2, depth: z1 - z0 }, scene);
            s.position.set((x0 + x1) / 2, z.ceilingY + 0.1, (z0 + z1) / 2);
            s.material = mats.ceiling;
            s.freezeWorldMatrix();
          };
          addCeilSlice('w', minX, shMinX, minZ, maxZ);
          addCeilSlice('e', shMaxX, maxX, minZ, maxZ);
          addCeilSlice('n', shMinX, shMaxX, shMaxZ, maxZ);
          addCeilSlice('s', shMinX, shMaxX, minZ, shMinZ);
        } else {
          const ceil = MeshBuilder.CreateBox(`ceil_${z.id}`, { width: z.w, height: 0.2, depth: z.d }, scene);
          ceil.position.set(z.x, z.ceilingY + 0.1, z.z);
          ceil.material = mats.ceiling;
          ceil.freezeWorldMatrix();
        }

        // Fluorescent ceiling fixture housing
        const fixture = MeshBuilder.CreateBox(`fix_${z.id}`, { width: 1.5, height: 0.08, depth: 0.28 }, scene);
        fixture.position.set(z.x, z.ceilingY - 0.04, z.z);
        const fixMat = new PBRMaterial(`fix_mat_${z.id}`, scene);
        fixMat.emissiveColor = Color3.FromHexString(z.lightColor).scale(0.65);
        fixMat.albedoColor = Color3.FromHexString('#cbd5e1');
        fixture.material = fixMat;
        this.fixtures.set(fixMat,fixMat.emissiveColor);
        fixture.freezeWorldMatrix();
      }

      const light = new PointLight(`pt_${z.id}`, new Vector3(z.x, z.outdoor ? 6.5 : z.ceilingY - 0.45, z.z), scene);
      light.diffuse = Color3.FromHexString(z.lightColor);
      light.intensity = z.lightIntensity * 1.15;
      light.range = Math.max(z.w, z.d) * 1.15;
      this.zoneLights.push({
        light,
        baseIntensity: light.intensity,
        flicker: Boolean(z.flicker),
        indoor: !z.outdoor,
        phase: Math.random() * 10,
      });
    }

    this.buildGroundArchitecture(scene);

    // Center courtyard weathered monument / campus clock plinth
    this.addWallBox(scene, 'courtyard_plinth', 0, 0.55, 0, 2.4, 1.1, 2.4, mats.wallConcrete);
    const bellObelisk = MeshBuilder.CreateCylinder('courtyard_bell_tower', { diameterTop: 0.7, diameterBottom: 1.0, height: 3.4, tessellation: 8 }, scene);
    bellObelisk.position.set(0, 2.8, 0);
    bellObelisk.material = mats.wallConcrete;
    bellObelisk.freezeWorldMatrix();
    const bronzeBell = MeshBuilder.CreateCylinder('courtyard_bell', { diameterTop: 0.45, diameterBottom: 0.85, height: 0.85, tessellation: 16 }, scene);
    bronzeBell.position.set(0, 4.9, 0);
    bronzeBell.material = mats.generatorRust;
    bronzeBell.freezeWorldMatrix();

    // Environmental furniture & architectural storytelling
    this.buildFurniture(scene);

    // Working Service Elevator, Walkable West Courtyard Staircase, 2F Terrace & Enhanced Surroundings
    this.buildElevatorAndTerrace(scene);
    this.ensureLevels(0);
    this.buildCampusSurroundings(scene);
    this.buildUploadedProps(scene);
    this.buildSurveillance(scene);

    // Cropped wood door texture from user asset (removes white studio edges cleanly)
    const woodDoorTex = this.createCroppedTexture(
      scene,
      'asset_wood_door_tex',
      '/assets/aistudio/image_00a2ed11.png',
      { sx: 0.30, sy: 0.09, sw: 0.355, sh: 0.83 },
      512,
      1024,
      '#3f2d22',
    );
    const woodDoorFaceMat = new PBRMaterial('asset_wood_door_face_mat', scene);
    woodDoorFaceMat.albedoTexture = woodDoorTex;
    woodDoorFaceMat.roughness = 0.56;
    woodDoorFaceMat.metallic = 0.14;
    this.customAssets.push(woodDoorFaceMat);

    // Doors with hinge pivots
    for (const d of CAMPUS_DOORS) {
      const pivot = new TransformNode(`door_pivot_${d.id}`, scene);
      pivot.position.set(d.x - (Math.cos(d.rotationY) * d.width) / 2, d.y, d.z + (Math.sin(d.rotationY) * d.width) / 2);
      pivot.rotation.y = d.rotationY;

      const panel = MeshBuilder.CreateBox(`door_mesh_${d.id}`, { width: d.width - 0.05, height: d.height, depth: 0.14 }, scene);
      panel.parent = pivot;
      panel.position.set(d.width / 2, d.height / 2, 0);
      panel.material = d.id === 'door_entrance_court' ? mats.glassDark : d.isExit || d.requiresPower ? mats.doorMetal : mats.doorWood;
      if(d.id==='door_entrance_court'){
        for(const x of [-d.width/2+0.055,d.width/2-0.055,0]){const frame=MeshBuilder.CreateBox('glass_door_frame_'+x,{width:0.075,height:d.height,depth:0.18},scene);frame.parent=panel;frame.position.x=x;frame.material=mats.doorMetal;}
        for(const y of [-d.height/2+0.045,d.height/2-0.045]){const frame=MeshBuilder.CreateBox('glass_door_rail_'+y,{width:d.width,height:0.09,depth:0.18},scene);frame.parent=panel;frame.position.y=y;frame.material=mats.doorMetal;}
      }

      if (!d.isExit && !d.requiresPower && d.id !== 'door_entrance_court') {
        // Apply crisp upright wooden door face with silver lever handle & hinges on BOTH sides
        for (const side of [-1, 1] as const) {
          const face = MeshBuilder.CreatePlane(`door_face_${d.id}_${side}`, { width: d.width - 0.075, height: d.height - 0.04 }, scene);
          face.parent = panel;
          face.position.set(0, 0, side * 0.082);
          face.rotation.y = side > 0 ? Math.PI : 0;
          face.material = woodDoorFaceMat;
        }
      }

      const handle = MeshBuilder.CreateBox(`door_knob_${d.id}`, { width: 0.12, height: 0.06, depth: 0.24 }, scene);
      handle.parent = panel;
      handle.position.set(d.width * 0.36, -0.1, 0);
      handle.material = mats.generatorRust;

      if (d.isExit) {
        const exitSignMat = new PBRMaterial('exit_sign_mat', scene);
        exitSignMat.emissiveColor = Color3.FromHexString('#dc2626');
        const exitSign = MeshBuilder.CreateBox('exit_sign_box', { width: 1.4, height: 0.36, depth: 0.12 }, scene);
        exitSign.position.set(d.x, d.height + 0.45, d.z - 0.15);
        exitSign.material = exitSignMat;
        this.exitBeaconLight = new PointLight('exit_beacon', new Vector3(d.x, d.height + 0.3, d.z - 1.2), scene);
        this.exitBeaconLight.diffuse = Color3.FromHexString('#dc2626');
        this.exitBeaconLight.intensity = 1.6;
        this.exitBeaconLight.range = 10;
      }

      const cos = Math.abs(Math.cos(d.rotationY));
      this.colliders.push({
        minX: d.x - (cos > 0.5 ? d.width / 2 : 0.25),
        maxX: d.x + (cos > 0.5 ? d.width / 2 : 0.25),
        minY: d.y,
        maxY: d.y + d.height,
        minZ: d.z - (cos > 0.5 ? 0.25 : d.width / 2),
        maxZ: d.z + (cos > 0.5 ? 0.25 : d.width / 2),
        doorId: d.id,
      });

      this.doors.set(d.id, {
        id: d.id,
        pivot,
        open: false,
        locked: d.locked,
        targetAngle: d.rotationY,
      });
    }

    // Hiding spots (lockers & reading desks)
    for (const h of HIDING_SPOTS) {
      if (h.kind === 'locker') {
        const locker = MeshBuilder.CreateBox(`hide_${h.id}`, { width: 0.95, height: 2.15, depth: 0.65 }, scene);
        locker.position.set(h.x, 1.075, h.z);
        locker.rotation.y = h.rotationY;
        locker.material = mats.lockerSteel;
        locker.freezeWorldMatrix();
        this.colliders.push({
          minX: h.x - 0.52,
          maxX: h.x + 0.52,
          minY: 0,
          maxY: 2.15,
          minZ: h.z - 0.42,
          maxZ: h.z + 0.42,
        });
      } else {
        const deskTop = MeshBuilder.CreateBox(`hide_${h.id}`, { width: 2.2, height: 0.12, depth: 1.0 }, scene);
        deskTop.position.set(h.x, 0.78, h.z);
        deskTop.rotation.y = h.rotationY;
        deskTop.material = mats.deskWood;
        deskTop.freezeWorldMatrix();
      }
    }

    // Interactive electrical stations
    // 1. Electrical Engineering Lab circuit breaker panel
    const panelMesh = MeshBuilder.CreateBox('station_circuit', { width: 1.4, height: 1.6, depth: 0.35 }, scene);
    panelMesh.position.set(STATION_POSITIONS.circuitPanel.x, STATION_POSITIONS.circuitPanel.y, STATION_POSITIONS.circuitPanel.z);
    panelMesh.material = mats.hazardStripe;
    const circuitGlow = new PointLight('glow_circuit', new Vector3(STATION_POSITIONS.circuitPanel.x, 1.8, STATION_POSITIONS.circuitPanel.z - 0.8), scene);
    circuitGlow.diffuse = Color3.FromHexString('#38bdf8');
    circuitGlow.intensity = 1.0;
    circuitGlow.range = 6;

    // 2. Generator unit
    const genMesh = MeshBuilder.CreateBox('station_generator', { width: 2.6, height: 1.5, depth: 1.4 }, scene);
    genMesh.position.set(STATION_POSITIONS.generator.x, 0.75, STATION_POSITIONS.generator.z);
    genMesh.material = mats.generatorRust;
    const genGlow = new PointLight('glow_gen', new Vector3(STATION_POSITIONS.generator.x, 1.9, STATION_POSITIONS.generator.z), scene);
    genGlow.diffuse = Color3.FromHexString('#f59e0b');
    genGlow.intensity = 1.2;
    genGlow.range = 7;

    // 3. Wing breaker switches
    for (const sw of [
      { key: 'breakerNorth', pos: STATION_POSITIONS.breakerNorth },
      { key: 'breakerEast', pos: STATION_POSITIONS.breakerEast },
    ]) {
      const box = MeshBuilder.CreateBox(`station_${sw.key}`, { width: 0.65, height: 0.9, depth: 0.25 }, scene);
      box.position.set(sw.pos.x, sw.pos.y, sw.pos.z);
      box.material = mats.hazardStripe;
    }

    // Collectible world items
    for (const item of WORLD_ITEMS) {
      const isCard = item.type.startsWith('keycard');
      const isKey = item.type === 'exit_key';
      const isNote = item.type === 'note';
      const isTool=item.type==='drone'||item.type==='scanner';
      const mesh = isTool ? MeshBuilder.CreateBox('tool_'+item.id,{width:item.type==='drone'?0.54:0.22,height:0.13,depth:0.36},scene) : isCard || isNote
        ? MeshBuilder.CreateBox(`item_${item.id}`, { width: isNote ? 0.32 : 0.28, height: 0.03, depth: isNote ? 0.42 : 0.18 }, scene)
        : isKey
          ? MeshBuilder.CreateTorus(`item_${item.id}`, { diameter: 0.28, thickness: 0.05 }, scene)
          : MeshBuilder.CreateCylinder(`item_${item.id}`, { diameter: item.type === 'fuse' ? 0.14 : 0.26, height: 0.32 }, scene);
      mesh.position.set(item.x, item.y, item.z);

      const mat = new PBRMaterial(`item_mat_${item.id}`, scene);
      mat.albedoColor = Color3.FromHexString(
        isTool ? '#64d9c7' : isCard ? '#38bdf8' : isKey ? '#eab308' : item.type === 'fuse' ? '#f97316' : item.type === 'medkit' ? '#ef4444' : isNote ? '#e5dcc5' : '#22c55e',
      );
      mat.emissiveColor = mat.albedoColor.scale(0.55);
      mat.roughness = 0.32;
      mat.metallic = isKey ? 0.85 : 0.2;
      mesh.material = mat;

      let light: PointLight | null = null;
      if (isCard || isKey || item.type === 'fuse') {
        light = new PointLight(`item_lt_${item.id}`, new Vector3(item.x, item.y + 0.35, item.z), scene);
        light.diffuse = mat.albedoColor;
        light.intensity = 0.45;
        light.range = 4.0;
      }

      if(isTool) {
        const detailMat=new PBRMaterial('tool_detail_'+item.id,scene);detailMat.albedoColor=Color3.FromHexString('#27343c');detailMat.metallic=0.65;detailMat.roughness=0.42;
        if(item.type==='drone')for(const x of [-0.29,0.29])for(const z of [-0.21,0.21]){
          const rotor=MeshBuilder.CreateTorus('pickup_rotor_'+item.id+x+z,{diameter:0.24,thickness:0.028,tessellation:16},scene);rotor.parent=mesh;rotor.position.set(x,0.05,z);rotor.material=detailMat;
        }else{
          const screen=MeshBuilder.CreateBox('scanner_screen',{width:0.15,height:0.012,depth:0.19},scene);screen.parent=mesh;screen.position.y=0.076;screen.material=mat;
        }
      }
      this.items.set(item.id, { id: item.id, mesh, light, collected: false });
    }
  }

  private buildSurveillance(scene:Scene):void {
    const metal=this.materials!.doorMetal;
    const dark=new PBRMaterial('surveillance_housing',scene);dark.albedoColor=Color3.FromHexString('#222b32');dark.roughness=0.5;dark.metallic=0.55;
    const led=new PBRMaterial('surveillance_led',scene);led.albedoColor=Color3.FromHexString('#75e6bc');led.emissiveColor=Color3.FromHexString('#13ed99');
    for(const feed of CAMERA_FEEDS){
      const housing=MeshBuilder.CreateBox('cctv_'+feed.id,{width:0.25,height:0.18,depth:0.42},scene);
      housing.position.set(feed.x,feed.y,feed.z);housing.lookAt(new Vector3(feed.targetX,feed.targetY,feed.targetZ));housing.material=dark;
      const lens=MeshBuilder.CreateCylinder('cctv_lens_'+feed.id,{diameter:0.11,height:0.045,tessellation:12},scene);lens.parent=housing;lens.rotation.x=Math.PI/2;lens.position.z=0.23;lens.material=led;
    }
    const pos=CCTV_CONSOLE;
    this.addWallBox(scene,'security_cctv_console',pos.x,0.45,pos.z-0.7,3.2,0.9,0.65,metal);
    for(let i=0;i<4;i++){
      const monitor=MeshBuilder.CreateBox('security_monitor_'+i,{width:0.71,height:0.48,depth:0.1},scene);monitor.position.set(pos.x+(i-1.5)*0.78,1.35,pos.z-0.82);monitor.material=dark;
      const tex=this.createSignTexture(scene,'cctv_monitor_tex_'+i,'CAM SYSTEM','[ E ] INSPECT','#0a2522','#67d4b5');
      const screenMat=new PBRMaterial('cctv_screen_'+i,scene);screenMat.albedoTexture=tex;screenMat.emissiveTexture=tex;screenMat.emissiveColor=Color3.White().scale(0.55);
      const screen=MeshBuilder.CreatePlane('security_screen_'+i,{width:0.65,height:0.41},scene);screen.position.set(monitor.position.x,1.35,pos.z-0.756);screen.rotation.y=Math.PI;screen.material=screenMat;
    }
    this.surveillanceLight=new SpotLight('recon_illumination',Vector3.Zero(),new Vector3(0,-0.25,1),Math.PI*0.65,1.6,scene);this.surveillanceLight.diffuse=Color3.FromHexString('#b0e5cb');this.surveillanceLight.intensity=0;this.surveillanceLight.range=16;this.surveillanceLight.renderPriority=10;this.surveillanceLight.setEnabled(false);
    const drone=new TransformNode('recon_drone',scene);this.droneVisual=drone;
    const body=MeshBuilder.CreateBox('drone_body',{width:0.32,height:0.13,depth:0.45},scene);body.parent=drone;body.material=dark;
    for(const x of [-0.28,0.28])for(const z of [-0.24,0.24]){
      const arm=MeshBuilder.CreateBox('drone_arm_'+x+z,{width:0.56,height:0.045,depth:0.045},scene);arm.parent=drone;arm.position.set(x/2,0,z);arm.material=metal;
      const rotor=MeshBuilder.CreateTorus('drone_guard_'+x+z,{diameter:0.26,thickness:0.025,tessellation:16},scene);rotor.parent=drone;rotor.position.set(x,0.055,z);rotor.material=metal;
      const blade=MeshBuilder.CreateBox('drone_blade_'+x+z,{width:0.22,height:0.018,depth:0.035},scene);blade.parent=drone;blade.position.copyFrom(rotor.position);blade.material=led;this.droneRotors.push(blade);
    }
    drone.setEnabled(false);
  }
  private closeSurveillance():void {
    if(this.surveillance==='drone'&&this.camera){
      this.camera.maxZ=this.liteMode()?(this.emergencyQuality?25:34):82;
      if(this.scene)this.scene.fogDensity=this.liteMode() ? .049 : .028;
    }
    this.surveillance=null;this.syncAudioState();if(this.camera)this.camera.minZ=0.22;if(this.surveillanceLight){this.surveillanceLight.intensity=0;this.surveillanceLight.setEnabled(false);}this.flashlight?.setEnabled(true);this.droneVisual?.setEnabled(false);this.clearInput();
  }
  public exitSurveillance():void {this.closeSurveillance();this.focusViewport();}
  public selectCamera(index:number):void {
    if(this.surveillance!=='cctv')return;
    this.cameraIndex=(index+CAMERA_FEEDS.length)%CAMERA_FEEDS.length;this.audio.playClick();
  }
  private droneCanOccupy(p:DronePoint):boolean {
    // The quadcopter has its own short collision profile, not the player's body.
    const top=FLOORS.length*FLOOR_HEIGHT;
    const overlaps=(x:number,z:number,w:number,d:number)=>Math.abs(p.x-x)<w/2+DRONE_RADIUS&&Math.abs(p.z-z)<d/2+DRONE_RADIUS;
    const slab=(y:number,h:number)=>p.y>=y-DRONE_HALF_HEIGHT&&p.y<=y+h+DRONE_HALF_HEIGHT;
    if(p.y<top+DRONE_HALF_HEIGHT&&overlaps(LIFT.centerX,LIFT.centerZ,LIFT.width,LIFT.depth))return false;
    if(overlaps(0,-17.5,60,13)){
      const deck=Math.round(p.y/FLOOR_HEIGHT);
      if(deck>=1&&deck<=FLOORS.length&&slab(deck*FLOOR_HEIGHT-.24,.24))return false;
    }
    if(p.y<7){
      for(const z of CAMPUS_ZONES){
        if(z.floorY===0&&!z.outdoor&&slab(z.ceilingY,.2)&&overlaps(z.x,z.z,z.w,z.d))return false;
      }
      for(const s of sites){
        if(s.id!=='sports'&&slab((s.court?6.1:4.5)-.11,.22)&&overlaps(s.x,s.z,s.w+.65,s.d+.65))return false;
      }
    }
    if(Math.abs(p.x)<32&&p.z>-26&&p.z<0&&p.y<top+1)this.ensureLevels(closestFloor(p.y-1.5));
    return !this.collidesAt(p.x,p.z,DRONE_RADIUS,p.y-DRONE_HALF_HEIGHT,DRONE_HALF_HEIGHT*2,0);
  }
  private focusViewport():void {
    // Clicking a HUD button otherwise leaves keyboard focus on the button.
    // Do not depend on pointer lock; drag-look also works in embedded previews.
    this.canvas.focus?.({preventScroll:true});
  }
  public toggleDrone():void {
    if(this.surveillance==='drone'){this.closeSurveillance();this.focusViewport();this.callbacks.onEventToast('Drone recalled.');return;}
    if(!this.active||this.paused||this.inputBlocked||this.escaped||this.incapacitated||this.hidingSpotId||this.isPlayerInElevatorCab()||this.surveillance)return;
    if(!this.inventory.some(i=>i.type==='drone')){this.callbacks.onEventToast('Find the recon drone in Computer Laboratory.');return;}
    if(this.droneCharge<=0){this.callbacks.onEventToast('Drone depleted. Pick up another battery to recharge.');return;}
    this.droneFloorY=FLOORS[closestFloor(this.pos.y)].y;
    if(Math.abs(this.pos.y-this.droneFloorY)>0.65){this.callbacks.onEventToast('Deploy the drone from a level floor or landing.');return;}
    this.droneOrigin={x:this.pos.x,y:this.droneFloorY,z:this.pos.z};
    const launch=findDroneLaunch(this.droneOrigin,this.droneFloorY,this.yaw,p=>this.droneCanOccupy(p),p=>{
      const dx=p.x-this.pos.x,dz=p.z-this.pos.z,steps=Math.max(1,Math.ceil(Math.hypot(dx,dz)/0.08));
      for(let i=0;i<=steps;i++){
        const t=i/steps;
        if(this.collidesAt(this.pos.x+dx*t,this.pos.z+dz*t,0.06,p.y-DRONE_HALF_HEIGHT,DRONE_HALF_HEIGHT*2,0))return false;
      }
      return true;
    });
    if(!launch){this.callbacks.onEventToast('No room to launch. Step away from the wall or furniture.');return;}
    this.dronePosition.set(launch.x,launch.y,launch.z);
    this.droneYaw=this.yaw;this.dronePitch=0.06;
    this.droneSpeed=0;this.droneStatus='Hovering';this.droneLightOn=true;
    this.surveillance='drone';this.syncAudioState();this.clearInput();this.droneVisual?.setEnabled(false);this.focusViewport();
    this.callbacks.onEventToast('Drone airborne.');
  }
  public toggleDroneLight():void {if(this.surveillance==='drone')this.droneLightOn=!this.droneLightOn;}
  public isSurveillanceActive():boolean {return this.surveillance!==null;}
  public scanMotion():void {
    if(!this.active||this.paused||this.incapacitated||this.escaped||this.surveillance)return;
    if(!this.inventory.some(i=>i.type==='scanner')){this.callbacks.onEventToast('Find the motion scanner in EE Lab.');return;}
    if(this.scanCooldown>0){this.callbacks.onEventToast('Scanner cooling down: '+Math.ceil(this.scanCooldown)+'s');return;}
    this.scanCooldown=12;this.audio.playClick();
    const dist=this.hunters.length?Vector3.Distance(this.monsterPos,this.pos):999;
    this.callbacks.onEventToast(dist<=28?'Motion detected · '+Math.round(dist)+'m · '+FLOORS[closestFloor(this.monsterPos.y)].label:'No motion detected within 28m.');
  }
  private updateSurveillance(dt:number):void {
    if(!this.surveillance||!this.camera)return;
    if(this.flashlight?.isEnabled())this.flashlight.setEnabled(false);
    if(this.surveillanceLight&&!this.surveillanceLight.isEnabled())this.surveillanceLight.setEnabled(true);
    if(this.incapacitated||this.escaped||this.health<=0){this.closeSurveillance();return;}
    let eye:Vector3,target:Vector3;
    if(this.surveillance==='cctv'){
      const f=CAMERA_FEEDS[this.cameraIndex];eye=new Vector3(f.x,f.y,f.z);target=new Vector3(f.targetX,f.targetY,f.targetZ);
      // Place the feed beyond the camera housing and glowing lens.
      eye.addInPlace(target.subtract(eye).normalize().scale(0.31));
    }else{
      if(this.mode==='survival')this.droneCharge=Math.max(0,this.droneCharge-dt);
      if(this.droneCharge===0){this.closeSurveillance();this.callbacks.onEventToast('Drone battery depleted.');return;}
      if(!this.inputBlocked){
        const turn=(Number(this.keys.has('KeyL'))-Number(this.keys.has('KeyJ')))*dt*1.8;
        const tilt=(Number(this.keys.has('KeyK'))-Number(this.keys.has('KeyI')))*dt*1.3;
        this.droneYaw+=turn;this.dronePitch=Math.max(-1.54,Math.min(1.54,this.dronePitch+tilt));
        const result=advanceDroneFlight(this.dronePosition,this.droneYaw,readFlightInput(this.keys,this.mobileInput),dt,{
          allowed:p=>this.droneCanOccupy(p)
        });
        this.dronePosition.set(result.position.x,result.position.y,result.position.z);
        this.droneSpeed=result.speed;this.droneStatus=result.status;
      }
      const p=this.dronePosition;
      const distance=Math.hypot(p.x,p.y,p.z);
      this.camera.maxZ=Math.max(150,distance+130);
      if(this.scene)this.scene.fogDensity=Math.min(this.scene.fogDensity,1.3/(distance+45));
      const dir=new Vector3(Math.sin(this.droneYaw)*Math.cos(this.dronePitch),-Math.sin(this.dronePitch),Math.cos(this.droneYaw)*Math.cos(this.dronePitch));
      // Hide the locally piloted body from its own nose camera to eliminate prop clipping.
      eye=p.clone();target=eye.add(dir);
    }
    this.camera.position.copyFrom(eye);this.camera.setTarget(target);this.camera.fov=1.33;
    this.camera.minZ=this.surveillance==='drone'?0.06:0.22;
    if(this.surveillanceLight){this.surveillanceLight.position.copyFrom(eye);this.surveillanceLight.direction=target.subtract(eye).normalize();this.surveillanceLight.intensity=this.surveillance==='drone'?(this.droneLightOn?3.6:0):2;}
    if(this.selfRig){this.selfRig.root.setEnabled(true);this.selfRig.root.position.copyFrom(this.pos);this.selfRig.root.rotation.y=this.yaw;this.selfRig.animate(dt,{moving:false,sprinting:false,crouching:this.crouching,incapacitated:this.incapacitated,flashlightOn:this.flashlightOn});}
  }

  private buildFurniture(scene: Scene): void {
    const mats = this.materials!;
    const addDesk = (name: string, x: number, z: number, w = 1.6, d = 0.8) => {
      this.addWallBox(scene, name, x, 0.4, z, w, 0.8, d, mats.deskWood, true);
    };

    // Engineering classroom desks
    addDesk('eng_d1', -25.2, -6.0, 2.0, 0.9);
    addDesk('eng_d2', -22.2, -8.2, 1.8, 0.8);
    addDesk('eng_d3', -22.2, -3.5, 1.8, 0.8);

    // EE Lab workbenches
    addDesk('ee_b1', -24.5, 6.2, 2.4, 1.0);
    addDesk('ee_b2', -21.8, 3.5, 1.8, 0.9);

    // Computer lab rows
    addDesk('comp_r1', 24.5, -6.5, 2.6, 0.9);
    addDesk('comp_r2', 24.5, -3.2, 2.6, 0.9);

    // Administration desk
    addDesk('admin_d1', -17.0, -16.8, 2.4, 1.0);

    // Security office console
    addDesk('sec_d1', 17.0, -17.2, 2.4, 0.9);

    // Clinic examination table
    addDesk('clinic_bed', 24.0, 14.8, 2.2, 1.0);

    // Library bookshelves
    this.addWallBox(scene, 'lib_shelf_1', -13.0, 1.4, 15.0, 0.55, 2.8, 4.2, mats.wallWood, true);
    this.addWallBox(scene, 'lib_shelf_2', -7.2, 1.4, 15.0, 0.55, 2.8, 4.2, mats.wallWood, true);

    // Canteen dining tables
    addDesk('cant_t1', 8.5, 16.5, 2.6, 1.1);
    addDesk('cant_t2', 3.5, 18.8, 2.2, 1.0);

    // Storage shelves
    addDesk('stor_r1', -24.5, 17.5, 2.2, 0.9);
  }

  private createSignTexture(scene: Scene, name: string, label: string, sub: string, bg: string, accent: string): DynamicTexture {
    const scale=this.mobileDevice ? .5 : 1;
    const tex = new DynamicTexture(name, { width: 512*scale, height: 128*scale }, scene, true);
    const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
    ctx.scale(scale,scale);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 512, 128);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, 496, 112);
    ctx.fillStyle = '#f1f5f9';
    ctx.font = 'bold 42px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(label, 256, 62,484);
    ctx.fillStyle = accent;
    ctx.font = '600 24px monospace';
    ctx.fillText(sub, 256, 100,484);
    tex.update();
    return tex;
  }

  private createCroppedTexture(
    scene: Scene,
    name: string,
    url: string,
    crop: { sx: number; sy: number; sw: number; sh: number },
    width: number,
    height: number,
    fallbackHex = '#1f2329',
  ): DynamicTexture {
    if(this.liteMode()){
      width=Math.max(1,Math.floor(width/2));
      height=Math.max(1,Math.floor(height/2));
    }
    const tex = new DynamicTexture(name, { width, height }, scene, true);
    const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
    ctx.fillStyle = fallbackHex;
    ctx.fillRect(0, 0, width, height);
    tex.update();

    const img = new Image();
    img.onload = () => {
      if (this.disposed) return;
      try {
        const sx = Math.max(0, Math.floor(img.naturalWidth * crop.sx));
        const sy = Math.max(0, Math.floor(img.naturalHeight * crop.sy));
        const sw = Math.max(1, Math.floor(img.naturalWidth * crop.sw));
        const sh = Math.max(1, Math.floor(img.naturalHeight * crop.sh));
        ctx.clearRect(0, 0, width, height);
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, width, height);
        tex.update();
      } catch {
        // Keep fallback color if draw fails
      }
    };
    img.src = url;
    this.customAssets.push(tex);
    return tex;
  }

  private createNoticeBoardTexture(scene: Scene, name: string): DynamicTexture {
    const tex = new DynamicTexture(name, { width: 512, height: 256 }, scene, true);
    const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
    ctx.fillStyle = '#573d29';
    ctx.fillRect(0, 0, 512, 256);
    const papers = [
      { x: 24, y: 24, w: 120, h: 150, c: '#e8e0cf', t: 'BSEE 1B' },
      { x: 168, y: 36, w: 145, h: 120, c: '#d8e4ea', t: 'LAB SCHED' },
      { x: 342, y: 22, w: 135, h: 165, c: '#f2dec2', t: 'MIDNIGHT' },
      { x: 112, y: 175, w: 120, h: 60, c: '#ead3d1', t: 'WARNING' },
      { x: 265, y: 172, w: 150, h: 66, c: '#e2e8e0', t: 'EXIT MAP' },
    ];
    for (const p of papers) {
      ctx.fillStyle = p.c;
      ctx.fillRect(p.x, p.y, p.w, p.h);
      ctx.fillStyle = '#991b1b';
      ctx.beginPath();
      ctx.arc(p.x + p.w / 2, p.y + 10, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1f2937';
      ctx.font = 'bold 14px monospace';
      ctx.fillText(p.t, p.x + 12, p.y + 38);
      ctx.fillStyle = 'rgba(31,41,55,0.4)';
      for (let ly = 54; ly < p.h - 14; ly += 14) {
        ctx.fillRect(p.x + 12, p.y + ly, p.w - 24, 3);
      }
    }
    tex.update();
    return tex;
  }

  /** Wall masonry uses the same apertures as the door/window geometry. */
  private buildApertureWall(scene:Scene,id:string,axis:'x'|'z',fixed:number,start:number,end:number,base:number,top:number,mat:PBRMaterial,openings:WallOpening[],thickness=0.28):void {
    const mats=this.materials!;
    const box=(name:string,a:number,b:number,lo:number,hi:number,depth:number,material:PBRMaterial,collide=true,offset=0)=>{
      if(b-a<0.001||hi-lo<0.001)return;
      this.addWallBox(scene,id+'_'+name,axis==='x'?(a+b)/2:fixed+offset,(lo+hi)/2,axis==='z'?(a+b)/2:fixed+offset,axis==='x'?b-a:depth,hi-lo,axis==='z'?b-a:depth,material,collide);
    };
    wallRectangles(start,end,base,top,openings).forEach((r,i)=>box('masonry_'+i,r.start,r.end,r.bottom,r.top,thickness,mat));
    // Each opening has a real frame, lintel and (for a window) a transparent collision pane.
    openings.forEach((o,i)=>{
      const a=o.center-o.width/2,b=o.center+o.width/2;
      if(o.kind==='arch')return;
      const trim=0.065, frameDepth=thickness+0.06;
      box('jamb_l_'+i,a-trim,a+0.012,o.bottom,o.top,frameDepth,mats.doorMetal,false);
      box('jamb_r_'+i,b-0.012,b+trim,o.bottom,o.top,frameDepth,mats.doorMetal,false);
      box('lintel_'+i,a-trim,b+trim,o.top-0.015,o.top+trim,frameDepth,mats.doorMetal,false);
      if(o.kind==='window'){
        box('sill_'+i,a-0.10,b+0.10,o.bottom-0.08,o.bottom+trim,frameDepth+0.10,mats.wallConcrete,false);
        box('glass_'+i,a+trim,b-trim,o.bottom+trim,o.top-trim,0.045,mats.glassDark,true);
        box('mullion_'+i,o.center-0.032,o.center+0.032,o.bottom,o.top,frameDepth,mats.doorMetal,false);
        box('transom_'+i,a,b,(o.bottom+o.top)/2-0.03,(o.bottom+o.top)/2+0.03,frameDepth,mats.doorMetal,false);
        // Solid sill-to-header area blocks traversal through the glass and frame edges.
        const minX=axis==='x'?a:fixed-0.09,maxX=axis==='x'?b:fixed+0.09;
        const minZ=axis==='z'?a:fixed-0.09,maxZ=axis==='z'?b:fixed+0.09;
        this.colliders.push({minX,maxX,minZ,maxZ,minY:o.bottom,maxY:o.top});
      }
    });
  }

  private buildGroundArchitecture(scene:Scene):void {
    const m=this.materials!;
    for (const w of GROUND_WALLS) {
      this.buildApertureWall(scene,w.id,w.axis,w.fixed,w.a,w.b,0,w.h,m[w.mat],w.openings);
    }
    this.addWallBox(scene,'grounds',0,-.2,0,2*EAST,.24,2*NORTH,m.floorAsphaltWet,false);
    for(const path of walks)this.addWallBox(scene,'walk',path.x,-.065,path.z,path.w,.09,path.d,m.floorConcrete,false);
    for(const s of sites){
      const {id,x,z,w,d}=s;
      this.addWallBox(scene,id+'_deck',x,-.055,z,w,.11,d,s.court?m.floorWood:m.floorTile,false);
      if(id!=='sports')this.addWallBox(scene,id+'_roof',x,s.court?6.1:4.5,z,w+.65,.22,d+.65,m.wallConcrete,false);
      if(s.court){
        for(const k of [-1,1]){
          if(id==='covered')for(const j of [-1,1])this.addWallBox(scene,'support',x+k*(w/2-.2),3,z+j*(d/2-.2),.4,6,.4,m.doorMetal);
          this.addWallBox(scene,'baseline',x+k*(w/2-1),.014,z,.11,.025,d-2,m.wallConcrete,false);
          this.addWallBox(scene,'sideline',x,.014,z+k*(d/2-1),w-2,.025,.11,m.wallConcrete,false);
        }
        this.addWallBox(scene,'halfway',x,.014,z,.11,.025,d-2,m.wallConcrete,false);
      }else{
        for(const k of [-1,1])for(const j of [-1,1]){
          this.addWallBox(scene,id+'_desk',x+k*4,.42,z+j*3,3,.84,1,m.deskWood);
          this.addWallBox(scene,id+'_locker',x+k*(w/2-.65),1.1,z+j*3,.85,2.2,3,m.lockerSteel);
        }
        const face=Math.sign(z);
        const sign=MeshBuilder.CreatePlane(id+'_sign',{width:4.4,height:.87},scene);
        sign.position.set(x,3.81,z-face*(d/2+.18));
        sign.rotation.y=face>0?0:Math.PI;
        const mat=new PBRMaterial(id+'_signmat',scene);
        mat.emissiveTexture=this.createSignTexture(scene,id+'_label',s.name.toUpperCase(),'UNIVERSITY  /  '+id.toUpperCase(),'#102933','#66d5bd');
        mat.emissiveColor=Color3.White().scale(.6);
        mat.albedoColor=Color3.Black();sign.material=mat;sign.freezeWorldMatrix();
      }
    }
    this.barrier=MeshBuilder.CreateBox('rfid_barrier',{width:gate.half*2,height:3.18,depth:.15},scene);
    this.barrier.position.set(gate.x,1.59,gate.z);
    this.barrier.material=m.doorMetal;
    this.reader=new PBRMaterial('reader_led',scene);
    this.reader.emissiveColor=Color3.FromHexString('#ff7733');
    for(const side of [-1,1]){
      this.addWallBox(scene,'rfid_reader',gate.x+1.84,1.3,gate.z+side*.24,.32,.45,.2,this.reader,false);
      const placard=MeshBuilder.CreatePlane('gate_label',{width:3.9,height:.84},scene);
      placard.position.set(gate.x,3.79,gate.z+side*.18);
      placard.rotation.y=side<0?0:Math.PI;
      const mat=new PBRMaterial('gate_label_'+side,scene);
      mat.emissiveTexture=this.createSignTexture(scene,'rfid_'+side,side<0?'CAMPUS ENTRY':'CAMPUS EXIT','RFID   /   SECURITY','#0b2431','#74e8da');
      mat.emissiveColor=Color3.White();mat.albedoColor=Color3.Black();placard.material=mat;
    }
    // Columns keep the open courtyard circulation readable.
    for(const pz of [-8,0,8])for(const x of [-11,11])this.addWallBox(scene,'arcade_column_'+x+'_'+pz,x,2,pz,0.55,4,0.55,m.wallConcrete);
  }

  private builtLevels=new Set<number>();
  private buildUpperStoreys(scene:Scene, level:number):void {
    const m=this.materials!;
    const b=BUILDING_BOUNDS,sh=SHAFT_BOUNDS;
    const slab=(id:string,x0:number,x1:number,z0:number,z1:number,y:number)=>{
      if(x1<=x0||z1<=z0)return;
      this.addWallBox(scene,id,(x0+x1)/2,y-0.12,(z0+z1)/2,x1-x0,0.24,z1-z0,m.floorConcrete,false);
    };
    const glass=(center:number,width=2.25):WallOpening=>({center,width,bottom:1.05,top:3.05,kind:'window'});
    for(const f of [FLOORS[level]]){
      const y=f.y,prefix='level_'+f.index;
      // All deck slabs have a real open shaft, not a ceiling across the elevator.
      slab(prefix+'_west',b.minX,sh.minX,b.minZ,b.maxZ,y);
      slab(prefix+'_east',sh.maxX,b.maxX,b.minZ,b.maxZ,y);
      slab(prefix+'_north',sh.minX,sh.maxX,sh.maxZ,b.maxZ,y);
      slab(prefix+'_south',sh.minX,sh.maxX,b.minZ,sh.minZ,y);
      const wall=(id:string,axis:'x'|'z',fixed:number,a:number,c:number,holes:WallOpening[]=[],mat=m.wallConcrete)=>{
        this.buildApertureWall(scene,prefix+'_'+id,axis,fixed,a,c,y,y+FLOOR_HEIGHT,mat,holes.map(o=>({...o,bottom:o.bottom+y,top:o.top+y})),0.26);
      };
      const rooms=UPPER_ROOMS.filter(r=>r.floor===f.index);
      wall('rear','x',b.minZ,b.minX,b.maxX,rooms.map(r=>glass(r.doorX,2.6)));
      for(const [side,x] of [['west',b.minX],['east',b.maxX]] as const)
        wall(side,'z',x,b.minZ,b.maxZ,[glass(-20.5),glass(-13.7)]);
      // Fully enclosed perimeter except the switchback landing. Debris is decorative.
      wall('court_front','x',b.maxZ,b.minX,b.maxX,[
        {center:(STAIR_BOUNDS.minX+STAIR_BOUNDS.maxX)/2,width:STAIR_BOUNDS.maxX-STAIR_BOUNDS.minX,bottom:0,top:3.3,kind:'arch'},
        ...[-26,-20,-14,-2,4,10,16,22,27].map(x=>glass(x,2.65))]);
      for(const [side,start,end] of [['west',b.minX,3.65],['east',8,b.maxX]] as const)
        wall('room_front_'+side,'x',-16.7,start,end,rooms.filter(r=>r.doorX>start&&r.doorX<end)
          .map(r=>({center:r.doorX,width:1.77,bottom:0,top:2.51,kind:'door'})),m.wallHall);
      for(const x of [-20,-10.8,-3,3.65,8,19])wall('partition_'+x,'z',x,b.minZ,-16.7,[],m.wallHall);
      wall('lift_back','x',sh.minZ-.15,3.65,8);
      // Recessed chipped plaster, exposed concrete and fragments along the two end walls.
      for(const side of [-1,1]){
        const x=side*29.80;
        for(let j=0;j<8;j++){
          const h=.15+((f.index*7+j*13)%9)*.075;
          this.addWallBox(scene,prefix+'_spall_'+side+'_'+j,x,y+h/2,-16.25+j*.33,.15,h,.33,m.generatorRust,false);
          this.addWallBox(scene,prefix+'_chip_'+side+'_'+j,x-side*(.12+(j%3)*.14),y+.045,-16.35+j*.36,.15+j%2*.09,.09,.18,m.wallConcrete,false);
        }
      }
      // Real interior furniture on every upper level; preserve clear door and lift corridors.
      for(const r of rooms){
        const cx=(r.minX+r.maxX)/2;
        for(let i=0;i<2;i++) {
          const x=cx+(i===0?-1.5:1.5);
          this.addWallBox(scene,prefix+'_'+r.id+'_desk_'+i,x,y+0.43,-19.35,1.45,0.86,0.8,m.deskWood);
          this.addWallBox(scene,prefix+'_'+r.id+'_locker_'+i,r.minX+0.44,y+1.05,-18.7-i*0.95,0.62,2.1,0.75,m.lockerSteel);
        }
        const signTex=this.createSignTexture(scene,prefix+'_room_sign_'+r.id,r.name.toUpperCase(),f.label+' · AFTER HOURS','#171b21','#d19b61');
        const signMat=new PBRMaterial(prefix+'_room_signmat_'+r.id,scene);
        signMat.albedoTexture=signTex;signMat.emissiveTexture=signTex;signMat.emissiveColor=Color3.White().scale(0.45);
        const sign=MeshBuilder.CreatePlane(prefix+'_room_sign_'+r.id,{width:2.4,height:0.35},scene);
        sign.position.set(r.doorX,y+2.8,-16.53);sign.rotation.y=Math.PI;sign.material=signMat;
      }
      for(const x of [-23,-14,-7,0,7,15,24]){
        const fixture=this.addWallBox(scene,prefix+'_tube_'+x,x,y+3.55,-14.4,1.4,0.08,0.22,m.doorMetal,false);
        if(this.mobileDevice||Math.abs(x)>10)continue;
        const light=new PointLight(prefix+'_light_'+x,new Vector3(x,y+3.3,-14.4),scene);
        light.diffuse=Color3.FromHexString(f.index===3?'#b9c9dd':'#d9c7a9');
        light.intensity=0.8;light.range=9;
        this.zoneLights.push({light,baseIntensity:0.8,flicker:true,indoor:true,phase:f.index+x});
        fixture.receiveShadows=true;
      }
      for(const x of [-10.55,10.55])this.addWallBox(scene,prefix+'_column_'+x,x,y+FLOOR_HEIGHT/2,-11.18,0.46,FLOOR_HEIGHT,0.46,m.wallConcrete);
    }
    // Cap the tower with roof and an exterior concrete band at each level.
    if(level===TOP_FLOOR)slab('academic_roof',b.minX,b.maxX,b.minZ,b.maxZ,FLOORS[TOP_FLOOR].y+FLOOR_HEIGHT);
    for(const f of [FLOORS[level]])this.addWallBox(scene,'facade_band_'+f.index,0,f.y-0.18,b.maxZ,60,0.32,0.35,m.wallConcrete,false);
  }

  private buildElevatorAndTerrace(scene: Scene): void {
    const mats = this.materials!;
    const ec = ELEVATOR_CONFIG;
    const shMinX = ec.centerX - ec.width / 2;
    const shMaxX = ec.centerX + ec.width / 2;
    const shMinZ = ec.centerZ - ec.depth / 2;
    const shMaxZ = ec.centerZ + ec.depth / 2;

    const steelDark = new PBRMaterial('elev_steel_dark', scene);
    steelDark.albedoColor = Color3.FromHexString('#2b3138');
    steelDark.metallic = 0.85;
    steelDark.roughness = 0.34;

    const steelDoorMat = new PBRMaterial('elev_steel_door', scene);
    steelDoorMat.albedoColor = Color3.FromHexString('#6b7280');
    steelDoorMat.metallic = 0.9;
    steelDoorMat.roughness = 0.28;

    // Uploaded brushed steel elevator doors, textured metallic cab walls & illuminated button console
    const elevDoorLeftTex = this.createCroppedTexture(
      scene,
      'asset_elev_door_l',
      '/assets/aistudio/image_08a368a6.png',
      { sx: 0.358, sy: 0.08, sw: 0.148, sh: 0.9 },
      256,
      512,
      '#7a8086',
    );
    const elevDoorRightTex = this.createCroppedTexture(
      scene,
      'asset_elev_door_r',
      '/assets/aistudio/image_08a368a6.png',
      { sx: 0.508, sy: 0.08, sw: 0.148, sh: 0.9 },
      256,
      512,
      '#7a8086',
    );
    const elevWallTex = this.createCroppedTexture(
      scene,
      'asset_elev_wall',
      '/assets/aistudio/image_08a368a6.png',
      { sx: 0.0, sy: 0.05, sw: 0.22, sh: 0.9 },
      512,
      512,
      '#4f5256',
    );
    const elevConsoleTex = this.createCroppedTexture(
      scene,
      'asset_elev_console',
      '/assets/aistudio/image_08a368a6.png',
      { sx: 0.66, sy: 0.2, sw: 0.095, sh: 0.55 },
      128,
      512,
      '#26292e',
    );
    const elevDoorLeftMat = new PBRMaterial('asset_elev_door_l_mat', scene);
    elevDoorLeftMat.albedoTexture = elevDoorLeftTex;
    elevDoorLeftMat.metallic = 0.86;
    elevDoorLeftMat.roughness = 0.26;
    const elevDoorRightMat = new PBRMaterial('asset_elev_door_r_mat', scene);
    elevDoorRightMat.albedoTexture = elevDoorRightTex;
    elevDoorRightMat.metallic = 0.86;
    elevDoorRightMat.roughness = 0.26;
    const elevWallPanelMat = new PBRMaterial('asset_elev_wall_mat', scene);
    elevWallPanelMat.albedoTexture = elevWallTex;
    elevWallPanelMat.metallic = 0.72;
    elevWallPanelMat.roughness = 0.34;
    const elevConsoleMat = new PBRMaterial('asset_elev_console_mat', scene);
    elevConsoleMat.albedoTexture = elevConsoleTex;
    elevConsoleMat.emissiveTexture = elevConsoleTex;
    elevConsoleMat.emissiveColor = Color3.FromHexString('#ffffff').scale(0.55);
    this.customAssets.push(elevDoorLeftMat, elevDoorRightMat, elevWallPanelMat, elevConsoleMat);



    // --- VERTICAL ELEVATOR SHAFT FRAME (spans Ground y=0 -> Upper Ceiling y=7.8) ---
    const shaftH = FLOORS[TOP_FLOOR].y + FLOOR_HEIGHT;
    // Left, Right, Back solid shaft walls (both floors)
    const addShaftWall = (id: string, x: number, z: number, w: number, d: number) => {
      const wall = MeshBuilder.CreateBox(`elev_shaft_${id}`, { width: w, height: shaftH, depth: d }, scene);
      wall.position.set(x, shaftH / 2, z);
      wall.material = steelDark;
      wall.freezeWorldMatrix();
      this.colliders.push({
        minX: x - w / 2,
        maxX: x + w / 2,
        minY: 0,
        maxY: shaftH,
        minZ: z - d / 2,
        maxZ: z + d / 2,
      });
    };
    addShaftWall('west', shMinX - 0.12, ec.centerZ, 0.24, ec.depth + 0.24);
    addShaftWall('east', shMaxX + 0.12, ec.centerZ, 0.24, ec.depth + 0.24);
    addShaftWall('back', ec.centerX, shMinZ - 0.12, ec.width + 0.24, 0.24);

    // Shaft top roof cap
    const shaftCap = MeshBuilder.CreateBox('elev_shaft_cap', { width: ec.width + 0.5, height: 0.3, depth: ec.depth + 0.5 }, scene);
    shaftCap.position.set(ec.centerX, shaftH, ec.centerZ);
    shaftCap.material = steelDark;
    shaftCap.freezeWorldMatrix();

    // Vertical hoist cables visible inside the shaft
    for (const cx of [-0.55, 0.55]) {
      const cable = MeshBuilder.CreateCylinder(`elev_cable_${cx}`, { diameter: 0.04, height: shaftH }, scene);
      cable.position.set(ec.centerX + cx, shaftH / 2, ec.centerZ - 0.65);
      cable.material = steelDoorMat;
      cable.freezeWorldMatrix();
    }

    // Front portal jambs + floor door headers + sliding landing doors + call buttons on every floor
    for (const floor of FLOORS) {
      const fl = floor.index;
      const baseY = floor.y;
      // Left & Right front jamb walls framing the doorway
      const jambW = (ec.width - ec.doorWidth) / 2;
      for (const side of [-1, 1] as const) {
        const jx = ec.centerX + side * (ec.doorWidth / 2 + jambW / 2);
        const jamb = MeshBuilder.CreateBox(`elev_jamb_${fl}_${side}`, { width: jambW + 0.15, height: FLOOR_HEIGHT, depth: 0.24 }, scene);
        jamb.position.set(jx, baseY + FLOOR_HEIGHT / 2, ec.doorZ);
        jamb.material = steelDark;
        jamb.freezeWorldMatrix();
        this.colliders.push({
          minX: jx - jambW / 2 - 0.08,
          maxX: jx + jambW / 2 + 0.08,
          minY: baseY,
          maxY: baseY + FLOOR_HEIGHT,
          minZ: ec.doorZ - 0.14,
          maxZ: ec.doorZ + 0.14,
        });
      }
      // Header lintel above doorway
      const lintelH = FLOOR_HEIGHT - ec.doorHeight;
      const lintel = MeshBuilder.CreateBox(`elev_lintel_${fl}`, { width: ec.width + 0.24, height: lintelH, depth: 0.26 }, scene);
      lintel.position.set(ec.centerX, baseY + ec.doorHeight + lintelH / 2, ec.doorZ);
      lintel.material = steelDark;
      lintel.freezeWorldMatrix();

      // Floor indicator sign above elevator door
      const signTex = this.createSignTexture(
        scene,
        `elev_sign_tex_${fl}`,
        'SERVICE LIFT',
        floor.label + ' · ' + floor.name.toUpperCase(),
        '#11161d',
        '#f59e0b',
      );
      const signMat = new PBRMaterial(`elev_sign_mat_${fl}`, scene);
      signMat.albedoTexture = signTex;
      signMat.emissiveTexture = signTex;
      signMat.emissiveColor = Color3.FromHexString('#ffffff').scale(0.55);
      const signPlane = MeshBuilder.CreatePlane(`elev_sign_${fl}`, { width: 1.85, height: 0.46 }, scene);
      signPlane.position.set(ec.centerX, baseY + ec.doorHeight + 0.34, ec.doorZ + 0.16);
      signPlane.rotation.y = Math.PI;
      signPlane.material = signMat;

      // Exterior illuminated button console (matching user's elevator asset)
      const extConsole = MeshBuilder.CreatePlane(`elev_ext_console_${fl}`, { width: 0.36, height: 1.65 }, scene);
      extConsole.position.set(ec.centerX - ec.doorWidth / 2 - 0.24, baseY + 1.28, ec.doorZ + 0.14);
      extConsole.rotation.y = Math.PI;
      extConsole.material = elevConsoleMat;

      // Exterior call button housing + glowing amber lamp
      const callPos = {x:LIFT_CALL_X,y:baseY+1.25,z:LIFT_CALL_Z};
      const callBox = MeshBuilder.CreateBox(`elev_call_${fl}`, { width: 0.22, height: 0.36, depth: 0.1 }, scene);
      callBox.position.set(callPos.x, callPos.y, callPos.z);
      callBox.material = steelDark;
      const indMat = new PBRMaterial(`elev_ind_${fl}`, scene);
      indMat.albedoColor = Color3.FromHexString('#f59e0b');
      indMat.emissiveColor = Color3.FromHexString(fl === 0 ? '#22c55e' : '#f59e0b');
      const btn = MeshBuilder.CreateCylinder(`elev_btn_${fl}`, { diameter: 0.08, height: 0.06 }, scene);
      btn.rotation.x = Math.PI / 2;
      btn.position.set(callPos.x, callPos.y, callPos.z + 0.06);
      btn.material = indMat;
      this.elevatorIndicatorMats.set(fl,indMat);

      // Landing double sliding doors with brushed stainless steel faces
      const halfDoorW = ec.doorWidth / 2;
      const leftDoor = MeshBuilder.CreateBox(`elev_ldoor_l_${fl}`, { width: halfDoorW, height: ec.doorHeight, depth: 0.08 }, scene);
      leftDoor.position.set(ec.centerX - halfDoorW / 2, baseY + ec.doorHeight / 2, ec.doorZ + 0.04);
      leftDoor.material = steelDoorMat;
      const leftFace = MeshBuilder.CreatePlane(`elev_ldoor_lf_${fl}`, { width: halfDoorW, height: ec.doorHeight }, scene);
      leftFace.parent = leftDoor;
      leftFace.position.z = 0.044;
      leftFace.rotation.y = Math.PI;
      leftFace.material = elevDoorLeftMat;

      const rightDoor = MeshBuilder.CreateBox(`elev_ldoor_r_${fl}`, { width: halfDoorW, height: ec.doorHeight, depth: 0.08 }, scene);
      rightDoor.position.set(ec.centerX + halfDoorW / 2, baseY + ec.doorHeight / 2, ec.doorZ + 0.04);
      rightDoor.material = steelDoorMat;
      const rightFace = MeshBuilder.CreatePlane(`elev_ldoor_rf_${fl}`, { width: halfDoorW, height: ec.doorHeight }, scene);
      rightFace.parent = rightDoor;
      rightFace.position.z = 0.044;
      rightFace.rotation.y = Math.PI;
      rightFace.material = elevDoorRightMat;

      this.elevatorLandingDoors.set(fl,{ left: leftDoor, right: rightDoor });

      // Dynamic shaft doorway collider (passable only when cab is docked at this floor and open)
      this.colliders.push({
        minX: ec.centerX - ec.doorWidth / 2,
        maxX: ec.centerX + ec.doorWidth / 2,
        minY: baseY,
        maxY: baseY + ec.doorHeight,
        minZ: ec.doorZ - 0.12,
        maxZ: ec.doorZ + 0.12,
        elevatorFloor: fl,
      });
    }

    // --- MOVING ELEVATOR CAB ---
    const cab = new TransformNode('elevator_cab', scene);
    cab.position.set(ec.centerX, ec.groundY, ec.centerZ);
    this.elevatorCab = cab;

    const cabFloor = MeshBuilder.CreateBox('elev_cab_floor', { width: ec.width - 0.08, height: 0.14, depth: ec.depth - 0.08 }, scene);
    cabFloor.parent = cab;
    cabFloor.position.set(0, -0.07, 0);
    cabFloor.material = mats.floorMetal;

    const cabCeil = MeshBuilder.CreateBox('elev_cab_ceil', { width: ec.width - 0.08, height: 0.12, depth: ec.depth - 0.08 }, scene);
    cabCeil.parent = cab;
    cabCeil.position.set(0, ec.height - 0.12, 0);
    cabCeil.material = steelDark;

    // Ribbed metallic textured cab interior walls from user's elevator asset
    const wLeft = MeshBuilder.CreateBox('elev_cab_w_l', { width: 0.08, height: ec.height - 0.16, depth: ec.depth - 0.12 }, scene);
    wLeft.parent = cab;
    wLeft.position.set(-ec.width / 2 + 0.08, (ec.height - 0.16) / 2, 0);
    wLeft.material = elevWallPanelMat;
    const wRight = wLeft.clone('elev_cab_w_r');
    wRight.parent = cab;
    wRight.position.x = ec.width / 2 - 0.08;
    const wBack = MeshBuilder.CreateBox('elev_cab_w_b', { width: ec.width - 0.12, height: ec.height - 0.16, depth: 0.08 }, scene);
    wBack.parent = cab;
    wBack.position.set(0, (ec.height - 0.16) / 2, -ec.depth / 2 + 0.08);
    wBack.material = elevWallPanelMat;

    for(const side of [-1,1]) {
      const jambW=(ec.width-ec.doorWidth)/2;
      const jamb=MeshBuilder.CreateBox('elev_cab_front_'+side,{width:jambW,height:ec.height-0.12,depth:0.08},scene);
      jamb.parent=cab;jamb.position.set(side*(ec.doorWidth/2+jambW/2),(ec.height-0.12)/2,ec.depth/2-0.05);jamb.material=steelDark;
    }
    const floorPanelTex=this.createSignTexture(scene,'lift_floor_guide','G   —   24F','SELECT DESTINATION','#101417','#f2c178');
    const floorPanelMat=new PBRMaterial('lift_floor_guide_mat',scene);
    floorPanelMat.albedoTexture=floorPanelTex;floorPanelMat.emissiveTexture=floorPanelTex;floorPanelMat.emissiveColor=Color3.White().scale(0.65);
    const floorGuide=MeshBuilder.CreatePlane('lift_floor_guide',{width:1.45,height:0.42},scene);
    floorGuide.parent=cab;floorGuide.position.set(0,2.05,-ec.depth/2+0.13);floorGuide.rotation.y=Math.PI;floorGuide.material=floorPanelMat;
    // Interior stainless handrail
    const rail = MeshBuilder.CreateCylinder('elev_cab_rail', { diameter: 0.055, height: ec.width - 0.5 }, scene);
    rail.rotation.z = Math.PI / 2;
    rail.parent = cab;
    rail.position.set(0, 0.96, -ec.depth / 2 + 0.2);
    rail.material = steelDoorMat;

    // Interior button control panel displaying illuminated elevator console
    const panel = MeshBuilder.CreateBox('elev_cab_panel', { width: 0.24, height: 1.35, depth: 0.08 }, scene);
    panel.parent = cab;
    panel.position.set(-ec.width / 2 + 0.18, 1.26, ec.depth / 2 - 0.34);
    panel.material = steelDark;
    const panelFace = MeshBuilder.CreatePlane('elev_cab_panel_face', { width: 0.22, height: 1.3 }, scene);
    panelFace.parent = panel;
    panelFace.position.set(0.125, 0, 0);
    panelFace.rotation.y = -Math.PI / 2;
    panelFace.material = elevConsoleMat;

    // Warm flickering cab light
    const cabLight = new PointLight('elev_cab_light', new Vector3(0, ec.height - 0.35, 0), scene);
    cabLight.parent = cab;
    cabLight.diffuse = Color3.FromHexString('#ffd093');
    cabLight.intensity = 1.6;
    cabLight.range = 6.5;
    this.elevatorCabLight = cabLight;

    const cabLampMesh = MeshBuilder.CreateBox('elev_cab_lamp', { width: 0.95, height: 0.06, depth: 0.28 }, scene);
    cabLampMesh.parent = cab;
    cabLampMesh.position.set(0, ec.height - 0.18, 0);
    const lampMat = new PBRMaterial('elev_lamp_mat', scene);
    lampMat.emissiveColor = Color3.FromHexString('#ffd093').scale(0.8);
    cabLampMesh.material = lampMat;

    // Cab sliding double doors with brushed steel faces
    const halfDW = ec.doorWidth / 2;
    const cLeft = MeshBuilder.CreateBox('elev_cdoor_l', { width: halfDW, height: ec.doorHeight - 0.05, depth: 0.06 }, scene);
    cLeft.parent = cab;
    cLeft.position.set(-halfDW / 2, ec.doorHeight / 2, ec.depth / 2 - 0.09);
    cLeft.material = steelDoorMat;
    const cLeftFace = MeshBuilder.CreatePlane('elev_cdoor_lf', { width: halfDW, height: ec.doorHeight - 0.05 }, scene);
    cLeftFace.parent = cLeft;
    cLeftFace.position.z = -0.033;
    cLeftFace.material = elevDoorLeftMat;

    const cRight = MeshBuilder.CreateBox('elev_cdoor_r', { width: halfDW, height: ec.doorHeight - 0.05, depth: 0.06 }, scene);
    cRight.parent = cab;
    cRight.position.set(halfDW / 2, ec.doorHeight / 2, ec.depth / 2 - 0.09);
    cRight.material = steelDoorMat;
    const cRightFace = MeshBuilder.CreatePlane('elev_cdoor_rf', { width: halfDW, height: ec.doorHeight - 0.05 }, scene);
    cRightFace.parent = cRight;
    cRightFace.position.z = -0.033;
    cRightFace.material = elevDoorRightMat;

    this.elevatorCabDoors = { left: cLeft, right: cRight };
  }

  // Generate adjacent storeys as the player climbs or changes CCTV feeds.
  // Index fixed architecture only. Riders, actors and tools can change levels.
  private meshLevels=new WeakMap<Scene['meshes'][number],number>();
  private installFloorCulling(scene:Scene){
    for(const mesh of scene.meshes){
      if((this.elevatorCab&&mesh.isDescendantOf(this.elevatorCab))||(this.droneVisual&&mesh.isDescendantOf(this.droneVisual)))continue;
      mesh.computeWorldMatrix(true);
      const box=mesh.getBoundingInfo().boundingBox;
      if(box.extendSizeWorld.y<FLOOR_HEIGHT)this.meshLevels.set(mesh,Math.floor((box.centerWorld.y+.25)/FLOOR_HEIGHT));
    }
    // In aerial views retain ground features and render a simple shell for distant storeys.
    const shells:Mesh[]=[];
    for(const f of FLOORS.slice(1)){
      const shell=MeshBuilder.CreateBox('far_storey_'+f.index,{width:59.98,height:FLOOR_HEIGHT-.08,depth:12.98},scene);
      shell.position.set(0,f.y+FLOOR_HEIGHT/2,-17.5);
      shell.material=this.materials!.wallConcrete;
      shell.freezeWorldMatrix();shell.setEnabled(false);
      shells.push(shell);
    }
    let aerial=false;
    let last=-99,cache={data:[] as Scene['meshes'],length:0};
    const invalidate=()=>{last=-99;};
    scene.onNewMeshAddedObservable.add(invalidate);
    scene.onMeshRemovedObservable.add(invalidate);
    scene.getActiveMeshCandidates=()=>{
      const level=closestFloor((this.camera?.position.y??0)-1.55);
      const flying=this.surveillance==='drone';
      if(level!==last||aerial!==flying){
        aerial=flying;
        for(const [i,shell] of shells.entries())shell.setEnabled(flying&&(!this.builtLevels.has(i+1)||Math.abs(i+1-level)>1));
        const data=scene.meshes.filter(mesh=>{
          const index=this.meshLevels.get(mesh)??level;
          return (flying&&index<=1)||Math.abs(index-level)<=1;
        });
        cache={data,length:data.length};
        last=level;
      }
      return cache;
    };
  }
  private ensureLevels(level:number):void {
    const scene=this.scene;
    if(!scene||!this.materials?.floorConcrete)return;
    for(const index of [level,level+1,level-1]){
      if(!isFloorIndex(index)||this.builtLevels.has(index))continue;
      this.builtLevels.add(index);
      const first=this.staticArchitecture.length,start=scene.meshes.length;
      if(index>0)this.buildUpperStoreys(scene,index);
      this.buildCourtyardStaircase(scene,index);
      if(this.renderReady){
        for(const mesh of scene.meshes.slice(start))this.meshLevels.set(mesh,index);
        const parts=batchStaticArchitecture(this.staticArchitecture.splice(first));
        for(const mesh of parts){
          this.meshLevels.set(mesh,index);
          this.staticArchitecture.push(mesh);
          if(mesh.material instanceof PBRMaterial&&mesh.material.alpha===1&&!mesh.material.needAlphaBlending())
            this.originalArchitectureMaterials.set(mesh,mesh.material);
        }
        this.applyRenderTier();
      }
    }
  }
  private renderReady=false;
  private buildCourtyardStaircase(scene: Scene,level:number): void {
    const m=this.materials!;
    const rail=m.doorMetal;
    for(const f of STAIR_FLIGHTS){
      if(!f.id.startsWith(level+'_'))continue;
      const dz=(f.toZ-f.fromZ)/STAIR_STEPS,dy=(f.toY-f.fromY)/STAIR_STEPS;
      for(let i=0;i<STAIR_STEPS;i++){
        const z=f.fromZ+(i+0.5)*dz, y=f.fromY+(i+1)*dy;
        // The top face is exactly the same height as stepHeightAt(), used by player physics.
        this.addWallBox(scene,'stair_'+f.id+'_tread_'+i,f.x,y-0.105,z,STAIR_WIDTH,0.21,Math.abs(dz)+0.012,m.floorConcrete,false);
        this.addWallBox(scene,'stair_'+f.id+'_nosing_'+i,f.x,y+0.012,z-dz*0.42,STAIR_WIDTH-0.08,0.025,0.055,m.hazardStripe,false);
        for(const side of [-1,1]){
          const x=f.x+side*(STAIR_WIDTH/2+0.035);
          // Stepped continuous barrier collision, not a single tall invisible wall.
          this.colliders.push({minX:x-0.055,maxX:x+0.055,minY:y-0.04,maxY:y+1.15,minZ:z-Math.abs(dz)/2-0.025,maxZ:z+Math.abs(dz)/2+0.025});
          if(i%3===0)this.addWallBox(scene,'stair_'+f.id+'_post_'+side+'_'+i,x,y+0.53,z,0.065,1.06,0.065,rail,false);
        }
      }
      for(const side of [-1,1]){
        const x=f.x+side*(STAIR_WIDTH/2+0.035);
        const len=Math.hypot(f.toY-f.fromY,f.toZ-f.fromZ);
        const handrail=MeshBuilder.CreateBox('stair_'+f.id+'_rail_'+side,{width:0.075,height:0.075,depth:len},scene);
        handrail.position.set(x,(f.fromY+f.toY)/2+1.07,(f.fromZ+f.toZ)/2);
        handrail.rotation.x=-Math.atan2(f.toY-f.fromY,f.toZ-f.fromZ);
        handrail.material=rail;handrail.freezeWorldMatrix();
      }
    }
    for(const l of STAIR_LANDINGS){
      if(!l.id.endsWith('_'+level))continue;
      const cx=(l.minX+l.maxX)/2,cz=(l.minZ+l.maxZ)/2,w=l.maxX-l.minX,d=l.maxZ-l.minZ;
      this.addWallBox(scene,'stair_landing_'+l.id,cx,l.y-0.13,cz,w,0.26,d,m.floorConcrete,false);
      if(l.y>0.1){
        for(const side of [-1,1])this.addWallBox(scene,'stair_landing_'+l.id+'_side_'+side,cx+side*w/2,l.y+0.56,cz,0.10,1.12,d,rail);
        if(l.id.startsWith('mid'))this.addWallBox(scene,'stair_landing_'+l.id+'_end',cx,l.y+0.56,l.maxZ,w,1.12,0.10,rail);
        // At the top floor only the inbound return flight is needed. Seal the unused lane.
        if(l.id==='deck_'+TOP_FLOOR)this.addWallBox(scene,'stair_top_guard',-9.4,l.y+0.56,l.maxZ,2.5,1.12,0.10,rail);
      }
    }
    // Reinforced columns stay outside the actual stair lanes.
    if(level===0)for(const x of [STAIR_BOUNDS.minX-0.1,STAIR_BOUNDS.maxX+0.1]){
      this.addWallBox(scene,'stair_tower_col_'+x,x,FLOORS[TOP_FLOOR].y/2,STAIR_BOUNDS.maxZ,0.24,FLOORS[TOP_FLOOR].y,0.24,m.wallConcrete);
    }
    for(const f of [FLOORS[level]]){
      const tex=this.createSignTexture(scene,'stair_sign_'+f.index,f.label+' · STAIRWELL','G — 24F','#13171d','#38bdf8');
      const mat=new PBRMaterial('stair_signmat_'+f.index,scene);
      mat.albedoTexture=tex;mat.emissiveTexture=tex;mat.emissiveColor=Color3.White().scale(0.5);
      const sign=MeshBuilder.CreatePlane('stair_label_'+f.index,{width:2.1,height:0.4},scene);
      sign.position.set(-8.2,f.y+2.7,-10.8);sign.rotation.y=Math.PI;sign.material=mat;
      if(this.mobileDevice)continue;
      const light=new PointLight('stair_light_'+f.index,new Vector3(-8.1,f.y+2.7,-8.7),scene);
      light.diffuse=Color3.FromHexString('#e6bc84'); light.intensity=0.8; light.range=7.5;
      this.zoneLights.push({light,baseIntensity:0.8,flicker:true,indoor:false,phase:f.index});
    }
  }

  private buildCampusSurroundings(scene: Scene): void {
    const mats = this.materials!;

    const ironMat = new PBRMaterial('surr_iron_mat', scene);
    ironMat.albedoColor = Color3.FromHexString('#1e2328');
    ironMat.metallic = 0.78;
    ironMat.roughness = 0.48;

    const barkMat = new PBRMaterial('surr_bark_mat', scene);
    barkMat.albedoColor = Color3.FromHexString('#2f251e');
    barkMat.roughness = 0.92;

    const foliageMat = new PBRMaterial('surr_foliage_mat', scene);
    foliageMat.albedoColor = Color3.FromHexString('#1c2a22');
    foliageMat.roughness = 0.88;

    const puddleMat = new PBRMaterial('surr_puddle_mat', scene);
    puddleMat.albedoColor = Color3.FromHexString('#101822');
    puddleMat.metallic = 0.45;
    puddleMat.roughness = 0.05;
    puddleMat.alpha = 0.72;

    // 1. Courtyard wrought-iron lampposts with warm flickering sodium pools
    const lamps = [
      { x: -4.8, z: -6.2 },
      { x: 4.8, z: -6.2 },
      { x: -4.8, z: 6.2 },
      { x: 4.8, z: 6.2 },
    ];
    lamps.forEach((lp, idx) => {
      const pole = MeshBuilder.CreateCylinder(`lamp_pole_${idx}`, { diameterTop: 0.09, diameterBottom: 0.16, height: 3.9 }, scene);
      pole.position.set(lp.x, 1.95, lp.z);
      pole.material = ironMat;
      pole.freezeWorldMatrix();
      const head = MeshBuilder.CreateBox(`lamp_head_${idx}`, { width: 0.42, height: 0.34, depth: 0.42 }, scene);
      head.position.set(lp.x, 4.02, lp.z);
      const lMat = new PBRMaterial(`lamp_glow_${idx}`, scene);
      lMat.emissiveColor = Color3.FromHexString('#f5b963').scale(0.95);
      lMat.albedoColor = Color3.FromHexString('#fef3c7');
      head.material = lMat;
      const pt = new PointLight(`lamp_pt_${idx}`, new Vector3(lp.x, 3.8, lp.z), scene);
      pt.diffuse = Color3.FromHexString('#f5b963');
      pt.intensity = 1.45;
      pt.range = 11;
      this.zoneLights.push({
        light: pt,
        baseIntensity: 1.45,
        flicker: idx === 1 || idx === 2,
        indoor: false,
        phase: idx * 2.1,
      });
    });

    // 2. Reflective courtyard rainwater puddles catching lightning & lamppost reflections
    const puddles = [
      { x: 2.2, z: -3.2, sx: 2.6, sz: 1.8 },
      { x: -2.6, z: 3.8, sx: 3.1, sz: 2.1 },
      { x: 4.6, z: 1.6, sx: 2.4, sz: 1.6 },
      { x: -1.4, z: -7.5, sx: 2.9, sz: 1.5 },
      { x: 6.8, z: 7.4, sx: 2.5, sz: 2.0 },
    ];
    puddles.forEach((p, idx) => {
      const disc = MeshBuilder.CreateDisc(`puddle_${idx}`, { radius: 1, tessellation: 18 }, scene);
      disc.rotation.x = Math.PI / 2;
      disc.scaling.set(p.sx, p.sz, 1);
      disc.position.set(p.x, 0.012, p.z);
      disc.material = puddleMat;
      disc.freezeWorldMatrix();
    });

    // 3. Weathered courtyard benches
    const benches = [
      { x: 5.5, z: -2.8, rot: Math.PI / 2 },
      { x: 5.5, z: 3.2, rot: Math.PI / 2 },
      { x: -4.2, z: 8.6, rot: 0 },
    ];
    benches.forEach((b, idx) => {
      const seat = MeshBuilder.CreateBox(`bench_seat_${idx}`, { width: 1.9, height: 0.1, depth: 0.55 }, scene);
      seat.position.set(b.x, 0.48, b.z);
      seat.rotation.y = b.rot;
      seat.material = mats.deskWood;
      seat.freezeWorldMatrix();
      const back = MeshBuilder.CreateBox(`bench_back_${idx}`, { width: 1.9, height: 0.42, depth: 0.08 }, scene);
      back.position.set(b.x + Math.sin(b.rot) * 0.24, 0.78, b.z + Math.cos(b.rot) * 0.24);
      back.rotation.y = b.rot;
      back.material = mats.deskWood;
      back.freezeWorldMatrix();
      const cos = Math.abs(Math.cos(b.rot));
      this.colliders.push({
        minX: b.x - (cos > 0.5 ? 0.95 : 0.3),
        maxX: b.x + (cos > 0.5 ? 0.95 : 0.3),
        minY: 0,
        maxY: 1.0,
        minZ: b.z - (cos > 0.5 ? 0.3 : 0.95),
        maxZ: b.z + (cos > 0.5 ? 0.3 : 0.95),
      });
    });

    // 4. Concrete planters & storm-swaying courtyard trees
    const planters = [
      { x: -5.2, z: -2.4, h: 4.8 },
      { x: 8.2, z: -7.8, h: 5.4 },
      { x: 8.2, z: 8.0, h: 5.0 },
      { x: -3.2, z: 6.4, h: 4.4 },
    ];
    planters.forEach((pl, idx) => {
      const bed = MeshBuilder.CreateBox(`planter_${idx}`, { width: 1.7, height: 0.48, depth: 1.7 }, scene);
      bed.position.set(pl.x, 0.24, pl.z);
      bed.material = mats.wallConcrete;
      bed.freezeWorldMatrix();
      this.colliders.push({
        minX: pl.x - 0.85,
        maxX: pl.x + 0.85,
        minY: 0,
        maxY: 0.9,
        minZ: pl.z - 0.85,
        maxZ: pl.z + 0.85,
      });

      const treeNode = new TransformNode(`tree_${idx}`, scene);
      treeNode.position.set(pl.x, 0.45, pl.z);
      const trunk = MeshBuilder.CreateCylinder(`trunk_${idx}`, { diameterTop: 0.22, diameterBottom: 0.42, height: pl.h * 0.6 }, scene);
      trunk.parent = treeNode;
      trunk.position.y = (pl.h * 0.6) / 2;
      trunk.material = barkMat;

      // Multi-layered dark canopy silhouettes swaying subtly in the thunderstorm wind
      const canopyData = [
        { x: 0, y: pl.h * 0.62, z: 0, d: 2.2 },
        { x: 0.65, y: pl.h * 0.72, z: 0.3, d: 1.65 },
        { x: -0.58, y: pl.h * 0.68, z: -0.35, d: 1.55 },
      ];
      canopyData.forEach((c, ci) => {
        const puff = MeshBuilder.CreateSphere(`canopy_${idx}_${ci}`, { diameter: c.d, segments: 6 }, scene);
        puff.parent = treeNode;
        puff.position.set(c.x, c.y, c.z);
        puff.scaling.set(1.15, 0.78, 1.05);
        puff.material = foliageMat;
      });
      this.swayTrees.push({ node: treeNode, phase: idx * 1.7 });
    });

    // 5. Covered entrance awning extending from courtyard glass doors
    const awning = MeshBuilder.CreateBox('entrance_awning', { width: 4.8, height: 0.22, depth: 2.2 }, scene);
    awning.position.set(0, 3.05, -9.8);
    awning.material = ironMat;
    awning.freezeWorldMatrix();
    for (const ax of [-2.1, 2.1]) {
      const post = MeshBuilder.CreateCylinder(`awning_p_${ax}`, { diameter: 0.14, height: 3.0 }, scene);
      post.position.set(ax, 1.5, -8.9);
      post.material = ironMat;
      post.freezeWorldMatrix();
    }

    // 6. Distant University Campus Skyline (visible above walls & during lightning flashes)
    const skyBuildingMat = new PBRMaterial('sky_building_mat', scene);
    skyBuildingMat.albedoColor = Color3.FromHexString('#12161d');
    skyBuildingMat.roughness = 0.9;
    const winGlowMat = new PBRMaterial('sky_win_glow', scene);
    winGlowMat.emissiveColor = Color3.FromHexString('#d6a868').scale(0.35);

    const skyline = [
      { x: -24, z: 38, w: 18, h: 16, d: 10 },
      { x: 0, z: 44, w: 14, h: 21, d: 12 }, // Distant campus clocktower
      { x: 25, z: 36, w: 16, h: 15, d: 10 },
      { x: -42, z: 6, w: 10, h: 14, d: 22 },
      { x: 42, z: 4, w: 10, h: 16, d: 24 },
      { x: 0, z: -34, w: 26, h: 12, d: 10 },
    ];
    skyline.forEach((b, idx) => {
      if(Math.abs(b.x)>35)b.x=Math.sign(b.x)*(EAST+10);
      else b.z=Math.sign(b.z)*(NORTH+10);
      const mesh = MeshBuilder.CreateBox(`sky_bldg_${idx}`, { width: b.w, height: b.h, depth: b.d }, scene);
      mesh.position.set(b.x, b.h / 2 - 0.2, b.z);
      mesh.material = skyBuildingMat;
      mesh.freezeWorldMatrix();
      // A few sparse warm window strips for realism
      for (let wi = 0; wi < 3; wi++) {
        const win = MeshBuilder.CreateBox(`sky_win_${idx}_${wi}`, { width: 1.4, height: 1.8, depth: 0.2 }, scene);
        win.position.set(b.x + (wi - 1) * 3.8, b.h * 0.55 + (wi % 2) * 2.2, b.z - (b.z > 0 ? b.d / 2 + 0.08 : -b.d / 2 - 0.08));
        win.material = winGlowMat;
        win.freezeWorldMatrix();
      }
    });

    // Distant silhouetted pine trees ringing outer campus grounds
    for (let i = 0; i < 16; i++) {
      const angle = (i / 16) * Math.PI * 2;
      const dist = 90 + (i % 3) * 4;
      const tx = Math.cos(angle) * dist;
      const tz = Math.sin(angle) * dist;
      const pine = MeshBuilder.CreateCylinder(`bg_pine_${i}`, { diameterTop: 0.2, diameterBottom: 3.4, height: 9 + (i % 4) * 2.5, tessellation: 6 }, scene);
      pine.position.set(tx, 4.2, tz);
      pine.material = foliageMat;
      pine.freezeWorldMatrix();
    }

    // 7. Interior Corridor Storytelling: Overhead steel pipes, notice boards & baseboards
    for (const side of [-1, 1] as const) {
      const pipe = MeshBuilder.CreateCylinder(`hall_pipe_${side}`, { diameter: 0.14, height: 22 }, scene);
      pipe.rotation.x = Math.PI / 2;
      pipe.position.set(side * 16.4, 3.55, 0);
      pipe.material = ironMat;
      pipe.freezeWorldMatrix();
    }
    const boardTex = this.createNoticeBoardTexture(scene, 'campus_notice_tex');
    const boardMat = new PBRMaterial('campus_notice_mat', scene);
    boardMat.albedoTexture = boardTex;
    boardMat.roughness = 0.78;
    const noticeBoards = [
      { x: -7.8, y: 1.65, z: -13.0, rot: Math.PI / 2 },
      { x: -16.82, y: 1.65, z: 0.0, rot: Math.PI / 2 },
      { x: 16.82, y: 1.65, z: -1.0, rot: -Math.PI / 2 },
    ];
    noticeBoards.forEach((nb, idx) => {
      const board = MeshBuilder.CreateBox(`notice_board_${idx}`, { width: 2.1, height: 1.1, depth: 0.08 }, scene);
      board.position.set(nb.x, nb.y, nb.z);
      board.rotation.y = nb.rot;
      board.material = boardMat;
      board.freezeWorldMatrix();
    });
  }

  private buildUploadedProps(scene: Scene): void {
    const mats = this.materials!;

    const frameWoodMat = new PBRMaterial('prop_frame_wood', scene);
    frameWoodMat.albedoColor = Color3.FromHexString('#362419');
    frameWoodMat.roughness = 0.52;
    const frameTrimMat = new PBRMaterial('prop_frame_trim', scene);
    frameTrimMat.albedoColor = Color3.FromHexString('#a38344');
    frameTrimMat.metallic = 0.8;
    frameTrimMat.roughness = 0.35;
    const darkPlasticMat = new PBRMaterial('prop_tv_shell', scene);
    darkPlasticMat.albedoColor = Color3.FromHexString('#1e2124');
    darkPlasticMat.roughness = 0.65;
    darkPlasticMat.metallic = 0.25;
    const lightOakMat = new PBRMaterial('prop_chair_oak', scene);
    lightOakMat.albedoColor = Color3.FromHexString('#b38b59');
    lightOakMat.roughness = 0.55;
    const darkSteelMat = new PBRMaterial('prop_chair_steel', scene);
    darkSteelMat.albedoColor = Color3.FromHexString('#1c2026');
    darkSteelMat.metallic = 0.8;
    darkSteelMat.roughness = 0.38;

    this.customAssets.push(frameWoodMat, frameTrimMat, darkPlasticMat, lightOakMat, darkSteelMat);

    // 2. BROKEN RETRO CRT TELEVISIONS (user asset image_57408484.png)
    const tvTex = this.createCroppedTexture(
      scene,
      'asset_broken_tv_tex',
      '/assets/aistudio/image_57408484.png',
      { sx: 0.115, sy: 0.095, sw: 0.82, sh: 0.81 },
      512,
      384,
      '#22282a',
    );
    const tvScreenMat = new PBRMaterial('asset_broken_tv_mat', scene);
    tvScreenMat.albedoTexture = tvTex;
    tvScreenMat.emissiveTexture = tvTex;
    tvScreenMat.emissiveColor = Color3.FromHexString('#94b8c2').scale(0.32);
    tvScreenMat.roughness = 0.22;
    this.customAssets.push(tvScreenMat);

    const tvLocations: Array<{ x: number; z: number; rot: number; standH: number }> = [
      { x: -5.4, z: -14.2, rot: -Math.PI * 0.35, standH: 0.82 }, // Main Entrance Lobby (left from spawn)
      { x: 16.0, z: -17.2, rot: Math.PI, standH: 0.82 }, // Security Office desk
      { x: 11.8, z: 20.6, rot: Math.PI * 0.85, standH: 1.0 }, // Campus Canteen corner stand
      { x: 27.6, z: 6.2, rot: Math.PI / 2, standH: 0.82 }, // Faculty Office
    ];
    tvLocations.forEach((loc, idx) => {
      const root = new TransformNode(`broken_tv_${idx}`, scene);
      root.position.set(loc.x, 0, loc.z);
      root.rotation.y = loc.rot;

      // Utility stand beneath TV (except Security Office which sits on existing console)
      if (idx !== 1) {
        const stand = MeshBuilder.CreateBox(`tv_stand_${idx}`, { width: 0.92, height: loc.standH, depth: 0.56 }, scene);
        stand.parent = root;
        stand.position.y = loc.standH / 2;
        stand.material = darkPlasticMat;
        this.colliders.push({
          minX: loc.x - 0.48,
          maxX: loc.x + 0.48,
          minY: 0,
          maxY: loc.standH + 0.65,
          minZ: loc.z - 0.48,
          maxZ: loc.z + 0.48,
        });
      }

      // 3D CRT cabinet shell + shattered glass front screen plane
      const cabY = loc.standH + 0.33;
      const cabinet = MeshBuilder.CreateBox(`tv_cab_${idx}`, { width: 0.86, height: 0.64, depth: 0.52 }, scene);
      cabinet.parent = root;
      cabinet.position.y = cabY;
      cabinet.material = darkPlasticMat;

      const screen = MeshBuilder.CreatePlane(`tv_screen_${idx}`, { width: 0.82, height: 0.58 }, scene);
      screen.parent = cabinet;
      screen.position.z = 0.266;
      screen.rotation.y = Math.PI;
      screen.material = tvScreenMat;

      // Faint eerie flickering CRT static glow spilling into the room
      const glow = new PointLight(`tv_glow_${idx}`, new Vector3(0, 0, 0.7), scene);
      glow.parent = cabinet;
      glow.diffuse = Color3.FromHexString('#7db2bf');
      glow.intensity = 0.45;
      glow.range = 4.5;
      this.tvStaticLights.push({ light: glow, phase: idx * 2.3 });
    });

    // 3. CLASSROOM BLACKBOARD (user asset image_1b6525f6.png) + MATCHING 3D STUDENT CHAIRS/DESKS
    const boardTex = this.createCroppedTexture(
      scene,
      'asset_blackboard_tex',
      '/assets/aistudio/image_1b6525f6.png',
      { sx: 0.255, sy: 0.145, sw: 0.48, sh: 0.5 },
      1024,
      512,
      '#26292c',
    );
    const blackboardMat = new PBRMaterial('asset_blackboard_mat', scene);
    blackboardMat.albedoTexture = boardTex;
    blackboardMat.roughness = 0.86;
    blackboardMat.metallic = 0.04;
    this.customAssets.push(blackboardMat);

    const blackboards: Array<{ x: number; y: number; z: number; w: number; h: number; rot: number }> = [
      { x: -24.0, y: 1.95, z: -1.24, w: 4.8, h: 2.15, rot: 0 }, // Engineering Classroom main wall
      { x: -24.0, y: 1.95, z: -0.76, w: 4.4, h: 2.0, rot: Math.PI }, // EE Lab wall
    ];
    blackboards.forEach((bb, idx) => {
      const backing = MeshBuilder.CreateBox(`blackboard_frame_${idx}`, { width: bb.w + 0.18, height: bb.h + 0.18, depth: 0.12 }, scene);
      backing.position.set(bb.x, bb.y, bb.z);
      backing.rotation.y = bb.rot;
      backing.material = frameWoodMat;
      backing.freezeWorldMatrix();
      const face = MeshBuilder.CreatePlane(`blackboard_face_${idx}`, { width: bb.w, height: bb.h }, scene);
      face.parent = backing;
      face.position.z = -0.068;
      face.material = blackboardMat;
      // Chalk ledge tray
      const tray = MeshBuilder.CreateBox(`blackboard_tray_${idx}`, { width: bb.w, height: 0.06, depth: 0.18 }, scene);
      tray.parent = backing;
      tray.position.set(0, -bb.h / 2 - 0.06, -0.08);
      tray.material = frameWoodMat;
    });

    // Matching 3D pale-oak & black-steel classroom student desks + chairs (Engineering Classroom)
    const addStudentChairSet = (name: string, x: number, z: number) => {
      const setNode = new TransformNode(name, scene);
      setNode.position.set(x, 0, z);
      // Desk tabletop + slender steel legs
      const top = MeshBuilder.CreateBox(`${name}_top`, { width: 0.96, height: 0.055, depth: 0.56 }, scene);
      top.parent = setNode;
      top.position.set(0, 0.74, 0);
      top.material = lightOakMat;
      for (const lx of [-0.42, 0.42]) {
        for (const lz of [-0.22, 0.22]) {
          const leg = MeshBuilder.CreateCylinder(`${name}_l_${lx}_${lz}`, { diameter: 0.036, height: 0.74 }, scene);
          leg.parent = setNode;
          leg.position.set(lx, 0.37, lz);
          leg.material = darkSteelMat;
        }
      }
      // Matching student chair behind desk
      const seat = MeshBuilder.CreateBox(`${name}_seat`, { width: 0.44, height: 0.045, depth: 0.42 }, scene);
      seat.parent = setNode;
      seat.position.set(0, 0.45, -0.48);
      seat.material = lightOakMat;
      const backrest = MeshBuilder.CreateBox(`${name}_back`, { width: 0.44, height: 0.34, depth: 0.04 }, scene);
      backrest.parent = setNode;
      backrest.position.set(0, 0.68, -0.68);
      backrest.material = lightOakMat;
      for (const cx of [-0.18, 0.18]) {
        const cLeg = MeshBuilder.CreateCylinder(`${name}_cl_${cx}`, { diameter: 0.03, height: 0.45 }, scene);
        cLeg.parent = setNode;
        cLeg.position.set(cx, 0.225, -0.34);
        cLeg.material = darkSteelMat;
        const cBackLeg = MeshBuilder.CreateCylinder(`${name}_cbl_${cx}`, { diameter: 0.03, height: 0.82 }, scene);
        cBackLeg.parent = setNode;
        cBackLeg.position.set(cx, 0.41, -0.68);
        cBackLeg.material = darkSteelMat;
      }
      // Flatten only this stationary furniture group before architecture batching.
      for(const part of setNode.getChildMeshes()){
        part.setParent(null);
        part.freezeWorldMatrix();
      }
      setNode.dispose();
    };
    const chairSpots = [
      { x: -27.2, z: -4.2 },
      { x: -27.2, z: -7.4 },
      { x: -24.4, z: -4.2 },
      { x: -24.4, z: -7.4 },
      { x: -21.6, z: -4.2 },
      { x: -21.6, z: -7.4 },
    ];
    chairSpots.forEach((p, idx) => addStudentChairSet(`eng_chair_${idx}`, p.x, p.z));

    // 4. WALL PICTURE FRAMES WITH 2 FACES (user assets image_951413bf.png & image_69c01924.png)
    const face1Tex = this.createCroppedTexture(
      scene,
      'asset_portrait_face_1',
      '/assets/aistudio/image_951413bf.png',
      { sx: 0.0, sy: 0.0, sw: 1.0, sh: 1.0 },
      512,
      384,
      '#2c2724',
    );
    const face2Tex = this.createCroppedTexture(
      scene,
      'asset_portrait_face_2',
      '/assets/aistudio/image_69c01924.png',
      { sx: 0.0, sy: 0.0, sw: 1.0, sh: 1.0 },
      512,
      512,
      '#2c2724',
    );
    const face1Mat = new PBRMaterial('asset_portrait_face_1_mat', scene);
    face1Mat.albedoTexture = face1Tex;
    face1Mat.roughness = 0.25;
    face1Mat.emissiveTexture = face1Tex;
    face1Mat.emissiveColor = Color3.FromHexString('#fff4e0').scale(0.14);
    const face2Mat = new PBRMaterial('asset_portrait_face_2_mat', scene);
    face2Mat.albedoTexture = face2Tex;
    face2Mat.roughness = 0.25;
    face2Mat.emissiveTexture = face2Tex;
    face2Mat.emissiveColor = Color3.FromHexString('#fff4e0').scale(0.14);
    this.customAssets.push(face1Mat, face2Mat);

    const mountPictureFrame = (
      id: string,
      x: number,
      y: number,
      z: number,
      rotY: number,
      w: number,
      h: number,
      frontMat: PBRMaterial,
      backMat?: PBRMaterial,
    ) => {
      const frame = MeshBuilder.CreateBox(`${id}_outer`, { width: w + 0.18, height: h + 0.18, depth: 0.09 }, scene);
      frame.position.set(x, y, z);
      frame.rotation.y = rotY;
      frame.material = frameWoodMat;
      frame.freezeWorldMatrix();

      const trim = MeshBuilder.CreateBox(`${id}_trim`, { width: w + 0.07, height: h + 0.07, depth: 0.1 }, scene);
      trim.parent = frame;
      trim.material = frameTrimMat;

      const front = MeshBuilder.CreatePlane(`${id}_front`, { width: w, height: h }, scene);
      front.parent = frame;
      front.position.z = -0.056;
      front.material = frontMat;

      if (backMat) {
        const back = MeshBuilder.CreatePlane(`${id}_back`, { width: w, height: h }, scene);
        back.parent = frame;
        back.position.z = 0.056;
        back.rotation.y = Math.PI;
        back.material = backMat;
      }
    };

    // Mount BOTH faces side-by-side right on the Main University Entrance wall facing player spawn
    // AND double-sided on the Administration/Entrance divider so you see both faces from both rooms
    mountPictureFrame('frame_lobby_face1', -3.0, 2.05, -11.24, 0, 1.38, 0.96, face1Mat);
    mountPictureFrame('frame_lobby_face2', 3.0, 2.05, -11.24, 0, 1.05, 1.05, face2Mat);
    // Warm gallery picture lights illuminating both faces cleanly in the lobby
    for (const gx of [-3.0, 3.0]) {
      const picLt = new PointLight(`pic_lt_${gx}`, new Vector3(gx, 2.75, -11.75), scene);
      picLt.diffuse = Color3.FromHexString('#ffe0ad');
      picLt.intensity = 0.72;
      picLt.range = 4.5;
    }

    // Double-sided hallway portrait pair inside West Corridor & Canteen
    mountPictureFrame('frame_west_pair', -16.78, 2.0, -2.5, Math.PI / 2, 1.25, 0.92, face1Mat, face2Mat);
    mountPictureFrame('frame_admin_f1', -12.6, 2.0, -20.92, Math.PI, 1.32, 0.94, face1Mat);
    mountPictureFrame('frame_admin_f2', -10.8, 2.0, -20.92, Math.PI, 1.02, 1.02, face2Mat);

    // Subtle desk wood material polish for existing campus furniture
    void mats;
  }

  private buildParticles(scene: Scene): void {
    const tex = createSoftParticleTexture(scene, 'soft_particle');

    // Courtyard rain
    const rain = new ParticleSystem('rain_particles', 900, scene);
    rain.particleTexture = tex;
    rain.emitter = new Vector3(0, 11.5, 0);
    rain.minEmitBox = new Vector3(-11, 0, -11);
    rain.maxEmitBox = new Vector3(11, 0, 11);
    rain.color1 = new Color4(0.68, 0.78, 0.92, 0.35);
    rain.color2 = new Color4(0.55, 0.65, 0.82, 0.22);
    rain.minSize = 0.04;
    rain.maxSize = 0.11;
    rain.minLifeTime = 0.7;
    rain.maxLifeTime = 1.2;
    rain.emitRate = 450;
    rain.direction1 = new Vector3(-0.6, -14, -0.4);
    rain.direction2 = new Vector3(0.4, -18, 0.4);
    rain.start();
    this.rainSystem = rain;

    // Indoor dust motes
    const dust = new ParticleSystem('dust_particles', 220, scene);
    dust.particleTexture = tex;
    dust.emitter = new Vector3(0, 2.2, 0);
    dust.minEmitBox = new Vector3(-24, -1.2, -18);
    dust.maxEmitBox = new Vector3(24, 1.8, 20);
    dust.color1 = new Color4(0.85, 0.84, 0.76, 0.18);
    dust.color2 = new Color4(0.6, 0.62, 0.65, 0.08);
    dust.minSize = 0.03;
    dust.maxSize = 0.07;
    dust.minLifeTime = 3.5;
    dust.maxLifeTime = 6.5;
    dust.emitRate = 28;
    dust.direction1 = new Vector3(-0.2, 0.08, -0.2);
    dust.direction2 = new Vector3(0.2, 0.22, 0.2);
    dust.start();
    this.dustSystem = dust;
  }

  public applyGraphicsSettings(next: GameSettings): void {
    const resetQuality = next.graphics !== this.settings.graphics || next.adaptiveQuality !== this.settings.adaptiveQuality;
    this.settings = { ...next };
    if (resetQuality) {
      this.emergencyQuality = false;
      this.slowFrameTime = 0;
      this.qualityTimer = 0;
    }
    if (this.engine && (resetQuality || !this.active)) {
      this.adaptiveScale = this.baseScale();
      this.engine.setHardwareScalingLevel(this.adaptiveScale);
    }
    if (this.camera) this.camera.fov = (next.fov * Math.PI) / 180;
    this.applyRenderTier();
    this.audio.setVolumes(next.masterVolume, next.ambientVolume);
  }

  private applyRenderTier(): void {
    const scene = this.scene;
    const lite = this.liteMode();
    const graphics = this.settings.graphics;
    const high = !lite && (graphics === 'high' || graphics === 'ultra');
    if (this.flashlight) this.flashlight.shadowEnabled = Boolean(this.flashlightShadows) && high;
    if (this.rainSystem) this.rainSystem.emitRate = lite ? 0 : graphics === 'low' ? 25 : graphics === 'medium' ? 180 : graphics === 'high' ? 360 : 580;
    if (this.dustSystem) this.dustSystem.emitRate = lite || graphics === 'low' ? 0 : graphics === 'medium' ? 10 : graphics === 'high' ? 22 : 30;
    if (this.sanityPipeline) {
      const enablePost = !lite && graphics !== 'low';
      this.sanityPipeline.chromaticAberrationEnabled = enablePost;
      this.sanityPipeline.imageProcessingEnabled = enablePost;
      this.sanityPipeline.grainEnabled = high;
    }
    if (!scene) return;
    if (this.camera) this.camera.maxZ = lite ? (this.emergencyQuality ? 25 : 34) : 82;
    scene.shadowsEnabled = high;
    scene.particlesEnabled = !lite;
    scene.postProcessesEnabled = !lite && graphics !== 'low';
    if (this.moonLight) this.moonLight.setEnabled(!lite);
    if (this.hemiLight) {
      this.hemiLight.diffuse.set(lite ? 0.62 : 0.32, lite ? 0.68 : 0.39, lite ? 0.75 : 0.5);
      this.hemiLight.groundColor.set(lite ? 0.32 : 0.14, lite ? 0.34 : 0.13, lite ? 0.37 : 0.12);
      if (lite) this.hemiLight.intensity = this.isBlackout() ? .12 : 1.1;
    }
    if (lite) {
      for (const light of scene.lights) if (light instanceof PointLight) light.setEnabled(false);
    } else this.lightCullTimer = 0;
    for (const m of scene.materials) {
      if (!(m instanceof PBRMaterial)) continue;
      m.maxSimultaneousLights = lite ? 2 : graphics === 'low' ? 4 : graphics === 'medium' ? 6 : 8;
      if (m.bumpTexture && !this.originalBumps.has(m)) this.originalBumps.set(m, m.bumpTexture);
      m.bumpTexture = lite || graphics === 'low' ? null : this.originalBumps.get(m) ?? null;
      if (m.bumpTexture) m.bumpTexture.level = graphics === 'medium' ? 0.22 : 0.35;
    }
    for (const [mesh, original] of this.originalArchitectureMaterials) {
      if (!lite) { mesh.material = original; continue; }
      let simple = this.liteMaterials.get(original);
      if (!simple) {
        simple = new StandardMaterial(original.name + '_mobile_lite', scene);
        simple.diffuseTexture = original.albedoTexture;
        simple.diffuseColor = original.albedoColor.clone();
        simple.emissiveTexture = original.emissiveTexture;
        simple.emissiveColor = original.emissiveColor.clone();
        simple.specularColor = new Color3(0.03, 0.03, 0.03);
        simple.backFaceCulling = original.backFaceCulling;
        simple.maxSimultaneousLights = 2;
        this.liteMaterials.set(original, simple);
      }
      mesh.material = simple;
    }
  }

  public updateAppearance(appearance: CharacterAppearance, faceDataUrl: string | null): void {
    this.appearance = { ...appearance };
    this.faceDataUrl = faceDataUrl;
    this.selfRig?.updateAppearance(appearance, faceDataUrl);
  }

  public setMobileInput(partial: Partial<MobileInputState>): void {
    if (this.inputBlocked || this.paused || !this.active || this.activeNote || this.circuitPuzzleOpen) return;
    if (!this.surveillance && typeof partial.crouch === 'boolean') this.crouching = partial.crouch;
    const { lookDeltaX = 0, lookDeltaY = 0, ...rest } = partial;
    Object.assign(this.mobileInput, rest);
    this.mobileInput.lookDeltaX += lookDeltaX;
    this.mobileInput.lookDeltaY += lookDeltaY;
  }

  public togglePerspective(): CameraPerspective {
    this.perspective = this.perspective === 'first' ? 'third' : 'first';
    if (this.selfRig) this.selfRig.root.setEnabled(this.perspective === 'third' && !this.hidingSpotId);
    return this.perspective;
  }

  public toggleFlashlight(): void {
    if (this.battery <= 0 && !this.flashlightOn) return;
    this.flashlightOn = !this.flashlightOn;
    this.audio.playClick();
  }

  public toggleCrouch(): void {
    this.crouching = !this.crouching;
  }

  public setCircuitSolved(): void {
    this.circuitPuzzleOpen = false;
    this.focusViewport();
    if (this.circuitSolved) return;
    this.circuitSolved = true;
    this.audio.playPickup();
    if (this.isMultiplayer && this.multiplayer) {
      this.multiplayer.sendAction('solve_circuit');
    } else {
      this.callbacks.onEventToast('Electrical Lab circuit balanced! Restore the backup generator next.');
    }
  }

  public closeOverlays(): void {
    this.clearInput();
    this.focusViewport();
    this.activeNote = null;
    this.circuitPuzzleOpen = false;
  }

  public unlockAudio(): void {
    this.audio.unlock();
    this.syncAudioState();
  }

  private syncAudioState(): void {
    const mode = this.isMenuOrbit ? 'menu' : !this.active || this.paused ? 'paused' : 'playing';
    const zone = resolveZoneName(this.pos.x, this.pos.y, this.pos.z);
    const outdoor =
      mode === 'menu' || zone === 'University Walk' || zone === 'Sports Court' || zone === 'Outdoor Courtyard' || zone === '2nd Floor Courtyard Terrace';
    const monsterDistance = this.hunters.length ? Vector3.Distance(this.monsterPos,this.pos) : 999;
    this.audio.setSceneState({
      flying:this.surveillance==='drone',
      mode,
      outdoor,
      chasing: mode === 'playing' && this.monsterState === 'chase',
      inSight: mode === 'playing' && this.wardenInSight,
      sightIntensity: mode === 'playing' ? this.sightIntensity : 0,
      monsterDistance,
      sanity: this.sanity,
      hiding: Boolean(this.hidingSpotId),
      zone,
    });
  }

  public startSolo(difficulty: DifficultyLevel = 'normal',mode:SoloMode='survival'): void {
    this.mode=mode;
    this.isMenuOrbit = false;
    this.unsubMp?.();
    this.unsubMp = null;
    this.multiplayer = null;
    this.voice = null;
    this.isMultiplayer = false;
    this.difficulty = difficulty;
    this.active = true;
    this.paused = false;
    this.resetMatchState();
    this.focusViewport();
    this.audio.unlock();
    this.syncAudioState();
    if(mode==='survival')this.audio.playAnnouncement();
    if(mode==='explore'){
      this.powerRestored=true;this.securityUnlocked=true;this.circuitSolved=true;
      this.audio.setPowerHum(true);
      for(const d of this.doors.values())d.locked=false;
      for(const item of WORLD_ITEMS.filter(i=>i.type==='drone'||i.type==='scanner'))this.collectItem(item);
    }
    this.callbacks.onEventToast(mode==='explore'?'Free Explore · Power on · Tools ready':mode==='practice'?'Practice · Talk to the guard and tap your pass':'Blackout · Find cards and fuses');
  }

  public startMultiplayer(
    client: MultiplayerClient,
    voice: ProximityVoiceManager,
    initialRoom: RoomSnapshot,
  ): void {
    this.isMenuOrbit = false;
    this.mode='survival';
    this.isMultiplayer = true;
    this.multiplayer = client;
    this.voice = voice;
    this.difficulty = initialRoom.difficulty;
    this.active = true;
    this.paused = false;
    this.resetMatchState();
    const me = initialRoom.players.find((p) => p.id === client.playerId);
    if (me) this.pos.set(me.x, me.y, me.z);
    this.applyRoomSnapshot(initialRoom);
    this.focusViewport();
    this.audio.unlock();
    this.syncAudioState();
    if(this.active&&initialRoom.elapsedSec<5)this.audio.playAnnouncement();

    this.unsubMp?.();
    this.unsubMp = client.onMessage((msg) => {
      if (msg.type === 'room:state' || msg.type === 'room:joined') {
        if (msg.type === 'room:joined') {
          const me = (msg.state as RoomSnapshot).players.find((p) => p.id === client.playerId);
          if (me) { this.pos.set(me.x, me.y, me.z); this.yaw = me.yaw; this.pitch = me.pitch; }
        }
        this.applyRoomSnapshot(msg.state as RoomSnapshot);
      } else if (msg.type === 'room:tick') {
        this.applyTickSnapshot(msg);
      } else if (msg.type === 'player:damaged') {
        this.health = Number(msg.health ?? this.health);
        this.incapacitated = Boolean(msg.incapacitated);
        this.audio.playScareSting(this.settings.reducedJumpscare);
      } else if (msg.type === 'event' && typeof msg.message === 'string') {
        this.callbacks.onEventToast(msg.message);
      }
    });
  }

  public returnToMenu(): void {
    this.closeSurveillance();
    this.active = false;
    this.paused = false;
    this.clearInput();
    this.isMenuOrbit = true;
    this.otherRig?.root.setEnabled(false);
    this.isMultiplayer = false;
    this.multiplayer = null;
    this.voice = null;
    this.selfRig?.root.setEnabled(false);
    this.activeNote = null;
    this.circuitPuzzleOpen = false;
    this.unsubMp?.();
    this.unsubMp = null;
    for (const peer of this.remotePeers.values()) {
      peer.rig.dispose();
      peer.spot.dispose();
    }
    this.remotePeers.clear();
    if (document.pointerLockElement === this.canvas) {
      document.exitPointerLock?.();
    }
    this.syncAudioState();
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    if (!paused) this.focusViewport();
    this.clearInput();
    if (paused && document.pointerLockElement === this.canvas) {
      document.exitPointerLock?.();
    }
    this.syncAudioState();
  }

  public setInputBlocked(blocked: boolean): void {
    this.inputBlocked = blocked;
    if (!blocked && this.active && !this.paused) this.focusViewport();
    if (blocked) {
      this.closeSurveillance();
      this.clearInput();
      if (document.pointerLockElement === this.canvas) document.exitPointerLock?.();
    }
  }

  private clearInput = (): void => {
    this.keys.clear();
    this.dragPointer = null;
    Object.assign(this.mobileInput, { moveX: 0, moveZ: 0, lookDeltaX: 0, lookDeltaY: 0, sprint: false, jumpQueued: false, droneLift: 0 });
    this.voice?.setPttHeld(false);
  };

  private resetMatchState(): void {
    this.audio.resetCampus();
    this.lastBlackout=null;
    this.gateTime=0;
    this.barrier?.setEnabled(true);
    for(const rig of this.residents.values())rig.root.setEnabled(false);
    this.closeSurveillance();
    this.droneCharge=DRONE_SECONDS;this.cameraIndex=0;this.scanCooldown=0;
    this.clearInput();
    this.inputBlocked = false;
    this.escaped = false;
    this.escapeRetrySec = 0;
    this.grounded = true;


    this.monsterYaw = 0;
    this.hudEmitTimer = 0.1;
    this.audio.setPowerHum(false);
    if(this.mode==='practice')this.pos.set(gate.x,0,gate.z-3);
    else this.pos.set(STATION_POSITIONS.playerSpawn.x, 0, STATION_POSITIONS.playerSpawn.z);
    this.velY = 0;
    this.yaw = 0;
    this.pitch = 0;
    this.health = 100;
    this.stamina = 100;
    this.sanity = 100;
    this.battery = 100;
    this.flashlightOn = true;
    this.crouching = false;
    this.sprinting = false;
    this.hidingSpotId = null;
    this.preHidePos = null;
    this.incapacitated = false;
    this.inventory = [];
    this.collectedItemIds.clear();
    this.switchesOn.clear();
    this.circuitSolved = false;
    this.powerRestored = false;
    this.securityUnlocked = false;
    this.exitUnlocked = false;
    this.activeNote = null;
    this.circuitPuzzleOpen = false;
    this.elapsedSec = 0;
    this.smoothedDread=0;this.fpsSamples=[];this.slowFrameTime=0;
    this.monsterPos.set(STATION_POSITIONS.wardenSpawn.x, 0, STATION_POSITIONS.wardenSpawn.z);
    this.wardenRig?.root.position.copyFrom(this.monsterPos);
    this.monsterState = 'patrol';
    this.hunters=this.mode==='survival'?createHunters():[];
    this.wardenRig?.root.setEnabled(this.hunters.length>0);
    this.otherRig?.root.setEnabled(false);
    this.rigOwners=new WeakMap();

    this.jumpscareCooldown = 0;
    this.jumpscareArmed = true;
    this.jumpscareShakeTimer = 0;
    this.wardenInSight = false;
    this.sightIntensity = 0;
    this.lift=initialLift();
    this.audio.setElevatorHum(false,true);
    if(this.elevatorCab)this.elevatorCab.position.y=0;
    this.updateElevatorDoorsVisual();

    for (const d of this.doors.values()) {
      const def = CAMPUS_DOORS.find((x) => x.id === d.id);
      d.open = false;
      d.locked = Boolean(def?.locked);
      d.targetAngle = def?.rotationY ?? 0;
      d.pivot.rotation.y = d.targetAngle;
    }
    for (const item of this.items.values()) {
      item.collected = false;
      item.mesh.setEnabled(true);
      if (item.light) item.light.intensity = 0.45;
    }
  }

  private applyRoomSnapshot(state: RoomSnapshot): void {
    if(state.hunters)this.hunters=state.hunters;
    if(state.lift) this.applyLift(state.lift);
    const me = state.players.find((p) => p.id === this.multiplayer?.playerId);
    if (me) {
      const previousTools=this.inventory.filter(i=>i.type==='drone'||i.type==='scanner').map(i=>i.id);
      this.inventory=this.inventory.filter(i=>i.type!=='drone'&&i.type!=='scanner');
      for(const id of me.toolIds??[]){
        const def=WORLD_ITEMS.find(i=>i.id===id);
        if(def){this.inventory.push({id:def.id,type:def.type,name:def.name,description:def.description,count:1});if(!previousTools.includes(id)){this.audio.playPickup();this.callbacks.onEventToast('Collected '+def.name+'.');}}
      }
      this.health = me.health;
      this.incapacitated = me.incapacitated || me.eliminated;
      this.escaped = me.escaped;
      if (me.escaped) this.clearInput();
    }
    this.circuitSolved = state.circuitSolved;
    this.powerRestored = state.powerRestored;
    this.securityUnlocked = state.securityUnlocked;
    this.exitUnlocked = state.exitUnlocked;
    this.elapsedSec = state.elapsedSec;
    this.switchesOn = new Set(state.switchesOn);
    this.collectedItemIds = new Set(state.collectedItemIds);
    this.audio.setPowerHum(state.powerRestored);

    for (const iv of this.items.values()) {
      const taken = this.collectedItemIds.has(iv.id);
      iv.collected = taken;
      iv.mesh.setEnabled(!taken);
      if (iv.light) iv.light.intensity = taken ? 0 : 0.45;
    }

    for (const ds of state.doors) {
      const dv = this.doors.get(ds.id);
      const def = CAMPUS_DOORS.find((x) => x.id === ds.id);
      if (dv && def) {
        dv.open = ds.open;
        dv.locked = ds.locked;
        dv.targetAngle = def.rotationY + (ds.open ? Math.PI * 0.48 : 0);
      }
    }

    if (this.exitBeaconLight) {
      this.exitBeaconLight.diffuse = Color3.FromHexString(state.exitUnlocked ? '#22c55e' : '#dc2626');
    }

    // Sync real connected remote players only
    const myId = this.multiplayer?.playerId;
    const seen = new Set<string>();
    for (const p of state.players) {
      if (p.id === myId || !p.connected) continue;
      seen.add(p.id);
      this.ensureRemotePeer(p);
      void this.voice?.connectToPeer(p.id);
    }
    for (const [id, peer] of this.remotePeers.entries()) {
      if (!seen.has(id)) {
        peer.rig.dispose();
        peer.spot.dispose();
        this.remotePeers.delete(id);
        this.voice?.removePeer(id);
      }
    }

    if (this.active && (state.status === 'victory' || state.status === 'defeat')) {
      this.active = false;
      this.audio.resetCampus();
      this.callbacks.onGameEnd(state.status, {
        durationSec: state.elapsedSec,
        objectivesCompleted: state.objectives.filter((o) => o.completed).length,
        totalObjectives: state.objectives.length,
        playersCount: state.players.length,
      });
    }
  }

  private applyTickSnapshot(msg: Record<string, unknown>): void {
    if(Array.isArray(msg.hunters))this.hunters=msg.hunters as NetMonsterState[];
    if(msg.lift) this.applyLift(msg.lift as LiftState);
    const monster = msg.monster as { x: number; y: number; z: number; yaw: number; state: MonsterAIState } | undefined;
    if (monster) {
      this.monsterPos.set(monster.x, monster.y, monster.z);
      this.monsterYaw = monster.yaw;
      this.monsterState = monster.state;
    }
    const players = msg.players as NetPlayerState[] | undefined;
    const myId = this.multiplayer?.playerId;
    if (Array.isArray(players)) {
      for (const p of players) {
        if (p.id === myId) {
          this.health = p.health;
          this.incapacitated = p.incapacitated || p.eliminated;
          this.escaped = p.escaped;
          continue;
        }
        const peer = this.remotePeers.get(p.id);
        if (peer) {
          peer.targetPos.set(p.x, p.y, p.z);
          peer.targetYaw = p.yaw;
          peer.state = { ...peer.state, ...p };
        }
      }
    }
  }

  private ensureRemotePeer(player: NetPlayerState): void {
    if (!this.scene) return;
    let peer = this.remotePeers.get(player.id);
    if (!peer) {
      const rig = buildSurvivorRig(this.scene, `peer_${player.id}`, player.appearance);
      const spot = new SpotLight(
        `peer_fl_${player.id}`,
        new Vector3(player.x, player.y + 1.35, player.z),
        new Vector3(0, 0, 1),
        Math.PI / 3.8,
        10,
        this.scene,
      );
      spot.intensity = 2.0;
      spot.range = 20;
      peer = {
        id: player.id,
        rig,
        targetPos: new Vector3(player.x, player.y, player.z),
        targetYaw: player.yaw,
        spot,
        state: player,
      };
      this.remotePeers.set(player.id, peer);
    } else {
      if (JSON.stringify(peer.state.appearance) !== JSON.stringify(player.appearance)) peer.rig.updateAppearance(player.appearance);
      peer.targetPos.set(player.x, player.y, player.z);
      peer.targetYaw = player.yaw;
      peer.state = player;
    }
  }

  private bindInputEvents(): void {
    window.addEventListener('blur', this.clearInput);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('mousemove', this.handleMouseMove);
    this.canvas.addEventListener('click', this.handleCanvasClick);
    this.canvas.addEventListener('pointerdown',this.beginDrag);
    this.canvas.addEventListener('pointermove',this.dragLook);
    this.canvas.addEventListener('lostpointercapture',this.endDrag);
  }

  private beginDrag = (e:PointerEvent):void => {
    if(e.button!==0 || this.dragPointer || document.pointerLockElement || !this.active || this.paused || this.inputBlocked || this.surveillance || this.activeNote || this.circuitPuzzleOpen)return;
    this.canvas.setPointerCapture(e.pointerId);
    this.dragPointer={id:e.pointerId,x:e.clientX,y:e.clientY};
  };
  private dragLook = (e:PointerEvent):void => {
    const d=this.dragPointer;
    if(!d || d.id!==e.pointerId || document.pointerLockElement || this.surveillance)return;
    const scale=e.pointerType==='mouse'?0.0022*this.settings.mouseSensitivity:0.0042*this.settings.touchSensitivity;
    this.yaw+=(e.clientX-d.x)*scale;
    this.pitch=Math.max(-1.35,Math.min(1.35,this.pitch+(e.clientY-d.y)*scale));
    d.x=e.clientX;d.y=e.clientY;
  };
  private endDrag = (e:PointerEvent):void => {
    if(this.dragPointer?.id===e.pointerId)this.dragPointer=null;
  }

  private handleCanvasClick = (): void => {
    this.audio.unlock();
    if (this.active && !this.paused && !this.inputBlocked && !this.circuitPuzzleOpen && !this.activeNote && !this.surveillance) {
      if (document.pointerLockElement !== this.canvas && matchMedia('(any-pointer: fine)').matches) {
        try { void Promise.resolve(this.canvas.requestPointerLock?.()).catch(() => {}); } catch { /* unavailable in sandboxed frames */ }
      }
    }
  };

  private handleMouseMove = (e: MouseEvent): void => {
    if (!this.active || this.paused || this.inputBlocked || this.circuitPuzzleOpen || this.activeNote) return;
    if (document.pointerLockElement !== this.canvas) return;
    const sens = 0.0022 * this.settings.mouseSensitivity;
    if(this.surveillance==='cctv')return;
    if(this.surveillance==='drone'){this.droneYaw+=e.movementX*sens;this.dronePitch=Math.max(-1.54,Math.min(1.54,this.dronePitch+e.movementY*sens));return;}
    this.yaw += e.movementX * sens;
    this.pitch = Math.max(-1.35, Math.min(1.35, this.pitch + e.movementY * sens));
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    const code = e.code;
    if (!this.active || this.paused || this.inputBlocked || this.circuitPuzzleOpen || this.activeNote ||
        (e.target instanceof HTMLElement && (e.target.matches('input, textarea, select') || e.target.isContentEditable || (!this.surveillance && e.target.matches('button, summary') && (code==='Space'||code==='Enter'))))) return;
    this.keys.add(code);
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code) || (this.surveillance==='drone' && /^(Key[WASDQERCIJKLFX]|Shift|Control)/.test(code))) e.preventDefault();
    if (code === 'KeyT') this.voice?.setPttHeld(true);
    if (e.repeat || this.escaped || this.incapacitated) return;

    if(this.surveillance==='cctv'){
      if(code==='KeyQ')this.selectCamera(this.cameraIndex-1);
      if(code==='KeyE')this.selectCamera(this.cameraIndex+1);
      if(code==='KeyR')this.closeSurveillance();
      return;
    }
    if(this.surveillance==='drone'){if(code==='KeyR')this.toggleDrone();else if(code==='KeyF')this.toggleDroneLight();return;}
    if(code==='KeyR'){this.toggleDrone();return;}
    if(code==='KeyG'){this.scanMotion();return;}
    if (/^Digit[1-4]$/.test(code)) {
      this.selectElevatorFloor((Number(code.slice(-1))-1) as FloorIndex);
    } else if (code === 'KeyF') {
      this.toggleFlashlight();
    } else if (code === 'KeyV') {
      this.togglePerspective();
    } else if (code === 'KeyE') {
      this.triggerInteract();
    } else if (code === 'KeyC' || code === 'ControlLeft') {
      this.toggleCrouch();
    } else if (code === 'Space' && !this.liftLockedIn() && this.grounded && !this.hidingSpotId) {
      this.velY = 5.2;
      this.grounded = false;
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
    if (e.code === 'KeyT') this.voice?.setPttHeld(false);
  };

  private reachableStation(target:{x:number;z:number},range:number):boolean {
    return isNearGroundInteraction(this.pos,target,range) &&
      !this.segmentIntersectsCollider(this.pos.x,this.pos.z,target.x,target.z,1.25);
  }

  private nearbyPerson():Person|undefined{
    if(Math.abs(this.pos.y)>1.2||this.surveillance||this.hidingSpotId)return;
    if(Math.abs(this.pos.x-gate.x)<2.9&&Math.abs(this.pos.z-gate.z)<3.6)return 'guard';
    if(this.mode!=='practice')return;
    return people.find(p=>p.id!=='guard'&&Math.hypot(this.pos.x-p.x,this.pos.z-p.z)<2.6
      &&!this.segmentIntersectsCollider(this.pos.x,this.pos.z,p.x,p.z,1.2))?.id;
  }
  private talk(person:Person){
    this.clearInput();
    if(typeof document!=='undefined'&&document.pointerLockElement===this.canvas)document.exitPointerLock?.();
    this.activeNote=dialogue(person,this.hasPass,this.pos.z<gate.z,this.inventory.some(i=>i.type==='drone'));
  }
  public reply(id:Reply){
    const chat=this.activeNote;
    if(!this.active||this.paused||this.incapacitated||!chat||!('person' in chat)||this.nearbyPerson()!==chat.person)return;
    const choice=chat.choices.find(c=>c.id===id);
    if(!choice)return;
    if(id==='more'){this.talk(chat.person);return;}
    if(id==='scan'&&chat.person==='guard'&&this.hasPass){
      this.gateTime=6;
      this.gateSide=Math.sign(this.pos.z-gate.z);
      this.closeOverlays();
      this.audio.playClick();
      this.callbacks.onEventToast(this.gateSide<0?'RFID accepted · Welcome to campus':'RFID accepted · Exit to plaza');
      return;
    }
    let body:string;
    if(id==='pass'&&chat.person==='guard'&&!this.hasPass){
      this.inventory.push({id:'visitor_pass',type:'rfid',name:'Campus RFID Pass',count:1,description:'Tap at the south security gate to enter or leave.'});
      this.audio.playPickup();
      this.activeNote={...dialogue('guard',true,this.pos.z<gate.z,false),said:choice.label,body:'Here you go. Tap your new pass now. Keep it for the return trip.'};
      return;
    }
    if(id==='drone'&&chat.person==='instructor'&&this.mode==='practice'){
      this.collectItem(WORLD_ITEMS.find(i=>i.id==='item_drone')!);
      body='It’s yours for this exercise. Step outside through either doorway before climbing. The roof is solid.';
    }else if(id==='advice'||id==='directions'){
      const lines:Partial<Record<Reply,string>>=answers[chat.person];
      body=lines[id]??'See you around.';
    }else return;
    this.activeNote={...chat,said:choice.label,body,choices:[{id:'more',label:'Ask another question'}]};
  }
  private updateCampusPeople(dt:number){
    const dx=this.pos.x-gate.x,dz=this.pos.z-gate.z;
    if(this.gateTime>0){
      this.gateTime=Math.max(0,this.gateTime-dt);
      if(this.gateSide*dz<-.85)this.gateTime=0;
      if(Math.abs(dx)<gate.half+.5&&Math.abs(dz)<.8)this.gateTime=Math.max(this.gateTime,.3);
    }
    this.barrier?.setEnabled(!this.gateTime);
    if(this.reader)this.reader.emissiveColor.set(this.gateTime ? .03 : 1,this.gateTime?1:.25,.12);
    if(!this.scene||!this.camera)return;
    for(const person of people){
      let rig=this.residents.get(person.id);
      const visible=this.active&&(person.id==='guard'||this.mode==='practice')&&
        Math.hypot(this.camera.position.x-person.x,this.camera.position.z-person.z,this.camera.position.y)<25;
      if(!visible){if(rig?.root.isEnabled())rig.root.setEnabled(false);continue;}
      if(!rig){
        rig=buildSurvivorRig(this.scene,person.id,person.appearance);
        rig.root.position.set(person.x,0,person.z);
        this.residents.set(person.id,rig);
      }
      if(!rig.root.isEnabled())rig.root.setEnabled(true);
      rig.root.rotation.y=Math.atan2(this.pos.x-person.x,this.pos.z-person.z);
      rig.animate(dt,{moving:false,sprinting:false,crouching:false,incapacitated:false,flashlightOn:false});
      if(this.activeNote&&'person' in this.activeNote&&this.activeNote.person===person.id)
        rig.rightArmPivot.rotation.x=-.75+.18*Math.sin(performance.now()*.005);
    }
  }
  private findNearestInteractable(): { prompt: string; action: () => void } | null {
    if (this.escaped || this.incapacitated) return null;
    if (this.hidingSpotId) {
      return {
        prompt: '[E] Leave hiding spot',
        action: () => {
          if (this.preHidePos) this.pos.copyFrom(this.preHidePos);
          this.hidingSpotId = null;
          this.preHidePos = null;
          this.audio.playDoorCreak();
        },
      };
    }

    if(this.surveillance==='cctv')return {prompt:'[E] Next camera · [R] Exit CCTV',action:()=>this.selectCamera(this.cameraIndex+1)};
    if(this.surveillance==='drone')return null;
    const person=this.nearbyPerson();
    if(person&&!this.gateTime){
      const name=people.find(p=>p.id===person)!.name;
      return {prompt:'[E] '+(person==='guard'?'Guard · RFID pass':'Talk to '+name),action:()=>this.talk(person)};
    }
    if(this.isPlayerInElevatorCab()){
      return {prompt:this.lift.phase==='idle'?'[E] Next floor · Select destination': 'Lift '+this.lift.phase+' · '+FLOORS[this.lift.target].label,action:()=>this.selectElevatorFloor(((this.lift.floor+1)%FLOORS.length) as FloorIndex)};
    }
    for(const f of FLOORS) if(nearLiftCall(this.pos,f.index)){
      if(this.lift.phase!=='idle') return {prompt:'Lift busy · '+FLOORS[this.lift.target].label,action:()=>{}};
      if(this.lift.floor!==f.index) return {prompt:'[E] Call lift to '+f.label,action:()=>this.requestElevatorMove(f.index,'call')};
    }

    // Prioritize the closest reachable pickup, independent of declaration order.
    let nearest: (typeof WORLD_ITEMS)[number] | undefined;
    let nearestDistance = 2.2;
    for (const item of WORLD_ITEMS) {
      const iv = this.items.get(item.id);
      if (!iv || iv.collected || (item.id === 'item_exit_key' && !this.securityUnlocked)) continue;
      if (!isNearFloorInteraction(this.pos,item,nearestDistance,0.9)) continue;
      if (this.segmentIntersectsCollider(this.pos.x,this.pos.z,item.x,item.z,this.pos.y+1.2)) continue;
      nearest=item;
      nearestDistance=Math.hypot(this.pos.x-item.x,this.pos.z-item.z);
    }
    if (nearest) {
      const item=nearest;
      return {prompt:'[E] Pick up '+item.name,action:()=>this.collectItem(item)};
    }

    if(this.reachableStation(CCTV_CONSOLE,1.65))return {prompt:this.powerRestored?'[E] Inspect live CCTV cameras':'CCTV offline · Restore generator',action:()=>{if(this.powerRestored){this.surveillance='cctv';this.cameraIndex=0;this.clearInput();if(document.pointerLockElement===this.canvas)document.exitPointerLock?.();}else this.callbacks.onEventToast('Restore power to activate CCTV.');}};

    // 2. Doors
    for (const d of CAMPUS_DOORS) {
      const dv = this.doors.get(d.id);
      if (!dv) continue;
      if (isNearFloorInteraction(this.pos, d, 2.6)) {
        if (dv.locked) {
          if (d.isExit) {
            const hasKey = this.collectedItemIds.has('item_exit_key');
            if (canUnlockExit(this.collectedItemIds, this.powerRestored, this.switchesOn)) {
              return {
                prompt: `[E] Unlock ${d.label}`,
                action: () => this.toggleDoor(d.id),
              };
            }
            return {
              prompt: !this.powerRestored
                ? `${d.label} (Requires Backup Power)`
                : !hasKey ? `${d.label} (Requires Emergency Exit Key)` : `${d.label} (Engage both wing breakers)`,
              action: () => this.callbacks.onEventToast('Restore power, engage both wing breakers, and retrieve the Exit Key.'),
            };
          }
          if (d.requiresPower && !this.powerRestored) {
            return {
              prompt: `${d.label} (Locked — Restore Generator)`,
              action: () => this.callbacks.onEventToast('Security door is magnetically locked until power returns.'),
            };
          }
        }
        return {
          prompt: `[E] ${dv.open ? 'Close' : 'Open'} ${d.label}`,
          action: () => this.toggleDoor(d.id),
        };
      }
    }

    // 3. Electrical Circuit Panel
    const cp = STATION_POSITIONS.circuitPanel;
    if (this.reachableStation(cp, 2.4) && !this.circuitSolved) {
      return {
        prompt: '[E] Calibrate Electrical Circuit Panel',
        action: () => {
          this.clearInput();
          this.circuitPuzzleOpen = true;
          if (document.pointerLockElement === this.canvas) document.exitPointerLock?.();
        },
      };
    }

    // 4. Backup Generator
    const gen = STATION_POSITIONS.generator;
    if (this.reachableStation(gen, 2.8) && !this.powerRestored) {
      const generatorReady = canRestorePower(this.collectedItemIds, this.circuitSolved);
      return {
        prompt:
          generatorReady
            ? '[E] Restart Backup Generator'
            : 'Generator (Needs 3 Cards, 2 Fuses & Circuit)',
        action: () => {
          if (!generatorReady) {
            this.callbacks.onEventToast('Find all 3 access cards, both fuses, and balance the EE Lab circuit first.');
            return;
          }
          this.powerRestored = true;
          this.securityUnlocked = true;
          const secDoor = this.doors.get('door_security');
          if (secDoor) secDoor.locked = false;
          this.audio.setPowerHum(true);
          this.audio.playSchoolBell(0.8);
          this.callbacks.onEventToast('Backup power restored! Security Office door unlocked.');
          this.multiplayer?.sendAction('restore_generator');
        },
      };
    }

    // 5. Wing breaker switches
    for (const [id, st] of [
      ['breakerNorth', STATION_POSITIONS.breakerNorth],
      ['breakerEast', STATION_POSITIONS.breakerEast],
    ] as const) {
      if (!this.switchesOn.has(id) && this.reachableStation(st, 2.2)) {
        return {
          prompt: `[E] Engage ${st.label}`,
          action: () => {
            this.switchesOn.add(id);
            this.audio.playClick();
            this.callbacks.onEventToast(`${st.label} engaged.`);
            this.multiplayer?.sendAction('toggle_switch', { switchId: id });
          },
        };
      }
    }

    // 6. Hiding spots
    for (const h of HIDING_SPOTS) {
      if (isNearGroundInteraction(this.pos, h, 2.1)) {
        return {
          prompt: `[E] Hide inside ${h.label}`,
          action: () => {
            this.preHidePos = this.pos.clone();
            this.hidingSpotId = h.id;
            this.flashlightOn = false;
            this.pos.set(h.x, h.kind === 'desk' ? -0.45 : 0, h.z);
            this.audio.playDoorCreak();
          },
        };
      }
    }

    // 8. Revive downed teammate in MP
    for (const peer of this.remotePeers.values()) {
      if (peer.state.incapacitated && Math.abs(this.pos.y - peer.state.y) < 1.8 && Math.hypot(this.pos.x - peer.state.x, this.pos.z - peer.state.z) < 2.4) {
        return {
          prompt: `[E] Revive ${peer.state.name}`,
          action: () => this.multiplayer?.sendAction('revive', { targetId: peer.id }),
        };
      }
    }

    return null;
  }

  public triggerInteract(): void {
    if (this.activeNote) {
      this.closeOverlays();
      return;
    }
    if (!this.active || this.paused || this.inputBlocked || this.circuitPuzzleOpen || this.escaped || this.incapacitated) return;
    const target = this.findNearestInteractable();
    target?.action();
  }

  private collectItem(def: (typeof WORLD_ITEMS)[number]): void {
    const iv = this.items.get(def.id);
    if (!iv || iv.collected) return;
    if(this.isMultiplayer&&(def.type==='drone'||def.type==='scanner')){this.multiplayer?.sendAction('collect_item',{itemId:def.id});return;}
    iv.collected = true;
    iv.mesh.setEnabled(false);
    if (iv.light) iv.light.intensity = 0;
    this.collectedItemIds.add(def.id);
    this.audio.playPickup();

    if (def.type === 'battery') {
      this.battery = Math.min(100, this.battery + 55);
      this.droneCharge=Math.min(DRONE_SECONDS,this.droneCharge+40);
      this.callbacks.onEventToast('Battery recharged +55%.');
    } else if (def.type === 'medkit') {
      this.health = Math.min(100, this.health + 50);
      this.sanity = Math.min(100, this.sanity + 25);
      this.callbacks.onEventToast('Health restored +50.');
    } else if (def.type === 'note' && def.noteText) {
      this.clearInput();
      this.activeNote = { title: def.name, body: def.noteText };
      if (document.pointerLockElement === this.canvas) document.exitPointerLock?.();
    } else {
      const existing = this.inventory.find((i) => i.type === def.type);
      if (existing) existing.count += 1;
      else {
        this.inventory.push({
          id: def.id,
          type: def.type,
          name: def.name,
          description: def.description,
          count: 1,
        });
      }
      this.callbacks.onEventToast(`Collected ${def.name}.`);
    }

    this.multiplayer?.sendAction('collect_item', { itemId: def.id });
  }

  private toggleDoor(doorId: string): void {
    const dv = this.doors.get(doorId);
    const def = CAMPUS_DOORS.find((d) => d.id === doorId);
    if (!dv || !def) return;
    if(dv.open&&Math.abs(this.pos.y-def.y)<1.7&&Math.hypot(this.pos.x-def.x,this.pos.z-def.z)<0.7){this.callbacks.onEventToast('Step away from the doorway before closing.');return;}
    if (dv.locked) {
      if (def.isExit && canUnlockExit(this.collectedItemIds, this.powerRestored, this.switchesOn)) {
        dv.locked = false;
        dv.open = true;
        this.exitUnlocked = true;
        this.exitBeaconLight && (this.exitBeaconLight.diffuse = Color3.FromHexString('#22c55e'));
        this.callbacks.onEventToast('Emergency Exit Gate unlocked! Run north to escape!');
      } else if (!def.isExit && def.requiresPower && this.powerRestored) {
        dv.locked = false;
        dv.open = true;
        this.securityUnlocked = true;
      } else {
        return;
      }
    } else {
      dv.open = !dv.open;
    }
    dv.targetAngle = def.rotationY + (dv.open ? Math.PI * 0.48 : 0);
    this.audio.playDoorCreak();
    this.multiplayer?.sendAction('toggle_door', { doorId });
  }

  private computeObjectives(): ObjectiveState[] {
    if(this.mode==='explore')return [];
    const cards = ['item_card_eng', 'item_card_lab', 'item_card_admin'].filter((id) =>
      this.collectedItemIds.has(id),
    ).length;
    const fuses = ['item_fuse_1', 'item_fuse_2'].filter((id) =>
      this.collectedItemIds.has(id),
    ).length;
    const hasExitKey = this.collectedItemIds.has('item_exit_key');
    return [
      { id: 'obj_cards', label: 'Find 3 access cards', completed: cards >= 3, progress: cards, target: 3 },
      { id: 'obj_fuses', label: 'Collect 2 generator fuses', completed: fuses >= 2, progress: fuses, target: 2 },
      { id: 'obj_circuit', label: 'Balance EE Lab circuit panel', completed: this.circuitSolved },
      {
        id: 'obj_power',
        label: 'Restore generator & wing breakers',
        completed: this.powerRestored && this.switchesOn.size >= 2,
        progress: (this.powerRestored ? 1 : 0) + this.switchesOn.size,
        target: 3,
      },
      { id: 'obj_key', label: 'Get Exit Key in Security Office', completed: hasExitKey },
      { id: 'obj_exit', label: 'Escape through North Emergency Exit', completed: false },
    ];
  }

  private isPlayerInElevatorCab():boolean {return inLiftCab(this.pos,this.lift.y);}
  public selectElevatorFloor(target:FloorIndex):void {
    if(!this.active||this.paused||this.incapacitated||this.escaped||!this.isPlayerInElevatorCab()||!isFloorIndex(target))return;
    if(inLiftThreshold(this.pos,this.lift.floor)){this.callbacks.onEventToast('Step farther inside the lift.');return;}
    this.requestElevatorMove(target,'ride');
  }
  private requestElevatorMove(target:FloorIndex,mode:'call'|'ride'):void {
    if(this.lift.phase!=='idle'||this.lift.floor===target)return;
    if(this.isMultiplayer){this.multiplayer?.sendAction('elevator_'+mode,{floor:target});return;}
    this.applyLift(requestLift(this.lift,target));
  }
  private applyLift(next:LiftState):void {
    const previous=this.lift;
    const riding=this.isPlayerInElevatorCab();
    this.lift=next;
    if(riding&&next.phase==='closing'&&previous.phase!=='closing')this.ensureLevels(next.target);
    if(riding&&next.y!==previous.y){this.pos.y=next.y;this.velY=0;this.grounded=true;}
    if(this.elevatorCab)this.elevatorCab.position.y=next.y;
    if(previous.phase!==next.phase){
      if(next.phase==='closing'){this.audio.playClick();this.audio.playElevatorDoor();}
      if(next.phase==='moving')this.audio.setElevatorHum(true,next.target>next.floor);
      if(next.phase==='opening'){this.audio.setElevatorHum(false,true);this.audio.playElevatorChime();this.audio.playElevatorDoor();}
    }
    this.updateElevatorDoorsVisual();
  }
  private updateElevatorDoorsVisual():void {
    const halfDW=LIFT.doorWidth/2, slide=this.lift.doorOpen*(halfDW+0.04);
    if(this.elevatorCabDoors){this.elevatorCabDoors.left.position.x=-halfDW/2-slide;this.elevatorCabDoors.right.position.x=halfDW/2+slide;}
    for(const f of FLOORS){
      const ld=this.elevatorLandingDoors.get(f.index);
      if(ld){const offset=f.index===this.lift.floor&&this.lift.phase!=='moving'?slide:0;ld.left.position.x=LIFT.centerX-halfDW/2-offset;ld.right.position.x=LIFT.centerX+halfDW/2+offset;}
      const mat=this.elevatorIndicatorMats.get(f.index);
      if(mat)mat.emissiveColor=Color3.FromHexString(this.lift.floor===f.index&&this.lift.phase!=='moving'?'#22c55e':'#f59e0b');
    }
  }
  private updateElevator(dt:number):void {
    if(!this.active||this.paused||this.lift.phase==='idle')return;
    if(this.isMultiplayer&&!this.multiplayer?.connected)return;
    this.applyLift(advanceLift(this.lift,dt,!this.isMultiplayer&&inLiftThreshold(this.pos,this.lift.floor)));
  }
  private getFloorHeightAt(x:number,z:number,currentY:number):number {return walkableHeight(x,z,currentY,this.lift.y);}

  // Four-metre cells cover the full swing of each hinge. Expanding cells at
  // build time lets each movement substep read just one list without allocation.
  private nearbyColliders(x:number,z:number,radius:number):BoxCollider[]{
    if(radius>.5)return this.colliders;
    if(this.indexedCount!==this.colliders.length){
      this.collisionGrid.clear();
      for(const c of this.colliders){
        const d=c.doorId?CAMPUS_DOORS.find(d=>d.id===c.doorId):undefined;
        const margin=d?d.width+.65:.5;
        for(let i=Math.floor((c.minX-margin)/4);i<=Math.floor((c.maxX+margin)/4);i++){
          for(let j=Math.floor((c.minZ-margin)/4);j<=Math.floor((c.maxZ+margin)/4);j++){
            const key=i*128+j;
            const list=this.collisionGrid.get(key);
            if(list)list.push(c);else this.collisionGrid.set(key,[c]);
          }
        }
      }
      this.indexedCount=this.colliders.length;
    }
    return this.collisionGrid.get(Math.floor(x/4)*128+Math.floor(z/4))??this.emptyCell;
  }

  private collidesAt(nx: number, nz: number, radius = 0.36, footY = this.pos.y, height=1.65, bottomClearance=0.18): boolean {
    if(!this.gateTime&&footY<3.2&&Math.abs(nx-gate.x)<gate.half+radius&&Math.abs(nz-gate.z)<radius+.08)return true;
    if(footY<1.8&&people.some(p=>(p.id==='guard'||this.mode==='practice')&&(nx-p.x)**2+(nz-p.z)**2<(radius+.22)**2))return true;
    for (const c of this.nearbyColliders(nx,nz,radius)) {
      // Respect vertical elevation so ground walls don't block 2F terrace & upper railings don't block ground
      if (footY + height < c.minY || footY + bottomClearance > c.maxY) continue;
      if (c.doorId) {
        const dv = this.doors.get(c.doorId);
        if(dv){
          const def=CAMPUS_DOORS.find(d=>d.id===c.doorId);
          if(def){const dx=nx-dv.pivot.position.x,dz=nz-dv.pivot.position.z,angle=dv.pivot.rotation.y;
            const along=dx*Math.cos(angle)-dz*Math.sin(angle),across=dx*Math.sin(angle)+dz*Math.cos(angle);
            if(along>-radius&&along<def.width+radius&&Math.abs(across)<radius+0.075)return true;
            continue;
          }
        }
      }
      if (c.elevatorFloor !== undefined) {
        const canPass = liftDoorPassable(this.lift,c.elevatorFloor);
        if (canPass) continue;
      }
      if (
        nx + radius > c.minX &&
        nx - radius < c.maxX &&
        nz + radius > c.minZ &&
        nz - radius < c.maxZ
      ) {
        return true;
      }
    }
    return false;
  }

  private segmentIntersectsCollider(
    ax: number,
    az: number,
    bx: number,
    bz: number,
    eyeY: number,
  ): boolean {
    for (const c of this.colliders) {
      if (eyeY < c.minY || eyeY > c.maxY) continue;
      if (c.elevatorFloor !== undefined && liftDoorPassable(this.lift,c.elevatorFloor)) continue;
      if (c.doorId) {
        const dv=this.doors.get(c.doorId);
        const def=CAMPUS_DOORS.find(d=>d.id===c.doorId);
        if(dv&&def){
          const pivot=dv.pivot,cos=Math.cos(pivot.rotation.y),sin=Math.sin(pivot.rotation.y);
          const x=ax-pivot.position.x,z=az-pivot.position.z,u=bx-pivot.position.x,v=bz-pivot.position.z;
          if(segmentHitsBox(x*cos-z*sin,x*sin+z*cos,u*cos-v*sin,u*sin+v*cos,{minX:0,maxX:def.width,minZ:-.075,maxZ:.075})) return true;
          continue;
        }
      }
      if(segmentHitsBox(ax,az,bx,bz,c))return true;
    }
    return false;
  }

  private cameraDistance():number {
    // Keep a near-plane margin on the player side of walls and closed lift doors.
    const sin=Math.sin(this.yaw),cos=Math.cos(this.yaw);
    for(let i=1;i<=29;i++){
      const d=i*.1;
      if(this.collidesAt(this.pos.x-sin*d,this.pos.z-cos*d,.23,this.pos.y+1.35+.7*d/2.9,.22,0))return Math.max(0,d-.1);
    }
    return 2.9;
  }

  private checkWardenLineOfSight(dist: number): boolean {
    if (Math.abs(this.pos.y-this.monsterPos.y)>2.2 || dist > 28 || this.hidingSpotId || this.incapacitated) return false;
    const eyeY = this.pos.y + (this.crouching ? 1.05 : 1.62);
    if (this.segmentIntersectsCollider(this.pos.x, this.pos.z, this.monsterPos.x, this.monsterPos.z, eyeY)) {
      return false;
    }
    if (dist < 6.5) return true;
    const toX = (this.monsterPos.x - this.pos.x) / dist;
    const toZ = (this.monsterPos.z - this.pos.z) / dist;
    const lookX = Math.sin(this.yaw);
    const lookZ = Math.cos(this.yaw);
    const dot = toX * lookX + toZ * lookZ;
    // Generous forward LOS cone (~130 deg) so spotting The Warden triggers chase music immediately
    return dot > 0.36;
  }

  private stepSoloMonster(dt: number, moving: boolean): void {
    if(!this.hunters.length)return;
    stepHunters(this.hunters,[{id:'solo',x:this.pos.x,y:this.pos.y,z:this.pos.z,moving,
      hiding:Boolean(this.hidingSpotId),incapacitated:this.incapacitated,sprinting:this.sprinting,
      crouching:this.crouching,flashlightOn:this.flashlightOn&&!this.surveillance}],this.doors,dt,this.difficulty,()=>{
      if(!this.active)return;
      this.health=Math.max(0,this.health-34);
      this.sanity=Math.max(0,this.sanity-18);
      this.audio.playScareSting(this.settings.reducedJumpscare);
      if(this.settings.vibration&&navigator.vibrate)navigator.vibrate([120,40,120]);
      if(!this.health){
        this.incapacitated=true;this.active=false;this.closeSurveillance();
        const objectives=this.computeObjectives();
        this.audio.resetCampus();
        this.callbacks.onGameEnd('defeat',{durationSec:Math.round(this.elapsedSec),objectivesCompleted:objectives.filter(o=>o.completed).length,totalObjectives:objectives.length,playersCount:1});
      }else this.callbacks.onEventToast('Hit! Move away while it retreats.');
    });
  }

  private updateHunters(dt:number):void {
    if(!this.camera||!this.wardenRig)return;
    const floor=closestFloor(this.camera.position.y-1.5);
    const ids=floor===0?[0,1]:[floor+1];
    for(let slot=0;slot<2;slot++){
      const id=ids[slot],h=this.hunters[id];
      let rig=slot===0?this.wardenRig:this.otherRig;
      if(!h||Math.hypot(h.x-this.camera.position.x,h.z-this.camera.position.z)>this.camera.maxZ){
        if(rig?.root.isEnabled())rig.root.setEnabled(false);
        continue;
      }
      if(!rig){
        rig=this.otherRig=buildWardenRig(this.scene!);
        rig.root.scaling.set(1.08,.88,1.08);
      }
      const p=rig.root.position;
      if(this.rigOwners.get(rig)!==id||!rig.root.isEnabled()){
        p.set(h.x,h.y,h.z);this.rigOwners.set(rig,id);rig.root.setEnabled(true);
      }
      const k=this.isMultiplayer?Math.min(1,dt*10):1;
      const speed=Math.hypot(h.x-p.x,h.z-p.z)*k/Math.max(dt,.001);
      p.x+=(h.x-p.x)*k;p.z+=(h.z-p.z)*k;p.y=h.y;
      rig.root.rotation.y=h.yaw;rig.animate(dt,h.state,speed);
    }
  }

  private fixtures=new Map<PBRMaterial,Color3>();
  private lastBlackout:boolean|null=null;
  private isBlackout(){return this.active&&!this.isMenuOrbit&&!this.powerRestored;}
  private updateAtmosphere(dt: number): void {
    const dark=this.isBlackout();
    if(dark!==this.lastBlackout){
      this.lastBlackout=dark;
      this.lightCullTimer=0;
      if(this.scene)this.scene.ambientColor=dark?new Color3(.008,.01,.018):new Color3(.14,.16,.2);
      if(this.hemiLight)this.hemiLight.intensity=dark ? .12 : this.liteMode() ? 1.1 : .8;
      for(const [material,color] of this.fixtures){
        material.emissiveColor=dark?Color3.Black():color;
        const lite=this.liteMaterials.get(material);
        if(lite)lite.emissiveColor=material.emissiveColor;
      }
      for(const tv of this.tvStaticLights)tv.light.intensity=dark?0:.44;
    }
    // Flickering fluorescent corridor lights
    const t = performance.now() / 1000;
    for (const zl of this.zoneLights) {
      if(dark){zl.light.intensity=0;continue;}
      if (this.liteMode()) break;
      const powerBoost = this.powerRestored ? 1.38 : 0.72;
      if (zl.flicker && !this.powerRestored && !this.settings.reducedFlashing) {
        const wave = Math.sin(t * 9.5 + zl.phase) * Math.sin(t * 23 + zl.phase * 2);
        zl.light.intensity = zl.baseIntensity * powerBoost * (wave > 0.75 ? 0.25 : 1.0);
      } else {
        zl.light.intensity = zl.baseIntensity * powerBoost;
      }
    }

    // Thunderstorm lightning flashes
    this.lightningTimer -= dt;
    if (this.lightningTimer <= 0) {
      this.lightningTimer = 11 + Math.random() * 14;
      if (!this.settings.reducedFlashing) {
        this.lightningFlash = 1.0;
      }
      if (this.active) this.audio.playThunder();
    }
    if (this.lightningFlash > 0) {
      this.lightningFlash = Math.max(0, this.lightningFlash - dt * 2.4);
    }
    if (this.moonLight) {
      this.moonLight.intensity = dark ? .035+this.lightningFlash*.25 : .42+this.lightningFlash*2.2;
    }

    // Periodic eerie distant school bell
    this.bellTimer -= dt;
    if (this.bellTimer <= 0) {
      this.bellTimer = 38 + Math.random() * 22;
      if (this.active) this.audio.playSchoolBell(0.45);
    }

    // Randomized eerie environmental audio cues (structural creaks, water drips, storm wind gusts)
    const zone = resolveZoneName(this.pos.x, this.pos.y, this.pos.z);
    const outdoor = this.isMenuOrbit || zone === 'University Walk' || zone === 'Sports Court' || zone === 'Outdoor Courtyard' || zone === '2nd Floor Courtyard Terrace';
    this.eerieCreakTimer -= dt;
    if (this.eerieCreakTimer <= 0) {
      this.eerieCreakTimer = 14 + Math.random() * 16;
      if (this.active && !this.paused) this.audio.playEerieCreak();
    }
    this.waterDripTimer -= dt;
    if (this.waterDripTimer <= 0) {
      this.waterDripTimer = zone === 'Haunted Restrooms' ? 1.8 + Math.random() * 2.2 : 5.5 + Math.random() * 7;
      if (this.active && !this.paused && !outdoor) {
        this.audio.playWaterDrip(zone === 'Haunted Restrooms');
      }
    }
    this.windGustTimer -= dt;
    if (this.windGustTimer <= 0) {
      this.windGustTimer = 10 + Math.random() * 12;
      if (this.active && !this.paused) this.audio.playWindGust(outdoor);
    }

    // Subtle courtyard tree sway in storm wind
    if (!this.settings.reducedMotion && !this.liteMode()) {
      for (const tr of this.swayTrees) {
        tr.node.rotation.z = Math.sin(t * 0.9 + tr.phase) * 0.032 + Math.sin(t * 2.3 + tr.phase) * 0.012;
        tr.node.rotation.x = Math.cos(t * 0.7 + tr.phase) * 0.022;
      }
    }

    // Smooth door swings
    for (const dv of this.doors.values()) {
      const diff = dv.targetAngle - dv.pivot.rotation.y;
      if (Math.abs(diff) > 0.005) {
        dv.pivot.rotation.y += diff * Math.min(1, dt * 6);
      }
    }

    // Flickering broken CRT TV static lights
    if (!dark && !this.settings.reducedFlashing && !this.liteMode()) {
      for (const tv of this.tvStaticLights) {
        const w = Math.sin(t * 17 + tv.phase) * Math.sin(t * 29 + tv.phase * 1.7);
        tv.light.intensity = w > 0.65 ? 0.85 : w < -0.5 ? 0.18 : 0.44;
      }
    }

    // Throttled PointLight distance culler: keeps only the nearest lights active so shaders never pop/flicker
    this.lightCullTimer -= dt;
    if (!this.liteMode() && this.lightCullTimer <= 0 && this.scene && this.camera) {
      this.lightCullTimer = 0.22;
      const camPos = this.camera.position;
      const maxActivePoint =
        this.settings.graphics === 'low'
          ? 3
          : this.settings.graphics === 'medium'
            ? 5
            : this.settings.graphics === 'high'
              ? 7
              : 10;
      const maxDistSq = this.settings.graphics === 'low' ? 22 * 22 : 30 * 30;
      const candidates: Array<{ light: PointLight; distSq: number }> = [];
      for (const lt of this.scene.lights) {
        if (!(lt instanceof PointLight)) continue;
        if (lt.name === 'elev_cab_light' || lt.name === 'exit_beacon') {
          lt.setEnabled(true);
          continue;
        }
        const wp = lt.getAbsolutePosition();
        const dSq = Vector3.DistanceSquared(camPos, wp);
        if (lt.intensity===0 || Math.abs(wp.y-camPos.y)>4.25 || dSq > maxDistSq) {
          lt.setEnabled(false);
        } else {
          candidates.push({ light: lt, distSq: dSq });
        }
      }
      candidates.sort((a, b) => a.distSq - b.distSq);
      for (let i = 0; i < candidates.length; i++) {
        candidates[i].light.setEnabled(i < maxActivePoint);
      }
    }

    // Update moving Service Elevator
    this.updateElevator(dt);

    // Update low-sanity chromatic aberration & creeping 3D shadows
    this.updateSanityPostProcess(dt);
  }

  private updateSanityPostProcess(dt: number): void {
    const scene = this.scene;
    if (!scene) return;

    const inMenu = this.isMenuOrbit || !this.active;
    const targetDread = inMenu || this.surveillance ? 0 : Math.max(0, Math.min(1, (60 - this.sanity) / 60));
    this.smoothedDread += (targetDread - this.smoothedDread) * Math.min(1, dt * 2.4);
    const dread = this.surveillance ? 0 : this.smoothedDread;

    const t = performance.now() / 1000;
    const allowPulse = !this.settings.reducedMotion && !this.settings.reducedFlashing;
    const breathe = allowPulse ? 0.86 + 0.14 * Math.sin(t * (1.7 + dread * 2.9)) : 1.0;

    const scareSpike =
      !this.surveillance && this.jumpscareShakeTimer > 0 && this.jumpscareDuration > 0
        ? this.jumpscareShakeTimer / this.jumpscareDuration
        : 0;
    const sightSpike = inMenu || this.surveillance ? 0 : this.sightIntensity;

    // 1. Creeping 3D fog & ambient darkening pull shadows inward while keeping flashlight readable
    const targetFogDensity = (this.liteMode() ? (this.emergencyQuality ? 0.070 : 0.049) : 0.028) + dread * dread * 0.017 * breathe;
    scene.fogDensity += (targetFogDensity - scene.fogDensity) * Math.min(1, dt * 3.0);
    scene.fogColor.set(
      0.035 - dread * 0.014,
      0.042 - dread * 0.024,
      0.058 - dread * 0.03,
    );
    if (this.hemiLight) {
      const targetHemi = this.isBlackout() ? .12 : this.liteMode() ? 1.1 - dread * 0.10 : .8 - dread * .21;
      this.hemiLight.intensity += (targetHemi - this.hemiLight.intensity) * Math.min(1, dt * 2.5);
    }

    // 2. Post-process radial chromatic aberration, creeping vignette & film grain (skipped on Low preset)
    const p = this.sanityPipeline;
    if (!p || this.settings.graphics === 'low' || this.liteMode()) return;

    const abScale = this.settings.reducedJumpscare ? 0.45 : 1.0;
    const abBase = dread * dread * 38 * breathe;
    const abSight = sightSpike * 15 * (allowPulse ? 0.85 + 0.15 * Math.sin(t * 7.5) : 1);
    const abScare = scareSpike * 62;
    p.chromaticAberration.aberrationAmount = (abBase + abSight + abScare) * abScale;

    if (allowPulse && dread > 0.1) {
      // Subtle slow lens drift around the viewport edges at low sanity
      p.chromaticAberration.direction.set(
        Math.sin(t * 0.9) * dread * 0.35,
        Math.cos(t * 0.7) * dread * 0.25,
      );
    } else {
      p.chromaticAberration.direction.set(0, 0);
    }

    p.imageProcessing.vignetteWeight = 1.2 + dread * 3.6 * breathe + sightSpike * 0.8 + scareSpike * 1.4;
    p.imageProcessing.vignetteStretch = dread * 0.52;
    p.imageProcessing.vignetteColor.set(
      0.02 + dread * 0.11 + scareSpike * 0.2,
      0.015 - dread * 0.008,
      0.025 - dread * 0.012,
      1,
    );

    p.grain.intensity = this.settings.reducedFlashing ? 2 + dread * 6 : 2 + dread * 15 + sightSpike * 4;
  }

  private update(dt: number): void {
    if(this.active){
      const level=this.surveillance==='cctv'?CAMERA_FEEDS[this.cameraIndex].floor:closestFloor(this.pos.y);
      if(this.surveillance!=='drone'&&(!this.liftLockedIn()||this.surveillance))this.ensureLevels(level);
    }
    this.updateCampusPeople(dt);
    this.updateAtmosphere(dt);

    // Track real FPS
    if (dt > 0.0001) {
      this.fpsSamples.push(this.engine?.getFps() || 60);
      if (this.fpsSamples.length > 20) this.fpsSamples.shift();
    }

    if (this.isMenuOrbit && this.camera) {
      if (!this.settings.reducedMotion) this.orbitAngle += dt * 0.14;
      const radius = 10.5;
      this.camera.position.set(Math.cos(this.orbitAngle) * radius, 3.2, Math.sin(this.orbitAngle) * radius);
      this.camera.setTarget(new Vector3(0, 1.4, 0));
      if (this.flashlight) this.flashlight.intensity = 0;
      if (this.wardenRig) {
        this.wardenRig.root.setEnabled(true);
        this.wardenRig.root.position.set(-4.5, 0, 5.2);
        this.wardenRig.root.rotation.y = Math.atan2(4.5, -5.2);
        this.wardenRig.animate(dt, 'patrol');
      }
      return;
    }

    if (!this.active || this.paused) return;

    this.elapsedSec += dt;
    this.scanCooldown=Math.max(0,this.scanCooldown-dt);

    // Touch look delta
    if (this.mobileInput.lookDeltaX !== 0 || this.mobileInput.lookDeltaY !== 0) {
      const tSens = 0.0042 * this.settings.touchSensitivity;
      if(this.surveillance==='drone'){this.droneYaw+=this.mobileInput.lookDeltaX*tSens;this.dronePitch=Math.max(-1.54,Math.min(1.54,this.dronePitch+this.mobileInput.lookDeltaY*tSens));}
      else if(!this.surveillance){this.yaw += this.mobileInput.lookDeltaX * tSens;this.pitch = Math.max(-1.35, Math.min(1.35, this.pitch + this.mobileInput.lookDeltaY * tSens));}
      this.mobileInput.lookDeltaX = 0;
      this.mobileInput.lookDeltaY = 0;
    }

    // Player movement
    let inputX = this.mobileInput.moveX;
    let inputZ = this.mobileInput.moveZ;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) inputZ += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) inputZ -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) inputX += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) inputX -= 1;

    const len = Math.hypot(inputX, inputZ);
    if (len > 1) {
      inputX /= len;
      inputZ /= len;
    }

    const wantsSprint = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.mobileInput.sprint;
    const moving = len > 0.08 && !this.surveillance && !this.liftLockedIn() && !this.inputBlocked && !this.escaped && !this.hidingSpotId && !this.incapacitated && !this.circuitPuzzleOpen && !this.activeNote;
    this.sprinting = moving && wantsSprint && this.stamina > 4 && !this.crouching;

    if (this.sprinting) this.stamina = Math.max(0, this.stamina - dt * 20);
    else this.stamina = Math.min(100, this.stamina + dt * 13);

    const speed = this.sprinting ? 6.2 : this.crouching ? 2.1 : 3.9;
    if (moving) {
      const forwardX = Math.sin(this.yaw);
      const forwardZ = Math.cos(this.yaw);
      const rightX = Math.cos(this.yaw);
      const rightZ = -Math.sin(this.yaw);
      const moveX = (forwardX * inputZ + rightX * inputX) * speed * dt;
      const moveZ = (forwardZ * inputZ + rightZ * inputX) * speed * dt;

      const steps = Math.max(1, Math.ceil(Math.hypot(moveX, moveZ) / 0.15));
      for (let step = 0; step < steps; step++) {
        if (!this.collidesAt(this.pos.x + moveX / steps, this.pos.z)) this.pos.x += moveX / steps;
        if (!this.collidesAt(this.pos.x, this.pos.z + moveZ / steps)) this.pos.z += moveZ / steps;
      }

      if(this.grounded && !this.surveillance)this.audio.playFootstep(
        this.sprinting,
        this.crouching,
        resolveFloorSurface(this.pos.x, this.pos.y, this.pos.z),
      );
      if (this.settings.cameraBob && !this.settings.reducedMotion) {
        this.bobTimer += dt * (this.sprinting ? 13 : 8.5);
      }
    }

    // Jump, gravity & walkable staircase / 2F terrace / elevator floor height
    if (this.mobileInput.jumpQueued && !this.surveillance && !this.liftLockedIn() && this.grounded && !this.hidingSpotId && !this.incapacitated && !this.escaped && !this.inputBlocked) {
      this.velY = 5.2;
      this.grounded = false;
    }
    this.mobileInput.jumpQueued = false;

    if (!this.hidingSpotId) {
      const groundY = this.getFloorHeightAt(this.pos.x, this.pos.z, this.pos.y);
      if (this.elevatorState === 'moving' && this.isPlayerInElevatorCab()) {
        this.pos.y = this.elevatorY;
        this.velY = 0;
        this.grounded = true;
      } else {
        if(groundY < this.pos.y-.08)this.grounded=false;
        this.velY -= 14 * dt;
        this.pos.y += this.velY * dt;
        if (this.pos.y <= groundY + 0.08 && this.velY <= 0.6) {
          this.pos.y = groundY;
          this.velY = 0;
          this.grounded = true;
        } else if (groundY > this.pos.y && groundY - this.pos.y < 0.75) {
          // Smoothly step up concrete stair treads
          this.pos.y = groundY;
          this.velY = 0;
          this.grounded = true;
        }
      }
    }

    // Flashlight battery drain & low flicker
    if (this.flashlightOn && !this.surveillance && this.mode!=='explore') {
      this.battery = Math.max(0, this.battery - dt * 0.9);
      if (this.battery <= 0) this.flashlightOn = false;
    }

    // Solo AI vs remote monster interpolation
    if (!this.isMultiplayer) {
      this.stepSoloMonster(dt, moving);
      if (!this.active) return;
    }
    let nearest=Infinity;
    this.monsterState='idle';
    for(const h of this.hunters){
      if(Math.abs(h.y-this.pos.y)>2.2)continue;
      const d=Math.hypot(h.x-this.pos.x,h.z-this.pos.z);
      if(d<nearest){nearest=d;this.monsterPos.set(h.x,h.y,h.z);this.monsterState=h.state;}
    }
    const mdx = this.monsterPos.x - this.pos.x;
    const mdz = this.monsterPos.z - this.pos.z;
    const monsterDist = nearest===Infinity ? 999 : Math.hypot(mdx, mdz, this.monsterPos.y-this.pos.y);
    if (monsterDist < 12 && !this.hidingSpotId && Math.abs(this.pos.y-this.monsterPos.y)<2.2 && !this.segmentIntersectsCollider(this.pos.x,this.pos.z,this.monsterPos.x,this.monsterPos.z,this.pos.y+1.2)) this.sanity = Math.max(0, this.sanity - dt * 3.2);
    else if (this.flashlightOn || this.powerRestored) this.sanity = Math.min(100, this.sanity + dt * 1.4);

    // Direct Line-Of-Sight detection for dynamic intensifying chase music
    const nowInSight = this.checkWardenLineOfSight(monsterDist);
    if (nowInSight && !this.wardenInSight) {
      this.audio.playSightSting(this.settings.reducedJumpscare);
    }
    this.wardenInSight = nowInSight;
    if (nowInSight) {
      const targetIntensity = Math.min(1, 0.55 + Math.max(0, 1 - monsterDist / 26) * 0.45);
      this.sightIntensity = Math.min(1, this.sightIntensity + dt * 3.6);
      if (this.sightIntensity > targetIntensity && monsterDist > 14) {
        this.sightIntensity = targetIntensity;
      }
    } else {
      this.sightIntensity = Math.max(0, this.sightIntensity - dt * 0.75);
    }

    // Cinematic 5-meter proximity jumpscare & sanity audio sting (with hysteresis reset at 7.5m)
    if (this.jumpscareCooldown > 0) this.jumpscareCooldown = Math.max(0, this.jumpscareCooldown - dt);
    if (this.jumpscareShakeTimer > 0) this.jumpscareShakeTimer = Math.max(0, this.jumpscareShakeTimer - dt);
    if (monsterDist > 7.5) {
      this.jumpscareArmed = true;
    } else if (
      monsterDist <= 5.0 && nowInSight && !this.surveillance &&
      Math.abs(this.pos.y - this.monsterPos.y) < 2.2 &&
      this.jumpscareArmed &&
      this.jumpscareCooldown <= 0 &&
      !this.hidingSpotId &&
      !this.incapacitated
    ) {
      this.jumpscareArmed = false;
      this.jumpscareCooldown = 8.5;
      this.jumpscareDuration = this.settings.reducedMotion || this.settings.reducedJumpscare ? 0.28 : 0.65;
      this.jumpscareShakeTimer = this.jumpscareDuration;
      this.sanity = Math.max(0, this.sanity - 16);
      this.audio.playProximityJumpscare(this.settings.reducedJumpscare);
      if (this.settings.vibration && navigator.vibrate) {
        navigator.vibrate(this.settings.reducedJumpscare ? [70] : [140, 45, 220]);
      }
      this.callbacks.onJumpscare?.(this.settings.reducedJumpscare ? 0.45 : 1.0);
    }

    // Relative stereo bearing angle for directional Warden footsteps
    const relAngle = Math.atan2(mdx, mdz) - this.yaw;
    if(this.hunters.length)this.audio.playMonsterProximity(
      monsterDist,
      this.monsterState === 'chase',
      relAngle,
      this.wardenInSight,
    );

    // Sync dynamic SFX beds (rain/indoor filter, soundscape, music box, LOS chase, mirror dread)
    this.audioMixTimer += dt;
    if (this.audioMixTimer >= 0.1) {
      this.audioMixTimer = 0;
      this.syncAudioState();
    }

    // Escape check
    if (this.mode!=='explore' && this.exitUnlocked && atEmergencyExit(this.pos) && !this.incapacitated && !this.escaped) {
      if (this.isMultiplayer) {
        this.escapeRetrySec -= dt;
        if (this.escapeRetrySec <= 0 && this.multiplayer?.connected) {
          this.multiplayer.sendAction('escape');
          this.escapeRetrySec = 0.75;
        }
      } else {
        this.active = false;
        const objs = this.computeObjectives();
        this.audio.resetCampus();
        this.callbacks.onGameEnd('victory', {
          durationSec: Math.round(this.elapsedSec),
          objectivesCompleted: Math.min(objs.length, objs.filter((o) => o.completed).length + 1),
          totalObjectives: objs.length,
          playersCount: 1,
        });
        return;
      }
    }

    if (!atEmergencyExit(this.pos)) this.escapeRetrySec = 0;

    // Position camera (first-person or third-person) with cinematic jumpscare shake & FOV punch
    if (this.camera && !this.surveillance) {
      const eyeH = this.hidingSpotId ? 0.95 : this.crouching ? 1.05 : 1.62;
      const bob = moving && this.settings.cameraBob && !this.settings.reducedMotion ? Math.sin(this.bobTimer) * 0.045 : 0;
      const scareProgress =
        this.jumpscareShakeTimer > 0 && this.jumpscareDuration > 0
          ? this.jumpscareShakeTimer / this.jumpscareDuration
          : 0;
      const allowMotion = !this.settings.reducedMotion && !this.settings.reducedJumpscare;
      const shakeAmp = allowMotion ? scareProgress * 0.14 : 0;
      const shakeX = shakeAmp > 0 ? (Math.random() - 0.5) * 2 * shakeAmp : 0;
      const shakeY = shakeAmp > 0 ? (Math.random() - 0.5) * 1.4 * shakeAmp : 0;
      const baseFovRad = (this.settings.fov * Math.PI) / 180;
      this.camera.fov = allowMotion
        ? baseFovRad + Math.sin(scareProgress * Math.PI) * 0.16
        : baseFovRad;

      const lookDir = new Vector3(
        Math.sin(this.yaw) * Math.cos(this.pitch),
        -Math.sin(this.pitch),
        Math.cos(this.yaw) * Math.cos(this.pitch),
      );

      const camBack = this.perspective === 'third' && !this.hidingSpotId ? this.cameraDistance() : 0;
      if (camBack > 0.8) {
        this.camera.position.set(
          this.pos.x - Math.sin(this.yaw) * camBack + shakeX,
          this.pos.y + 1.35 + 0.7*camBack/2.9 + shakeY,
          this.pos.z - Math.cos(this.yaw) * camBack,
        );
        this.camera.setTarget(new Vector3(this.pos.x + shakeX * 0.5, this.pos.y + 1.35 + shakeY * 0.5 - Math.sin(this.pitch)*camBack, this.pos.z));
        if (this.selfRig) {
          this.selfRig.root.setEnabled(true);
          this.selfRig.root.position.copyFrom(this.pos);
          this.selfRig.root.rotation.y = this.yaw;
          this.selfRig.animate(dt, {
            moving,
            sprinting: this.sprinting,
            crouching: this.crouching,
            incapacitated: this.incapacitated,
            flashlightOn: this.flashlightOn,
          });
        }
      } else {
        this.camera.position.set(this.pos.x + shakeX, this.pos.y + eyeH + bob + shakeY, this.pos.z);
        this.camera.setTarget(this.camera.position.add(lookDir));
        this.selfRig?.root.setEnabled(false);
      }

      if (this.flashlight) {
        this.flashlight.position.set(this.pos.x, this.pos.y + eyeH - 0.12, this.pos.z);
        this.flashlight.direction = lookDir;
        const lowBatFlicker = this.battery < 18 && !this.settings.reducedFlashing ? (Math.sin(performance.now() * 0.04) > 0.2 ? 1 : 0.3) : 1;
        const scareFlicker =
          scareProgress > 0.25 && !this.settings.reducedFlashing
            ? Math.sin(performance.now() * 0.085) > -0.15
              ? 1
              : 0.15
            : 1;
        this.flashlight.intensity = this.flashlightOn ? (this.isBlackout()?6.5:3.5) * lowBatFlicker * scareFlicker : 0;
      }
    }

    this.updateSurveillance(dt);

    this.updateHunters(dt);

    // Update remote connected classmates
    for (const peer of this.remotePeers.values()) {
      peer.rig.root.position.x += (peer.targetPos.x - peer.rig.root.position.x) * Math.min(1, dt * 10);
      peer.rig.root.position.y += (peer.targetPos.y - peer.rig.root.position.y) * Math.min(1, dt * 10);
      peer.rig.root.position.z += (peer.targetPos.z - peer.rig.root.position.z) * Math.min(1, dt * 10);
      peer.rig.root.rotation.y = peer.targetYaw;
      peer.rig.root.setEnabled(!peer.state.hiding && !peer.state.escaped && !peer.state.eliminated);
      peer.rig.animate(dt, {
        moving: peer.state.moving,
        sprinting: peer.state.sprinting,
        crouching: peer.state.crouching,
        incapacitated: peer.state.incapacitated,
        flashlightOn: peer.state.flashlightOn,
      });
      peer.spot.position.set(peer.rig.root.position.x, peer.rig.root.position.y + 1.35, peer.rig.root.position.z);
      peer.spot.direction = new Vector3(Math.sin(peer.targetYaw), -0.05, Math.cos(peer.targetYaw));
      peer.spot.intensity = peer.state.flashlightOn && !peer.state.hiding ? 2.1 : 0;
    }

    // Update proximity voice attenuation
    if (this.voice && this.remotePeers.size > 0) {
      this.voice.updateProximity(
        { x: this.pos.x, y: this.pos.y, z: this.pos.z },
        Array.from(this.remotePeers.values()).map((p) => ({
          id: p.id,
          x: p.rig.root.position.x,
          y: p.rig.root.position.y,
          z: p.rig.root.position.z,
          speaking: p.state.speaking,
        })),
      );
    }

    // Throttled multiplayer movement emit (15Hz)
    this.netSendTimer += dt;
    if (this.isMultiplayer && this.multiplayer && this.netSendTimer >= 0.066) {
      this.netSendTimer = 0;
      this.multiplayer.sendMove({
        x: this.pos.x,
        y: this.pos.y,
        z: this.pos.z,
        yaw: this.yaw,
        pitch: this.pitch,
        crouching: this.crouching,
        sprinting: this.sprinting,
        moving,
        hiding: Boolean(this.hidingSpotId),
        flashlightOn: this.flashlightOn,
        speaking: Boolean(this.voice?.localSpeaking),
      });
    }

    // Throttled HUD callback (~7Hz on low-end, 10Hz otherwise) to prevent React stutter
    this.hudEmitTimer += dt;
    if(this.isPlayerInElevatorCab()&&this.lift.phase==='idle'&&typeof document!=='undefined'&&document.pointerLockElement===this.canvas)document.exitPointerLock?.();
    const hudInterval = this.liteMode() ? 0.18 : this.settings.graphics === 'low' ? 0.14 : 0.1;
    if (this.hudEmitTimer >= hudInterval) {
      this.hudEmitTimer = 0;
      const interact = this.findNearestInteractable();
      const fps = this.fpsSamples.length
        ? Math.round(this.fpsSamples.reduce((a, b) => a + b, 0) / this.fpsSamples.length)
        : 60;
      this.callbacks.onHudUpdate({
        health: Math.round(this.health),
        stamina: Math.round(this.stamina),
        sanity: Math.round(this.sanity),
        battery: Math.round(this.battery),
        flashlightOn: this.flashlightOn,
        crouching: this.crouching,
        sprinting: this.sprinting,
        hiding: Boolean(this.hidingSpotId),
        injured: this.health < 50,
        incapacitated: this.incapacitated,
        lift: {floor:this.lift.floor,target:this.lift.target,phase:this.lift.phase,aboard:this.isPlayerInElevatorCab()},
        floor:closestFloor(this.pos.y),
        surveillance:this.surveillance?{mode:this.surveillance,cameraIndex:this.cameraIndex,droneBattery:Math.round(this.droneCharge/DRONE_SECONDS*100),droneDistance:Math.round(Math.hypot(this.dronePosition.x-this.droneOrigin.x,this.dronePosition.z-this.droneOrigin.z)),droneAltitude:Math.round((this.dronePosition.y)*10)/10,droneSpeed:Math.round(this.droneSpeed*10)/10,droneStatus:this.droneStatus,droneLightOn:this.droneLightOn}:undefined,
        droneBattery:Math.round(this.droneCharge/DRONE_SECONDS*100),
        scanSeconds:Math.ceil(this.scanCooldown),
        currentZone: resolveZoneName(this.pos.x, this.pos.y, this.pos.z),
        interactionPrompt: interact?.prompt ?? null,
        inventory: this.inventory,
        objectives: this.computeObjectives(),
        powerRestored: this.powerRestored,
        circuitSolved: this.circuitSolved,
        securityUnlocked: this.securityUnlocked,
        exitUnlocked: this.exitUnlocked,
        monsterDistance: Math.round(monsterDist),
        monsterState: this.monsterState,
        fps,
        rendererType: this.rendererType,
        perspective: this.perspective,
        elapsedSec: Math.round(this.elapsedSec),
        activeNote: this.activeNote,
        circuitPuzzleOpen: this.circuitPuzzleOpen,
      });
    }
  }

  public getPlayerMapPosition(): { x: number; y: number; z: number; yaw: number; monsterX: number; monsterZ: number } {
    return {
      x: this.pos.x,
      y: this.pos.y,
      z: this.pos.z,
      yaw: this.yaw,
      monsterX: this.monsterPos.x,
      monsterZ: this.monsterPos.z,
    };
  }

  public dispose(): void {
    this.disposed = true;
    this.unsubMp?.();
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('blur', this.clearInput);
    this.canvas.removeEventListener('webglcontextlost', this.handleContextLost);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('mousemove', this.handleMouseMove);
    this.canvas.removeEventListener('click', this.handleCanvasClick);
    this.canvas.removeEventListener('pointerdown',this.beginDrag);
    this.canvas.removeEventListener('pointermove',this.dragLook);
    this.canvas.removeEventListener('lostpointercapture',this.endDrag);
    this.residents.forEach(rig=>rig.dispose());
    this.residents.clear();
    this.audio.dispose();
    this.selfRig?.dispose();
    this.wardenRig?.dispose();
    this.otherRig?.dispose();
    for (const peer of this.remotePeers.values()) {
      peer.rig.dispose();
      peer.spot.dispose();
    }
    this.remotePeers.clear();
    this.flashlightShadows?.dispose();
    this.flashlightShadows = null;
    this.sanityPipeline?.dispose();
    this.sanityPipeline = null;
    for (const asset of this.customAssets) {
      try {
        asset.dispose();
      } catch {
        // ignore
      }
    }
    this.customAssets = [];
    this.materials?.dispose();
    this.scene?.dispose();
    this.engine?.dispose();
  }
}
