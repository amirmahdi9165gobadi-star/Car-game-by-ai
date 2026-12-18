import * as THREE from 'three';
import type { VehicleCustomization } from '../types/game';

export type RimStyle =
  | 'sport_10spoke'
  | 'y_spoke'
  | 'muscle_5spoke'
  | 'offroad_beadlock'
  | 'classic_slot'
  | 'moto_3spoke';

interface CachedTireTextures {
  colorMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

let cachedTireTextures: CachedTireTextures | null = null;
let cachedCarbonTex: THREE.CanvasTexture | null = null;
let cachedRotorTex: THREE.CanvasTexture | null = null;

/**
 * Generates high-resolution directional tread + sidewall normal, roughness & color maps.
 * Cached globally so switching vehicles or spawning traffic incurs zero redundant GPU uploads.
 */
export function getTireTextures(anisotropy = 4): CachedTireTextures {
  if (cachedTireTextures) return cachedTireTextures;

  const size = 512;
  const colCanvas = document.createElement('canvas');
  colCanvas.width = size;
  colCanvas.height = size;
  const cCtx = colCanvas.getContext('2d')!;

  const heightCanvas = document.createElement('canvas');
  heightCanvas.width = size;
  heightCanvas.height = size;
  const hCtx = heightCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  // Base vulcanized tire rubber
  cCtx.fillStyle = '#181a1e';
  cCtx.fillRect(0, 0, size, size);

  hCtx.fillStyle = 'rgb(185,185,185)';
  hCtx.fillRect(0, 0, size, size);

  rCtx.fillStyle = 'rgb(212,212,212)';
  rCtx.fillRect(0, 0, size, size);

  // UV layout for LatheGeometry tire profile:
  // u (x: 0..size) = circumference angle
  // v (y: 0..size) = profile cross-section:
  //   0.00..0.24 & 0.76..1.00 -> Sidewalls
  //   0.24..0.76 -> Main Tread Contact Patch
  const treadTop = Math.floor(size * 0.24);
  const treadBot = Math.floor(size * 0.76);
  const treadH = treadBot - treadTop;

  // Circumferential main drainage grooves
  const grooveOffsets = [0.22, 0.42, 0.58, 0.78];
  for (const gf of grooveOffsets) {
    const gy = treadTop + treadH * gf;
    const gw = gf === 0.42 || gf === 0.58 ? 10 : 7;
    cCtx.fillStyle = '#0c0d10';
    cCtx.fillRect(0, gy - gw / 2, size, gw);
    hCtx.fillStyle = 'rgb(40,40,40)';
    hCtx.fillRect(0, gy - gw / 2, size, gw);
    rCtx.fillStyle = 'rgb(235,235,235)';
    rCtx.fillRect(0, gy - gw / 2, size, gw);
  }

  // Directional V-chevron tread blocks along circumference
  const blocks = 36;
  const stepX = size / blocks;
  for (let i = 0; i < blocks; i++) {
    const x = i * stepX;
    // Upper chevron arm
    cCtx.strokeStyle = '#0b0c0f';
    cCtx.lineWidth = 4.2;
    cCtx.beginPath();
    cCtx.moveTo(x, treadTop + treadH * 0.46);
    cCtx.lineTo(x + stepX * 0.7, treadTop + 4);
    cCtx.stroke();

    cCtx.beginPath();
    cCtx.moveTo(x, treadTop + treadH * 0.54);
    cCtx.lineTo(x + stepX * 0.7, treadBot - 4);
    cCtx.stroke();

    hCtx.strokeStyle = 'rgb(36,36,36)';
    hCtx.lineWidth = 4.8;
    hCtx.beginPath();
    hCtx.moveTo(x, treadTop + treadH * 0.46);
    hCtx.lineTo(x + stepX * 0.7, treadTop + 4);
    hCtx.stroke();

    hCtx.beginPath();
    hCtx.moveTo(x, treadTop + treadH * 0.54);
    hCtx.lineTo(x + stepX * 0.7, treadBot - 4);
    hCtx.stroke();

    // Shoulder lug notch
    cCtx.fillStyle = '#0e1013';
    cCtx.fillRect(x + 2, treadTop - 10, stepX * 0.45, 14);
    cCtx.fillRect(x + 2, treadBot - 4, stepX * 0.45, 14);
    hCtx.fillStyle = 'rgb(70,70,70)';
    hCtx.fillRect(x + 2, treadTop - 10, stepX * 0.45, 14);
    hCtx.fillRect(x + 2, treadBot - 4, stepX * 0.45, 14);
  }

  // Sidewall concentric styling ribs & sheen variation
  for (const sy of [size * 0.1, size * 0.16, size * 0.84, size * 0.9]) {
    cCtx.fillStyle = '#1f2228';
    cCtx.fillRect(0, sy - 2, size, 4);
    hCtx.fillStyle = 'rgb(215,215,215)';
    hCtx.fillRect(0, sy - 2, size, 4);
    rCtx.fillStyle = 'rgb(168,168,168)';
    rCtx.fillRect(0, sy - 2, size, 4);
  }

  // Micro rubber grain speckle
  for (let i = 0; i < 4500; i++) {
    const gx = (i * 73) % size;
    const gy = (i * 139) % size;
    const v = 165 + (i % 40);
    hCtx.fillStyle = `rgb(${v},${v},${v})`;
    hCtx.fillRect(gx, gy, 1, 1);
  }

  // Convert heightCanvas -> normalCanvas via Sobel gradient
  const hData = hCtx.getImageData(0, 0, size, size).data;
  const normCanvas = document.createElement('canvas');
  normCanvas.width = size;
  normCanvas.height = size;
  const nCtx = normCanvas.getContext('2d')!;
  const nImg = nCtx.createImageData(size, size);
  const strength = 2.6;

  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const hL = hData[(y * size + xm) * 4] / 255;
      const hR = hData[(y * size + xp) * 4] / 255;
      const hU = hData[(ym * size + x) * 4] / 255;
      const hD = hData[(yp * size + x) * 4] / 255;
      const dx = (hL - hR) * strength;
      const dy = (hU - hD) * strength;
      const invLen = 1 / Math.hypot(dx, dy, 1);
      const out = (y * size + x) * 4;
      nImg.data[out] = Math.round((dx * invLen * 0.5 + 0.5) * 255);
      nImg.data[out + 1] = Math.round((dy * invLen * 0.5 + 0.5) * 255);
      nImg.data[out + 2] = Math.round((invLen * 0.5 + 0.5) * 255);
      nImg.data[out + 3] = 255;
    }
  }
  nCtx.putImageData(nImg, 0, 0);

  const colorMap = new THREE.CanvasTexture(colCanvas);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.wrapS = THREE.RepeatWrapping;
  colorMap.wrapT = THREE.ClampToEdgeWrapping;
  colorMap.anisotropy = Math.min(8, anisotropy);

  const normalMap = new THREE.CanvasTexture(normCanvas);
  normalMap.colorSpace = THREE.NoColorSpace;
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.ClampToEdgeWrapping;
  normalMap.anisotropy = Math.min(8, anisotropy);

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.ClampToEdgeWrapping;

  cachedTireTextures = { colorMap, normalMap, roughnessMap };
  return cachedTireTextures;
}

