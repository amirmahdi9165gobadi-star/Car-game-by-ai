import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SpatialHashGrid, type SpatialAABB } from '../engine/spatialGrid';
import {
  createArchitecturalFacadePbrSet,
  createAsphaltPbrSet,
  createIranianFacadePbrSet,
  createSidewalkPaverPbrSet,
  createTerrainDetailPbrSet,
} from '../scene/realisticTextures';
import type { GraphicsQuality } from '../types/game';
import {
  findNearestUrmiaRoad,
  getUrmiaBuildingColliders,
  isPointInsidePolygon2D,
  type UrmiaBuilding,
  type UrmiaCityData,
  type UrmiaRoad,
} from './realUrmiaData';

export interface RealUrmiaCityRig {
  root: THREE.Group;
  colliderGrid: SpatialHashGrid;
  wallCollidersForCamera: THREE.Object3D[];
  roadMaterial: THREE.MeshStandardMaterial;
  windowMaterials: THREE.MeshStandardMaterial[];
  lampBulbMaterial: THREE.MeshStandardMaterial;
  setCheckpoint: (pos: { x: number; z: number } | null, isFinish?: boolean) => void;
  setVegetationDensity: (density: number) => void;
  getStreamingStats: () => { activeChunks: number; totalChunks: number };
  update: (
    elapsed: number,
    camX: number,
    camZ: number,
    quality: GraphicsQuality,
    velX?: number,
    velZ?: number,
    viewDistOverride?: number
  ) => void;
  dispose: () => void;
}

interface CityChunk {
  key: string;
  cx: number;
  cz: number;
  group: THREE.Group;
}

const CHUNK_SIZE = 250;

function chunkKey(x: number, z: number): { cx: number; cz: number; key: string } {
  const cx = Math.floor(x / CHUNK_SIZE);
  const cz = Math.floor(z / CHUNK_SIZE);
  return { cx, cz, key: `${cx},${cz}` };
}

function getRoadElevation(kind: UrmiaRoad['kind']): number {
  switch (kind) {
    case 'motorway':
    case 'trunk':
    case 'primary':
      return 0.056;
    case 'secondary':
      return 0.048;
    case 'tertiary':
    case 'unclassified':
      return 0.040;
    case 'residential':
      return 0.032;
    default:
      return 0.025;
  }
}

/**
 * Normalizes a BufferGeometry into non-indexed form with position, normal, and uv attributes
 * so mergeGeometries never fails on mismatched indexed/non-indexed inputs.
 */
function prepForMerge(raw: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = raw.index ? raw.toNonIndexed() : raw.clone();
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  if (!g.getAttribute('uv')) {
    const count = g.getAttribute('position').count;
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  // Drop unexpected extra attributes (e.g. color) so merge buckets remain uniform
  for (const attrName of Object.keys(g.attributes)) {
    if (attrName !== 'position' && attrName !== 'normal' && attrName !== 'uv') {
      g.deleteAttribute(attrName);
    }
  }
  raw.dispose();
  return g;
}

/**
 * Builds a flat ribbon strip along a 2D polyline in XZ coordinates at height `y`,
 * plus circular junction disc caps at vertices so bends/intersections join seamlessly.
 */
function buildRoadRibbonGeometry(
  pts: [number, number][],
  halfWidth: number,
  y: number,
  uvScale = 0.09,
  addCaps = true
): THREE.BufferGeometry | null {
  if (pts.length < 2) return null;
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];

  let accumLen = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i];
    const [bx, bz] = pts[i + 1];
    const dx = bx - ax;
    const dz = bz - az;
    const segLen = Math.hypot(dx, dz);
    if (segLen < 0.05) continue;

    const nx = (-dz / segLen) * halfWidth;
    const nz = (dx / segLen) * halfWidth;

    const v0 = accumLen * uvScale;
    const v1 = (accumLen + segLen) * uvScale;
    accumLen += segLen;

    const x0 = ax + nx, z0 = az + nz;
    const x1 = ax - nx, z1 = az - nz;
    const x2 = bx + nx, z2 = bz + nz;
    const x3 = bx - nx, z3 = bz - nz;

    // Two upward-facing triangles (+Y normal)
    positions.push(
      x0, y, z0,
      x2, y, z2,
      x1, y, z1,
      x1, y, z1,
      x2, y, z2,
      x3, y, z3
    );
    for (let k = 0; k < 6; k++) normals.push(0, 1, 0);
    uvs.push(
      0, v0,
      0, v1,
      1, v0,
      1, v0,
      0, v1,
      1, v1
    );
  }

  if (addCaps) {
    const capSegs = 8;
    for (let i = 0; i < pts.length; i++) {
      const [cx, cz] = pts[i];
      for (let s = 0; s < capSegs; s++) {
        const a0 = (s / capSegs) * Math.PI * 2;
        const a1 = ((s + 1) / capSegs) * Math.PI * 2;
        const px0 = cx + Math.cos(a0) * halfWidth;
        const pz0 = cz + Math.sin(a0) * halfWidth;
        const px1 = cx + Math.cos(a1) * halfWidth;
        const pz1 = cz + Math.sin(a1) * halfWidth;
        positions.push(cx, y, cz, px1, y, pz1, px0, y, pz0);
        for (let k = 0; k < 3; k++) normals.push(0, 1, 0);
        uvs.push(0.5, 0.5, 0.5 + Math.cos(a1) * 0.5, 0.5 + Math.sin(a1) * 0.5, 0.5 + Math.cos(a0) * 0.5, 0.5 + Math.sin(a0) * 0.5);
      }
    }
  }

  if (positions.length === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  return geo;
}

/**
 * Builds crisp dashed lane markings floating just above wide arterial roads.
 */
