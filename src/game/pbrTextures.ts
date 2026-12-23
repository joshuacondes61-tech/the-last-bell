import {
  DynamicTexture,
  PBRMaterial,
  Color3,
  type Scene,
} from '@babylonjs/core';

export interface CampusMaterialLibrary {
  wallConcrete: PBRMaterial;
  wallHall: PBRMaterial;
  wallWood: PBRMaterial;
  wallLab: PBRMaterial;
  floorTile: PBRMaterial;
  floorWood: PBRMaterial;
  floorConcrete: PBRMaterial;
  floorAsphaltWet: PBRMaterial;
  floorMetal: PBRMaterial;
  ceiling: PBRMaterial;
  doorWood: PBRMaterial;
  doorMetal: PBRMaterial;
  lockerSteel: PBRMaterial;
  deskWood: PBRMaterial;
  glassDark: PBRMaterial;
  generatorRust: PBRMaterial;
  hazardStripe: PBRMaterial;
  dispose: () => void;
}

function seededRand(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function createTiledTexture(
  scene: Scene,
  name: string,
  size: number,
  baseHex: string,
  groutHex: string,
  cells: number,
  grimeStrength: number,
  seed: number,
): DynamicTexture {
  const tex = new DynamicTexture(name, { width: size, height: size }, scene, true);
  const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
  const rand = seededRand(seed);

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  const step = size / cells;
  // Subtle per-tile tonal variation
  for (let y = 0; y < cells; y++) {
    for (let x = 0; x < cells; x++) {
      const shade = Math.floor((rand() - 0.5) * 26);
      ctx.fillStyle = shade >= 0 ? `rgba(255,255,255,${shade / 255})` : `rgba(0,0,0,${-shade / 255})`;
      ctx.fillRect(x * step + 1, y * step + 1, step - 2, step - 2);
    }
  }

  // Grout lines
  ctx.strokeStyle = groutHex;
  ctx.lineWidth = Math.max(2, Math.floor(size / 140));
  for (let i = 0; i <= cells; i++) {
    const pos = i * step;
    ctx.beginPath();
    ctx.moveTo(pos, 0);
    ctx.lineTo(pos, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, pos);
    ctx.lineTo(size, pos);
    ctx.stroke();
  }

  // Organic wear & water staining speckles
  const count = Math.floor(1400 * grimeStrength);
  for (let i = 0; i < count; i++) {
    const px = rand() * size;
    const py = rand() * size;
    const r = 0.8 + rand() * 4.5;
    ctx.fillStyle = rand() > 0.35 ? `rgba(12,12,10,${0.06 + rand() * 0.14})` : `rgba(90,82,70,${0.05 + rand() * 0.09})`;
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
  }

  tex.update();
  return tex;
}

function createConcreteTexture(
  scene: Scene,
  name: string,
  size: number,
  baseHex: string,
  stainHex: string,
  seed: number,
  withSeams = true,
): DynamicTexture {
  const tex = new DynamicTexture(name, { width: size, height: size }, scene, true);
  const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
  const rand = seededRand(seed);

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  // Broad damp patches
  for (let i = 0; i < 45; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 24 + rand() * 90;
    const grad = ctx.createRadialGradient(x, y, 2, x, y, r);
    grad.addColorStop(0, stainHex);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // Fine mineral grain
  for (let i = 0; i < 3200; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const s = 1 + rand() * 2.2;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.09)';
    ctx.fillRect(x, y, s, s);
  }

  if (withSeams) {
    ctx.strokeStyle = 'rgba(0,0,0,0.28)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, size * 0.5);
    ctx.lineTo(size, size * 0.5);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(size * 0.5, 0);
    ctx.lineTo(size * 0.5, size);
    ctx.stroke();

    // Baseboard shadow stripe
    const baseGrad = ctx.createLinearGradient(0, size * 0.86, 0, size);
    baseGrad.addColorStop(0, 'rgba(0,0,0,0)');
    baseGrad.addColorStop(1, 'rgba(8,8,10,0.52)');
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, size * 0.86, size, size * 0.14);
  }

  tex.update();
  return tex;
}

