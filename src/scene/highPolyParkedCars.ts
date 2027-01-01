import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { applyCarClearCoat, createClearCoatNormalTexture } from './carPaintClearCoat';

export type ParkedCarModelId = 'peugeot_405' | 'paykan';

export interface ParkedCarModelMeta {
  modelId: ParkedCarModelId;
  triangleCount: number;
  width: number;
  length: number;
  height: number;
  wheelbase: number;
  wheelRadius: number;
  minY: number;
}

export interface ParkedCarGeometryBundle {
  modelId: ParkedCarModelId;
  bodyGeo: THREE.BufferGeometry;
  glassGeo: THREE.BufferGeometry;
  trimGeo: THREE.BufferGeometry;
  chromeGeo: THREE.BufferGeometry;
  tireGeo: THREE.BufferGeometry;
  rimGeo: THREE.BufferGeometry;
  headGeo: THREE.BufferGeometry;
  amberGeo: THREE.BufferGeometry;
  tailGeo: THREE.BufferGeometry;
  plateGeo: THREE.BufferGeometry;
  metalMergedGeo?: THREE.BufferGeometry;
  matteMergedGeo?: THREE.BufferGeometry;
  lampMergedGeo?: THREE.BufferGeometry;
  meta: ParkedCarModelMeta;
  allGeos: THREE.BufferGeometry[];
}

export interface ParkedCarMaterialSet {
  bodyMats: THREE.Material[];
  bodyInstancedMat?: THREE.Material;
  glassMat: THREE.Material;
  trimMat: THREE.Material;
  chromeMat: THREE.Material;
  tireMat: THREE.Material;
  rimMat: THREE.Material;
  headMat: THREE.Material;
  amberMat: THREE.Material;
  tailMat: THREE.Material;
  plateMat: THREE.Material;
  metalVertMat?: THREE.Material;
  matteVertMat?: THREE.Material;
  lampVertMat?: THREE.Material;
  clearCoatNormalMap?: THREE.DataTexture;
}

export interface ParkedCarSpec {
  id: ParkedCarModelId;
  halfW: number;
  frontZ: number;
  rearZ: number;
  wheelFrontZ: number;
  wheelRearZ: number;
  wheelTrackHalfX: number;
  wheelRadius: number;
  tireWidth: number;
  archRadius: number;
  sillY: number;
  beltY: number;
  hoodFrontY: number;
  hoodRearY: number;
  trunkFrontY: number;
  trunkRearY: number;
  roofY: number;
  roofCrownY: number;
  cowlZ: number;
  windshieldTopZ: number;
  rearGlassTopZ: number;
  rearGlassBotZ: number;
  tumblehomeInset: number;
  noseTaperX: number;
  tailTaperX: number;
  classicChromeBumpers: boolean;
  spokeCount: number;
  roofWidthRatio: number;
  headlampY: number;
  taillampY: number;
}

export const PARKED_CAR_SPECS: Record<ParkedCarModelId, ParkedCarSpec> = {
  peugeot_405: {
    id: 'peugeot_405',
    halfW: 0.855,
    frontZ: 2.20,
    rearZ: -2.19,
    wheelFrontZ: 1.34,
    wheelRearZ: -1.33,
    wheelTrackHalfX: 0.77,
    wheelRadius: 0.315,
    tireWidth: 0.215,
    archRadius: 0.375,
    sillY: 0.20,
    beltY: 0.85,
    hoodFrontY: 0.67,
    hoodRearY: 0.85,
    trunkFrontY: 0.89,
    trunkRearY: 0.84,
    roofY: 1.365,
    roofCrownY: 1.405,
    cowlZ: 0.78,
    windshieldTopZ: 0.24,
    rearGlassTopZ: -0.78,
    rearGlassBotZ: -1.34,
    tumblehomeInset: 0.055,
    noseTaperX: 0.075,
    tailTaperX: 0.05,
    classicChromeBumpers: false,
    spokeCount: 5,
    roofWidthRatio: 0.78,
    headlampY: 0.61,
    taillampY: 0.71,
  },
  paykan: {
    id: 'paykan',
    halfW: 0.805,
    frontZ: 2.12,
    rearZ: -2.10,
    wheelFrontZ: 1.26,
    wheelRearZ: -1.24,
    wheelTrackHalfX: 0.72,
    wheelRadius: 0.305,
    tireWidth: 0.195,
    archRadius: 0.358,
    sillY: 0.22,
    beltY: 0.87,
    hoodFrontY: 0.76,
    hoodRearY: 0.86,
    trunkFrontY: 0.85,
    trunkRearY: 0.79,
    roofY: 1.39,
    roofCrownY: 1.435,
    cowlZ: 0.69,
    windshieldTopZ: 0.27,
    rearGlassTopZ: -0.76,
    rearGlassBotZ: -1.24,
    tumblehomeInset: 0.038,
    noseTaperX: 0.042,
    tailTaperX: 0.036,
    classicChromeBumpers: true,
    spokeCount: 0,
    roofWidthRatio: 0.80,
    headlampY: 0.66,
    taillampY: 0.65,
  },
};

/** Authentic Iranian street paint colors (Pearl White dominates real Urmia streets). */
export const PARKED_CAR_COLOR_HEXES: number[] = [
  0xf2f4f7, // Pearl White (dominant real Iranian 405 & Paykan color)
  0xa4aebc, // Metallic Silver
  0x3b4552, // Charcoal Slate
  0x7d2329, // Classic Burgundy / Maroon
  0x1f3d63, // Midnight Navy
  0xdca01e, // Iranian Street Taxi Saffron
  0xc0ab8e, // Warm Metallic Sand / Gold
];

/** Deterministic parked sedan model selector (~55% Peugeot 405, ~45% classic Paykan). */
export function selectParkedCarModel(seed: number): ParkedCarModelId {
  const frac = seed - Math.floor(seed);
  return frac < 0.55 ? 'peugeot_405' : 'paykan';
}

