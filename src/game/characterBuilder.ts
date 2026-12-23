import {
  Color3,
  MeshBuilder,
  PBRMaterial,
  Texture,
  TransformNode,
  type Scene,
  type Mesh,
} from '@babylonjs/core';
import type { CharacterAppearance } from './types';

export interface HumanoidRig {
  root: TransformNode;
  headPivot: TransformNode;
  torsoPivot: TransformNode;
  leftArmPivot: TransformNode;
  rightArmPivot: TransformNode;
  leftLegPivot: TransformNode;
  rightLegPivot: TransformNode;
  flashlightProp: Mesh;
  updateAppearance: (appearance: CharacterAppearance, faceDataUrl?: string | null) => void;
  animate: (dt: number, state: { moving: boolean; sprinting: boolean; crouching: boolean; incapacitated: boolean; flashlightOn: boolean }) => void;
  dispose: () => void;
}

/**
 * Builds an articulated humanoid 3D student survivor rig using layered anatomy
 * (hips, torso, shoulders, limbs, neck, sculpted head, hair, uniform/jacket/hoodie,
 * backpack, accessories) and supports optional consented face texture mapping.
 */
export function buildSurvivorRig(
  scene: Scene,
  namePrefix: string,
  initialAppearance: CharacterAppearance,
  faceDataUrl?: string | null,
): HumanoidRig {
  const root = new TransformNode(`${namePrefix}_root`, scene);
  const owned: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    owned.push(item);
    return item;
  };

  const skinMat = track(new PBRMaterial(`${namePrefix}_skin`, scene));
  skinMat.roughness = 0.62;
  skinMat.metallic = 0.0;

  const hairMat = track(new PBRMaterial(`${namePrefix}_hair`, scene));
  hairMat.roughness = 0.72;
  hairMat.metallic = 0.08;

  const outfitMat = track(new PBRMaterial(`${namePrefix}_outfit`, scene));
  outfitMat.roughness = 0.8;
  outfitMat.metallic = 0.02;

  const pantsMat = track(new PBRMaterial(`${namePrefix}_pants`, scene));
  pantsMat.albedoColor = Color3.FromHexString('#1e242c');
  pantsMat.roughness = 0.86;
  pantsMat.metallic = 0.02;

  const shoeMat = track(new PBRMaterial(`${namePrefix}_shoes`, scene));
  shoeMat.albedoColor = Color3.FromHexString('#141416');
  shoeMat.roughness = 0.6;
  shoeMat.metallic = 0.08;

  const packMat = track(new PBRMaterial(`${namePrefix}_pack`, scene));
  packMat.albedoColor = Color3.FromHexString('#2f3530');
  packMat.roughness = 0.88;

  const accMat = track(new PBRMaterial(`${namePrefix}_acc`, scene));
  accMat.albedoColor = Color3.FromHexString('#8f1d1d');
  accMat.roughness = 0.45;
  accMat.metallic = 0.35;

  const torsoPivot = new TransformNode(`${namePrefix}_torso_pivot`, scene);
  torsoPivot.parent = root;
  torsoPivot.position.y = 0.92;

  // Pelvis / Hips
  const hips = track(MeshBuilder.CreateBox(`${namePrefix}_hips`, { width: 0.36, height: 0.16, depth: 0.22 }, scene));
  hips.parent = torsoPivot;
  hips.position.y = 0.02;
  hips.material = pantsMat;

  // Sculpted Torso
  const torso = track(MeshBuilder.CreateBox(`${namePrefix}_torso`, { width: 0.39, height: 0.48, depth: 0.23 }, scene));
  torso.parent = torsoPivot;
  torso.position.y = 0.32;
  torso.material = outfitMat;

  // Subtle collar detail
  const collar = track(MeshBuilder.CreateCylinder(`${namePrefix}_collar`, { diameter: 0.17, height: 0.07, tessellation: 12 }, scene));
  collar.parent = torsoPivot;
  collar.position.y = 0.56;
  collar.material = outfitMat;

  // Neck + Head Pivot
  const headPivot = new TransformNode(`${namePrefix}_head_pivot`, scene);
  headPivot.parent = torsoPivot;
  headPivot.position.y = 0.58;

  const neck = track(MeshBuilder.CreateCylinder(`${namePrefix}_neck`, { diameter: 0.11, height: 0.1, tessellation: 12 }, scene));
  neck.parent = headPivot;
  neck.position.y = 0.04;
  neck.material = skinMat;

  const head = track(MeshBuilder.CreateSphere(`${namePrefix}_head`, { diameterX: 0.23, diameterY: 0.26, diameterZ: 0.24, segments: 18 }, scene));
  head.parent = headPivot;
  head.position.y = 0.18;
  head.material = skinMat;

  // Face projection plane seamlessly curving around the front (for consented selfie texture or subtle eyes)
  const faceMat = track(new PBRMaterial(`${namePrefix}_face`, scene));
  faceMat.roughness = 0.6;
  faceMat.metallic = 0;
  let activeFaceTex: Texture | null = null;
  const faceMesh = track(MeshBuilder.CreatePlane(`${namePrefix}_face_overlay`, { width: 0.16, height: 0.17 }, scene));
  faceMesh.parent = headPivot;
  faceMesh.position.set(0, 0.18, 0.118);
  faceMesh.rotation.y = Math.PI;
  faceMesh.material = faceMat;
  faceMesh.setEnabled(false);

  // Subtle sculpted eyes when no face texture is active
  const eyeMat = track(new PBRMaterial(`${namePrefix}_eye`, scene));
  eyeMat.albedoColor = Color3.FromHexString('#111111');
  eyeMat.roughness = 0.2;
  const leftEye = track(MeshBuilder.CreateSphere(`${namePrefix}_l_eye`, { diameter: 0.028 }, scene));
  leftEye.parent = headPivot;
  leftEye.position.set(-0.044, 0.2, 0.108);
  leftEye.material = eyeMat;
  const rightEye = track(MeshBuilder.CreateSphere(`${namePrefix}_r_eye`, { diameter: 0.028 }, scene));
  rightEye.parent = headPivot;
  rightEye.position.set(0.044, 0.2, 0.108);
  rightEye.material = eyeMat;

  // Hair variants
  const hairCap = track(MeshBuilder.CreateSphere(`${namePrefix}_hair_cap`, { diameterX: 0.25, diameterY: 0.24, diameterZ: 0.26, segments: 14 }, scene));
  hairCap.parent = headPivot;
  hairCap.position.set(0, 0.22, -0.015);
  hairCap.material = hairMat;

  const hairBack = track(MeshBuilder.CreateBox(`${namePrefix}_hair_back`, { width: 0.24, height: 0.22, depth: 0.12 }, scene));
  hairBack.parent = headPivot;
  hairBack.position.set(0, 0.13, -0.09);
  hairBack.material = hairMat;

  const hairBun = track(MeshBuilder.CreateSphere(`${namePrefix}_hair_bun`, { diameter: 0.12 }, scene));
  hairBun.parent = headPivot;
  hairBun.position.set(0, 0.2, -0.15);
  hairBun.material = hairMat;

  // Backpack variants
  const backpack = track(MeshBuilder.CreateBox(`${namePrefix}_backpack`, { width: 0.3, height: 0.38, depth: 0.16 }, scene));
  backpack.parent = torsoPivot;
  backpack.position.set(0, 0.31, -0.18);
  backpack.material = packMat;

  // Accessories
  const glasses = track(MeshBuilder.CreateBox(`${namePrefix}_glasses`, { width: 0.17, height: 0.04, depth: 0.04 }, scene));
  glasses.parent = headPivot;
  glasses.position.set(0, 0.2, 0.12);
  glasses.material = accMat;

  const lanyard = track(MeshBuilder.CreateBox(`${namePrefix}_lanyard`, { width: 0.08, height: 0.12, depth: 0.02 }, scene));
  lanyard.parent = torsoPivot;
  lanyard.position.set(0.05, 0.34, 0.125);
  lanyard.material = accMat;

  const capBrim = track(MeshBuilder.CreateBox(`${namePrefix}_cap`, { width: 0.24, height: 0.04, depth: 0.28 }, scene));
  capBrim.parent = headPivot;
  capBrim.position.set(0, 0.295, 0.05);
  capBrim.material = accMat;

  const headphones = track(MeshBuilder.CreateTorus(`${namePrefix}_headphones`, { diameter: 0.27, thickness: 0.028, tessellation: 18 }, scene));
  headphones.parent = headPivot;
  headphones.position.set(0, 0.21, 0);
  headphones.rotation.z = Math.PI / 2;
  headphones.material = accMat;

  // Arms
  const leftArmPivot = new TransformNode(`${namePrefix}_l_arm`, scene);
  leftArmPivot.parent = torsoPivot;
  leftArmPivot.position.set(-0.26, 0.49, 0);

  const lUpper = track(MeshBuilder.CreateCylinder(`${namePrefix}_l_upper`, { diameter: 0.11, height: 0.32, tessellation: 10 }, scene));
  lUpper.parent = leftArmPivot;
  lUpper.position.y = -0.14;
  lUpper.material = outfitMat;

  const lFore = track(MeshBuilder.CreateCylinder(`${namePrefix}_l_fore`, { diameter: 0.095, height: 0.28, tessellation: 10 }, scene));
  lFore.parent = leftArmPivot;
  lFore.position.set(0, -0.4, 0.02);
  lFore.material = skinMat;

  const rightArmPivot = new TransformNode(`${namePrefix}_r_arm`, scene);
  rightArmPivot.parent = torsoPivot;
  rightArmPivot.position.set(0.26, 0.49, 0);

  const rUpper = track(MeshBuilder.CreateCylinder(`${namePrefix}_r_upper`, { diameter: 0.11, height: 0.32, tessellation: 10 }, scene));
  rUpper.parent = rightArmPivot;
  rUpper.position.y = -0.14;
  rUpper.material = outfitMat;

  const rFore = track(MeshBuilder.CreateCylinder(`${namePrefix}_r_fore`, { diameter: 0.095, height: 0.28, tessellation: 10 }, scene));
  rFore.parent = rightArmPivot;
  rFore.position.set(0, -0.4, 0.02);
  rFore.material = skinMat;

  // Handheld flashlight prop
  const flashlightMat = track(new PBRMaterial(`${namePrefix}_fl_mat`, scene));
  flashlightMat.albedoColor = Color3.FromHexString('#1e2024');
  flashlightMat.metallic = 0.85;
  flashlightMat.roughness = 0.3;
  const flashlightProp = track(MeshBuilder.CreateCylinder(`${namePrefix}_flashlight`, { diameter: 0.055, height: 0.22, tessellation: 10 }, scene));
  flashlightProp.parent = rightArmPivot;
  flashlightProp.position.set(0, -0.52, 0.09);
  flashlightProp.rotation.x = Math.PI / 2;
  flashlightProp.material = flashlightMat;

  // Legs
  const leftLegPivot = new TransformNode(`${namePrefix}_l_leg`, scene);
  leftLegPivot.parent = root;
  leftLegPivot.position.set(-0.11, 0.88, 0);

  const lLeg = track(MeshBuilder.CreateCylinder(`${namePrefix}_l_leg_mesh`, { diameter: 0.14, height: 0.78, tessellation: 10 }, scene));
  lLeg.parent = leftLegPivot;
  lLeg.position.y = -0.4;
  lLeg.material = pantsMat;

  const lShoe = track(MeshBuilder.CreateBox(`${namePrefix}_l_shoe`, { width: 0.13, height: 0.1, depth: 0.24 }, scene));
  lShoe.parent = leftLegPivot;
  lShoe.position.set(0, -0.82, 0.04);
  lShoe.material = shoeMat;

  const rightLegPivot = new TransformNode(`${namePrefix}_r_leg`, scene);
  rightLegPivot.parent = root;
  rightLegPivot.position.set(0.11, 0.88, 0);

  const rLeg = track(MeshBuilder.CreateCylinder(`${namePrefix}_r_leg_mesh`, { diameter: 0.14, height: 0.78, tessellation: 10 }, scene));
  rLeg.parent = rightLegPivot;
  rLeg.position.y = -0.4;
  rLeg.material = pantsMat;

  const rShoe = track(MeshBuilder.CreateBox(`${namePrefix}_r_shoe`, { width: 0.13, height: 0.1, depth: 0.24 }, scene));
  rShoe.parent = rightLegPivot;
  rShoe.position.set(0, -0.82, 0.04);
  rShoe.material = shoeMat;

  const updateAppearance = (app: CharacterAppearance, nextFaceUrl?: string | null) => {
    skinMat.albedoColor = Color3.FromHexString(app.skinTone || '#d6a485');
    hairMat.albedoColor = Color3.FromHexString(app.hairColor || '#1f1b18');
    outfitMat.albedoColor = Color3.FromHexString(app.outfitColor || '#e5e7eb');

    if (app.outfitType === 'labcoat') {
      torso.scaling.set(1.06, 1.15, 1.06);
    } else if (app.outfitType === 'hoodie' || app.outfitType === 'jacket') {
      torso.scaling.set(1.08, 1.02, 1.08);
    } else {
      torso.scaling.set(1, 1, 1);
    }

    hairCap.setEnabled(app.hairStyle !== 'buzz');
    hairBack.setEnabled(app.hairStyle === 'bob' || app.hairStyle === 'parted');
    hairBun.setEnabled(app.hairStyle === 'tied' || app.hairStyle === 'curly');
    if (app.hairStyle === 'curly') {
      hairCap.scaling.set(1.12, 1.12, 1.12);
    } else {
      hairCap.scaling.set(1, 1, 1);
    }

    backpack.setEnabled(app.backpackStyle !== 'none');
    if (app.backpackStyle === 'tactical') {
      packMat.albedoColor = Color3.FromHexString('#1f2320');
      backpack.scaling.set(1.1, 1.1, 1.15);
    } else if (app.backpackStyle === 'satchel') {
      packMat.albedoColor = Color3.FromHexString('#593b27');
      backpack.scaling.set(0.95, 0.72, 0.65);
    } else {
      packMat.albedoColor = Color3.FromHexString('#34424d');
      backpack.scaling.set(1, 1, 1);
    }

    glasses.setEnabled(app.accessory === 'glasses');
    lanyard.setEnabled(app.accessory === 'id_lanyard');
    headphones.setEnabled(app.accessory === 'headphones');
    capBrim.setEnabled(app.accessory === 'cap');

    if (nextFaceUrl && /^data:image\/(png|jpeg|jpg|webp);base64,/i.test(nextFaceUrl)) {
      activeFaceTex?.dispose();
      activeFaceTex = new Texture(nextFaceUrl, scene, false, false);
      faceMat.albedoTexture = activeFaceTex;
      faceMesh.setEnabled(true);
      leftEye.setEnabled(false);
      rightEye.setEnabled(false);
    } else if (nextFaceUrl === null) {
      activeFaceTex?.dispose();
      activeFaceTex = null;
      faceMat.albedoTexture = null;
      faceMesh.setEnabled(false);
      leftEye.setEnabled(true);
      rightEye.setEnabled(true);
    }
  };

  updateAppearance(initialAppearance, faceDataUrl ?? null);

  let animTime = Math.random() * 6;
  const animate = (
    dt: number,
    state: { moving: boolean; sprinting: boolean; crouching: boolean; incapacitated: boolean; flashlightOn: boolean },
  ) => {
    const rate = state.sprinting ? 11 : state.moving ? 6.8 : 1.8;
    animTime += dt * rate;
    flashlightProp.setEnabled(state.flashlightOn);

    if (state.incapacitated) {
      torsoPivot.position.y = 0.28;
      torsoPivot.rotation.x = Math.PI / 2.2;
      leftLegPivot.rotation.x = 0.3;
      rightLegPivot.rotation.x = -0.2;
      return;
    }

    const crouchOffset = state.crouching ? -0.34 : 0;
    torsoPivot.position.y = 0.92 + crouchOffset + (state.moving ? Math.abs(Math.sin(animTime)) * 0.035 : Math.sin(animTime) * 0.012);
    torsoPivot.rotation.x = state.crouching ? 0.24 : state.sprinting ? 0.14 : 0;

    const legSwing = state.moving ? Math.sin(animTime) * (state.sprinting ? 0.65 : 0.42) : 0;
    leftLegPivot.rotation.x = legSwing;
    rightLegPivot.rotation.x = -legSwing;
    leftLegPivot.position.y = 0.88 + crouchOffset * 0.6;
    rightLegPivot.position.y = 0.88 + crouchOffset * 0.6;

    leftArmPivot.rotation.x = -legSwing * 0.7;
    rightArmPivot.rotation.x = state.flashlightOn ? -1.15 + Math.sin(animTime * 0.5) * 0.04 : legSwing * 0.7;
    headPivot.rotation.y = Math.sin(animTime * 0.3) * 0.06;
  };

  return {
    root,
    headPivot,
    torsoPivot,
    leftArmPivot,
    rightArmPivot,
    leftLegPivot,
    rightLegPivot,
    flashlightProp,
    updateAppearance,
    animate,
    dispose: () => {
      activeFaceTex?.dispose();
      for (const item of owned) item.dispose();
      root.dispose();
    },
  };
}