function createWoodTexture(
  scene: Scene,
  name: string,
  size: number,
  baseHex: string,
  grainHex: string,
  planks: number,
  seed: number,
): DynamicTexture {
  const tex = new DynamicTexture(name, { width: size, height: size }, scene, true);
  const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
  const rand = seededRand(seed);

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  const plankH = size / planks;
  for (let p = 0; p < planks; p++) {
    const y0 = p * plankH;
    const shade = (rand() - 0.5) * 0.16;
    ctx.fillStyle = shade > 0 ? `rgba(255,235,210,${shade})` : `rgba(0,0,0,${-shade})`;
    ctx.fillRect(0, y0, size, plankH);

    // Horizontal wood grain fibers
    ctx.strokeStyle = grainHex;
    for (let g = 0; g < 18; g++) {
      ctx.globalAlpha = 0.08 + rand() * 0.14;
      ctx.lineWidth = 1 + rand() * 2;
      const gy = y0 + rand() * plankH;
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.bezierCurveTo(size * 0.33, gy + (rand() - 0.5) * 8, size * 0.66, gy + (rand() - 0.5) * 8, size, gy);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.strokeStyle = 'rgba(0,0,0,0.4)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, y0);
    ctx.lineTo(size, y0);
    ctx.stroke();
  }

  tex.update();
  return tex;
}

function createBumpNoiseTexture(scene: Scene, name: string, size: number, seed: number): DynamicTexture {
  const tex = new DynamicTexture(name, { width: size, height: size }, scene, true);
  const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
  const rand = seededRand(seed);
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 4000; i++) {
    const v = Math.floor(75 + rand() * 115);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(rand() * size, rand() * size, 2 + rand() * 4, 2 + rand() * 4);
  }
  tex.update();
  return tex;
}

function createHazardTexture(scene: Scene, name: string): DynamicTexture {
  const size = 256;
  const tex = new DynamicTexture(name, { width: size, height: size }, scene, true);
  const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
  ctx.fillStyle = '#b48a1f';
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = '#151517';
  for (let i = -size; i < size * 2; i += 48) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 24, 0);
    ctx.lineTo(i - size + 24, size);
    ctx.lineTo(i - size, size);
    ctx.closePath();
    ctx.fill();
  }
  tex.update();
  return tex;
}