export function getCarbonWeaveTexture(anisotropy = 4): THREE.CanvasTexture {
  if (cachedCarbonTex) return cachedCarbonTex;
  const size = 64;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#15181d';
  ctx.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y += 8) {
    for (let x = 0; x < size; x += 8) {
      ctx.fillStyle = (x + y) % 16 === 0 ? '#232830' : '#191d24';
      ctx.fillRect(x, y, 6, 4);
      ctx.fillStyle = '#0e1014';
      ctx.fillRect(x + 4, y + 4, 4, 4);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8);
  tex.anisotropy = Math.min(4, anisotropy);
  cachedCarbonTex = tex;
  return tex;
}

export function getPerforatedRotorTexture(anisotropy = 4): THREE.CanvasTexture {
  if (cachedRotorTex) return cachedRotorTex;
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const half = size / 2;

  const grad = ctx.createRadialGradient(half, half, 26, half, half, half);
  grad.addColorStop(0, '#3a4048');
  grad.addColorStop(0.35, '#8c95a0');
  grad.addColorStop(0.75, '#a8b1bc');
  grad.addColorStop(1, '#58606a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Machined concentric braking grooves
  ctx.strokeStyle = 'rgba(40,45,52,0.35)';
  ctx.lineWidth = 1.5;
  for (let r = 48; r < 118; r += 6) {
    ctx.beginPath();
    ctx.arc(half, half, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Cross-drilled ventilation holes
  ctx.fillStyle = '#1d2126';
  for (let a = 0; a < 18; a++) {
    const baseAngle = (a / 18) * Math.PI * 2;
    for (let k = 0; k < 3; k++) {
      const r = 64 + k * 19;
      const ang = baseAngle + k * 0.08;
      ctx.beginPath();
      ctx.arc(half + Math.cos(ang) * r, half + Math.sin(ang) * r, 3.0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(4, anisotropy);
  cachedRotorTex = tex;
  return tex;
}

export function createCarPaintMaterial(
  cust: VehicleCustomization,
  isSoftwareGl = false
): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(cust.paintColor),
    metalness: THREE.MathUtils.clamp(cust.metalness, 0.14, 0.56),
    roughness: THREE.MathUtils.clamp(cust.roughness, 0.22, 0.72),
    clearcoat: (isSoftwareGl ? 0.52 : 0.65) * cust.clearcoat,
    clearcoatRoughness: 0.11,
    envMapIntensity: 0.60,
    reflectivity: 0.58,
  });
}

export function createTintedGlassMaterial(): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color: 0x101c26,
    metalness: 0.12,
    roughness: 0.09,
    clearcoat: 0.68,
    clearcoatRoughness: 0.08,
    transparent: true,
    opacity: 0.62,
    envMapIntensity: 0.75,
    depthWrite: false,
  });
}

export function createTireMaterial(anisotropy = 4): THREE.MeshStandardMaterial {
  const tex = getTireTextures(anisotropy);
  return new THREE.MeshStandardMaterial({
    map: tex.colorMap,
    normalMap: tex.normalMap,
    normalScale: new THREE.Vector2(1.15, 1.15),
    roughnessMap: tex.roughnessMap,
    roughness: 0.92,
    metalness: 0.04,
  });
}

export function createRotorMaterial(anisotropy = 4): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    map: getPerforatedRotorTexture(anisotropy),
    metalness: 0.72,
    roughness: 0.36,
    envMapIntensity: 0.65,
  });
}