function normForMerge(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const out = g.index ? g.toNonIndexed() : g.clone();
  if (!out.getAttribute('normal')) out.computeVertexNormals();
  const count = out.getAttribute('position').count;
  if (!out.getAttribute('uv')) {
    out.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  // Keep only position, normal, uv so mergeGeometries never fails on mismatched attributes
  for (const key of Object.keys(out.attributes)) {
    if (key !== 'position' && key !== 'normal' && key !== 'uv') {
      out.deleteAttribute(key);
    }
  }
  return out;
}

function countTriangles(geo: THREE.BufferGeometry): number {
  if (geo.index) return Math.floor(geo.index.count / 3);
  const pos = geo.getAttribute('position');
  return pos ? Math.floor(pos.count / 3) : 0;
}

function mergeList(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const prepared = list.map(normForMerge);
  list.forEach((g) => g.dispose());
  const merged = mergeGeometries(prepared, false);
  prepared.forEach((g) => g.dispose());
  if (!merged) {
    throw new Error('Failed to merge high-poly parked car geometry group');
  }
  return merged;
}

/**
 * Smooth lofted surface from equal-length 3D cross-section rows.
 */
function createLoftedGrid(rows: THREE.Vector3[][], flipWinding = false): THREE.BufferGeometry {
  const nr = rows.length;
  const nc = rows[0].length;
  const pos = new Float32Array(nr * nc * 3);
  const uv = new Float32Array(nr * nc * 2);
  const idx: number[] = [];

  for (let r = 0; r < nr; r++) {
    for (let c = 0; c < nc; c++) {
      const i = r * nc + c;
      const p = rows[r][c];
      pos[i * 3] = p.x;
      pos[i * 3 + 1] = p.y;
      pos[i * 3 + 2] = p.z;
      uv[i * 2] = c / (nc - 1);
      uv[i * 2 + 1] = r / (nr - 1);
    }
  }

  for (let r = 0; r < nr - 1; r++) {
    for (let c = 0; c < nc - 1; c++) {
      const a = r * nc + c;
      const b = a + 1;
      const d = (r + 1) * nc + c;
      const e = d + 1;
      if (flipWinding) {
        idx.push(a, b, d, b, e, d);
      } else {
        idx.push(a, d, b, b, d, e);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Rounded beveled 3D panel helper (never sharp raw cubes).
 */
function createRoundedBox(
  w: number,
  h: number,
  d: number,
  radius = 0.02,
  bevel = 0.012,
  bevelSegs = 2
): THREE.BufferGeometry {
  const hw = Math.max(0.005, w * 0.5 - bevel);
  const hh = Math.max(0.005, h * 0.5 - bevel);
  const r = Math.min(radius, hw * 0.88, hh * 0.88);
  const s = new THREE.Shape();
  s.moveTo(-hw + r, -hh);
  s.lineTo(hw - r, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + r);
  s.lineTo(hw, hh - r);
  s.quadraticCurveTo(hw, hh, hw - r, hh);
  s.lineTo(-hw + r, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - r);
  s.lineTo(-hw, -hh + r);
  s.quadraticCurveTo(-hw, -hh, -hw + r, -hh);

  const innerD = Math.max(0.002, d - bevel * 2);
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: innerD,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: bevelSegs,
    curveSegments: 6,
  });
  geo.translate(0, 0, -innerD * 0.5);
  return geo;
}

/**
 * Curved wraparound bumper spanning X width with smooth corner sweep back along +/-Z.
 */
function createCurvedBumper(
  halfW: number,
  height: number,
  thickness: number,
  zFace: number,
  wrapLen: number,
  dir: 1 | -1,
  centerY: number
): THREE.BufferGeometry {
  const pts: THREE.Vector3[] = [];
  const segs = 14;
  for (let i = 0; i <= segs; i++) {
    const t = -1 + (2 * i) / segs; // -1..+1
    const absT = Math.abs(t);
    const x = t * halfW;
    // Slight front/rear center bow + curved corner wrap toward wheel arch
    const bow = (1 - t * t) * 0.045 * dir;
    const cornerCurve = absT > 0.72 ? Math.pow((absT - 0.72) / 0.28, 2.0) * wrapLen * -dir : 0;
    const z = zFace + bow + cornerCurve;
    pts.push(new THREE.Vector3(x, centerY, z));
  }
  const curve = new THREE.CatmullRomCurve3(pts);

  const sec = new THREE.Shape();
  const hh = height * 0.5;
  const hd = thickness * 0.5;
  const r = Math.min(hh, hd) * 0.42;
  sec.moveTo(-hd + r, -hh);
  sec.lineTo(hd - r, -hh);
  sec.quadraticCurveTo(hd, -hh, hd, -hh + r);
  sec.lineTo(hd, hh - r);
  sec.quadraticCurveTo(hd, hh, hd - r, hh);
  sec.lineTo(-hd + r, hh);
  sec.quadraticCurveTo(-hd, hh, -hd, hh - r);
  sec.lineTo(-hd, -hh + r);
  sec.quadraticCurveTo(-hd, -hh, -hd + r, -hh);

  return new THREE.ExtrudeGeometry(sec, {
    steps: 24,
    bevelEnabled: false,
    extrudePath: curve,
  });
}

/**
 * Computes longitudinal width factor (gentle nose/tail plan-view taper).
 */
function planHalfWidth(spec: ParkedCarSpec, z: number): number {
  const hw = spec.halfW;
  if (z > spec.cowlZ) {
    const t = THREE.MathUtils.clamp((z - spec.cowlZ) / (spec.frontZ - spec.cowlZ), 0, 1);
    return hw - spec.noseTaperX * t * t;
  }
  if (z < spec.rearGlassBotZ) {
    const t = THREE.MathUtils.clamp((spec.rearGlassBotZ - z) / (spec.rearGlassBotZ - spec.rearZ), 0, 1);
    return hw - spec.tailTaperX * t * t;
  }
  return hw;
}

/**
 * Computes side beltline height along Z for a realistic gentle wedge (405) or level classic line (Paykan).
 */
function beltHeightAtZ(spec: ParkedCarSpec, z: number): number {
  if (z >= spec.cowlZ) {
    const t = THREE.MathUtils.clamp((z - spec.cowlZ) / (spec.frontZ - spec.cowlZ), 0, 1);
    return THREE.MathUtils.lerp(spec.hoodRearY, spec.hoodFrontY, Math.pow(t, 1.15));
  }
  if (z <= spec.rearGlassBotZ) {
    const t = THREE.MathUtils.clamp((spec.rearGlassBotZ - z) / (spec.rearGlassBotZ - spec.rearZ), 0, 1);
    return THREE.MathUtils.lerp(spec.trunkFrontY, spec.trunkRearY, Math.pow(t, 1.25));
  }
  const t = THREE.MathUtils.clamp((z - spec.rearGlassBotZ) / (spec.cowlZ - spec.rearGlassBotZ), 0, 1);
  return THREE.MathUtils.lerp(spec.trunkFrontY, spec.hoodRearY, t);
}

/**
 * Smoothly arched lower body side panel with real circular wheel-well cutouts,
 * beveled sheet-metal shoulder, rocker sill tuck, and subtle curved tumblehome.
 */
function buildSculptedBodyShell(spec: ParkedCarSpec): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const archR = spec.archRadius;
  const wheelY = spec.wheelRadius + 0.015;
  const rRearZ = spec.wheelRearZ;
  const rFrontZ = spec.wheelFrontZ;

  // Build side profile in 2D shape coordinates where Shape X = world Z, Shape Y = world Y
  // (after rotateY(-Math.PI / 2): shapeX -> -worldZ, so we negate Z when drawing the shape!).
  const toSx = (worldZ: number) => -worldZ;

  const s = new THREE.Shape();
  // Start at rear lower overhang (worldZ = rearZ)
  s.moveTo(toSx(spec.rearZ), spec.sillY + 0.08);
  // Rear lower edge to rear wheel arch trailing edge
  const rearArchStartZ = rRearZ - archR;
  const rearArchEndZ = rRearZ + archR;
  const frontArchStartZ = rFrontZ - archR;
  const frontArchEndZ = rFrontZ + archR;

  s.lineTo(toSx(rearArchStartZ), spec.sillY + 0.02);
  // Rear circular wheel-arch cutout (going upward then forward across arch top)
  const archSegs = 16;
  for (let i = 0; i <= archSegs; i++) {
    const ang = Math.PI - (i / archSegs) * Math.PI; // pi -> 0 along world +Z
    const wz = rRearZ + Math.cos(ang) * archR;
    const wy = Math.max(spec.sillY, wheelY + Math.sin(ang) * archR * 0.96);
    s.lineTo(toSx(wz), wy);
  }
  // Mid rocker sill between wheels
  s.lineTo(toSx(frontArchStartZ), spec.sillY);
  // Front circular wheel-arch cutout
  for (let i = 0; i <= archSegs; i++) {
    const ang = Math.PI - (i / archSegs) * Math.PI;
    const wz = rFrontZ + Math.cos(ang) * archR;
    const wy = Math.max(spec.sillY, wheelY + Math.sin(ang) * archR * 0.96);
    s.lineTo(toSx(wz), wy);
  }
  // Front lower valance
  s.lineTo(toSx(spec.frontZ - 0.06), spec.sillY + 0.04);
  s.lineTo(toSx(spec.frontZ), spec.sillY + 0.14);
  // Nose vertical fascia up to hood leading edge
  s.lineTo(toSx(spec.frontZ - 0.02), spec.hoodFrontY - 0.06);
  s.quadraticCurveTo(
    toSx(spec.frontZ - 0.06),
    spec.hoodFrontY,
    toSx(spec.frontZ - 0.18),
    spec.hoodFrontY + 0.01
  );
  // Swept hood line back to cowl
  const hoodSegs = 8;
  for (let i = 1; i <= hoodSegs; i++) {
    const wz = THREE.MathUtils.lerp(spec.frontZ - 0.18, spec.cowlZ, i / hoodSegs);
    const wy = beltHeightAtZ(spec, wz);
    s.lineTo(toSx(wz), wy);
  }
  // Smooth waist/beltline back to trunk rear lip
  const beltSegs = 10;
  for (let i = 1; i <= beltSegs; i++) {
    const wz = THREE.MathUtils.lerp(spec.cowlZ, spec.rearGlassBotZ, i / beltSegs);
    s.lineTo(toSx(wz), beltHeightAtZ(spec, wz));
  }
  // Trunk lid back to tail lip
  for (let i = 1; i <= 6; i++) {
    const wz = THREE.MathUtils.lerp(spec.rearGlassBotZ, spec.rearZ + 0.05, i / 6);
    s.lineTo(toSx(wz), beltHeightAtZ(spec, wz));
  }
  s.quadraticCurveTo(
    toSx(spec.rearZ),
    spec.trunkRearY - 0.01,
    toSx(spec.rearZ),
    spec.trunkRearY - 0.08
  );
  s.closePath();

  const bevel = 0.048;
  const innerDepth = spec.halfW * 2 - bevel * 2;
  const hull = new THREE.ExtrudeGeometry(s, {
    depth: innerDepth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 4,
    curveSegments: 10,
  });
  // Rotate so shapeX (-worldZ) becomes worldZ properly:
  // rotateY(Math.PI/2) maps (x, y, z) -> (z, y, -x), so (-worldZ, y, depth) -> (depth, y, worldZ)
  hull.rotateY(Math.PI / 2);
  hull.translate(-innerDepth * 0.5, 0, 0);

  // Deform vertices for genuine automotive side curvature (crown, rocker tuck, nose/tail taper)
  const posAttr = hull.getAttribute('position');
  const maxHW = spec.halfW;
  for (let i = 0; i < posAttr.count; i++) {
    let x = posAttr.getX(i);
    let y = posAttr.getY(i);
    const z = posAttr.getZ(i);

    const sideSign = x >= 0 ? 1 : -1;
    const absXNorm = Math.min(1, Math.abs(x) / maxHW);
    const beltY = beltHeightAtZ(spec, z);
    const yNorm = THREE.MathUtils.clamp((y - spec.sillY) / Math.max(0.25, beltY - spec.sillY), 0, 1);

    // Subtle convex side bulge around mid-door + rocker sill tuck + upper beltline tumblehome
    const barrelBulge = Math.sin(yNorm * Math.PI) * 0.028;
    const sillTuck = yNorm < 0.25 ? -Math.pow((0.25 - yNorm) / 0.25, 1.6) * 0.048 : 0;
    const upperTuck = yNorm > 0.72 ? -Math.pow((yNorm - 0.72) / 0.28, 1.5) * spec.tumblehomeInset : 0;

    // Gentle hood & trunk plan-view taper toward corners
    const targetHalfW = planHalfWidth(spec, z) + barrelBulge + sillTuck + upperTuck;
    x = sideSign * absXNorm * Math.max(0.15, targetHalfW);

    // Gentle transverse crown across top surface (hood & trunk curve smoothly down toward fenders)
    if (y > beltY - 0.035 && absXNorm < 0.96) {
      const crown = (1 - absXNorm * absXNorm) * (spec.id === 'paykan' ? 0.042 : 0.034);
      y += crown;
    }

    posAttr.setXYZ(i, x, y, z);
  }
  posAttr.needsUpdate = true;
  hull.computeVertexNormals();
  parts.push(hull);

  // Subtle stamped fender flare lips over all 4 wheel arches (catch warm golden sunset rim!)
  for (const side of [-1, 1] as const) {
    for (const wz of [rFrontZ, rRearZ]) {
      const flare = new THREE.TorusGeometry(archR + 0.026, 0.024, 8, 22, Math.PI);
      flare.rotateY(Math.PI / 2);
      const flareX = side * (planHalfWidth(spec, wz) + 0.008);
      flare.translate(flareX, wheelY, wz);
      flare.scale(0.62, 0.95, 1.0);
      // Adjust X back after scale
      const fp = flare.getAttribute('position');
      for (let i = 0; i < fp.count; i++) {
        fp.setX(i, fp.getX(i) + flareX * (1 - 0.62));
      }
      fp.needsUpdate = true;
      flare.computeVertexNormals();
      parts.push(flare);
    }
  }

  // Sculpted crowned roof loft (14×14 smooth curved panel)
  const rRows: THREE.Vector3[][] = [];
  const rZSteps = 12;
  const rXSteps = 14;
  const roofHalfW = spec.halfW * spec.roofWidthRatio;
  for (let rz = 0; rz <= rZSteps; rz++) {
    const tz = rz / rZSteps;
    const wz = THREE.MathUtils.lerp(spec.rearGlassTopZ, spec.windshieldTopZ, tz);
    // Gentle fore-aft roof arch
    const zArch = Math.sin(tz * Math.PI) * (spec.roofCrownY - spec.roofY);
    const zEdgeTaper = 1 - Math.pow(Math.abs(tz * 2 - 1), 3.0) * 0.04;
    const row: THREE.Vector3[] = [];
    for (let cx = 0; cx <= rXSteps; cx++) {
      const tx = -1 + (2 * cx) / rXSteps;
      const wx = tx * roofHalfW * zEdgeTaper;
      const xArch = (1 - tx * tx) * 0.036;
      const wy = spec.roofY + zArch * 0.68 + xArch;
      row.push(new THREE.Vector3(wx, wy, wz));
    }
    rRows.push(row);
  }
  const roofTop = createLoftedGrid(rRows, true);
  parts.push(roofTop);
  // Roof underside / thickness lip so roof never reads paper-thin from low angles
  const roofThickness = createRoundedBox(
    roofHalfW * 1.98,
    0.055,
    spec.windshieldTopZ - spec.rearGlassTopZ + 0.08,
    0.04,
    0.018,
    2
  );
  roofThickness.translate(0, spec.roofY - 0.015, (spec.windshieldTopZ + spec.rearGlassTopZ) * 0.5);
  parts.push(roofThickness);

  // Subtle sculpted twin hood power lines on Peugeot 405, classic central spine on Paykan
  if (spec.id === 'peugeot_405') {
    for (const sx of [-0.38, 0.38]) {
      const rib = createRoundedBox(0.11, 0.024, 1.05, 0.015, 0.008, 2);
      rib.rotateX(Math.atan2(spec.hoodRearY - spec.hoodFrontY, spec.frontZ - spec.cowlZ));
      rib.translate(sx, (spec.hoodFrontY + spec.hoodRearY) * 0.5 + 0.022, (spec.frontZ + spec.cowlZ) * 0.5 - 0.08);
      parts.push(rib);
    }
  } else {
    const spine = createRoundedBox(0.08, 0.022, 1.15, 0.012, 0.008, 2);
    spine.rotateX(Math.atan2(spec.hoodRearY - spec.hoodFrontY, spec.frontZ - spec.cowlZ));
    spine.translate(0, (spec.hoodFrontY + spec.hoodRearY) * 0.5 + 0.036, (spec.frontZ + spec.cowlZ) * 0.5 - 0.05);
    parts.push(spine);
  }

  // Sculpted flush A, B, and C pillars capped horizontally at beltline and roof crown
  // so no tilted corners ever protrude above the roofline.
  const addPillar = (
    sideSign: 1 | -1,
    botZFront: number,
    botZRear: number,
    topZFront: number,
    topZRear: number,
    yBot: number,
    yTop: number,
    thickX = 0.055
  ) => {
    const baseSideX = sideSign * (spec.halfW - spec.tumblehomeInset - 0.032);
    const topSideX = sideSign * (roofHalfW - 0.032);
    const s = new THREE.Shape();
    s.moveTo(-botZRear, yBot);
    s.lineTo(-botZFront, yBot);
    s.lineTo(-topZFront, yTop);
    s.lineTo(-topZRear, yTop);
    s.closePath();

    const bevel = 0.012;
    const innerDepth = Math.max(0.01, thickX - bevel * 2);
    const geo = new THREE.ExtrudeGeometry(s, {
      depth: innerDepth,
      bevelEnabled: true,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelSegments: 2,
      curveSegments: 4,
    });
    // Map shapeX (-Z) -> worldZ, depth -> X centered at 0
    geo.rotateY(Math.PI / 2);
    geo.translate(-innerDepth * 0.5, 0, 0);

    // Shear smoothly along X from beltline to roofline to follow exact glass tumblehome
    const pos = geo.getAttribute('position');
    const spanY = Math.max(0.05, yTop - yBot);
    for (let i = 0; i < pos.count; i++) {
      const py = pos.getY(i);
      const t = THREE.MathUtils.clamp((py - yBot) / spanY, 0, 1);
      const cx = THREE.MathUtils.lerp(baseSideX, topSideX, t);
      const bulge = Math.sin(t * Math.PI) * 0.014 * sideSign;
      // Keep top cap clamped slightly beneath the curved roof crown
      const clampedY = Math.min(py, yTop + 0.004);
      pos.setXYZ(i, pos.getX(i) + cx + bulge, clampedY, pos.getZ(i));
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
    parts.push(geo);
  };

  for (const sgn of [-1, 1] as const) {
    const rTop = spec.roofY - 0.006;
    // A-pillar (sleek raked windshield frame)
    addPillar(sgn, spec.cowlZ + 0.06, spec.cowlZ - 0.025, spec.windshieldTopZ + 0.05, spec.windshieldTopZ - 0.03, spec.hoodRearY - 0.02, rTop, 0.06);
    // B-pillar (clean center door frame)
    addPillar(sgn, -0.18, -0.26, -0.20, -0.28, beltHeightAtZ(spec, -0.22) - 0.02, rTop, 0.052);
    // C-pillar (wide sculpted rear quarter sail panel — signature 405 & Paykan silhouette!)
    const cBotWidth = spec.id === 'peugeot_405' ? 0.25 : 0.19;
    const cTopWidth = spec.id === 'peugeot_405' ? 0.20 : 0.15;
    addPillar(
      sgn,
      spec.rearGlassBotZ + cBotWidth * 0.45,
      spec.rearGlassBotZ - cBotWidth * 0.55,
      spec.rearGlassTopZ + cTopWidth * 0.45,
      spec.rearGlassTopZ - cTopWidth * 0.55,
      spec.trunkFrontY - 0.02,
      rTop,
      0.062
    );

    // Sculpted wing mirror housings
    const mirX = sgn * (spec.halfW + 0.05);
    const mirCap = createRoundedBox(0.145, 0.09, 0.11, 0.025, 0.014, 2);
    mirCap.rotateY(sgn * -0.14);
    mirCap.translate(mirX, spec.hoodRearY + 0.09, spec.cowlZ - 0.16);
    parts.push(mirCap);

    // 4 sculpted body door handles (Peugeot 405 painted flush handles)
    if (spec.id === 'peugeot_405') {
      for (const hz of [0.16, -0.76]) {
        const handle = createRoundedBox(0.032, 0.034, 0.135, 0.008, 0.006, 1);
        handle.translate(sgn * (spec.halfW + 0.012), beltHeightAtZ(spec, hz) - 0.09, hz);
        parts.push(handle);
      }
    }
  }

  // Painted upper bumper fascias on Peugeot 405
  if (!spec.classicChromeBumpers) {
    const fBmp = createCurvedBumper(spec.halfW - 0.015, 0.22, 0.14, spec.frontZ - 0.035, 0.36, 1, 0.36);
    const rBmp = createCurvedBumper(spec.halfW - 0.01, 0.24, 0.14, spec.rearZ + 0.035, 0.38, -1, 0.39);
    parts.push(fBmp, rBmp);
  }

  return mergeList(parts);
}

/**
 * Curved recessed windshield, rear fastback glass, and side greenhouse glazing.
 */
function buildRecessedGlass(spec: ParkedCarSpec): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const roofHalfW = spec.halfW * spec.roofWidthRatio;
  const botHalfW = spec.halfW - spec.tumblehomeInset - 0.04;

  // Front curved windshield loft
  const wsRows: THREE.Vector3[][] = [];
  for (let r = 0; r <= 6; r++) {
    const t = r / 6;
    const wy = THREE.MathUtils.lerp(spec.hoodRearY - 0.01, spec.roofY - 0.015, t);
    const baseZ = THREE.MathUtils.lerp(spec.cowlZ + 0.02, spec.windshieldTopZ + 0.02, t);
    const halfX = THREE.MathUtils.lerp(botHalfW, roofHalfW - 0.02, t);
    const row: THREE.Vector3[] = [];
    for (let c = 0; c <= 10; c++) {
      const tx = -1 + (2 * c) / 10;
      const bowZ = (1 - tx * tx) * 0.055;
      row.push(new THREE.Vector3(tx * halfX, wy, baseZ + bowZ));
    }
    wsRows.push(row);
  }
  parts.push(createLoftedGrid(wsRows, true));

  // Rear curved window loft
  const rwRows: THREE.Vector3[][] = [];
  for (let r = 0; r <= 6; r++) {
    const t = r / 6;
    const wy = THREE.MathUtils.lerp(spec.trunkFrontY - 0.01, spec.roofY - 0.015, t);
    const baseZ = THREE.MathUtils.lerp(spec.rearGlassBotZ - 0.02, spec.rearGlassTopZ - 0.02, t);
    const halfX = THREE.MathUtils.lerp(botHalfW, roofHalfW - 0.02, t);
    const row: THREE.Vector3[] = [];
    for (let c = 0; c <= 10; c++) {
      const tx = -1 + (2 * c) / 10;
      const bowZ = (1 - tx * tx) * -0.05;
      row.push(new THREE.Vector3(tx * halfX, wy, baseZ + bowZ));
    }
    rwRows.push(row);
  }
  parts.push(createLoftedGrid(rwRows, false));

  // Curved side greenhouse glass panels (left & right)
  for (const sgn of [-1, 1] as const) {
    const sideRows: THREE.Vector3[][] = [];
    for (let r = 0; r <= 4; r++) {
      const t = r / 4;
      const zFront = THREE.MathUtils.lerp(spec.cowlZ - 0.02, spec.windshieldTopZ - 0.02, t);
      const zRear = THREE.MathUtils.lerp(spec.rearGlassBotZ + 0.02, spec.rearGlassTopZ + 0.02, t);
      const halfX = THREE.MathUtils.lerp(botHalfW, roofHalfW - 0.025, t);
      const row: THREE.Vector3[] = [];
      for (let c = 0; c <= 10; c++) {
        const tz = c / 10;
        const wz = THREE.MathUtils.lerp(zRear, zFront, tz);
        const yBot = beltHeightAtZ(spec, wz) - 0.01;
        const wy = THREE.MathUtils.lerp(yBot, spec.roofY - 0.02, t);
        const sideCurve = Math.sin(t * Math.PI) * 0.014;
        row.push(new THREE.Vector3(sgn * (halfX + sideCurve), wy, wz));
      }
      sideRows.push(row);
    }
    parts.push(createLoftedGrid(sideRows, sgn > 0));
  }

  // Opaque dark interior cabin silhouette floor so bright sky never leaks through windows
  const cabinBox = new THREE.BoxGeometry(botHalfW * 1.88, 0.36, spec.cowlZ - spec.rearGlassBotZ - 0.25);
  cabinBox.translate(0, spec.beltY - 0.08, (spec.cowlZ + spec.rearGlassBotZ) * 0.5);
  parts.push(cabinBox);

  return mergeList(parts);
}

/**
 * Dark matte trim: underbody pan, wheel-well liners, radiator grille mesh,
 * rub strips, lower bumper valances, wiper blades, mirror stalks, and overriders.
 */
function buildDarkTrim(spec: ParkedCarSpec): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const halfW = spec.halfW;

  // Underbody chassis pan (eliminates floating bottom view)
  const pan = new THREE.BoxGeometry(halfW * 1.72, 0.08, spec.frontZ - spec.rearZ - 0.48);
  pan.translate(0, spec.sillY + 0.02, (spec.frontZ + spec.rearZ) * 0.5);
  parts.push(pan);

  // Dark inner wheel-well liners behind all 4 arches (upper semicircle arching over top of each tire)
  for (const sgn of [-1, 1] as const) {
    for (const wz of [spec.wheelFrontZ, spec.wheelRearZ]) {
      const liner = new THREE.CylinderGeometry(spec.archRadius - 0.012, spec.archRadius - 0.012, 0.34, 16, 1, true, 0, Math.PI);
      liner.rotateZ(Math.PI / 2);
      liner.translate(sgn * (spec.wheelTrackHalfX - 0.04), spec.wheelRadius + 0.015, wz);
      parts.push(liner);
      const backPlate = new THREE.CircleGeometry(spec.archRadius - 0.012, 14, 0, Math.PI);
      backPlate.rotateY(sgn > 0 ? Math.PI / 2 : -Math.PI / 2);
      backPlate.translate(sgn * (spec.wheelTrackHalfX - 0.21), spec.wheelRadius + 0.015, wz);
      parts.push(backPlate);
    }

    // Mirror stalks
    const stalk = createRoundedBox(0.11, 0.032, 0.045, 0.008, 0.005, 1);
    stalk.translate(sgn * (halfW - 0.01), spec.hoodRearY + 0.06, spec.cowlZ - 0.16);
    parts.push(stalk);

    // Side body protective rub strip (iconic black strip along Peugeot 405 doors)
    if (!spec.classicChromeBumpers) {
      const stripLen = spec.frontZ - spec.rearZ - 0.92;
      const strip = createRoundedBox(0.032, 0.048, stripLen, 0.01, 0.006, 1);
      strip.translate(sgn * (halfW + 0.012), 0.51, 0);
      parts.push(strip);
    }
  }

  // Front radiator grille recess & horizontal slats
  const gW = spec.classicChromeBumpers ? 1.02 : 0.86;
  const gH = spec.classicChromeBumpers ? 0.19 : 0.145;
  const gY = spec.classicChromeBumpers ? spec.headlampY - 0.01 : spec.headlampY - 0.015;
  const grilleBacking = new THREE.BoxGeometry(gW, gH, 0.06);
  grilleBacking.translate(0, gY, spec.frontZ - 0.005);
  parts.push(grilleBacking);

  // Lower bumper air intake slot
  const intake = new THREE.BoxGeometry(0.96, 0.09, 0.06);
  intake.translate(0, 0.30, spec.frontZ + (spec.classicChromeBumpers ? 0.04 : 0.01));
  parts.push(intake);

  // Matte black bumper rub strips (405) or rubber overriders (Paykan)
  if (!spec.classicChromeBumpers) {
    const fRub = createCurvedBumper(halfW + 0.004, 0.055, 0.05, spec.frontZ + 0.02, 0.34, 1, 0.42);
    const rRub = createCurvedBumper(halfW + 0.004, 0.055, 0.05, spec.rearZ - 0.02, 0.36, -1, 0.45);
    parts.push(fRub, rRub);
  } else {
    // Classic Paykan vertical rubber bumper overriders (2 front, 2 rear)
    for (const ox of [-0.46, 0.46]) {
      const fOv = createRoundedBox(0.065, 0.16, 0.08, 0.016, 0.008, 2);
      fOv.translate(ox, 0.37, spec.frontZ + 0.115);
      const rOv = createRoundedBox(0.065, 0.16, 0.08, 0.016, 0.008, 2);
      rOv.translate(ox, 0.38, spec.rearZ - 0.115);
      parts.push(fOv, rOv);
    }
  }

  // Windshield wiper blades
  for (const wx of [-0.26, 0.24]) {
    const wiper = new THREE.BoxGeometry(0.46, 0.022, 0.028);
    wiper.rotateZ(0.08);
    wiper.translate(wx, spec.hoodRearY + 0.032, spec.cowlZ + 0.045);
    parts.push(wiper);
  }

  // Rear license plate dark recess trim
  const rPlateBack = new THREE.BoxGeometry(0.56, 0.145, 0.03);
  rPlateBack.translate(0, spec.classicChromeBumpers ? 0.56 : 0.68, spec.rearZ - 0.008);
  parts.push(rPlateBack);

  return mergeList(parts);
}

/**
 * Gleaming chrome accents: Paykan wraparound chrome bumpers, grille bezel, window surrounds,
 * side spears & door handles; Peugeot 405 grille emblem bar, badges & exhaust tip.
 */
function buildChromeTrim(spec: ParkedCarSpec): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const halfW = spec.halfW;

  if (spec.classicChromeBumpers) {
    // Signature classic Paykan gleaming wraparound chrome bumpers
    const fChr = createCurvedBumper(halfW + 0.015, 0.115, 0.135, spec.frontZ + 0.055, 0.34, 1, 0.36);
    const rChr = createCurvedBumper(halfW + 0.015, 0.12, 0.135, spec.rearZ - 0.055, 0.36, -1, 0.37);
    parts.push(fChr, rChr);

    // Thick chrome grille frame & horizontal slats
    const gTop = createRoundedBox(1.08, 0.028, 0.05, 0.008, 0.005, 1);
    gTop.translate(0, spec.headlampY + 0.092, spec.frontZ + 0.022);
    const gBot = createRoundedBox(1.08, 0.028, 0.05, 0.008, 0.005, 1);
    gBot.translate(0, spec.headlampY - 0.112, spec.frontZ + 0.022);
    const gBar = createRoundedBox(1.02, 0.020, 0.04, 0.006, 0.004, 1);
    gBar.translate(0, spec.headlampY - 0.01, spec.frontZ + 0.026);
    parts.push(gTop, gBot, gBar);

    for (const sgn of [-1, 1] as const) {
      // Chrome grille vertical side bezels
      const gSide = createRoundedBox(0.032, 0.225, 0.05, 0.008, 0.005, 1);
      gSide.translate(sgn * 0.525, spec.headlampY - 0.01, spec.frontZ + 0.022);
      parts.push(gSide);

      // Full-length classic chrome side body spear
      const spear = createRoundedBox(0.022, 0.026, spec.frontZ - spec.rearZ - 0.22, 0.006, 0.004, 1);
      spear.translate(sgn * (halfW + 0.014), 0.72, 0.0);
      parts.push(spear);

      // Classic chrome pull door handles
      for (const hz of [0.16, -0.74]) {
        const ch = createRoundedBox(0.032, 0.026, 0.12, 0.008, 0.005, 1);
        ch.translate(sgn * (halfW + 0.018), beltHeightAtZ(spec, hz) - 0.11, hz);
        parts.push(ch);
      }

      // Chrome roof drip rails along cabin edge
      const rail = createRoundedBox(0.026, 0.022, spec.windshieldTopZ - spec.rearGlassTopZ + 0.04, 0.006, 0.004, 1);
      rail.translate(sgn * (halfW * spec.roofWidthRatio + 0.008), spec.roofY + 0.005, (spec.windshieldTopZ + spec.rearGlassTopZ) * 0.5);
      parts.push(rail);
    }

    // Classic rectangular chrome headlamp bezels
    for (const sx of [-0.56, 0.56]) {
      const bezel = createRoundedBox(0.32, 0.185, 0.038, 0.018, 0.008, 1);
      bezel.translate(sx, spec.headlampY, spec.frontZ + 0.016);
      parts.push(bezel);
    }
  } else {
    // Peugeot 405 chrome grille louver bar & Lion badge center
    const bar = createRoundedBox(0.84, 0.026, 0.04, 0.006, 0.005, 1);
    bar.translate(0, spec.headlampY - 0.015, spec.frontZ + 0.032);
    const badge = createRoundedBox(0.085, 0.085, 0.035, 0.016, 0.006, 1);
    badge.translate(0, spec.headlampY - 0.015, spec.frontZ + 0.042);
    parts.push(bar, badge);

    // Subtle chrome window belt trim strips
    for (const sgn of [-1, 1] as const) {
      const trim = createRoundedBox(0.02, 0.018, spec.cowlZ - spec.rearGlassBotZ, 0.004, 0.003, 1);
      trim.translate(sgn * (halfW - spec.tumblehomeInset - 0.01), beltHeightAtZ(spec, -0.25) + 0.008, (spec.cowlZ + spec.rearGlassBotZ) * 0.5);
      parts.push(trim);
    }
    // Rear trunk Peugeot emblem dot
    const rBadge = createRoundedBox(0.07, 0.06, 0.022, 0.012, 0.004, 1);
    rBadge.translate(0, spec.trunkRearY - 0.12, spec.rearZ - 0.015);
    parts.push(rBadge);
  }

  // Rear exhaust tailpipe (angled stainless cylinder)
  const pipe = new THREE.CylinderGeometry(0.032, 0.032, 0.22, 14);
  pipe.rotateX(Math.PI / 2);
  pipe.translate(-0.46, 0.25, spec.rearZ - 0.02);
  parts.push(pipe);

  return mergeList(parts);
}