export function buildCampusMaterials(scene: Scene, quality: 'low' | 'medium' | 'high' | 'ultra'): CampusMaterialLibrary {
  const texSize = quality === 'low' ? 256 : quality === 'ultra' ? 1024 : 512;
  const owned: Array<{ dispose: () => void }> = [];
  const bump = createBumpNoiseTexture(scene, 'campus_bump', 256, 77);
  owned.push(bump);

  const track = <T extends { dispose: () => void }>(res: T): T => {
    owned.push(res);
    return res;
  };

  const makePbr = (
    name: string,
    tex: DynamicTexture,
    roughness: number,
    metallic: number,
    uScale = 1,
    vScale = 1,
    useBump = true,
  ): PBRMaterial => {
    const mat = track(new PBRMaterial(name, scene));
    tex.uScale = uScale;
    tex.vScale = vScale;
    mat.albedoTexture = tex;
    mat.roughness = roughness;
    mat.metallic = metallic;
    mat.environmentIntensity = 0.65;
    if (useBump) {
      mat.bumpTexture = bump;
      mat.bumpTexture.level = 0.35;
    }
    return mat;
  };

  const wallConcrete = makePbr(
    'mat_wall_concrete',
    track(createConcreteTexture(scene, 'tex_wall_concrete', texSize, '#464a4f', 'rgba(20,22,24,0.34)', 11)),
    0.88,
    0.05,
    2,
    1,
  );

  const wallHall = makePbr(
    'mat_wall_hall',
    track(createConcreteTexture(scene, 'tex_wall_hall', texSize, '#3d4544', 'rgba(18,28,26,0.32)', 22)),
    0.82,
    0.06,
    2.5,
    1,
  );

  const wallWood = makePbr(
    'mat_wall_wood',
    track(createWoodTexture(scene, 'tex_wall_wood', texSize, '#4a3629', '#23160f', 8, 33)),
    0.72,
    0.05,
    2,
    1,
  );

  const wallLab = makePbr(
    'mat_wall_lab',
    track(createTiledTexture(scene, 'tex_wall_lab', texSize, '#3e4a52', '#1d2429', 6, 0.7, 44)),
    0.6,
    0.15,
    2,
    1,
  );

  const floorTile = makePbr(
    'mat_floor_tile',
    track(createTiledTexture(scene, 'tex_floor_tile', texSize, '#525654', '#262827', 8, 1.0, 55)),
    0.46,
    0.12,
    4,
    4,
  );

  const floorWood = makePbr(
    'mat_floor_wood',
    track(createWoodTexture(scene, 'tex_floor_wood', texSize, '#533b28', '#24170e', 10, 66)),
    0.58,
    0.04,
    4,
    4,
  );

  const floorConcrete = makePbr(
    'mat_floor_concrete',
    track(createConcreteTexture(scene, 'tex_floor_concrete', texSize, '#3b3e40', 'rgba(15,15,14,0.42)', 77, false)),
    0.82,
    0.08,
    4,
    4,
  );

  // Wet reflective courtyard asphalt with low roughness for storm reflections
  const floorAsphaltWet = makePbr(
    'mat_floor_asphalt_wet',
    track(createConcreteTexture(scene, 'tex_asphalt_wet', texSize, '#202429', 'rgba(10,14,20,0.62)', 88, false)),
    0.26,
    0.25,
    5,
    5,
  );

  const floorMetal = makePbr(
    'mat_floor_metal',
    track(createTiledTexture(scene, 'tex_floor_metal', texSize, '#363c42', '#14171a', 6, 1.1, 99)),
    0.42,
    0.68,
    3,
    3,
  );

  const ceiling = makePbr(
    'mat_ceiling',
    track(createTiledTexture(scene, 'tex_ceiling', texSize, '#35383c', '#181a1c', 4, 0.85, 108)),
    0.9,
    0.02,
    3,
    3,
    false,
  );

  const doorWood = makePbr(
    'mat_door_wood',
    track(createWoodTexture(scene, 'tex_door_wood', 256, '#4f3524', '#1d120b', 5, 121)),
    0.55,
    0.08,
    1,
    1,
  );

  const doorMetal = makePbr(
    'mat_door_metal',
    track(createConcreteTexture(scene, 'tex_door_metal', 256, '#394248', 'rgba(42,26,18,0.42)', 131, false)),
    0.38,
    0.76,
    1,
    1,
  );

  const lockerSteel = makePbr(
    'mat_locker_steel',
    track(createConcreteTexture(scene, 'tex_locker_steel', 256, '#3c4c48', 'rgba(28,22,18,0.35)', 141, false)),
    0.42,
    0.72,
    1,
    1,
  );

  const deskWood = makePbr(
    'mat_desk_wood',
    track(createWoodTexture(scene, 'tex_desk_wood', 256, '#5f432c', '#2b1b0f', 4, 151)),
    0.62,
    0.04,
    1,
    1,
  );

  const glassDark = track(new PBRMaterial('mat_glass_dark', scene));
  glassDark.albedoColor = Color3.FromHexString('#536d85');
  glassDark.alpha = 0.28;
  glassDark.roughness = 0.1;
  glassDark.metallic = 0.35;

  const generatorRust = makePbr(
    'mat_generator_rust',
    track(createConcreteTexture(scene, 'tex_gen_rust', 256, '#4d3a2c', 'rgba(92,42,20,0.48)', 161, false)),
    0.65,
    0.65,
    1,
    1,
  );

  const hazardStripe = makePbr(
    'mat_hazard_stripe',
    track(createHazardTexture(scene, 'tex_hazard')),
    0.58,
    0.18,
    2,
    1,
    false,
  );

  return {
    wallConcrete,
    wallHall,
    wallWood,
    wallLab,
    floorTile,
    floorWood,
    floorConcrete,
    floorAsphaltWet,
    floorMetal,
    ceiling,
    doorWood,
    doorMetal,
    lockerSteel,
    deskWood,
    glassDark,
    generatorRust,
    hazardStripe,
    dispose: () => {
      for (const item of owned) item.dispose();
    },
  };
}