function buildDashedMarkingGeometry(
  pts: [number, number][],
  y: number,
  dashLen = 4.2,
  gapLen = 4.8,
  lineHalfW = 0.12
): THREE.BufferGeometry | null {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const cycle = dashLen + gapLen;

  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i];
    const [bx, bz] = pts[i + 1];
    const dx = bx - ax;
    const dz = bz - az;
    const segLen = Math.hypot(dx, dz);
    if (segLen < 6) continue;
    const dirX = dx / segLen;
    const dirZ = dz / segLen;
    const nx = -dirZ * lineHalfW;
    const nz = dirX * lineHalfW;

    for (let d = 2.0; d + dashLen < segLen - 1.5; d += cycle) {
      const sx = ax + dirX * d;
      const sz = az + dirZ * d;
      const ex = ax + dirX * (d + dashLen);
      const ez = az + dirZ * (d + dashLen);
      positions.push(
        sx + nx, y, sz + nz,
        ex + nx, y, ez + nz,
        sx - nx, y, sz - nz,
        sx - nx, y, sz - nz,
        ex + nx, y, ez + nz,
        ex - nx, y, ez - nz
      );
      for (let k = 0; k < 6; k++) normals.push(0, 1, 0);
      uvs.push(0, 0, 0, 1, 1, 0, 1, 0, 0, 1, 1, 1);
    }
  }

  if (positions.length === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  return geo;
}

/**
 * Builds an extruded building footprint in world XZ aligned 1:1 with OSM coordinates.
 * Shape uses (px, -pz) so rotateX(-PI/2) maps (px, sz, pz) -> exact match with road points.
 */
function buildFootprintShape(pts: [number, number][]): THREE.Shape | null {
  if (pts.length < 3) return null;
  const shape = new THREE.Shape();
  shape.moveTo(pts[0][0], -pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    shape.lineTo(pts[i][0], -pts[i][1]);
  }
  shape.closePath();
  return shape;
}

/**
 * Re-projects building side UVs cleanly to world-meter architectural scale so brick courses,
 * balconies, and windows keep authentic proportions on both narrow alleys and wide plazas.
 */
function normalizeBuildingSideUvs(geo: THREE.BufferGeometry, tileW = 14, tileH = 16): void {
  const pos = geo.getAttribute('position');
  const norm = geo.getAttribute('normal');
  const uv = geo.getAttribute('uv');
  for (let i = 0; i < pos.count; i++) {
    const ny = Math.abs(norm.getY(i));
    if (ny > 0.7) {
      uv.setXY(i, pos.getX(i) / 10, pos.getZ(i) / 10);
    } else {
      const nx = Math.abs(norm.getX(i));
      const horiz = nx > 0.5 ? pos.getZ(i) : pos.getX(i);
      uv.setXY(i, horiz / tileW, pos.getY(i) / tileH);
    }
  }
  uv.needsUpdate = true;
}

function createPersianSignTexture(title: string, subtitle?: string, bgHex = '#0f5c4d'): THREE.CanvasTexture {
  const w = 640;
  const h = 180;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, w - 20, h - 20);

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.direction = 'rtl';

  let titleSize = 44;
  ctx.font = `bold ${titleSize}px Tahoma, Arial, sans-serif`;
  while (titleSize > 22 && ctx.measureText(title).width > w - 68) {
    titleSize -= 2;
    ctx.font = `bold ${titleSize}px Tahoma, Arial, sans-serif`;
  }
  ctx.fillText(title, w / 2, subtitle ? 68 : 92);

  if (subtitle) {
    ctx.fillStyle = '#d1fae5';
    let subSize = 26;
    ctx.font = `bold ${subSize}px Tahoma, Arial, sans-serif`;
    while (subSize > 16 && ctx.measureText(subtitle).width > w - 72) {
      subSize -= 2;
      ctx.font = `bold ${subSize}px Tahoma, Arial, sans-serif`;
    }
    ctx.fillText(subtitle, w / 2, 126);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function addOverheadSign(
  parent: THREE.Group,
  x: number,
  z: number,
  yaw: number,
  title: string,
  subtitle: string | undefined,
  bgHex: string,
  poleMat: THREE.Material,
  trackedTextures: THREE.Texture[]
): void {
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  group.rotation.y = yaw;

  const tex = createPersianSignTexture(title, subtitle, bgHex);
  trackedTextures.push(tex);
  const faceMat = new THREE.MeshStandardMaterial({
    map: tex,
    roughness: 0.45,
    metalness: 0.1,
  });

  const postGeo = new THREE.CylinderGeometry(0.1, 0.13, 5.4, 8);
  const postL = new THREE.Mesh(postGeo, poleMat);
  postL.position.set(-2.65, 2.7, 0);
  const postR = new THREE.Mesh(postGeo, poleMat);
  postR.position.set(2.65, 2.7, 0);

  const boardGeo = new THREE.BoxGeometry(5.6, 1.58, 0.18);
  const board = new THREE.Mesh(boardGeo, [poleMat, poleMat, poleMat, poleMat, faceMat, faceMat]);
  board.position.set(0, 4.9, 0);

  group.add(postL, postR, board);
  parent.add(group);
}

/**
 * Iconic Urmia Landmark 1: Se Gonbad (سه گنبد ارومیه) — Seljuk Brick Tomb Tower (1184 CE)
 */
function buildSeGonbadLandmark(
  x: number,
  z: number,
  brickMat: THREE.Material,
  stoneMat: THREE.Material,
  turquoiseMat: THREE.Material,
  darkArchMat: THREE.Material,
  poleMat: THREE.Material,
  trackedTextures: THREE.Texture[]
): { group: THREE.Group; colliders: SpatialAABB[] } {
  const g = new THREE.Group();
  g.position.set(x, 0, z);

  // Paved plaza disc
  const plaza = new THREE.Mesh(new THREE.CylinderGeometry(16, 16.5, 0.16, 28), stoneMat);
  plaza.position.y = 0.08;
  plaza.receiveShadow = true;
  g.add(plaza);

  // Raised Seljuk stone plinth
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(5.4, 5.7, 2.4, 12), stoneMat);
  plinth.position.y = 1.2;
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  g.add(plinth);

  // Cylindrical baked-brick tower body
  const tower = new THREE.Mesh(new THREE.CylinderGeometry(4.45, 4.6, 11.4, 24), brickMat);
  tower.position.y = 8.1;
  tower.castShadow = true;
  tower.receiveShadow = true;
  g.add(tower);

  // Decorative stepped brick frieze cornice
  const cornice = new THREE.Mesh(new THREE.CylinderGeometry(4.85, 4.55, 1.35, 24), stoneMat);
  cornice.position.y = 14.2;
  cornice.castShadow = true;
  g.add(cornice);

  // Subtle turquoise inscribed accent band
  const band = new THREE.Mesh(new THREE.CylinderGeometry(4.56, 4.56, 0.48, 24), turquoiseMat);
  band.position.y = 13.05;
  g.add(band);

  // Conical brick dome cap
  const dome = new THREE.Mesh(new THREE.ConeGeometry(4.75, 4.6, 24), brickMat);
  dome.position.y = 17.1;
  dome.castShadow = true;
  g.add(dome);

  // Carved pointed-arch entrance portal frame facing the plaza
  const portal = new THREE.Mesh(new THREE.BoxGeometry(3.4, 5.8, 1.35), stoneMat);
  portal.position.set(0, 4.3, 4.35);
  portal.castShadow = true;
  g.add(portal);

  const niche = new THREE.Mesh(new THREE.BoxGeometry(1.9, 3.9, 0.45), darkArchMat);
  niche.position.set(0, 3.55, 4.88);
  g.add(niche);

  addOverheadSign(g, 0, 12.2, 0, 'سه گنبد ارومیه', 'بنای تاریخی دوره سلجوقی', '#78350f', poleMat, trackedTextures);

  return {
    group: g,
    colliders: [
      { id: 'landmark-se-gonbad', minX: x - 5.5, maxX: x + 5.5, minZ: z - 5.5, maxZ: z + 5.5, maxY: 19 },
    ],
  };
}