export function createCarbonMaterial(anisotropy = 4): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    map: getCarbonWeaveTexture(anisotropy),
    roughness: 0.42,
    metalness: 0.24,
    envMapIntensity: 0.55,
  });
}

/**
 * Smooth vertex-normal lofted panel between lateral cross-sections.
 */
export function createLoftedMesh(
  rows: THREE.Vector3[][],
  material: THREE.Material,
  doubleSided = false
): THREE.Mesh {
  const numRows = rows.length;
  const numCols = rows[0].length;
  const positions = new Float32Array(numRows * numCols * 3);
  const uvs = new Float32Array(numRows * numCols * 2);
  const indices: number[] = [];

  for (let r = 0; r < numRows; r++) {
    for (let c = 0; c < numCols; c++) {
      const idx = r * numCols + c;
      const p = rows[r][c];
      positions[idx * 3] = p.x;
      positions[idx * 3 + 1] = p.y;
      positions[idx * 3 + 2] = p.z;
      uvs[idx * 2] = c / Math.max(1, numCols - 1);
      uvs[idx * 2 + 1] = r / Math.max(1, numRows - 1);
    }
  }
  for (let r = 0; r < numRows - 1; r++) {
    for (let c = 0; c < numCols - 1; c++) {
      const a = r * numCols + c;
      const b = a + 1;
      const d = (r + 1) * numCols + c;
      const e = d + 1;
      indices.push(a, d, b, b, d, e);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  if (doubleSided && material instanceof THREE.Material) {
    material.side = THREE.DoubleSide;
  }
  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Side-profile XY -> ZY car extrusion centered around X=0 with smooth bevels.
 * Note: 2D pt [zCoord, yCoord] becomes world (0, yCoord, zCoord).
 */
export function createSideExtrudeGeo(
  pts: [number, number][],
  width: number,
  bevel = 0.045,
  bevelSegments = 4
): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  s.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    s.lineTo(pts[i][0], pts[i][1]);
  }
  s.closePath();

  const depth = Math.max(0.03, width - bevel * 2);
  const geo = new THREE.ExtrudeGeometry(s, {
    depth,
    bevelEnabled: bevel > 0.001,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments,
    curveSegments: 10,
  });
  geo.translate(0, 0, -depth / 2);
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

export interface ProWheelOptions {
  radius: number;
  width: number;
  rimStyle: RimStyle;
  isLeft: boolean;
  caliperColor?: number;
  hasTwinCalipers?: boolean;
  tireMat: THREE.Material;
  rimMat: THREE.Material;
  rotorMat: THREE.Material;
  darkTrimMat: THREE.Material;
  chromeMat: THREE.Material;
}

export interface ProWheelResult {
  steerGroup: THREE.Group;
  spinGroup: THREE.Group;
}

/**
 * Builds a realistic multi-part wheel assembly:
 * - Sculpted radial treaded tire (LatheGeometry with shoulder bevel)
 * - Concave forged rim barrel + machined lip
 * - Style-specific 3D extruded/sculpted spokes + lug nuts + center cap
 * - Cross-drilled ventilated brake rotor + stationary painted brake caliper
 */
export function buildProWheelAssembly(opts: ProWheelOptions): ProWheelResult {
  const {
    radius,
    width,
    rimStyle,
    isLeft,
    caliperColor = 0xd61e1e,
    tireMat,
    rimMat,
    rotorMat,
    darkTrimMat,
    chromeMat,
  } = opts;

  const steerGroup = new THREE.Group();
  const spinGroup = new THREE.Group();
  steerGroup.add(spinGroup);

  const sideSign = isLeft ? 1 : -1;
  const rRim = rimStyle === 'offroad_beadlock' ? radius * 0.56 : rimStyle === 'classic_slot' ? radius * 0.63 : radius * 0.7;
  const hw = width * 0.48;

  // 1. Sculpted Radial Tire Profile
  const tireProfile = [
    new THREE.Vector2(rRim * 0.96, -hw * 0.84),
    new THREE.Vector2(rRim * 1.05, -hw * 0.96),
    new THREE.Vector2(radius * 0.88, -hw),
    new THREE.Vector2(radius * 0.975, -hw * 0.88),
    new THREE.Vector2(radius, -hw * 0.66),
    new THREE.Vector2(radius, 0),
    new THREE.Vector2(radius, hw * 0.66),
    new THREE.Vector2(radius * 0.975, hw * 0.88),
    new THREE.Vector2(radius * 0.88, hw),
    new THREE.Vector2(rRim * 1.05, hw * 0.96),
    new THREE.Vector2(rRim * 0.96, hw * 0.84),
  ];
  const tireGeo = new THREE.LatheGeometry(tireProfile, 36);
  tireGeo.rotateZ(Math.PI / 2);
  const tireMesh = new THREE.Mesh(tireGeo, tireMat);
  tireMesh.castShadow = true;
  tireMesh.receiveShadow = true;
  spinGroup.add(tireMesh);

  // 2. Concave Alloy Barrel + Machined Rim Lip
  const barrelProfile = [
    new THREE.Vector2(rRim * 0.25, -hw * 0.48),
    new THREE.Vector2(rRim * 0.86, -hw * 0.76),
    new THREE.Vector2(rRim * 0.98, -hw * 0.82),
    new THREE.Vector2(rRim * 0.98, hw * 0.82),
    new THREE.Vector2(rRim * 0.84, hw * 0.62),
    new THREE.Vector2(rRim * 0.28, hw * 0.22),
  ];
  const barrelGeo = new THREE.LatheGeometry(barrelProfile, 30);
  barrelGeo.rotateZ(Math.PI / 2);
  const barrelMesh = new THREE.Mesh(barrelGeo, darkTrimMat);
  spinGroup.add(barrelMesh);

  // Outer machined lip ring
  const lipRing = new THREE.Mesh(new THREE.TorusGeometry(rRim * 0.95, 0.015, 10, 32), rimMat);
  lipRing.rotation.y = Math.PI / 2;
  lipRing.position.x = sideSign * (hw * 0.77);
  spinGroup.add(lipRing);

  // 3. 3D Sculpted Spokes based on rimStyle
  const faceX = sideSign * (hw * 0.56);
  const spokeLen = rRim * 0.89;

  if (rimStyle === 'y_spoke') {
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      for (const delta of [-0.22, 0.22]) {
        const arm = new THREE.Mesh(
          new THREE.BoxGeometry(0.026, spokeLen * 0.62, 0.028),
          rimMat
        );
        const midAng = a + delta * 0.55;
        const midR = rRim * 0.56;
        arm.position.set(faceX + sideSign * 0.018, Math.cos(midAng) * midR, Math.sin(midAng) * midR);
        arm.rotation.x = -(a + delta * 1.1);
        arm.rotation.z = sideSign * -0.14;
        spinGroup.add(arm);
      }
      const stem = new THREE.Mesh(new THREE.BoxGeometry(0.028, rRim * 0.34, 0.036), rimMat);
      stem.position.set(faceX + sideSign * 0.008, Math.cos(a) * rRim * 0.24, Math.sin(a) * rRim * 0.24);
      stem.rotation.x = -a;
      spinGroup.add(stem);
    }
  } else if (rimStyle === 'sport_10spoke') {
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const spoke = new THREE.Mesh(
        new THREE.BoxGeometry(0.026, spokeLen * 0.82, 0.024),
        rimMat
      );
      spoke.position.set(faceX + sideSign * 0.015, Math.cos(a) * rRim * 0.5, Math.sin(a) * rRim * 0.5);
      spoke.rotation.x = -a;
      spoke.rotation.z = sideSign * -0.14;
      spinGroup.add(spoke);
    }
  } else if (rimStyle === 'muscle_5spoke') {
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const spoke = new THREE.Mesh(
        new THREE.BoxGeometry(0.034, spokeLen * 0.82, 0.056),
        rimMat
      );
      spoke.position.set(faceX + sideSign * 0.016, Math.cos(a) * rRim * 0.48, Math.sin(a) * rRim * 0.48);
      spoke.rotation.x = -a;
      spoke.rotation.z = sideSign * -0.12;
      spinGroup.add(spoke);
    }
  } else if (rimStyle === 'offroad_beadlock') {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.04, spokeLen * 0.82, 0.055), rimMat);
      spoke.position.set(faceX + sideSign * 0.012, Math.cos(a) * rRim * 0.48, Math.sin(a) * rRim * 0.48);
      spoke.rotation.x = -a;
      spinGroup.add(spoke);
    }
    // Beadlock perimeter bolts
    for (let b = 0; b < 12; b++) {
      const ang = (b / 12) * Math.PI * 2;
      const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.018, 6), chromeMat);
      bolt.rotation.z = Math.PI / 2;
      bolt.position.set(sideSign * (hw * 0.8), Math.cos(ang) * rRim * 0.94, Math.sin(ang) * rRim * 0.94);
      spinGroup.add(bolt);
    }
  } else if (rimStyle === 'classic_slot') {
    // Sculpted 3D Peugeot 8-slot dish alloy wheel (NO flat 2D plane!)
    const dish = new THREE.Mesh(new THREE.CylinderGeometry(rRim * 0.92, rRim * 0.82, 0.024, 24), rimMat);
    dish.rotation.z = Math.PI / 2;
    dish.position.x = faceX + sideSign * 0.01;
    spinGroup.add(dish);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const slot = new THREE.Mesh(new THREE.BoxGeometry(0.028, rRim * 0.34, 0.036), darkTrimMat);
      slot.position.set(faceX + sideSign * 0.016, Math.cos(a) * rRim * 0.62, Math.sin(a) * rRim * 0.62);
      slot.rotation.x = -a;
      spinGroup.add(slot);
    }
  } else {
    // moto_3spoke split Y
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      for (const off of [-0.18, 0.18]) {
        const sp = new THREE.Mesh(new THREE.BoxGeometry(0.022, spokeLen * 0.82, 0.02), rimMat);
        const ang = a + off;
        sp.position.set(0, Math.cos(ang) * rRim * 0.48, Math.sin(ang) * rRim * 0.48);
        sp.rotation.x = -ang;
        spinGroup.add(sp);
      }
    }
  }

  // Center Hub Cap + 5 Chrome Lug Bolts
  const hubCap = new THREE.Mesh(new THREE.CylinderGeometry(rRim * 0.24, rRim * 0.27, 0.042, 16), rimMat);
  hubCap.rotation.z = Math.PI / 2;
  hubCap.position.x = faceX + sideSign * 0.022;
  spinGroup.add(hubCap);

  const centerEmblem = new THREE.Mesh(new THREE.CylinderGeometry(rRim * 0.12, rRim * 0.12, 0.046, 14), darkTrimMat);
  centerEmblem.rotation.z = Math.PI / 2;
  centerEmblem.position.x = faceX + sideSign * 0.024;
  spinGroup.add(centerEmblem);

  if (rimStyle !== 'moto_3spoke') {
    for (let l = 0; l < 5; l++) {
      const a = (l / 5) * Math.PI * 2;
      const lug = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.026, 6), chromeMat);
      lug.rotation.z = Math.PI / 2;
      lug.position.set(faceX + sideSign * 0.028, Math.cos(a) * rRim * 0.17, Math.sin(a) * rRim * 0.17);
      spinGroup.add(lug);
    }
  }

  // 4. Ventilated Cross-Drilled Brake Rotor (spins with wheel)
  const rotorRadius = rRim * 0.78;
  const rotor = new THREE.Mesh(new THREE.CylinderGeometry(rotorRadius, rotorRadius, 0.022, 24), rotorMat);
  rotor.rotation.z = Math.PI / 2;
  rotor.position.x = sideSign * (hw * 0.22);
  spinGroup.add(rotor);

  // 5. Non-spinning Brembo Performance Brake Caliper (mounted to steerGroup!)
  const caliperMat = new THREE.MeshStandardMaterial({
    color: caliperColor,
    roughness: 0.26,
    metalness: 0.45,
  });
  const caliper = new THREE.Mesh(new THREE.BoxGeometry(0.068, rotorRadius * 0.56, rotorRadius * 0.34), caliperMat);
  caliper.position.set(sideSign * (hw * 0.22), rotorRadius * 0.42, -rotorRadius * 0.62);
  caliper.rotation.x = 0.52;
  steerGroup.add(caliper);

  if (opts.hasTwinCalipers) {
    const caliperR = caliper.clone();
    caliperR.position.x = -sideSign * (hw * 0.22);
    steerGroup.add(caliperR);
  }

  return { steerGroup, spinGroup };
}