/**
 * High-detail 28-segment lathed rounded-sidewall rubber tires (seated flush at y = 0.0)
 * paired with concave multi-spoke alloy rims (405) or classic dished hubcap steel wheels (Paykan).
 */
function buildWheels(spec: ParkedCarSpec): {
  tireGeo: THREE.BufferGeometry;
  rimGeo: THREE.BufferGeometry;
} {
  const r = spec.wheelRadius;
  const hw = spec.tireWidth * 0.5;
  const rRim = r * 0.62;

  // Rounded-sidewall radial tire cross-section for LatheGeometry
  const prof: THREE.Vector2[] = [
    new THREE.Vector2(rRim - 0.006, -hw * 0.88),
    new THREE.Vector2(r * 0.86, -hw),
    new THREE.Vector2(r * 0.96, -hw * 0.94),
    new THREE.Vector2(r, -hw * 0.72),
    new THREE.Vector2(r, hw * 0.72),
    new THREE.Vector2(r * 0.96, hw * 0.94),
    new THREE.Vector2(r * 0.86, hw),
    new THREE.Vector2(rRim - 0.006, hw * 0.88),
  ];
  const baseTire = new THREE.LatheGeometry(prof, 28);
  baseTire.rotateZ(Math.PI / 2);

  const tires: THREE.BufferGeometry[] = [];
  const rims: THREE.BufferGeometry[] = [];

  for (const sgn of [-1, 1] as const) {
    for (const wz of [spec.wheelFrontZ, spec.wheelRearZ]) {
      const wx = sgn * spec.wheelTrackHalfX;
      const t = baseTire.clone();
      t.translate(wx, r, wz);
      tires.push(t);

      // Outer rim lip ring
      const lip = new THREE.TorusGeometry(rRim, 0.022, 10, 26);
      lip.rotateY(Math.PI / 2);
      lip.translate(wx + sgn * (hw * 0.78), r, wz);
      rims.push(lip);

      // Inner recessed barrel disc (prevents see-through wheels)
      const barrel = new THREE.CylinderGeometry(rRim - 0.01, rRim - 0.01, hw * 1.45, 22);
      barrel.rotateZ(Math.PI / 2);
      barrel.translate(wx - sgn * 0.01, r, wz);
      rims.push(barrel);

      if (spec.spokeCount > 0) {
        // Peugeot 405 concave 5-spoke alloy rim
        for (let k = 0; k < spec.spokeCount; k++) {
          const ang = (k / spec.spokeCount) * Math.PI * 2;
          const spoke = createRoundedBox(0.026, rRim * 0.88, 0.044, 0.008, 0.004, 1);
          spoke.translate(0, rRim * 0.44, 0);
          spoke.rotateX(ang);
          spoke.translate(wx + sgn * (hw * 0.72), r, wz);
          rims.push(spoke);
        }
        const hub = new THREE.CylinderGeometry(0.056, 0.062, 0.055, 16);
        hub.rotateZ(Math.PI / 2);
        hub.translate(wx + sgn * (hw * 0.82), r, wz);
        rims.push(hub);
      } else {
        // Classic Paykan gleaming domed center chrome hubcap
        const cap = new THREE.SphereGeometry(rRim * 0.62, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.45);
        cap.rotateZ(sgn > 0 ? -Math.PI / 2 : Math.PI / 2);
        cap.scale(0.55, 1, 1);
        cap.translate(wx + sgn * (hw * 0.68), r, wz);
        // Scale around wheel hub cleanly
        const cp = cap.getAttribute('position');
        for (let i = 0; i < cp.count; i++) {
          cp.setX(i, wx + sgn * (hw * 0.68) + (cp.getX(i) - (wx + sgn * (hw * 0.68))) * 1.0);
        }
        cp.needsUpdate = true;
        cap.computeVertexNormals();
        rims.push(cap);
      }
    }
  }
  baseTire.dispose();

  return {
    tireGeo: mergeList(tires),
    rimGeo: mergeList(rims),
  };
}

