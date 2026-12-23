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
 * Redesigned to match the uploaded hooded ghoul concept: tattered dark indigo-charcoal
 * hood and ragged cloak strips, long stringy black hair, scarred pale-ash face texture
 * with blazing crimson eyes and needle-fanged grin, cracked brass bell collar, and
 * reaching skeletal hands tipped with long curved black talons.
 */
export function buildWardenRig(scene: Scene): WardenRig {
  const root = new TransformNode('warden_root', scene);
  const owned: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    owned.push(item);
    return item;
  };

  const cloakMat = track(new PBRMaterial('warden_cloak_mat', scene));
  cloakMat.albedoColor = Color3.FromHexString('#1e1924');
  cloakMat.roughness = 0.94;
  cloakMat.metallic = 0.04;
  cloakMat.backFaceCulling = false;

  const cloakTrimMat = track(new PBRMaterial('warden_cloak_trim', scene));
  cloakTrimMat.albedoColor = Color3.FromHexString('#2b2130');
  cloakTrimMat.roughness = 0.92;
  cloakTrimMat.emissiveColor = Color3.FromHexString('#2a0d16');
  cloakTrimMat.backFaceCulling = false;

  const hairMat = track(new PBRMaterial('warden_hair_mat', scene));
  hairMat.albedoColor = Color3.FromHexString('#0b0b0e');
  hairMat.roughness = 0.65;
  hairMat.metallic = 0.08;
  hairMat.backFaceCulling = false;

  const skinMat = track(new PBRMaterial('warden_skin_mat', scene));
  skinMat.albedoColor = Color3.FromHexString('#8f8488');
  skinMat.roughness = 0.78;
  skinMat.metallic = 0.04;

  const clawMat = track(new PBRMaterial('warden_claw_mat', scene));
  clawMat.albedoColor = Color3.FromHexString('#140d10');
  clawMat.emissiveColor = Color3.FromHexString('#3b0a0e');
  clawMat.roughness = 0.25;
  clawMat.metallic = 0.35;

  const brassMat = track(new PBRMaterial('warden_brass', scene));
  brassMat.albedoColor = Color3.FromHexString('#8f6e34');
  brassMat.roughness = 0.42;
  brassMat.metallic = 0.85;

  const eyeMat = track(new PBRMaterial('warden_eyes', scene));
  eyeMat.emissiveColor = Color3.FromHexString('#ff1e1e');
  eyeMat.albedoColor = Color3.FromHexString('#ff4d4d');
  eyeMat.roughness = 0.15;

  // Cropped monster face texture matching the user's hooded ghoul design
  const faceTex = track(new Texture('/assets/warden_face.jpg', scene, true, false));
  const faceMat = track(new PBRMaterial('warden_face_tex_mat', scene));
  faceMat.albedoTexture = faceTex;
  faceMat.emissiveTexture = faceTex;
  faceMat.emissiveColor = Color3.FromHexString('#c9b2b8').scale(0.55);
  faceMat.roughness = 0.72;
  faceMat.metallic = 0.04;

  const torsoPivot = new TransformNode('warden_torso_pivot', scene);
  torsoPivot.parent = root;
  torsoPivot.position.y = 1.12;

  // Draped tattered cloak core & hunched shoulders
  const cloak = track(
    MeshBuilder.CreateCylinder(
      'warden_cloak',
      { diameterTop: 0.56, diameterBottom: 1.08, height: 1.92, tessellation: 10 },
      scene,
    ),
  );
  cloak.parent = torsoPivot;
  cloak.position.y = -0.06;
  cloak.material = cloakMat;

  // Ragged shredded robe strips around the lower hem
  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2;
    const strip = track(
      MeshBuilder.CreateBox(
        `warden_tatter_${i}`,
        { width: 0.28, height: 0.62 + (i % 2) * 0.22, depth: 0.04 },
        scene,
      ),
    );
    strip.parent = torsoPivot;
    strip.position.set(Math.sin(angle) * 0.44, -0.78, Math.cos(angle) * 0.42);
    strip.rotation.y = angle;
    strip.rotation.x = 0.14;
    strip.material = i % 2 === 0 ? cloakMat : cloakTrimMat;
  }

  // Hunched draped mantle across upper shoulders
  const mantle = track(
    MeshBuilder.CreateBox('warden_mantle', { width: 1.02, height: 0.36, depth: 0.52 }, scene),
  );
  mantle.parent = torsoPivot;
  mantle.position.set(0, 0.76, -0.04);
  mantle.rotation.x = 0.18;
  mantle.material = cloakTrimMat;

  // Signature cracked brass school bell collar tucked at chest
  const bellCollar = track(
    MeshBuilder.CreateCylinder(
      'warden_bell',
      { diameterTop: 0.14, diameterBottom: 0.28, height: 0.24, tessellation: 10 },
      scene,
    ),
  );
  bellCollar.parent = torsoPivot;
  bellCollar.position.set(0, 0.66, 0.29);
  bellCollar.rotation.x = 0.42;
  bellCollar.material = brassMat;

  // Head & tattered pointed hood
  const headPivot = new TransformNode('warden_head', scene);
  headPivot.parent = torsoPivot;
  headPivot.position.set(0, 1.02, 0.16);

  const skull = track(
    MeshBuilder.CreateSphere(
      'warden_skull',
      { diameterX: 0.34, diameterY: 0.44, diameterZ: 0.34, segments: 10 },
      scene,
    ),
  );
  skull.parent = headPivot;
  skull.material = skinMat;

  // Front monster portrait face plate textured with the scarred fanged ghoul face
  const facePlate = track(
    MeshBuilder.CreatePlane('warden_face_plate', { width: 0.34, height: 0.39 }, scene),
  );
  facePlate.parent = headPivot;
  facePlate.position.set(0, 0.0, 0.172);
  facePlate.rotation.y = Math.PI;
  facePlate.material = faceMat;

  // Deep pointed tattered hood framing the face & trailing back
  const hoodBack = track(
    MeshBuilder.CreateCylinder(
      'warden_hood_back',
      { diameterTop: 0.08, diameterBottom: 0.64, height: 0.68, tessellation: 8 },
      scene,
    ),
  );
  hoodBack.parent = headPivot;
  hoodBack.position.set(0, 0.16, -0.14);
  hoodBack.rotation.x = -0.68;
  hoodBack.material = cloakTrimMat;

  const hoodCowl = track(
    MeshBuilder.CreateBox('warden_hood_top', { width: 0.56, height: 0.12, depth: 0.46 }, scene),
  );
  hoodCowl.parent = headPivot;
  hoodCowl.position.set(0, 0.24, 0.04);
  hoodCowl.rotation.x = 0.18;
  hoodCowl.material = cloakTrimMat;

  for (const side of [-1, 1] as const) {
    const hoodFlap = track(
      MeshBuilder.CreateBox(
        `warden_hood_flap_${side}`,
        { width: 0.08, height: 0.54, depth: 0.34 },
        scene,
      ),
    );
    hoodFlap.parent = headPivot;
    hoodFlap.position.set(side * 0.24, 0.02, 0.04);
    hoodFlap.rotation.z = side * -0.18;
    hoodFlap.material = cloakMat;

    // Long stringy dark hair curtains hanging over shoulders
    const hair = track(
      MeshBuilder.CreateBox(
        `warden_hair_${side}`,
        { width: 0.09, height: 0.62, depth: 0.04 },
        scene,
      ),
    );
    hair.parent = headPivot;
    hair.position.set(side * 0.175, -0.09, 0.145);
    hair.rotation.z = side * -0.08;
    hair.material = hairMat;
  }

  // Blazing glowing crimson eyes protruding slightly so they pierce darkness & fog
  const lEye = track(MeshBuilder.CreateSphere('warden_l_eye', { diameter: 0.046, segments: 6 }, scene));
  lEye.parent = headPivot;
  lEye.position.set(-0.068, 0.06, 0.182);
  lEye.material = eyeMat;

  const rEye = track(MeshBuilder.CreateSphere('warden_r_eye', { diameter: 0.046, segments: 6 }, scene));
  rEye.parent = headPivot;
  rEye.position.set(0.068, 0.06, 0.182);
  rEye.material = eyeMat;

  // Build skeletal reaching arms with tattered sleeves & curved black talons
  const buildArm = (side: -1 | 1): TransformNode => {
    const pivot = new TransformNode(`warden_arm_${side}`, scene);
    pivot.parent = torsoPivot;
    pivot.position.set(side * 0.5, 0.72, 0.04);

    const sleeve = track(
      MeshBuilder.CreateCylinder(
        `warden_sleeve_${side}`,
        { diameterTop: 0.2, diameterBottom: 0.28, height: 0.72, tessellation: 8 },
        scene,
      ),
    );
    sleeve.parent = pivot;
    sleeve.position.y = -0.32;
    sleeve.material = cloakMat;

    const forearm = track(
      MeshBuilder.CreateCylinder(
        `warden_fore_${side}`,
        { diameterTop: 0.11, diameterBottom: 0.08, height: 0.62, tessellation: 7 },
        scene,
      ),
    );
    forearm.parent = pivot;
    forearm.position.set(0, -0.78, 0.14);
    forearm.rotation.x = -0.45;
    forearm.material = skinMat;

    const palm = track(
      MeshBuilder.CreateBox(`warden_palm_${side}`, { width: 0.14, height: 0.15, depth: 0.08 }, scene),
    );
    palm.parent = forearm;
    palm.position.set(0, -0.34, 0.02);
    palm.material = skinMat;

    // Four long curved black talon claws reaching menacingly outward
    for (let f = 0; f < 4; f++) {
      const fx = -0.054 + f * 0.036;
      const claw = track(
        MeshBuilder.CreateCylinder(
          `warden_claw_${side}_${f}`,
          { diameterTop: 0.028, diameterBottom: 0.005, height: 0.22 + (f === 1 || f === 2 ? 0.04 : 0), tessellation: 5 },
          scene,
        ),
      );
      claw.parent = palm;
      claw.position.set(fx, -0.15, 0.055);
      claw.rotation.x = -0.68;
      claw.rotation.z = (f - 1.5) * -0.16;
      claw.material = clawMat;
    }

    return pivot;
  };

  const lArmPivot = buildArm(-1);
  const rArmPivot = buildArm(1);

  let t = 0;
  const animate = (dt: number, state: string) => {
    const chasing = state === 'chase';
    t += dt * (chasing ? 8.0 : 2.8);
    torsoPivot.rotation.x = chasing ? 0.34 : 0.14 + Math.sin(t * 0.6) * 0.05;
    torsoPivot.position.y = 1.12 + Math.abs(Math.sin(t)) * (chasing ? 0.1 : 0.035);
    // Outstretched lunging talon pose when hunting/chasing
    lArmPivot.rotation.x = chasing ? -1.18 + Math.sin(t) * 0.28 : -0.35 + Math.sin(t) * 0.22;
    rArmPivot.rotation.x = chasing ? -1.12 - Math.sin(t) * 0.28 : -0.35 - Math.sin(t) * 0.22;
    lArmPivot.rotation.z = chasing ? -0.12 : -0.06;
    rArmPivot.rotation.z = chasing ? 0.12 : 0.06;
    headPivot.rotation.z = Math.sin(t * 0.45) * (chasing ? 0.18 : 0.1);
    bellCollar.rotation.z = Math.sin(t * 1.4) * (chasing ? 0.28 : 0.08);
    eyeMat.emissiveColor = chasing
      ? Color3.FromHexString('#ff1414')
      : Color3.FromHexString('#b91c1c');
    faceMat.emissiveColor = chasing
      ? Color3.FromHexString('#d6a8b0').scale(0.82)
      : Color3.FromHexString('#b8a5aa').scale(0.45);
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