export interface HeadlightClusterResult {
  group: THREE.Group;
  drlMeshes: THREE.Mesh[];
  projectorMeshes: THREE.Mesh[];
}

export function buildProjectorHeadlight(
  side: -1 | 1,
  width: number,
  height: number,
  depth: number,
  darkTrimMat: THREE.Material,
  chromeMat: THREE.Material,
  lensMat: THREE.Material,
  drlMatOff: THREE.Material
): HeadlightClusterResult {
  const g = new THREE.Group();
  const drlMeshes: THREE.Mesh[] = [];
  const projectorMeshes: THREE.Mesh[] = [];

  // Dark housing bucket
  const bucket = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), darkTrimMat);
  g.add(bucket);

  // Twin projector optics + chrome bezels
  for (const offset of [-width * 0.22, width * 0.22]) {
    const bezel = new THREE.Mesh(new THREE.TorusGeometry(height * 0.26, 0.01, 8, 16), chromeMat);
    bezel.position.set(offset, 0.005, depth * 0.38);
    g.add(bezel);

    const orb = new THREE.Mesh(new THREE.SphereGeometry(height * 0.23, 12, 10), drlMatOff);
    orb.scale.set(1, 1, 0.55);
    orb.position.set(offset, 0.005, depth * 0.42);
    g.add(orb);
    projectorMeshes.push(orb);
  }

  // Crisp LED DRL L-strip along lower/outer edge
  const drlBar = new THREE.Mesh(new THREE.BoxGeometry(width * 0.9, height * 0.14, 0.025), drlMatOff);
  drlBar.position.set(0, -height * 0.34, depth * 0.48);
  g.add(drlBar);
  drlMeshes.push(drlBar);

  const outerC = new THREE.Mesh(new THREE.BoxGeometry(height * 0.14, height * 0.72, 0.025), drlMatOff);
  outerC.position.set(side * width * 0.42, -height * 0.05, depth * 0.48);
  g.add(outerC);
  drlMeshes.push(outerC);

  // Outer clear acrylic cover lens
  const cover = new THREE.Mesh(new THREE.BoxGeometry(width * 1.02, height * 1.02, 0.02), lensMat);
  cover.position.z = depth * 0.52;
  g.add(cover);

  return { group: g, drlMeshes, projectorMeshes };
}