/**
 * Multi-piece front headlights, amber corner turn indicators, rear taillights, and license plates.
 */
function buildOpticsAndPlates(spec: ParkedCarSpec): {
  headGeo: THREE.BufferGeometry;
  amberGeo: THREE.BufferGeometry;
  tailGeo: THREE.BufferGeometry;
  plateGeo: THREE.BufferGeometry;
} {
  const heads: THREE.BufferGeometry[] = [];
  const ambers: THREE.BufferGeometry[] = [];
  const tails: THREE.BufferGeometry[] = [];
  const plates: THREE.BufferGeometry[] = [];

  for (const sgn of [-1, 1] as const) {
    if (spec.classicChromeBumpers) {
      // Classic Paykan rectangular headlamp lenses inside chrome bezels
      const hl = createRoundedBox(0.26, 0.14, 0.055, 0.015, 0.008, 2);
      hl.translate(sgn * 0.56, spec.headlampY, spec.frontZ + 0.024);
      heads.push(hl);

      // Amber lower-bumper turn signal pod
      const amb = createRoundedBox(0.14, 0.062, 0.05, 0.01, 0.006, 1);
      amb.translate(sgn * 0.54, 0.48, spec.frontZ + 0.026);
      ambers.push(amb);

      // Classic Paykan vertical stacked taillights
      const tl = createRoundedBox(0.13, 0.25, 0.055, 0.016, 0.008, 2);
      tl.translate(sgn * 0.66, spec.taillampY, spec.rearZ - 0.016);
      tails.push(tl);
    } else {
      // Peugeot 405 wide sleek tapered headlamps + wraparound corner amber indicators
      const hl = createRoundedBox(0.32, 0.125, 0.06, 0.018, 0.008, 2);
      hl.rotateY(sgn * 0.08);
      hl.translate(sgn * 0.55, spec.headlampY, spec.frontZ + 0.015);
      heads.push(hl);

      const amb = createRoundedBox(0.11, 0.118, 0.095, 0.016, 0.008, 2);
      amb.rotateY(sgn * 0.22);
      amb.translate(sgn * (spec.halfW - 0.095), spec.headlampY, spec.frontZ - 0.035);
      ambers.push(amb);

      // Wide iconic Peugeot 405 wraparound rear taillight cluster
      const tl = createRoundedBox(0.42, 0.145, 0.065, 0.018, 0.008, 2);
      tl.rotateY(sgn * -0.06);
      tl.translate(sgn * 0.56, spec.taillampY, spec.rearZ - 0.015);
      tails.push(tl);
    }

    // Small front fender amber side repeater
    const rep = createRoundedBox(0.022, 0.028, 0.052, 0.006, 0.004, 1);
    rep.translate(sgn * (spec.halfW + 0.006), 0.68, spec.wheelFrontZ - 0.48);
    ambers.push(rep);
  }

  // Front & rear license plates (standard Iranian rectangular proportions: 52cm × 11cm)
  const fPlate = createRoundedBox(0.52, 0.11, 0.02, 0.006, 0.004, 1);
  fPlate.translate(0, 0.37, spec.frontZ + (spec.classicChromeBumpers ? 0.128 : 0.068));
  const rPlate = createRoundedBox(0.52, 0.11, 0.02, 0.006, 0.004, 1);
  rPlate.translate(0, spec.classicChromeBumpers ? 0.56 : 0.68, spec.rearZ - 0.022);
  plates.push(fPlate, rPlate);

  return {
    headGeo: mergeList(heads),
    amberGeo: mergeList(ambers),
    tailGeo: mergeList(tails),
    plateGeo: mergeList(plates),
  };
}