/**
 * Iconic Urmia Landmark 2: Jameh Mosque (مسجد جامع ارومیه)
 */
function buildJamehMosqueLandmark(
  x: number,
  z: number,
  brickMat: THREE.Material,
  stoneMat: THREE.Material,
  turquoiseMat: THREE.Material,
  darkArchMat: THREE.Material,
  goldMat: THREE.Material,
  poleMat: THREE.Material,
  trackedTextures: THREE.Texture[]
): { group: THREE.Group; colliders: SpatialAABB[] } {
  const g = new THREE.Group();
  g.position.set(x, 0, z);

  // Courtyard stone terrace
  const floor = new THREE.Mesh(new THREE.BoxGeometry(36, 0.18, 28), stoneMat);
  floor.position.y = 0.09;
  floor.receiveShadow = true;
  g.add(floor);

  // Main brick sanctuary hall
  const hall = new THREE.Mesh(new THREE.BoxGeometry(22, 9.2, 16), brickMat);
  hall.position.set(0, 4.6, -4.5);
  hall.castShadow = true;
  hall.receiveShadow = true;
  g.add(hall);

  // Central high iwan portal
  const iwan = new THREE.Mesh(new THREE.BoxGeometry(10.5, 12.5, 3.4), brickMat);
  iwan.position.set(0, 6.25, 3.6);
  iwan.castShadow = true;
  g.add(iwan);

  const iwanTrim = new THREE.Mesh(new THREE.BoxGeometry(10.7, 1.1, 3.6), turquoiseMat);
  iwanTrim.position.set(0, 12.4, 3.6);
  g.add(iwanTrim);

  const archVoid = new THREE.Mesh(new THREE.BoxGeometry(6.2, 8.2, 1.2), darkArchMat);
  archVoid.position.set(0, 4.1, 4.95);
  g.add(archVoid);

  // Ribbed main dome drum + turquoise dome
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(5.8, 6.1, 3.2, 24), brickMat);
  drum.position.set(0, 10.6, -4.8);
  drum.castShadow = true;
  g.add(drum);

  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(5.9, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.58),
    turquoiseMat
  );
  dome.position.set(0, 11.9, -4.8);
  dome.castShadow = true;
  g.add(dome);

  const finial = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.2, 2.2, 8), goldMat);
  finial.position.set(0, 18.6, -4.8);
  g.add(finial);

  // Twin minarets framing the sanctuary
  for (const sx of [-9.4, 9.4]) {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.25, 22, 14), brickMat);
    shaft.position.set(sx, 11, 2.8);
    shaft.castShadow = true;
    g.add(shaft);

    const balcony = new THREE.Mesh(new THREE.CylinderGeometry(1.65, 1.35, 1.1, 14), turquoiseMat);
    balcony.position.set(sx, 19.6, 2.8);
    g.add(balcony);

    const cap = new THREE.Mesh(new THREE.ConeGeometry(1.15, 3.4, 14), turquoiseMat);
    cap.position.set(sx, 23.6, 2.8);
    g.add(cap);
  }

  addOverheadSign(g, 0, 11.5, 0, 'مسجد جامع ارومیه', 'بافت تاریخی مرکز شهر', '#0f766e', poleMat, trackedTextures);

  return {
    group: g,
    colliders: [
      { id: 'landmark-jameh-mosque', minX: x - 11.5, maxX: x + 11.5, minZ: z - 12.8, maxZ: z + 5.2, maxY: 22 },
    ],
  };
}

/**
 * Iconic Urmia Landmark 3: Velayat-e Faqih Square (میدان ولایت فقیه ارومیه)
 */
function buildVelayatSquareLandmark(
  x: number,
  z: number,
  stoneMat: THREE.Material,
  turquoiseMat: THREE.Material,
  grassMat: THREE.Material,
  goldMat: THREE.Material,
  poleMat: THREE.Material,
  trackedTextures: THREE.Texture[]
): { group: THREE.Group; colliders: SpatialAABB[] } {
  const g = new THREE.Group();
  g.position.set(x, 0, z);

  // Roundabout landscaped island
  const curb = new THREE.Mesh(new THREE.CylinderGeometry(12.2, 12.6, 0.34, 32), stoneMat);
  curb.position.y = 0.17;
  curb.receiveShadow = true;
  g.add(curb);

  const lawn = new THREE.Mesh(new THREE.CylinderGeometry(11.4, 11.4, 0.38, 32), grassMat);
  lawn.position.y = 0.19;
  lawn.receiveShadow = true;
  g.add(lawn);

  // Fountain pool basin
  const poolRim = new THREE.Mesh(new THREE.CylinderGeometry(6.8, 7.1, 0.82, 28), stoneMat);
  poolRim.position.y = 0.41;
  g.add(poolRim);

  const water = new THREE.Mesh(new THREE.CylinderGeometry(6.2, 6.2, 0.72, 28), turquoiseMat);
  water.position.y = 0.42;
  g.add(water);

  // Central monumental obelisk
  const base = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.7, 2.2, 8), stoneMat);
  base.position.y = 1.6;
  base.castShadow = true;
  g.add(base);

  const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 1.35, 9.2, 8), goldMat);
  spire.position.y = 7.1;
  spire.castShadow = true;
  g.add(spire);

  addOverheadSign(g, 0, 13.8, 0, 'میدان ولایت فقیه', 'مرکز شهر ارومیه', '#1e3a8a', poleMat, trackedTextures);

  return {
    group: g,
    colliders: [
      { id: 'landmark-velayat-sq', minX: x - 9.0, maxX: x + 9.0, minZ: z - 9.0, maxZ: z + 9.0, maxY: 11 },
    ],
  };
}