export interface FullInteriorOptions {
  cabinWidth: number;
  cabinLength?: number;
  floorY: number;
  dashZ: number;
  dashHeightOffset?: number;
  frontSeatZ: number;
  rearSeatZ?: number;
  driverX: number;
  wheelScale?: number;
  seatScaleY?: number;
  twoSeater?: boolean;
  doorPanels?: boolean;
  omitSteeringWheel?: boolean;
  style?: 'sport' | 'sedan' | 'suv';
}

export interface AnimatedCockpitRig {
  group: THREE.Group;
  steeringTiltGroup: THREE.Group;
  steeringSpinGroup: THREE.Group;
}

function createGaugeClusterMaterial(accentColor: string, speedLabel: string): THREE.MeshStandardMaterial {
  const cvs = document.createElement('canvas');
  cvs.width = 256;
  cvs.height = 96;
  const ctx = cvs.getContext('2d')!;
  ctx.fillStyle = '#090d12';
  ctx.fillRect(0, 0, 256, 96);
  ctx.strokeStyle = accentColor;
  ctx.lineWidth = 3;
  ctx.strokeRect(4, 4, 248, 88);

  for (const [cx, lbl] of [
    [68, 'RPM'],
    [188, speedLabel],
  ] as [number, string][]) {
    ctx.beginPath();
    ctx.arc(cx, 50, 32, Math.PI * 0.8, Math.PI * 2.2);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 5;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, 50, 32, Math.PI * 0.8, Math.PI * 1.45);
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = 5;
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(cx, 50);
    ctx.lineTo(cx - 14, 30);
    ctx.strokeStyle = '#f87171';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 12px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(lbl, cx, 72);
  }
  ctx.fillStyle = '#38bdf8';
  ctx.font = 'bold 14px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('N · D', 128, 52);

  const tex = new THREE.CanvasTexture(cvs);
  tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({
    map: tex,
    emissive: 0xffffff,
    emissiveMap: tex,
    emissiveIntensity: 0.9,
    roughness: 0.2,
  });
}