/**
 * Generates a high-poly multi-material curved sedan geometry bundle
 * (Peugeot 405 GLX or classic Paykan) ready for zero-GC InstancedMesh rendering.
 */
export function buildHighPolyParkedCarMesh(modelId: ParkedCarModelId): ParkedCarGeometryBundle {
  const spec = PARKED_CAR_SPECS[modelId];
  const bodyGeo = buildSculptedBodyShell(spec);
  const glassGeo = buildRecessedGlass(spec);
  const trimGeo = buildDarkTrim(spec);
  const chromeGeo = buildChromeTrim(spec);
  const { tireGeo, rimGeo } = buildWheels(spec);
  const { headGeo, amberGeo, tailGeo, plateGeo } = buildOpticsAndPlates(spec);

  const allGeos = [
    bodyGeo,
    glassGeo,
    trimGeo,
    chromeGeo,
    tireGeo,
    rimGeo,
    headGeo,
    amberGeo,
    tailGeo,
    plateGeo,
  ];

  // Compute exact world metric bounds for unit tests & accurate ground contact
  const box = new THREE.Box3();
  for (const g of allGeos) {
    g.computeBoundingBox();
    if (g.boundingBox) box.union(g.boundingBox);
  }
  const size = new THREE.Vector3();
  box.getSize(size);
  const triangleCount = allGeos.reduce((acc, g) => acc + countTriangles(g), 0);

  // Pre-merge static non-body layers into 3 vertex-colored batches (cuts 10 -> 5 draw calls per car model per chunk)
  const colorizeForMerge = (src: THREE.BufferGeometry, hex: number): THREE.BufferGeometry => {
    const g = src.index ? src.toNonIndexed() : src.clone();
    if (!g.attributes.normal) g.computeVertexNormals();
    if (g.attributes.uv) g.deleteAttribute('uv');
    if (g.attributes.tangent) g.deleteAttribute('tangent');
    const count = g.attributes.position.count;
    const c = new THREE.Color(hex);
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return g;
  };
  const mergeColoredParts = (parts: Array<[THREE.BufferGeometry, number]>): THREE.BufferGeometry | undefined => {
    const colored = parts.map(([g, hex]) => colorizeForMerge(g, hex));
    const merged = mergeGeometries(colored, false);
    colored.forEach((g) => g.dispose());
    return merged ?? undefined;
  };
  const metalMergedGeo = mergeColoredParts([
    [chromeGeo, 0xd8dee6],
    [rimGeo, 0xd0d7e0],
  ]);
  const matteMergedGeo = mergeColoredParts([
    [trimGeo, 0x1a1e24],
    [tireGeo, 0x181c22],
    [plateGeo, 0xf1f5f9],
  ]);
  const lampMergedGeo = mergeColoredParts([
    [headGeo, 0xfef4d6],
    [amberGeo, 0xf59e0b],
    [tailGeo, 0xdc2626],
  ]);
  if (metalMergedGeo) allGeos.push(metalMergedGeo);
  if (matteMergedGeo) allGeos.push(matteMergedGeo);
  if (lampMergedGeo) allGeos.push(lampMergedGeo);

  return {
    modelId,
    bodyGeo,
    glassGeo,
    trimGeo,
    chromeGeo,
    tireGeo,
    rimGeo,
    headGeo,
    amberGeo,
    tailGeo,
    plateGeo,
    metalMergedGeo,
    matteMergedGeo,
    lampMergedGeo,
    meta: {
      modelId,
      triangleCount,
      width: size.x,
      length: size.z,
      height: size.y,
      wheelbase: spec.wheelFrontZ - spec.wheelRearZ,
      wheelRadius: spec.wheelRadius,
      minY: box.min.y,
    },
    allGeos,
  };
}