export function buildRealUrmiaCity(
  data: UrmiaCityData,
  anisotropy: number,
  isSoftwareGl: boolean
): RealUrmiaCityRig {
  const root = new THREE.Group();
  root.name = 'real-urmia-city';

  const trackedGeos = new Set<THREE.BufferGeometry>();
  const trackedMats = new Set<THREE.Material>();
  const trackedTextures = new Set<THREE.Texture>();
  const registerTex = (t: THREE.Texture) => {
    trackedTextures.add(t);
    return t;
  };
  const registerMat = <T extends THREE.Material>(m: T): T => {
    trackedMats.add(m);
    return m;
  };

  // Shared PBR texture sets from existing studio library
  const asphaltPbr = createAsphaltPbrSet(anisotropy);
  const sidewalkPbr = createSidewalkPaverPbrSet(anisotropy);
  const terrainPbr = createTerrainDetailPbrSet(anisotropy, 120);
  const iranianBrick = createIranianFacadePbrSet(anisotropy, 11, true);
  const iranianCream = createIranianFacadePbrSet(anisotropy, 29, false);
  const commercialFacade = createArchitecturalFacadePbrSet(anisotropy, 6, 8, 41, true);
  const civicFacade = createArchitecturalFacadePbrSet(anisotropy, 5, 6, 77, false);

  [asphaltPbr, sidewalkPbr, terrainPbr, iranianBrick, iranianCream, commercialFacade, civicFacade].forEach((set) => {
    registerTex(set.map);
    registerTex(set.normalMap);
    registerTex(set.roughnessMap);
    if ('emissiveMap' in set) registerTex((set as { emissiveMap: THREE.Texture }).emissiveMap);
  });

  // Ground plane spanning generously beyond clipped OSM roads (5600m x 5600m)
  const groundMat = registerMat(
    new THREE.MeshStandardMaterial({
      color: 0x8f8a7f,
      map: terrainPbr.map,
      normalMap: terrainPbr.normalMap,
      roughnessMap: terrainPbr.roughnessMap,
      roughness: 0.96,
      metalness: 0.0,
    })
  );
  const groundGeo = new THREE.PlaneGeometry(5600, 5600);
  groundGeo.rotateX(-Math.PI / 2);
  trackedGeos.add(groundGeo);
  const groundMesh = new THREE.Mesh(groundGeo, groundMat);
  groundMesh.position.y = -0.01;
  groundMesh.receiveShadow = true;
  root.add(groundMesh);

  // Subtle distant Zagros mountain silhouette ring framing Urmia's western horizon
  const mountainMat = registerMat(
    new THREE.MeshStandardMaterial({
      color: 0x7e766b,
      roughness: 0.98,
      metalness: 0,
    })
  );
  const mGeo = new THREE.CylinderGeometry(2350, 2650, 280, 48, 2, true);
  const mPos = mGeo.getAttribute('position');
  for (let i = 0; i < mPos.count; i++) {
    const y = mPos.getY(i);
    if (y > 0) {
      const ang = Math.atan2(mPos.getZ(i), mPos.getX(i));
      const wave =
        Math.sin(ang * 5 + 0.8) * 75 +
        Math.cos(ang * 9 - 0.5) * 42 +
        Math.sin(ang * 14) * 20;
      mPos.setY(i, 120 + Math.max(-45, wave) + (Math.cos(ang) < 0 ? 60 : -35));
    } else {
      mPos.setY(i, -10);
    }
  }
  mGeo.computeVertexNormals();
  trackedGeos.add(mGeo);
  const mountainRing = new THREE.Mesh(mGeo, mountainMat);
  mountainRing.material = registerMat(
    new THREE.MeshStandardMaterial({
      color: 0x807970,
      roughness: 0.98,
      side: THREE.BackSide,
    })
  );
  root.add(mountainRing);

  // Shared city materials
  const roadMaterial = registerMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: asphaltPbr.map,
      normalMap: asphaltPbr.normalMap,
      roughnessMap: asphaltPbr.roughnessMap,
      roughness: 0.88,
      metalness: 0.04,
      side: THREE.DoubleSide,
    })
  );
  const alleyMat = registerMat(
    new THREE.MeshStandardMaterial({
      color: 0xc2b8aa,
      map: asphaltPbr.map,
      normalMap: asphaltPbr.normalMap,
      roughness: 0.92,
      metalness: 0.02,
      side: THREE.DoubleSide,
    })
  );
  const sidewalkMat = registerMat(
    new THREE.MeshStandardMaterial({
      color: 0xe6dfd3,
      map: sidewalkPbr.map,
      normalMap: sidewalkPbr.normalMap,
      roughness: 0.88,
      metalness: 0.0,
      side: THREE.DoubleSide,
    })
  );
  const laneMarkMat = registerMat(
    new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      roughness: 0.72,
      metalness: 0.0,
      side: THREE.DoubleSide,
    })
  );
  const parkGrassMat = registerMat(
    new THREE.MeshStandardMaterial({
      color: 0x4b7741,
      roughness: 0.96,
      metalness: 0.0,
    })
  );
  const parkingLotMat = registerMat(
    new THREE.MeshStandardMaterial({
      color: 0x565c64,
      roughness: 0.9,
      metalness: 0.02,
    })
  );

  // Building facade materials
  const warmBrickMat = registerMat(
    new THREE.MeshStandardMaterial({
      map: iranianBrick.map,
      normalMap: iranianBrick.normalMap,
      roughnessMap: iranianBrick.roughnessMap,
      emissive: new THREE.Color(0xffdfa8),
      emissiveMap: iranianBrick.emissiveMap,
      emissiveIntensity: 0.0,
      roughness: 0.82,
      metalness: 0.05,
    })
  );
  const creamTravertineMat = registerMat(
    new THREE.MeshStandardMaterial({
      map: iranianCream.map,
      normalMap: iranianCream.normalMap,
      roughnessMap: iranianCream.roughnessMap,
      emissive: new THREE.Color(0xffe5b8),
      emissiveMap: iranianCream.emissiveMap,
      emissiveIntensity: 0.0,
      roughness: 0.78,
      metalness: 0.06,
    })
  );
  const commercialGlassMat = registerMat(
    new THREE.MeshStandardMaterial({
      map: commercialFacade.map,
      normalMap: commercialFacade.normalMap,
      roughnessMap: commercialFacade.roughnessMap,
      emissive: new THREE.Color(0xdbeafe),
      emissiveMap: commercialFacade.emissiveMap,
      emissiveIntensity: 0.0,
      roughness: 0.35,
      metalness: 0.35,
    })
  );
  const civicStoneMat = registerMat(
    new THREE.MeshStandardMaterial({
      map: civicFacade.map,
      normalMap: civicFacade.normalMap,
      roughnessMap: civicFacade.roughnessMap,
      emissive: new THREE.Color(0xfff0c8),
      emissiveMap: civicFacade.emissiveMap,
      emissiveIntensity: 0.0,
      roughness: 0.76,
      metalness: 0.06,
    })
  );
  const roofMat = registerMat(
    new THREE.MeshStandardMaterial({ color: 0x9b9284, roughness: 0.94, metalness: 0 })
  );
  const trimMat = registerMat(
    new THREE.MeshStandardMaterial({ color: 0xd5ccc0, roughness: 0.86, metalness: 0 })
  );
  const seljukBrickMat = registerMat(
    new THREE.MeshStandardMaterial({ color: 0xb67d47, roughness: 0.9, metalness: 0.02 })
  );
  const turquoiseMat = registerMat(
    new THREE.MeshStandardMaterial({ color: 0x168ea1, roughness: 0.28, metalness: 0.1 })
  );
  const darkArchMat = registerMat(
    new THREE.MeshStandardMaterial({ color: 0x26201a, roughness: 0.95 })
  );
  const goldMat = registerMat(
    new THREE.MeshStandardMaterial({ color: 0xd4a446, roughness: 0.32, metalness: 0.78 })
  );
  const poleMat = registerMat(
    new THREE.MeshStandardMaterial({ color: 0x3b424c, roughness: 0.55, metalness: 0.65 })
  );
  const lampBulbMaterial = registerMat(
    new THREE.MeshStandardMaterial({
      color: 0xfef3c7,
      emissive: new THREE.Color(0xffd27d),
      emissiveIntensity: 0.0,
      roughness: 0.3,
    })
  );

  const windowMaterials = [warmBrickMat, creamTravertineMat, commercialGlassMat, civicStoneMat];

  // Bucketed geometries per chunk -> low draw calls!
  const chunkBuckets = new Map<
    string,
    {
      cx: number;
      cz: number;
      byMat: Map<THREE.Material, THREE.BufferGeometry[]>;
    }
  >();

  const pushToChunk = (x: number, z: number, mat: THREE.Material, geo: THREE.BufferGeometry) => {
    const { cx, cz, key } = chunkKey(x, z);
    let bucket = chunkBuckets.get(key);
    if (!bucket) {
      bucket = { cx, cz, byMat: new Map() };
      chunkBuckets.set(key, bucket);
    }
    let list = bucket.byMat.get(mat);
    if (!list) {
      list = [];
      bucket.byMat.set(mat, list);
    }
    list.push(prepForMerge(geo));
  };

  // 1. Real OpenStreetMap Road Network (609 roads!)
  const treeCandidates: { x: number; z: number; scale: number; isPine: boolean }[] = [];
  const lampCandidates: { x: number; z: number; yaw: number }[] = [];

  for (const r of data.roads) {
    if (r.pts.length < 2) continue;
    const isArterial = r.kind === 'primary' || r.kind === 'secondary' || r.kind === 'trunk' || r.kind === 'motorway';
    const isCollector = r.kind === 'tertiary' || r.kind === 'unclassified';
    const isAlley = r.kind === 'living_street' || r.kind === 'service' || r.kind === 'track' || r.kind === 'pedestrian';

    const y = getRoadElevation(r.kind);
    const halfW = r.width * 0.5;
    const midPt = r.pts[Math.floor(r.pts.length / 2)];
    const roadMatChoice = isAlley ? alleyMat : roadMaterial;

    const ribbon = buildRoadRibbonGeometry(r.pts, halfW, y, 0.08, true);
    if (ribbon) pushToChunk(midPt[0], midPt[1], roadMatChoice, ribbon);

    // Wide arterial & collector corridors get sidewalks + dashed lane markings + streetlamps
    if (isArterial || isCollector) {
      const sw = buildRoadRibbonGeometry(r.pts, halfW + 1.85, y - 0.012, 0.25, false);
      if (sw) pushToChunk(midPt[0], midPt[1], sidewalkMat, sw);

      if (isArterial && r.width >= 9.0) {
        const dash = buildDashedMarkingGeometry(r.pts, y + 0.012);
        if (dash) pushToChunk(midPt[0], midPt[1], laneMarkMat, dash);
      }

      // Place boulevard lamps spaced evenly along main arteries
      let accum = 0;
      for (let i = 0; i < r.pts.length - 1; i++) {
        const [ax, az] = r.pts[i];
        const [bx, bz] = r.pts[i + 1];
        const segLen = Math.hypot(bx - ax, bz - az);
        if (segLen < 8) continue;
        const dirX = (bx - ax) / segLen;
        const dirZ = (bz - az) / segLen;
        const nx = -dirZ;
        const nz = dirX;
        const step = isArterial ? 42 : 68;
        for (let d = 14; d < segLen - 8; d += step) {
          if (accum % 2 === 0 || isArterial) {
            const side = accum % 2 === 0 ? 1 : -1;
            const lx = ax + dirX * d + nx * side * (halfW + 1.55);
            const lz = az + dirZ * d + nz * side * (halfW + 1.55);
            if (Math.abs(lx) < 950 && Math.abs(lz) < 1050) {
              const nearRoad = findNearestUrmiaRoad(data, lx, lz);
              if (!nearRoad || nearRoad.distance >= nearRoad.road.width * 0.5 + 0.95) {
                lampCandidates.push({
                  x: lx,
                  z: lz,
                  yaw: Math.atan2(-nx * side, -nz * side),
                });
              }
            }
          }
          accum++;
        }
      }
    }
  }

  // 2. Real OSM Surface Parking Lots (9)
  for (const pk of data.parkings) {
    const shape = buildFootprintShape(pk.pts);
    if (!shape) continue;
    const geo = new THREE.ShapeGeometry(shape);
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, 0.022, 0);
    pushToChunk(pk.pts[0][0], pk.pts[0][1], parkingLotMat, geo);
  }

  // 3. Real OSM Green Parks (14) + Tree Candidates
  for (const park of data.parks) {
    const shape = buildFootprintShape(park.pts);
    if (!shape) continue;
    const geo = new THREE.ShapeGeometry(shape);
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, 0.028, 0);
    pushToChunk(park.pts[0][0], park.pts[0][1], parkGrassMat, geo);

    // Scatter deterministic trees inside park bounding box
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const [px, pz] of park.pts) {
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (pz < minZ) minZ = pz;
      if (pz > maxZ) maxZ = pz;
    }
    const spanX = maxX - minX;
    const spanZ = maxZ - minZ;
    const count = Math.min(28, Math.max(4, Math.floor((spanX * spanZ) / 140)));
    for (let i = 0; i < count; i++) {
      const h1 = Math.abs(Math.sin((park.id * 17 + i * 31.7) * 0.618));
      const h2 = Math.abs(Math.cos((park.id * 23 + i * 19.3) * 0.754));
      const tx = minX + 2.5 + h1 * Math.max(1, spanX - 5);
      const tz = minZ + 2.5 + h2 * Math.max(1, spanZ - 5);
      if (!isPointInsidePolygon2D(tx, tz, park.pts)) continue;
      // Keep roundabout fountains & landmark plazas open and readable
      if (Math.hypot(tx - -385.4, tz - -879.31) < 13.5) continue;
      if (Math.hypot(tx - -362.65, tz - 196.72) < 16.5) continue;
      if (Math.hypot(tx - -425.31, tz - -658.83) < 28.0) continue;
      const nearRoad = findNearestUrmiaRoad(data, tx, tz);
      if (nearRoad && nearRoad.distance < nearRoad.road.width * 0.5 + 1.8) continue;
      treeCandidates.push({
        x: tx,
        z: tz,
        scale: 0.78 + (i % 5) * 0.14,
        isPine: i % 3 === 0,
      });
    }
  }

  // 4. Real OSM Building Footprints (268 extruded polygons!)
  const chooseFacadeMat = (b: UrmiaBuilding): THREE.Material => {
    switch (b.archetype) {
      case 'commercial':
      case 'medical':
        return commercialGlassMat;
      case 'education':
      case 'public':
        return civicStoneMat;
      case 'religious':
        return seljukBrickMat;
      case 'parking':
        return trimMat;
      default:
        return b.id % 2 === 0 ? warmBrickMat : creamTravertineMat;
    }
  };

  for (const b of data.buildings) {
    // Dedicated handcrafted 3D models replace generic boxy footprints at Jameh Mosque & Se Gonbad
    if (Math.hypot(b.cx - -425.31, b.cz - -658.83) < 34) continue;
    if (Math.hypot(b.cx - -362.65, b.cz - 196.72) < 18) continue;
    const shape = buildFootprintShape(b.pts);
    if (!shape) continue;

    const wallMat = chooseFacadeMat(b);
    const extrudeGeo = new THREE.ExtrudeGeometry(shape, {
      depth: b.height,
      bevelEnabled: false,
      curveSegments: 1,
    });
    extrudeGeo.rotateX(-Math.PI / 2);
    const isCivic = wallMat === civicStoneMat || wallMat === commercialGlassMat;
    normalizeBuildingSideUvs(extrudeGeo, isCivic ? 22 : 14, isCivic ? 24 : 15);
    pushToChunk(b.cx, b.cz, wallMat, extrudeGeo);

    // Distinct roof slab + parapet lip for solid top-down silhouettes
    const roofCap = new THREE.ShapeGeometry(shape);
    roofCap.rotateX(-Math.PI / 2);
    roofCap.translate(0, b.height + 0.08, 0);
    pushToChunk(b.cx, b.cz, roofMat, roofCap);

    // Rooftop mechanical penthouse / stairwell room on taller buildings
    if (b.height >= 8.5 && b.area >= 95) {
      const boxW = Math.min(4.8, Math.sqrt(b.area) * 0.28);
      const boxH = 2.1 + (b.id % 3) * 0.45;
      const boxGeo = new THREE.BoxGeometry(boxW, boxH, boxW * 0.82);
      boxGeo.translate(b.cx, b.height + boxH * 0.5, b.cz);
      pushToChunk(b.cx, b.cz, trimMat, boxGeo);
    }

    // Small turquoise dome on mapped OSM religious buildings
    if (b.archetype === 'religious') {
      const r = Math.min(4.6, Math.max(2.2, Math.sqrt(b.area) * 0.22));
      const domeGeo = new THREE.SphereGeometry(r, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55);
      domeGeo.translate(b.cx, b.height + 0.1, b.cz);
      pushToChunk(b.cx, b.cz, turquoiseMat, domeGeo);
    }
  }

  // Merge each chunk's geometry buckets into minimal draw calls
  const chunks: CityChunk[] = [];
  const wallCollidersForCamera: THREE.Object3D[] = [];
  const allStaticBoxes: SpatialAABB[] = getUrmiaBuildingColliders(data);

  for (const [key, bucket] of chunkBuckets) {
    const group = new THREE.Group();
    group.name = `urmia-chunk-${key}`;
    for (const [mat, geoList] of bucket.byMat) {
      if (geoList.length === 0) continue;
      const merged = geoList.length === 1 ? geoList[0] : mergeGeometries(geoList, false);
      if (geoList.length > 1) geoList.forEach((g) => g.dispose());
      if (!merged) continue;
      trackedGeos.add(merged);
      const mesh = new THREE.Mesh(merged, mat);
      const isFacade =
        mat === warmBrickMat || mat === creamTravertineMat || mat === commercialGlassMat || mat === civicStoneMat || mat === seljukBrickMat;
      mesh.castShadow = !isSoftwareGl && isFacade;
      mesh.receiveShadow = true;
      group.add(mesh);
      if (isFacade) wallCollidersForCamera.push(mesh);
    }
    root.add(group);
    chunks.push({ key, cx: bucket.cx, cz: bucket.cz, group });
  }

  // 5. Dedicated Iconic Real-World Urmia Landmarks
  const seGonbad = buildSeGonbadLandmark(
    -362.65,
    196.72,
    seljukBrickMat,
    trimMat,
    turquoiseMat,
    darkArchMat,
    poleMat,
    Array.from(trackedTextures)
  );
  root.add(seGonbad.group);
  allStaticBoxes.push(...seGonbad.colliders);
  wallCollidersForCamera.push(seGonbad.group);

  const jameh = buildJamehMosqueLandmark(
    -425.31,
    -658.83,
    seljukBrickMat,
    trimMat,
    turquoiseMat,
    darkArchMat,
    goldMat,
    poleMat,
    Array.from(trackedTextures)
  );
  root.add(jameh.group);
  allStaticBoxes.push(...jameh.colliders);
  wallCollidersForCamera.push(jameh.group);

  const velayat = buildVelayatSquareLandmark(
    -385.40,
    -879.31,
    trimMat,
    turquoiseMat,
    parkGrassMat,
    goldMat,
    poleMat,
    Array.from(trackedTextures)
  );
  root.add(velayat.group);
  allStaticBoxes.push(...velayat.colliders);

  // Welcome Overhead Directional Sign cleanly perched on east curb of Resalat Blvd (outside asphalt)
  const localSignTexList: THREE.Texture[] = [];
  addOverheadSign(
    root,
    236.5,
    328.0,
    0.34,
    'چهارراه مافی · بلوار رسالت',
    'ارومیه واقعی (نقشه OpenStreetMap)',
    '#0f5c4d',
    poleMat,
    localSignTexList
  );
  localSignTexList.forEach((t) => trackedTextures.add(t));

  // Track landmark extra geometries & materials so dispose() frees everything cleanly
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      if (obj.geometry) trackedGeos.add(obj.geometry);
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      mats.forEach((m) => {
        if (m) trackedMats.add(m);
        if (m && 'map' in m && m.map instanceof THREE.Texture) trackedTextures.add(m.map);
      });
    }
  });

  // 6. Instanced Trees across real OSM Parks
  const trunkMat = registerMat(new THREE.MeshStandardMaterial({ color: 0x5c4632, roughness: 0.96 }));
  const leafBroadMat = registerMat(new THREE.MeshStandardMaterial({ color: 0x3b6e35, roughness: 0.9 }));
  const leafPineMat = registerMat(new THREE.MeshStandardMaterial({ color: 0x2a5430, roughness: 0.92 }));

  const trunkGeo = new THREE.CylinderGeometry(0.18, 0.28, 3.2, 7);
  trunkGeo.translate(0, 1.6, 0);
  const broadGeo = new THREE.DodecahedronGeometry(2.15, 1);
  broadGeo.translate(0, 4.4, 0);
  const pineGeo = new THREE.ConeGeometry(1.75, 5.2, 8);
  pineGeo.translate(0, 4.8, 0);
  trackedGeos.add(trunkGeo);
  trackedGeos.add(broadGeo);
  trackedGeos.add(pineGeo);

  const treeCount = treeCandidates.length;
  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, Math.max(1, treeCount));
  const broadList = treeCandidates.filter((t) => !t.isPine);
  const pineList = treeCandidates.filter((t) => t.isPine);
  const broadInst = new THREE.InstancedMesh(broadGeo, leafBroadMat, Math.max(1, broadList.length));
  const pineInst = new THREE.InstancedMesh(pineGeo, leafPineMat, Math.max(1, pineList.length));
  trunkInst.castShadow = !isSoftwareGl;
  broadInst.castShadow = !isSoftwareGl;
  pineInst.castShadow = !isSoftwareGl;

  const dummy = new THREE.Object3D();
  treeCandidates.forEach((t, idx) => {
    dummy.position.set(t.x, 0, t.z);
    dummy.rotation.set(0, idx * 1.1, 0);
    dummy.scale.setScalar(t.scale);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(idx, dummy.matrix);
    // Thin tree-trunk collision collider
    allStaticBoxes.push({
      id: `urmia-tree-${idx}`,
      minX: t.x - 0.34,
      maxX: t.x + 0.34,
      minZ: t.z - 0.34,
      maxZ: t.z + 0.34,
      maxY: 3.4,
    });
  });
  broadList.forEach((t, idx) => {
    dummy.position.set(t.x, 0, t.z);
    dummy.rotation.set(0, idx * 0.9, 0);
    dummy.scale.setScalar(t.scale);
    dummy.updateMatrix();
    broadInst.setMatrixAt(idx, dummy.matrix);
  });
  pineList.forEach((t, idx) => {
    dummy.position.set(t.x, 0, t.z);
    dummy.rotation.set(0, idx * 1.3, 0);
    dummy.scale.setScalar(t.scale);
    dummy.updateMatrix();
    pineInst.setMatrixAt(idx, dummy.matrix);
  });
  trunkInst.instanceMatrix.needsUpdate = true;
  broadInst.instanceMatrix.needsUpdate = true;
  pineInst.instanceMatrix.needsUpdate = true;
  if (treeCount > 0) root.add(trunkInst);
  if (broadList.length > 0) root.add(broadInst);
  if (pineList.length > 0) root.add(pineInst);

  // 7. Instanced Boulevard Streetlamps along real arteries
  const maxLamps = Math.min(260, lampCandidates.length);
  const lampPoleGeo = new THREE.CylinderGeometry(0.08, 0.14, 7.6, 6);
  lampPoleGeo.translate(0, 3.8, 0);
  const lampArmGeo = new THREE.BoxGeometry(0.14, 0.14, 1.55);
  lampArmGeo.translate(0, 7.55, 0.72);
  const lampBulbGeo = new THREE.BoxGeometry(0.28, 0.14, 0.42);
  lampBulbGeo.translate(0, 7.45, 1.32);
  trackedGeos.add(lampPoleGeo);
  trackedGeos.add(lampArmGeo);
  trackedGeos.add(lampBulbGeo);

  const lampPoleInst = new THREE.InstancedMesh(lampPoleGeo, poleMat, Math.max(1, maxLamps));
  const lampArmInst = new THREE.InstancedMesh(lampArmGeo, poleMat, Math.max(1, maxLamps));
  const lampBulbInst = new THREE.InstancedMesh(lampBulbGeo, lampBulbMaterial, Math.max(1, maxLamps));
  for (let i = 0; i < maxLamps; i++) {
    const l = lampCandidates[i];
    dummy.position.set(l.x, 0, l.z);
    dummy.rotation.set(0, l.yaw, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    lampPoleInst.setMatrixAt(i, dummy.matrix);
    lampArmInst.setMatrixAt(i, dummy.matrix);
    lampBulbInst.setMatrixAt(i, dummy.matrix);
  }
  if (maxLamps > 0) {
    lampPoleInst.instanceMatrix.needsUpdate = true;
    lampArmInst.instanceMatrix.needsUpdate = true;
    lampBulbInst.instanceMatrix.needsUpdate = true;
    root.add(lampPoleInst, lampArmInst, lampBulbInst);
  }

  // 8. Real OSM Traffic Signals (8)
  const sigRedMat = registerMat(
    new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 1.4 })
  );
  const sigGreenMat = registerMat(
    new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x22c55e, emissiveIntensity: 0.25 })
  );
  const sigPoleGeo = new THREE.CylinderGeometry(0.09, 0.12, 4.4, 8);
  const sigBoxGeo = new THREE.BoxGeometry(0.45, 1.15, 0.35);
  const sigLightGeo = new THREE.SphereGeometry(0.13, 8, 8);
  trackedGeos.add(sigPoleGeo);
  trackedGeos.add(sigBoxGeo);
  trackedGeos.add(sigLightGeo);

  data.signals.forEach(([sx, sz], idx) => {
    // Push signal pole safely onto the nearest non-asphalt corner curb
    let px = sx + 8.5;
    let pz = sz + 8.5;
    const dirs: [number, number][] = [[1, 1], [-1, 1], [1, -1], [-1, -1], [1.4, 0], [-1.4, 0]];
    for (const [dx, dz] of dirs) {
      const tx = sx + dx * 9.5;
      const tz = sz + dz * 9.5;
      const near = findNearestUrmiaRoad(data, tx, tz);
      if (!near || near.distance >= near.road.width * 0.5 + 0.85) {
        px = tx;
        pz = tz;
        break;
      }
    }
    const sg = new THREE.Group();
    sg.position.set(px, 0, pz);
    const pole = new THREE.Mesh(sigPoleGeo, poleMat);
    pole.position.y = 2.2;
    const housing = new THREE.Mesh(sigBoxGeo, poleMat);
    housing.position.y = 4.65;
    const rLamp = new THREE.Mesh(sigLightGeo, sigRedMat);
    rLamp.position.set(0, 4.95, 0.17);
    const gLamp = new THREE.Mesh(sigLightGeo, sigGreenMat);
    gLamp.position.set(0, 4.35, 0.17);
    sg.add(pole, housing, rLamp, gLamp);
    sg.rotation.y = (idx % 2) * Math.PI * 0.5;
    root.add(sg);
  });

  // Checkpoint beacon marker (for missions / GPS waypoint)
  const cpGeo = new THREE.CylinderGeometry(3.2, 3.2, 18, 24, 1, true);
  const cpMat = registerMat(
    new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  trackedGeos.add(cpGeo);
  const cpBeacon = new THREE.Mesh(cpGeo, cpMat);
  cpBeacon.visible = false;
  root.add(cpBeacon);

  const colliderGrid = new SpatialHashGrid(24);
  colliderGrid.insertMany(allStaticBoxes);

  let activeChunksCount = chunks.length;

  const setVegetationDensity = (density: number) => {
    const clamped = Math.max(0.1, Math.min(1, density));
    trunkInst.count = Math.floor(treeCount * clamped);
    broadInst.count = Math.floor(broadList.length * clamped);
    pineInst.count = Math.floor(pineList.length * clamped);
    trunkInst.instanceMatrix.needsUpdate = true;
    broadInst.instanceMatrix.needsUpdate = true;
    pineInst.instanceMatrix.needsUpdate = true;
  };

  const update = (
    elapsed: number,
    camX: number,
    camZ: number,
    quality: GraphicsQuality,
    velX = 0,
    velZ = 0,
    viewDistOverride?: number
  ) => {
    const baseDist =
      viewDistOverride ??
      (quality === 'low' ? 380 : quality === 'medium' ? 540 : quality === 'high' ? 760 : 980);
    const predX = camX + velX * 1.4;
    const predZ = camZ + velZ * 1.4;
    let active = 0;

    for (let i = 0; i < chunks.length; i++) {
      const ch = chunks[i];
      const centerX = (ch.cx + 0.5) * CHUNK_SIZE;
      const centerZ = (ch.cz + 0.5) * CHUNK_SIZE;
      const dist = Math.min(
        Math.hypot(centerX - camX, centerZ - camZ),
        Math.hypot(centerX - predX, centerZ - predZ)
      );
      const vis = dist < baseDist + CHUNK_SIZE * 0.85;
      ch.group.visible = vis;
      if (vis) active++;
    }
    activeChunksCount = active;

    // Gentle traffic light cycle
    const greenPhase = Math.floor(elapsed * 0.14) % 2 === 0;
    sigRedMat.emissiveIntensity = greenPhase ? 0.15 : 1.5;
    sigGreenMat.emissiveIntensity = greenPhase ? 1.5 : 0.15;

    if (cpBeacon.visible) {
      cpBeacon.material.opacity = 0.2 + Math.sin(elapsed * 3.5) * 0.08;
    }
  };

  const setCheckpoint = (pos: { x: number; z: number } | null, isFinish = false) => {
    if (!pos) {
      cpBeacon.visible = false;
      return;
    }
    cpBeacon.position.set(pos.x, 9, pos.z);
    cpMat.color.setHex(isFinish ? 0xfacc15 : 0x22d3ee);
    cpBeacon.visible = true;
  };

  const dispose = () => {
    trackedGeos.forEach((g) => g.dispose());
    trackedMats.forEach((m) => m.dispose());
    trackedTextures.forEach((t) => t.dispose());
    trackedGeos.clear();
    trackedMats.clear();
    trackedTextures.clear();
  };

  return {
    root,
    colliderGrid,
    wallCollidersForCamera,
    roadMaterial,
    windowMaterials,
    lampBulbMaterial,
    setCheckpoint,
    setVegetationDensity,
    getStreamingStats: () => ({ activeChunks: activeChunksCount, totalChunks: chunks.length }),
    update,
    dispose,
  };
}