/**
 * Builds a complete animated steering wheel + column shroud + optional cockpit dash/cluster
 * for GLB vehicles that lack a separate rotatable steering wheel node.
 */
export function createAnimatedCockpitAssembly(opts: {
  style: 'supercar' | 'muscle' | 'suv' | 'classic';
  includeFullDash: boolean;
  dashWidth?: number;
  wheelScale?: number;
  tiltRad?: number;
}): AnimatedCockpitRig {
  const group = new THREE.Group();
  const dashMat = new THREE.MeshStandardMaterial({ color: 0x15181e, roughness: 0.72, metalness: 0.14 });
  const gripMat = new THREE.MeshStandardMaterial({ color: 0x1d2128, roughness: 0.56, metalness: 0.12 });
  const spokeMat = new THREE.MeshStandardMaterial({ color: 0x3b424d, roughness: 0.34, metalness: 0.65 });
  const accentHex =
    opts.style === 'supercar' ? '#f59e0b' : opts.style === 'muscle' ? '#38bdf8' : '#22c55e';
  const markerMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    emissive: accentHex,
    emissiveIntensity: 0.45,
    roughness: 0.35,
  });
  const clusterMat = createGaugeClusterMaterial(accentHex, 'KM/H');

  const ws = opts.wheelScale ?? 1.0;

  // Steering column + instrument binnacle positioned forward (+Z) behind the steering wheel
  const column = new THREE.Mesh(new THREE.CylinderGeometry(0.032 * ws, 0.04 * ws, 0.24, 12), dashMat);
  column.rotation.x = Math.PI / 2 - (opts.tiltRad ?? 0.32);
  column.position.set(0, -0.035, 0.11);
  group.add(column);

  if (opts.includeFullDash) {
    const dw = opts.dashWidth ?? 1.38;
    const dashBeam = new THREE.Mesh(new THREE.BoxGeometry(dw, 0.24, 0.34), dashMat);
    dashBeam.position.set(-0.34, -0.05, 0.24);
    group.add(dashBeam);

    const binnacle = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.15, 0.18), dashMat);
    binnacle.position.set(0, 0.075, 0.18);
    group.add(binnacle);

    const centerScreen = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.13, 0.03),
      new THREE.MeshStandardMaterial({ color: 0x0c2233, emissive: 0x0ea5e9, emissiveIntensity: 0.55, roughness: 0.18 })
    );
    centerScreen.position.set(-0.35, 0.05, 0.12);
    centerScreen.rotation.y = -0.18;
    group.add(centerScreen);

    const consoleTunnel = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 0.9), dashMat);
    consoleTunnel.position.set(-0.35, -0.22, -0.25);
    group.add(consoleTunnel);
  }

  const gaugeScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.30, 0.105), clusterMat);
  gaugeScreen.position.set(0, 0.082, 0.105);
  gaugeScreen.rotation.y = Math.PI;
  gaugeScreen.rotation.x = 0.14;
  group.add(gaugeScreen);

  // Tilted column mount -> clean Z-axis spin group
  const steeringTiltGroup = new THREE.Group();
  steeringTiltGroup.rotation.x = -(opts.tiltRad ?? 0.34);
  group.add(steeringTiltGroup);

  const steeringSpinGroup = new THREE.Group();
  steeringTiltGroup.add(steeringSpinGroup);

  const radius = 0.165 * ws;
  const rimGeo =
    opts.style === 'supercar'
      ? new THREE.TorusGeometry(radius, 0.019 * ws, 10, 26, Math.PI * 1.78)
      : new THREE.TorusGeometry(radius, 0.019 * ws, 10, 28);
  const rim = new THREE.Mesh(rimGeo, gripMat);
  if (opts.style === 'supercar') {
    rim.rotation.z = -Math.PI * 0.39;
    const flatBottom = new THREE.Mesh(new THREE.BoxGeometry(radius * 1.25, 0.032 * ws, 0.034 * ws), spokeMat);
    flatBottom.position.set(0, -radius * 0.86, 0);
    steeringSpinGroup.add(flatBottom);
  }
  steeringSpinGroup.add(rim);

  // Top 12-o'clock centering stripe so steering angle is immediately visible
  const topStripe = new THREE.Mesh(new THREE.BoxGeometry(0.026 * ws, 0.042 * ws, 0.042 * ws), markerMat);
  topStripe.position.set(0, radius, 0);
  steeringSpinGroup.add(topStripe);

  // Hub & 3 sculpted spokes
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.056 * ws, 0.062 * ws, 0.044 * ws, 16), gripMat);
  hub.rotation.x = Math.PI / 2;
  steeringSpinGroup.add(hub);

  const badge = new THREE.Mesh(new THREE.CylinderGeometry(0.022 * ws, 0.022 * ws, 0.048 * ws, 12), markerMat);
  badge.rotation.x = Math.PI / 2;
  steeringSpinGroup.add(badge);

  const hSpoke = new THREE.Mesh(new THREE.BoxGeometry(radius * 1.85, 0.032 * ws, 0.02 * ws), spokeMat);
  hSpoke.position.set(0, -0.01 * ws, 0.004 * ws);
  steeringSpinGroup.add(hSpoke);

  const bSpoke = new THREE.Mesh(new THREE.BoxGeometry(0.034 * ws, radius * 0.9, 0.02 * ws), spokeMat);
  bSpoke.position.set(0, -radius * 0.48, 0.004 * ws);
  steeringSpinGroup.add(bSpoke);

  return { group, steeringTiltGroup, steeringSpinGroup };
}