export function buildParkedCarModelCatalog(): Record<ParkedCarModelId, ParkedCarGeometryBundle> {
  return {
    peugeot_405: buildHighPolyParkedCarMesh('peugeot_405'),
    paykan: buildHighPolyParkedCarMesh('paykan'),
  };
}

/**
 * Shared calibrated PBR material suite for high-poly parked Peugeot 405 & Paykan sedans.
 */
export function createParkedCarMaterialSet(isSoftwareGl: boolean): ParkedCarMaterialSet {
  const clearCoatNormalMap = createClearCoatNormalTexture(4, 128);
  const bodyMats = PARKED_CAR_COLOR_HEXES.map((hex, i) => {
    const mat = new THREE.MeshPhysicalMaterial({ color: hex });
    const isMetallic = i % 3 !== 0;
    applyCarClearCoat(
      mat,
      {
        finishStyle: isMetallic ? 'metallic' : 'gloss',
        clearcoat: 1.0,
        metalness: isMetallic ? 0.56 : 0.34,
        roughness: isMetallic ? 0.25 : 0.23,
      },
      isSoftwareGl,
      100,
      clearCoatNormalMap
    );
    return mat;
  });

  // Single white-base clearcoat material used with per-instance colors (saves ~14 draw calls per chunk!)
  const bodyInstancedMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff });
  applyCarClearCoat(
    bodyInstancedMat,
    {
      finishStyle: 'metallic',
      clearcoat: 1.0,
      metalness: 0.48,
      roughness: 0.24,
    },
    isSoftwareGl,
    100,
    clearCoatNormalMap
  );

  return {
    bodyMats,
    bodyInstancedMat,
    clearCoatNormalMap,
    glassMat: new THREE.MeshPhysicalMaterial({
      color: 0x0f1a26,
      roughness: 0.08,
      metalness: 0.22,
      clearcoat: isSoftwareGl ? 0.35 : 0.85,
      clearcoatRoughness: 0.06,
      envMapIntensity: 0.88,
    }),
    trimMat: new THREE.MeshStandardMaterial({
      color: 0x1a1e24,
      roughness: 0.82,
      metalness: 0.08,
    }),
    chromeMat: new THREE.MeshStandardMaterial({
      color: 0xd8dee6,
      roughness: 0.16,
      metalness: 0.92,
      envMapIntensity: 0.95,
    }),
    tireMat: new THREE.MeshStandardMaterial({
      color: 0x181c22,
      roughness: 0.92,
      metalness: 0.04,
    }),
    rimMat: new THREE.MeshStandardMaterial({
      color: 0xd0d7e0,
      roughness: 0.24,
      metalness: 0.86,
      envMapIntensity: 0.85,
    }),
    headMat: new THREE.MeshStandardMaterial({
      color: 0xf4f7fb,
      emissive: 0xfff0c8,
      emissiveIntensity: 0.28,
      roughness: 0.14,
      metalness: 0.22,
    }),
    amberMat: new THREE.MeshStandardMaterial({
      color: 0xe68419,
      emissive: 0xd97706,
      emissiveIntensity: 0.18,
      roughness: 0.22,
      metalness: 0.1,
    }),
    tailMat: new THREE.MeshStandardMaterial({
      color: 0x991b1b,
      emissive: 0xdc2626,
      emissiveIntensity: 0.34,
      roughness: 0.20,
      metalness: 0.12,
    }),
    plateMat: new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      roughness: 0.38,
      metalness: 0.12,
    }),
    metalVertMat: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.20,
      metalness: 0.89,
      envMapIntensity: 0.90,
    }),
    matteVertMat: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.86,
      metalness: 0.06,
    }),
    lampVertMat: new THREE.MeshBasicMaterial({
      color: 0xffffff,
      vertexColors: true,
      toneMapped: true,
    }),
  };
}

