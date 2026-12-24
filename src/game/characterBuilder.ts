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
  animate: (dt:number,state:string,travelSpeed?:number)=>void;
  dispose:()=>void;
}

/** Original articulated 2.65m bell-keeper. Dark wool, oxidized bronze,
 * scabbed mask, exposed skeletal legs and finger joints. No imported IP. */
export function buildWardenRig(scene:Scene):WardenRig {
  const root=new TransformNode('warden_root',scene);
  const owned:Array<{dispose:()=>void}>=[];
  const track=<T extends {dispose:()=>void}>(obj:T):T=>{owned.push(obj);return obj;};
  const mat=(name:string,color:string,metal=0,rough=0.85)=>{
    const m=track(new PBRMaterial('warden_'+name,scene));m.albedoColor=Color3.FromHexString(color);m.metallic=metal;m.roughness=rough;return m;
  };
  const wool=mat('soaked_wool','#34383a'),leather=mat('leather','#242729',0.05),skin=mat('ashen_skin','#8e8273',0.05,0.95);
  const bone=mat('bone','#b1a58e',0.06),bronze=mat('oxidized_bronze','#847350',0.74,0.64),voidMat=mat('cavities','#08090b');
  const hair=mat('tangled_hair','#18131b',0.08,0.72);
  const eye=mat('ember','#ff682d',0.15,0.4);eye.emissiveColor=Color3.FromHexString('#c83f13');
  const pivot=(name:string,parent:TransformNode,x:number,y:number,z:number)=>{
    const n=new TransformNode('warden_'+name,scene);n.parent=parent;n.position.set(x,y,z);return n;
  };
  const ell=(name:string,parent:TransformNode,x:number,y:number,z:number,w:number,h:number,d:number,m:PBRMaterial)=>{
    const n=track(MeshBuilder.CreateSphere('warden_'+name,{diameterX:w,diameterY:h,diameterZ:d,segments:16},scene));n.parent=parent;n.position.set(x,y,z);n.material=m;return n;
  };
  const cyl=(name:string,parent:TransformNode,x:number,y:number,z:number,top:number,bottom:number,height:number,m:PBRMaterial)=>{
    const n=track(MeshBuilder.CreateCylinder('warden_'+name,{diameterTop:top,diameterBottom:bottom,height,tessellation:12},scene));n.parent=parent;n.position.set(x,y,z);n.material=m;return n;
  };
  const box=(name:string,parent:TransformNode,x:number,y:number,z:number,w:number,h:number,d:number,m:PBRMaterial)=>{
    const n=track(MeshBuilder.CreateBox('warden_'+name,{width:w,height:h,depth:d},scene));n.parent=parent;n.position.set(x,y,z);n.material=m;return n;
  };
  const hips=pivot('hips',root,0,1.18,0);
  ell('pelvis',hips,0,0,0,0.47,0.32,0.32,leather);
  const torso=pivot('torso',hips,0,0.13,0);
  ell('ribcage',torso,0,0.43,0.015,0.62,0.85,0.39,wool);
  ell('chest',torso,0,0.65,0.045,0.78,0.54,0.42,wool);
  for(const side of [-1,1]){
    const lapel=box('lapel'+side,torso,side*0.13,0.52,0.22,0.12,0.69,0.055,leather);lapel.rotation.z=side*0.24;
    ell('shoulder'+side,torso,side*0.38,0.66,0,0.42,0.35,0.43,wool);
    for(let n=0;n<3;n++){
      const rib=ell('rib_seam'+side+n,torso,side*0.18,0.34+n*0.1,0.205,0.21,0.035,0.04,bronze);rib.rotation.z=side*0.24;
    }
  }
  const buckle=box('belt',torso,0,0.075,0.19,0.39,0.09,0.07,leather);
  box('belt_buckle',buckle,0,0,0.055,0.13,0.10,0.045,bronze);
  for(let i=0;i<4;i++)ell('button'+i,torso,0,0.23+i*0.11,0.245,0.045,0.045,0.025,bronze);
  const tails=[-1,1].map(side=>{
    const node=pivot('coat_tail'+side,hips,side*0.17,0.02,-0.14);
    const tail=cyl('torn_coat'+side,node,0,-0.42,-0.02,0.36,0.25,0.88,wool);tail.scaling.z=0.54;tail.rotation.z=side*0.1;
    for(let i=0;i<3;i++){const tear=box('hem'+side+i,node,(i-1)*0.087,-0.85+i%2*0.05,0,0.085,0.16+i*0.04,0.045,wool);tear.rotation.z=(i-1)*0.25;}
    return node;
  });
  cyl('neck',torso,0,0.91,0.02,0.16,0.23,0.32,skin);
  const bell=cyl('school_bell',torso,0,0.79,0.28,0.15,0.32,0.28,bronze);bell.rotation.x=0.3;
  ell('bell_clapper',bell,0,-0.16,0,0.12,0.15,0.12,bronze);
  const head=pivot('head',torso,0,1.04,0.085);
  ell('skull',head,0,0.13,0,0.39,0.49,0.36,skin);
  ell('hood_back',head,0,0.16,-0.10,0.48,0.57,0.37,wool);
  ell('jaw',head,0,-0.08,0.13,0.27,0.21,0.18,bone);
  ell('mouth',head,0,-0.035,0.213,0.21,0.105,0.04,voidMat);
  for(let i=0;i<7;i++){const x=(i-3)*0.027;box('teeth_top'+i,head,x,-0.007,0.239,0.021,0.036,0.02,bone);box('teeth_bottom'+i,head,x,-0.077,0.23,0.018,0.028,0.02,bone);}
  ell('nasal_void',head,0,0.075,0.178,0.078,0.12,0.033,voidMat);
  for(const side of [-1,1]){
    const socket=ell('socket'+side,head,side*0.10,0.16,0.158,0.145,0.12,0.075,voidMat);socket.rotation.z=side*0.27;
    ell('eye'+side,head,side*0.10,0.16,0.208,0.038,0.044,0.026,eye);
    const brow=ell('brow'+side,head,side*0.10,0.229,0.174,0.19,0.056,0.06,bone);brow.rotation.z=side*0.26;
    const cheek=ell('cheek'+side,head,side*0.135,0.041,0.168,0.10,0.16,0.10,skin);cheek.rotation.z=side*0.31;
  }
  const hood=cyl('hood_peak',head,0,0.37,-0.09,0.07,0.52,0.50,wool);hood.rotation.x=-0.24;
  for(const side of [-1,1]){
    const flap=ell('hood_fold'+side,head,side*0.20,0.11,0.025,0.115,0.60,0.29,wool);flap.rotation.z=side*0.13;
    for(let i=0;i<5;i++){
      const strand=cyl('hair_strand'+side+i,head,side*(0.15+i*0.019),-0.12-i*0.038,0.145-i*0.012,0.028,0.009,0.44+i*0.039,hair);strand.rotation.z=side*(0.1+i*0.04);
    }
  }
  const arms=[-1,1].map(side=>{
    const shoulder=pivot('shoulder_joint'+side,torso,side*0.41,0.70,0);
    shoulder.rotation.z=side*0.14;
    cyl('upper_sleeve'+side,shoulder,0,-0.28,0,0.24,0.16,0.62,wool);
    const elbow=pivot('elbow'+side,shoulder,0,-0.58,0);ell('elbow_bone'+side,elbow,0,0,0,0.16,0.16,0.16,leather);
    cyl('forearm'+side,elbow,0,-0.24,0,0.15,0.088,0.5,skin);
    const hand=pivot('hand'+side,elbow,0,-0.52,0);
    ell('palm'+side,hand,0,-0.065,0,0.16,0.23,0.10,skin);
    for(let i=0;i<4;i++){
      const finger=pivot('finger'+side+i,hand,(i-1.5)*0.045,-0.15,0.015);finger.rotation.z=(i-1.5)*0.12;
      cyl('finger_base'+side+i,finger,0,-0.075,0,0.036,0.025,0.15,skin);
      const claw=cyl('claw'+side+i,finger,0,-0.19,0.026,0.026,0.006,0.10,bone);claw.rotation.x=-0.22;
    }
    return {shoulder,elbow,hand};
  });
  const legs=[-1,1].map(side=>{
    const hip=pivot('hip'+side,hips,side*0.145,-0.05,0);
    cyl('thigh'+side,hip,0,-0.265,0,0.23,0.14,0.54,leather);
    const knee=pivot('knee'+side,hip,0,-0.55,0);
    ell('kneecap'+side,knee,0,0,0.025,0.17,0.16,0.17,leather);
    cyl('shin'+side,knee,0,-0.24,0,0.16,0.115,0.49,wool);
    const foot=pivot('ankle'+side,knee,0,-0.48,0);
    ell('boot'+side,foot,0,-0.045,0.09,0.22,0.19,0.39,leather);
    box('sole'+side,foot,0,-0.103,0.09,0.19,0.055,0.33,voidMat);
    return {hip,knee,foot};
  });
  let phase=0,blend=0,attack=0;
  const animate=(dt:number,state:string,travelSpeed?:number)=>{
    attack=state==='strike'?Math.min(1,attack+dt/.46):0;
    const swing=Math.sin(attack*Math.PI*.82);
    const chase=state==='chase',speed=travelSpeed??(chase?4.2:2.2);
    const target=Math.min(1,speed/0.9);blend+=(target-blend)*Math.min(1,dt*10);
    phase+=dt*Math.max(1.8,speed*3.25);
    const stride=chase?0.88:0.48;
    hips.position.y=1.18+Math.abs(Math.sin(phase))*0.045*blend;
    hips.rotation.z=Math.sin(phase)*0.045*blend;
    torso.rotation.x=(chase?0.25:0.10)+(Math.sin(phase*2)*0.035*blend);
    torso.rotation.y=Math.sin(phase)*0.09*blend+swing*.48;
    torso.rotation.x+=swing*.38;
    for(let i=0;i<2;i++){
      const sin=Math.sin(phase+i*Math.PI),lift=Math.max(0,-sin);
      legs[i].hip.rotation.x=sin*stride*blend;
      legs[i].knee.rotation.x=-lift*(chase?0.8:0.49)*blend;
      legs[i].foot.rotation.x=-legs[i].hip.rotation.x*0.55-legs[i].knee.rotation.x*0.55;
      arms[i].shoulder.rotation.x=(chase?-0.55:0.04)-sin*(chase?0.62:0.43)*blend;
      arms[i].elbow.rotation.x=-(chase?0.5:0.14)-Math.max(0,sin)*0.19*blend;
      arms[i].hand.rotation.x=0.08+sin*0.15*blend;
      if(state==='strike'){
        arms[i].shoulder.rotation.x-=swing*(i?1.98:1.22);
        arms[i].elbow.rotation.x-=.38*swing;
      }
      tails[i].rotation.x=-0.10+sin*0.19*blend;
    }
    head.rotation.z=Math.sin(phase*0.38)*0.10;
    head.rotation.y=Math.sin(phase*0.22)*0.14;
    bell.rotation.z=Math.sin(phase)*0.24*blend;
    eye.emissiveColor=Color3.FromHexString(chase?'#ff4921':'#b1431a');
  };
  return {root,animate,dispose:()=>{for(const item of owned)item.dispose();root.dispose();}};
}