/**
 * Builds a complete visible dark interior cabin (dashboard, gauge binnacle, center screen,
 * steering wheel, seats + headrests, console & shifter) so glass never looks hollow or toy-like.
 */
export function buildFullCabinInterior(parent: THREE.Group, opts: FullInteriorOptions): AnimatedCockpitRig {
  const dashMat = new THREE.MeshStandardMaterial({ color: 0x16191e, roughness: 0.76, metalness: 0.12 });
  const leatherMat = new THREE.MeshStandardMaterial({ color: 0x1f2329, roughness: 0.64, metalness: 0.08 });
  const accentMat = new THREE.MeshStandardMaterial({ color: 0x2f3640, roughness: 0.42, metalness: 0.45 });
  const screenMat = new THREE.MeshStandardMaterial({
    color: 0x102838,
    emissive: 0x114466,
    emissiveIntensity: 0.65,
    roughness: 0.15,
  });

  const w = opts.cabinWidth;
  const cabLen = opts.cabinLength ?? 2.2;
  const dh = opts.dashHeightOffset ?? 0;
  const sy = opts.seatScaleY ?? 1.0;

  // Interior floor tub
  const floor = new THREE.Mesh(new THREE.BoxGeometry(w, 0.08, cabLen), dashMat);
  floor.position.set(0, opts.floorY, (opts.dashZ + (opts.rearSeatZ ?? opts.frontSeatZ - 0.35)) * 0.5);
  parent.add(floor);

  const infotainCanvas = document.createElement('canvas');
  infotainCanvas.width = 256;
  infotainCanvas.height = 128;
  const iCtx = infotainCanvas.getContext('2d')!;
  iCtx.fillStyle = '#09111a';
  iCtx.fillRect(0, 0, 256, 128);
  iCtx.strokeStyle = '#1e293b';
  iCtx.lineWidth = 4;
  iCtx.strokeRect(4, 4, 248, 120);
  // Stylized navigation vector grid & route line
  iCtx.strokeStyle = '#1e3a5f';
  iCtx.lineWidth = 2;
  for (let gx = 28; gx < 240; gx += 32) {
    iCtx.beginPath();
    iCtx.moveTo(gx, 12);
    iCtx.lineTo(gx, 116);
    iCtx.stroke();
  }
  for (let gy = 24; gy < 116; gy += 26) {
    iCtx.beginPath();
    iCtx.moveTo(12, gy);
    iCtx.lineTo(244, gy);
    iCtx.stroke();
  }
  iCtx.strokeStyle = '#38bdf8';
  iCtx.lineWidth = 4;
  iCtx.beginPath();
  iCtx.moveTo(46, 108);
  iCtx.lineTo(118, 66);
  iCtx.lineTo(198, 30);
  iCtx.stroke();
  iCtx.fillStyle = '#f59e0b';
  iCtx.beginPath();
  iCtx.arc(118, 66, 5, 0, Math.PI * 2);
  iCtx.fill();
  iCtx.fillStyle = '#e2e8f0';
  iCtx.font = 'bold 14px monospace';
  iCtx.fillText('NAV · URMIA', 18, 24);
  const infotainTex = new THREE.CanvasTexture(infotainCanvas);
  infotainTex.colorSpace = THREE.SRGBColorSpace;
  const infotainDisplayMat = new THREE.MeshStandardMaterial({
    map: infotainTex,
    emissive: 0xffffff,
    emissiveMap: infotainTex,
    emissiveIntensity: 0.72,
    roughness: 0.16,
  });

  // Sculpted Dashboard + Recessed Binnacle Hood (behind gaugeScreen) + Infotainment Display
  const dash = new THREE.Mesh(new THREE.BoxGeometry(w * 0.98, 0.28, 0.42), dashMat);
  dash.position.set(0, opts.floorY + 0.37 + dh, opts.dashZ);
  parent.add(dash);

  const binnacle = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.15, 0.16), dashMat);
  binnacle.position.set(opts.driverX, opts.floorY + 0.56 + dh, opts.dashZ - 0.04);
  parent.add(binnacle);

  const infotainBezel = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.125, 0.03), dashMat);
  infotainBezel.position.set(0, opts.floorY + 0.48 + dh, opts.dashZ - 0.195);
  infotainBezel.rotation.x = -0.14;
  parent.add(infotainBezel);

  const infotain = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.105), infotainDisplayMat);
  infotain.position.set(0, opts.floorY + 0.48 + dh, opts.dashZ - 0.212);
  infotain.rotation.y = Math.PI;
  infotain.rotation.x = 0.14;
  parent.add(infotain);

  // Center Console + Shifter
  const consoleLen = opts.twoSeater ? 0.92 : 1.05;
  const consoleBox = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, consoleLen), leatherMat);
  consoleBox.position.set(0, opts.floorY + 0.18 + dh * 0.5, opts.dashZ - consoleLen * 0.52);
  parent.add(consoleBox);

  const shifter = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.025, 0.12, 8), accentMat);
  shifter.position.set(0, opts.floorY + 0.34 + dh * 0.5, opts.dashZ - 0.36);
  shifter.rotation.x = -0.2;
  parent.add(shifter);

  // Sport Steering Wheel (separate Tilt + Spin hierarchy so Z-rotation never wobbles)
  const cockpit = createAnimatedCockpitAssembly({
    style: opts.style === 'suv' ? 'suv' : 'supercar',
    includeFullDash: false,
    wheelScale: opts.wheelScale ?? 1.0,
    tiltRad: 0.34,
  });
  cockpit.group.position.set(opts.driverX, opts.floorY + 0.48 + dh, opts.dashZ - 0.30);
  if (opts.omitSteeringWheel) {
    cockpit.steeringTiltGroup.visible = false;
  }
  parent.add(cockpit.group);

  // Bolstered Front Bucket Seats + Headrests
  for (const sx of [-opts.driverX, opts.driverX]) {
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.11 * sy, 0.48), leatherMat);
    base.position.set(sx, opts.floorY + 0.15 * sy, opts.frontSeatZ + 0.08);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.54 * sy, 0.12), leatherMat);
    back.position.set(sx, opts.floorY + 0.42 * sy, opts.frontSeatZ - 0.14);
    back.rotation.x = -0.22;
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.15 * sy, 0.1), leatherMat);
    head.position.set(sx, opts.floorY + 0.72 * sy, opts.frontSeatZ - 0.21);
    parent.add(base, back, head);
  }

  // Sculpted Inner Door Trim Cards & Mid-Engine Rear Firewall Bulkhead
  if (opts.doorPanels) {
    for (const side of [-1, 1]) {
      const card = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.32 * sy, cabLen * 0.76), leatherMat);
      card.position.set(side * (w * 0.51), opts.floorY + 0.28 * sy, opts.frontSeatZ + 0.16);
      const armrest = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.06, 0.54), accentMat);
      armrest.position.set(side * (w * 0.47), opts.floorY + 0.26 * sy, opts.frontSeatZ + 0.18);
      parent.add(card, armrest);
    }
  }

  if (opts.twoSeater) {
    const bulkhead = new THREE.Mesh(new THREE.BoxGeometry(w * 0.96, 0.52 * sy, 0.08), dashMat);
    bulkhead.position.set(0, opts.floorY + 0.34 * sy, opts.frontSeatZ - 0.38);
    parent.add(bulkhead);
  }

  // Optional Rear Bench
  if (opts.rearSeatZ !== undefined) {
    const rBase = new THREE.Mesh(new THREE.BoxGeometry(w * 0.88, 0.13, 0.46), leatherMat);
    rBase.position.set(0, opts.floorY + 0.18, opts.rearSeatZ + 0.08);
    const rBack = new THREE.Mesh(new THREE.BoxGeometry(w * 0.86, 0.52, 0.14), leatherMat);
    rBack.position.set(0, opts.floorY + 0.46, opts.rearSeatZ - 0.15);
    rBack.rotation.x = -0.16;
    parent.add(rBase, rBack);
  }

  return cockpit;
}