/**
 * Helper to mount instanced multi-material high-poly parked cars of a given model bundle into a chunk group.
 */
export function mountInstancedParkedCarGroup(
  parent: THREE.Group,
  bundle: ParkedCarGeometryBundle,
  mats: ParkedCarMaterialSet,
  spots: Array<{ x: number; y: number; z: number; yaw: number; colorIdx: number }>,
  castShadow: boolean
): void {
  if (spots.length === 0) return;
  const dummy = new THREE.Object3D();

  const useMergedLayers =
    Boolean(bundle.metalMergedGeo && bundle.matteMergedGeo && bundle.lampMergedGeo && mats.metalVertMat && mats.matteVertMat && mats.lampVertMat);
  const sharedLayers: Array<[THREE.BufferGeometry, THREE.Material, boolean]> = useMergedLayers
    ? [
        [bundle.glassGeo, mats.glassMat, false],
        [bundle.metalMergedGeo!, mats.metalVertMat!, false],
        [bundle.matteMergedGeo!, mats.matteVertMat!, castShadow],
        [bundle.lampMergedGeo!, mats.lampVertMat!, false],
      ]
    : [
        [bundle.glassGeo, mats.glassMat, false],
        [bundle.trimGeo, mats.trimMat, false],
        [bundle.chromeGeo, mats.chromeMat, false],
        [bundle.tireGeo, mats.tireMat, castShadow],
        [bundle.rimGeo, mats.rimMat, false],
        [bundle.headGeo, mats.headMat, false],
        [bundle.amberGeo, mats.amberMat, false],
        [bundle.tailGeo, mats.tailMat, false],
        [bundle.plateGeo, mats.plateMat, false],
      ];

  for (const [geo, mat, layerShadow] of sharedLayers) {
    const inst = new THREE.InstancedMesh(geo, mat, spots.length);
    for (let i = 0; i < spots.length; i++) {
      const s = spots[i];
      dummy.position.set(s.x, s.y, s.z);
      dummy.rotation.set(0, s.yaw, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
    inst.computeBoundingSphere();
    inst.castShadow = layerShadow;
    inst.receiveShadow = true;
    parent.add(inst);
  }

  if (mats.bodyInstancedMat) {
    const bInst = new THREE.InstancedMesh(bundle.bodyGeo, mats.bodyInstancedMat, spots.length);
    const tmpCol = new THREE.Color();
    for (let i = 0; i < spots.length; i++) {
      const s = spots[i];
      dummy.position.set(s.x, s.y, s.z);
      dummy.rotation.set(0, s.yaw, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      bInst.setMatrixAt(i, dummy.matrix);
      tmpCol.setHex(PARKED_CAR_COLOR_HEXES[s.colorIdx % PARKED_CAR_COLOR_HEXES.length]);
      bInst.setColorAt(i, tmpCol);
    }
    bInst.instanceMatrix.needsUpdate = true;
    if (bInst.instanceColor) bInst.instanceColor.needsUpdate = true;
    bInst.computeBoundingSphere();
    bInst.castShadow = castShadow;
    bInst.receiveShadow = true;
    parent.add(bInst);
  } else {
    mats.bodyMats.forEach((bMat, cIdx) => {
      const subset = spots.filter((s) => s.colorIdx % mats.bodyMats.length === cIdx);
      if (subset.length === 0) return;
      const bInst = new THREE.InstancedMesh(bundle.bodyGeo, bMat, subset.length);
      for (let i = 0; i < subset.length; i++) {
        const s = subset[i];
        dummy.position.set(s.x, s.y, s.z);
        dummy.rotation.set(0, s.yaw, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        bInst.setMatrixAt(i, dummy.matrix);
      }
      bInst.instanceMatrix.needsUpdate = true;
      bInst.computeBoundingSphere();
      bInst.castShadow = castShadow;
      bInst.receiveShadow = true;
      parent.add(bInst);
    });
  }
}