export interface WardenRig {
  root: TransformNode;
  animate: (dt: number, state: string) => void;
  dispose: () => void;
}

/**
 * Original supernatural entity: THE WARDEN.
 * Tall, hunched former campus bell-keeper draped in weathered charcoal coat,
 * bronze school-bell collar, elongated arms, and hollow shadowed ember gaze.
 */
export function buildWardenRig(scene: Scene): WardenRig {
  const root = new TransformNode('warden_root', scene);
  const owned: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    owned.push(item);
    return item;
  };

  const coatMat = track(new PBRMaterial('warden_coat', scene));
  coatMat.albedoColor = Color3.FromHexString('#121316');
  coatMat.roughness = 0.92;
  coatMat.metallic = 0.05;

  const brassMat = track(new PBRMaterial('warden_brass', scene));
  brassMat.albedoColor = Color3.FromHexString('#8f6e34');
  brassMat.roughness = 0.42;
  brassMat.metallic = 0.85;

  const eyeMat = track(new PBRMaterial('warden_eyes', scene));
  eyeMat.emissiveColor = Color3.FromHexString('#dc2626');
  eyeMat.albedoColor = Color3.FromHexString('#ff4d4d');
  eyeMat.roughness = 0.2;

  const torsoPivot = new TransformNode('warden_torso_pivot', scene);
  torsoPivot.parent = root;
  torsoPivot.position.y = 1.15;

  // Long tattered trench coat silhouette
  const cloak = track(MeshBuilder.CreateCylinder('warden_cloak', { diameterTop: 0.56, diameterBottom: 0.98, height: 1.9, tessellation: 14 }, scene));
  cloak.parent = torsoPivot;
  cloak.position.y = -0.05;
  cloak.material = coatMat;

  const shoulders = track(MeshBuilder.CreateBox('warden_shoulders', { width: 0.92, height: 0.34, depth: 0.48 }, scene));
  shoulders.parent = torsoPivot;
  shoulders.position.y = 0.78;
  shoulders.material = coatMat;

  // Signature cracked brass school bell collar
  const bellCollar = track(MeshBuilder.CreateCylinder('warden_bell', { diameterTop: 0.16, diameterBottom: 0.34, height: 0.28, tessellation: 14 }, scene));
  bellCollar.parent = torsoPivot;
  bellCollar.position.set(0, 0.88, 0.26);
  bellCollar.rotation.x = 0.35;
  bellCollar.material = brassMat;

  // Tall shadowed head & brimmed hood
  const headPivot = new TransformNode('warden_head', scene);
  headPivot.parent = torsoPivot;
  headPivot.position.set(0, 1.02, 0.12);

  const head = track(MeshBuilder.CreateSphere('warden_skull', { diameterX: 0.34, diameterY: 0.42, diameterZ: 0.34, segments: 14 }, scene));
  head.parent = headPivot;
  head.material = coatMat;

  const hatBrim = track(MeshBuilder.CreateCylinder('warden_hat_brim', { diameter: 0.72, height: 0.05, tessellation: 18 }, scene));
  hatBrim.parent = headPivot;
  hatBrim.position.y = 0.16;
  hatBrim.material = coatMat;

  const hatTop = track(MeshBuilder.CreateCylinder('warden_hat_top', { diameterTop: 0.28, diameterBottom: 0.36, height: 0.28, tessellation: 14 }, scene));
  hatTop.parent = headPivot;
  hatTop.position.y = 0.3;
  hatTop.material = coatMat;

  const lEye = track(MeshBuilder.CreateSphere('warden_l_eye', { diameter: 0.045 }, scene));
  lEye.parent = headPivot;
  lEye.position.set(-0.075, 0.02, 0.165);
  lEye.material = eyeMat;

  const rEye = track(MeshBuilder.CreateSphere('warden_r_eye', { diameter: 0.045 }, scene));
  rEye.parent = headPivot;
  rEye.position.set(0.075, 0.02, 0.165);
  rEye.material = eyeMat;

  // Elongated gaunt arms
  const lArmPivot = new TransformNode('warden_l_arm', scene);
  lArmPivot.parent = torsoPivot;
  lArmPivot.position.set(-0.48, 0.72, 0);
  const lArm = track(MeshBuilder.CreateCylinder('warden_l_arm_mesh', { diameterTop: 0.15, diameterBottom: 0.08, height: 1.28, tessellation: 10 }, scene));
  lArm.parent = lArmPivot;
  lArm.position.y = -0.58;
  lArm.material = coatMat;

  const rArmPivot = new TransformNode('warden_r_arm', scene);
  rArmPivot.parent = torsoPivot;
  rArmPivot.position.set(0.48, 0.72, 0);
  const rArm = track(MeshBuilder.CreateCylinder('warden_r_arm_mesh', { diameterTop: 0.15, diameterBottom: 0.08, height: 1.28, tessellation: 10 }, scene));
  rArm.parent = rArmPivot;
  rArm.position.y = -0.58;
  rArm.material = coatMat;

  let t = 0;
  const animate = (dt: number, state: string) => {
    const chasing = state === 'chase';
    t += dt * (chasing ? 7.5 : 2.8);
    torsoPivot.rotation.x = chasing ? 0.3 : 0.12 + Math.sin(t * 0.6) * 0.05;
    torsoPivot.position.y = 1.15 + Math.abs(Math.sin(t)) * (chasing ? 0.09 : 0.035);
    lArmPivot.rotation.x = chasing ? -0.9 + Math.sin(t) * 0.35 : Math.sin(t) * 0.25;
    rArmPivot.rotation.x = chasing ? -0.9 - Math.sin(t) * 0.35 : -Math.sin(t) * 0.25;
    headPivot.rotation.z = Math.sin(t * 0.45) * 0.12;
    bellCollar.rotation.z = Math.sin(t * 1.4) * (chasing ? 0.28 : 0.08);
    eyeMat.emissiveColor = chasing
      ? Color3.FromHexString('#ff1e1e')
      : Color3.FromHexString('#991b1b');
  };

  return {
    root,
    animate,
    dispose: () => {
      for (const item of owned) item.dispose();
      root.dispose();
    },
  };
}