/**
 * Dual-wall chrome exhaust pipes with recessed dark inner bore.
 */
export function buildExhaustTips(
  parent: THREE.Group,
  xPositions: number[],
  y: number,
  z: number,
  radius: number,
  chromeMat: THREE.Material,
  darkMat: THREE.Material
): void {
  for (const x of xPositions) {
    const outer = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius * 1.05, 0.14, 14), chromeMat);
    outer.rotation.x = Math.PI / 2;
    outer.position.set(x, y, z);
    const inner = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.74, radius * 0.74, 0.146, 12), darkMat);
    inner.rotation.x = Math.PI / 2;
    inner.position.set(x, y, z);
    parent.add(outer, inner);
  }
}

/**
 * Sculpted side wing mirror with dark lower stalk, painted upper shell & reflective lens.
 */
export function buildWingMirror(
  side: -1 | 1,
  x: number,
  y: number,
  z: number,
  paintMat: THREE.Material,
  trimMat: THREE.Material,
  chromeMat: THREE.Material
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, z);

  const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.04, 0.08), trimMat);
  stalk.position.set(side * -0.04, -0.01, 0.02);
  stalk.rotation.z = side * 0.25;

  const cap = new THREE.Mesh(
    createSideExtrudeGeo([[-0.07, -0.03], [0.06, -0.03], [0.08, 0.04], [-0.04, 0.055]], 0.16, 0.018, 2),
    paintMat
  );
  cap.position.set(side * 0.03, 0.02, 0);

  const lens = new THREE.Mesh(new THREE.PlaneGeometry(0.13, 0.07), chromeMat);
  lens.position.set(side * 0.03, 0.015, -0.062);
  lens.rotation.y = Math.PI;

  g.add(stalk, cap, lens);
  return g;
}
