import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SpatialHashGrid, type SpatialAABB } from '../engine/spatialGrid';
import {
  createArchitecturalFacadePbrSet,
  createAsphaltPbrSet,
  createDirtRoadPbrSet,
  createRunwayConcretePbrSet,
  createSidewalkPaverPbrSet,
  createTerrainDetailPbrSet,
} from '../scene/realisticTextures';
import type { GraphicsQuality } from '../types/game';
import {
  getRegionAt,
  getTerrainHeight,
  WORLD_RAMPS,
  WORLD_ROADS,
} from './terrainMath';

export interface WorldStationMarker {
  id: string;
  kind: 'gas' | 'garage';
  name: string;
  x: number;
  z: number;
  radius: number;
}

export interface BuildingFootprint {
  id: string;
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  color: number;
  style: number;
  region: string;
}

export interface OpenWorldRig {
  root: THREE.Group;
  colliderGrid: SpatialHashGrid;
  wallCollidersForCamera: THREE.Object3D[];
  roadMaterial: THREE.MeshStandardMaterial;
  windowMaterials: THREE.MeshStandardMaterial[];
  lampBulbMaterial: THREE.MeshStandardMaterial;
  oceanMaterial: THREE.MeshStandardMaterial;
  stations: WorldStationMarker[];
  buildings: BuildingFootprint[];
  setCheckpoint: (pos: { x: number; z: number } | null, isFinish?: boolean) => void;
  update: (elapsed: number, camX: number, camZ: number, quality: GraphicsQuality) => void;
  dispose: () => void;
}

interface WorldChunk {
  key: string;
  cx: number;
  cz: number;
  group: THREE.Group;
}

// World material sets are generated via seamless multi-map PBR utilities in src/scene/realisticTextures.ts

export const WORLD_BUILDINGS: BuildingFootprint[] = [
  // Row 1 & Old Residential / Commercial Core (Preserves classic courtyard vista!)
  { id: 'b-w1a', x: -91, z: -34, w: 18, d: 18, h: 24, color: 0xd5dce3, style: 0, region: 'suburban' },
  { id: 'b-w1b', x: -72, z: -34, w: 14, d: 18, h: 17, color: 0xc8bca8, style: 1, region: 'suburban' },
  { id: 'b-w1c', x: -86, z: -55, w: 24, d: 14, h: 31, color: 0xbac7d4, style: 0, region: 'suburban' },
  { id: 'b-iw1', x: -20, z: -50, w: 16, d: 22, h: 28, color: 0xcfd6de, style: 0, region: 'old_residential' },
  { id: 'b-iw2', x: -42, z: -52, w: 18, d: 18, h: 21, color: 0xd8cbb8, style: 1, region: 'old_residential' },
  { id: 'b-ie1', x: 20, z: -54, w: 18, d: 16, h: 26, color: 0xced7e0, style: 0, region: 'commercial' },
  { id: 'b-ie2', x: 42, z: -54, w: 16, d: 16, h: 34, color: 0xb0c2d4, style: 1, region: 'commercial' },
  { id: 'b-e1a', x: 76, z: -34, w: 16, d: 18, h: 22, color: 0xd9cfc2, style: 1, region: 'commercial' },
  { id: 'b-e1b', x: 96, z: -36, w: 16, d: 22, h: 29, color: 0xc2ccd6, style: 0, region: 'commercial' },
  { id: 'b-e1c', x: 85, z: -56, w: 26, d: 14, h: 19, color: 0xcfd4d9, style: 1, region: 'commercial' },

  // Modern Downtown Skyscrapers (Z: -90 .. -295)
  { id: 'dt-1', x: -84, z: -102, w: 26, d: 26, h: 48, color: 0xb8c8d8, style: 0, region: 'downtown' },
  { id: 'dt-2', x: -30, z: -102, w: 30, d: 26, h: 66, color: 0x9fb8cf, style: 0, region: 'downtown' },
  { id: 'dt-3', x: 30, z: -102, w: 28, d: 26, h: 58, color: 0xd4c9b8, style: 1, region: 'downtown' },
  { id: 'dt-4', x: 84, z: -102, w: 26, d: 26, h: 52, color: 0xb8c5d2, style: 0, region: 'downtown' },
  { id: 'dt-5', x: -30, z: -185, w: 32, d: 30, h: 88, color: 0x89a8c4, style: 0, region: 'downtown' },
  { id: 'dt-6', x: 30, z: -185, w: 32, d: 30, h: 96, color: 0x99b3cc, style: 0, region: 'downtown' },
  { id: 'dt-7', x: -86, z: -188, w: 24, d: 28, h: 64, color: 0xc8d2dc, style: 1, region: 'downtown' },
  { id: 'dt-8', x: 86, z: -188, w: 24, d: 28, h: 72, color: 0xb0c2d4, style: 0, region: 'downtown' },
  { id: 'dt-9', x: -32, z: -292, w: 30, d: 26, h: 74, color: 0xa2b8ce, style: 0, region: 'downtown' },
  { id: 'dt-10', x: 32, z: -292, w: 30, d: 26, h: 68, color: 0xc5ccd4, style: 1, region: 'downtown' },

  // South Commercial / Residential Row
  { id: 'b-sw1', x: -36, z: 12, w: 22, d: 22, h: 16, color: 0xd4cbbd, style: 1, region: 'old_residential' },
  { id: 'b-sw2', x: -84, z: 12, w: 28, d: 22, h: 22, color: 0xc9d2db, style: 0, region: 'suburban' },
  { id: 'b-se1', x: 36, z: 12, w: 22, d: 22, h: 18, color: 0xd2c9ba, style: 1, region: 'commercial' },
  { id: 'b-se2', x: 84, z: 12, w: 28, d: 22, h: 25, color: 0xc0cbd6, style: 0, region: 'commercial' },
  { id: 'sub-1', x: -168, z: -42, w: 22, d: 20, h: 14, color: 0xdacbb6, style: 1, region: 'suburban' },
  { id: 'sub-2', x: -210, z: -42, w: 20, d: 20, h: 12, color: 0xc9d2db, style: 1, region: 'suburban' },
  { id: 'sub-3', x: -175, z: 45, w: 24, d: 22, h: 15, color: 0xd5c9b8, style: 1, region: 'suburban' },

  // Luxury Hills Villas (West-North)
  { id: 'vil-1', x: -200, z: -195, w: 22, d: 18, h: 11, color: 0xefe9e0, style: 1, region: 'luxury_hills' },
  { id: 'vil-2', x: -285, z: -215, w: 26, d: 20, h: 12, color: 0xe6dfd4, style: 1, region: 'luxury_hills' },
  { id: 'vil-3', x: -200, z: -278, w: 24, d: 18, h: 11, color: 0xf4eee5, style: 1, region: 'luxury_hills' },

  // Industrial Warehouses (South-West)
  { id: 'ind-1', x: -220, z: 125, w: 42, d: 26, h: 14, color: 0x6c747e, style: 1, region: 'industrial' },
  { id: 'ind-2', x: -280, z: 165, w: 38, d: 30, h: 16, color: 0x5d6670, style: 1, region: 'industrial' },
  { id: 'ind-3', x: -180, z: 175, w: 34, d: 24, h: 12, color: 0x7a7066, style: 1, region: 'industrial' },

  // Port Terminal Warehouses & Airport Hangars / Tower
  { id: 'port-wh1', x: -390, z: 270, w: 44, d: 22, h: 13, color: 0x4b5c6e, style: 1, region: 'port' },
  { id: 'port-wh2', x: -460, z: 260, w: 38, d: 24, h: 15, color: 0x5c6b78, style: 1, region: 'port' },
  { id: 'air-h1', x: 160, z: 340, w: 48, d: 30, h: 18, color: 0x9aa6b2, style: 0, region: 'airport' },
  { id: 'air-h2', x: 235, z: 340, w: 48, d: 30, h: 18, color: 0x8d9aa8, style: 0, region: 'airport' },
  { id: 'air-tower', x: 315, z: 345, w: 12, d: 12, h: 42, color: 0xdde5ed, style: 0, region: 'airport' },
];

export const WORLD_STATIONS: WorldStationMarker[] = [
  { id: 'gas-commercial', kind: 'gas', name: 'پمپ بنزین تجاری', x: -32, z: -30, radius: 9.0 },
  { id: 'gas-highway', kind: 'gas', name: 'جایگاه سوخت بزرگراه', x: -120, z: 196, radius: 9.5 },
  { id: 'gas-desert', kind: 'gas', name: 'جایگاه سوخت جاده کویر', x: 346, z: 120, radius: 9.5 },
  { id: 'garage-home', kind: 'garage', name: 'گاراژ حیاط (خانه)', x: 0, z: 0, radius: 7.5 },
  { id: 'garage-industrial', kind: 'garage', name: 'تعمیرگاه تخصصی صنعتی', x: -245, z: 145, radius: 9.5 },
  { id: 'garage-circuit', kind: 'garage', name: 'گاراژ پیت‌لین پیست', x: 372, z: -210, radius: 9.5 },
];

export function buildOpenWorld(anisotropy: number, isSoftwareGl: boolean): OpenWorldRig {
  const root = new THREE.Group();
  root.name = 'titan-open-world';

  const colliderGrid = new SpatialHashGrid(32);
  const colliders: SpatialAABB[] = [];
  const wallCollidersForCamera: THREE.Object3D[] = [];

  const CHUNK_SIZE = 200;
  const chunks = new Map<string, WorldChunk>();
  const getChunkGroup = (wx: number, wz: number): THREE.Group => {
    const cx = Math.floor(wx / CHUNK_SIZE);
    const cz = Math.floor(wz / CHUNK_SIZE);
    const key = `${cx},${cz}`;
    let ch = chunks.get(key);
    if (!ch) {
      const group = new THREE.Group();
      group.name = `chunk_${key}`;
      root.add(group);
      ch = { key, cx, cz, group };
      chunks.set(key, ch);
    }
    return ch.group;
  };

  // =========================================================================
  // 1. MULTI-BIOME VERTEX-COLORED TERRAIN MESH (1440m x 1440m)
  // =========================================================================
  const TERRAIN_SIZE = 1440;
  const SEGMENTS = isSoftwareGl ? 96 : 136;
  const terrainGeo = new THREE.PlaneGeometry(TERRAIN_SIZE, TERRAIN_SIZE, SEGMENTS, SEGMENTS);
  terrainGeo.rotateX(-Math.PI / 2);

  const posAttr = terrainGeo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(posAttr.count * 3);
  const cTmp = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const y = getTerrainHeight(x, z);
    posAttr.setY(i, y);

    const reg = getRegionAt(x, z).id;
    if (x < -540) {
      cTmp.setHex(0xd6c394); // Coastal beach sand
    } else if (reg === 'desert') {
      cTmp.setHex(0xc9a36b); // Desert sand dunes
    } else if (reg === 'mountain') {
      cTmp.setHex(y > 12 ? 0x7c828a : 0x5c6352); // Slate mountain rock / highland scrub
    } else if (reg === 'forest') {
      cTmp.setHex(0x2d4f32); // Deep pine forest floor
    } else if (reg === 'countryside' || reg === 'luxury_hills') {
      cTmp.setHex(0x4c6e3b); // Lush green grass
    } else if (reg === 'industrial' || reg === 'port' || reg === 'airport') {
      cTmp.setHex(0x4a4f54); // Industrial/concrete ground
    } else {
      cTmp.setHex(0x485046); // Urban turf base
    }

    colors[i * 3] = cTmp.r;
    colors[i * 3 + 1] = cTmp.g;
    colors[i * 3 + 2] = cTmp.b;
  }

  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrainGeo.computeVertexNormals();

  const terrainDetail = createTerrainDetailPbrSet(anisotropy, 260);
  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: terrainDetail.map,
    normalMap: terrainDetail.normalMap,
    normalScale: new THREE.Vector2(1.05, 1.05),
    roughnessMap: terrainDetail.roughnessMap,
    roughness: 0.94,
    metalness: 0.02,
  });
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  root.add(terrainMesh);

  // =========================================================================
  // 2. COASTAL OCEAN WATER PLANE (West Shoreline x < -550)
  // =========================================================================
  const oceanRippleNormal = terrainDetail.normalMap.clone();
  oceanRippleNormal.repeat.set(34, 88);
  oceanRippleNormal.needsUpdate = true;

  const oceanMaterial = new THREE.MeshPhysicalMaterial({
    color: 0x15658e,
    normalMap: oceanRippleNormal,
    normalScale: new THREE.Vector2(0.28, 0.28),
    roughness: 0.14,
    metalness: 0.22,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
    envMapIntensity: 1.55,
  });
  const oceanMesh = new THREE.Mesh(new THREE.PlaneGeometry(520, 1480), oceanMaterial);
  oceanMesh.rotation.x = -Math.PI / 2;
  oceanMesh.position.set(-820, -1.55, 0);
  oceanMesh.receiveShadow = true;
  root.add(oceanMesh);

  // =========================================================================
  // 3. TERRAIN-CONFORMING ASPHALT ROADS, DIRT TRAILS, CIRCUIT & RUNWAY
  // =========================================================================
  const asphaltPbr = createAsphaltPbrSet(anisotropy);
  const roadMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: asphaltPbr.map,
    normalMap: asphaltPbr.normalMap,
    normalScale: new THREE.Vector2(0.65, 0.65),
    roughnessMap: asphaltPbr.roughnessMap,
    roughness: 0.84,
    metalness: 0.08,
    envMapIntensity: 0.9,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const dirtPbr = createDirtRoadPbrSet(anisotropy);
  const dirtRoadMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: dirtPbr.map,
    normalMap: dirtPbr.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: dirtPbr.roughnessMap,
    roughness: 0.96,
    metalness: 0.0,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const runwayPbr = createRunwayConcretePbrSet(anisotropy);
  const runwayMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: runwayPbr.map,
    normalMap: runwayPbr.normalMap,
    normalScale: new THREE.Vector2(0.7, 0.7),
    roughnessMap: runwayPbr.roughnessMap,
    roughness: 0.82,
    metalness: 0.06,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const buildTerrainConformingRibbon = (
    axis: 'x' | 'z',
    coord: number,
    min: number,
    max: number,
    width: number,
    mat: THREE.Material,
    yExtra = 0.04,
    isRunway = false
  ) => {
    const length = max - min;
    const segs = Math.max(1, Math.ceil(length / 16));
    const geo = new THREE.PlaneGeometry(
      axis === 'x' ? length : width,
      axis === 'x' ? width : length,
      axis === 'x' ? segs : 1,
      axis === 'x' ? 1 : segs
    );
    geo.rotateX(-Math.PI / 2);
    const center = (min + max) * 0.5;
    const pa = geo.attributes.position as THREE.BufferAttribute;
    const uvAttr = geo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < pa.count; i++) {
      const lx = pa.getX(i);
      const lz = pa.getZ(i);
      const wx = axis === 'x' ? center + lx : coord + lx;
      const wz = axis === 'x' ? coord + lz : center + lz;
      const h = getTerrainHeight(wx, wz) + yExtra;
      pa.setXYZ(i, wx, h, wz);

      // Metric world-space UVs prevent any stretching across 100m..1040m roads
      const alongMeters = (axis === 'x' ? lx : lz) + length * 0.5;
      const acrossNorm = (axis === 'x' ? lz : lx) / width + 0.5;
      const uVal = isRunway ? acrossNorm : acrossNorm * Math.max(1, width / 10.5);
      const vVal = alongMeters * (isRunway ? 0.045 : 0.095);
      uvAttr.setXY(i, uVal, vVal);
    }
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    root.add(mesh);
  };

  for (const r of WORLD_ROADS) {
    const mat =
      r.kind === 'dirt_road'
        ? dirtRoadMat
        : r.kind === 'runway'
          ? runwayMat
          : roadMaterial;
    const yOff = r.kind === 'highway' ? 0.055 : r.kind === 'runway' ? 0.06 : 0.042;
    buildTerrainConformingRibbon(r.axis, r.coord, r.min, r.max, r.width, mat, yOff, r.kind === 'runway');
  }

  // Instanced White & Yellow Road Stripes
  const whitePaintMat = new THREE.MeshBasicMaterial({ color: 0xeef2f7 });
  const yellowPaintMat = new THREE.MeshBasicMaterial({ color: 0xf4be37 });
  const stripeGeo = new THREE.PlaneGeometry(0.28, 3.8);
  stripeGeo.rotateX(-Math.PI / 2);

  const whiteMatrices: THREE.Matrix4[] = [];
  const yellowMatrices: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();

  for (const r of WORLD_ROADS) {
    if (r.kind === 'dirt_road') continue;
    const step = r.kind === 'runway' ? 14 : 9.5;
    for (let t = r.min + 8; t <= r.max - 8; t += step) {
      const wx = r.axis === 'x' ? t : r.coord;
      const wz = r.axis === 'x' ? r.coord : t;
      const wy = getTerrainHeight(wx, wz) + 0.078;
      dummy.position.set(wx, wy, wz);
      dummy.rotation.set(0, r.axis === 'x' ? Math.PI / 2 : 0, 0);
      dummy.scale.set(r.kind === 'runway' ? 2.4 : 1, 1, r.kind === 'runway' ? 1.8 : 1);
      dummy.updateMatrix();
      if (r.kind === 'highway') yellowMatrices.push(dummy.matrix.clone());
      else whiteMatrices.push(dummy.matrix.clone());
    }
  }

  const whiteInst = new THREE.InstancedMesh(stripeGeo, whitePaintMat, whiteMatrices.length);
  whiteMatrices.forEach((m, i) => whiteInst.setMatrixAt(i, m));
  whiteInst.instanceMatrix.needsUpdate = true;
  whiteInst.computeBoundingSphere();
  root.add(whiteInst);

  const yellowInst = new THREE.InstancedMesh(stripeGeo, yellowPaintMat, yellowMatrices.length);
  yellowMatrices.forEach((m, i) => yellowInst.setMatrixAt(i, m));
  yellowInst.instanceMatrix.needsUpdate = true;
  yellowInst.computeBoundingSphere();
  root.add(yellowInst);

  // =========================================================================
  // 4. STUNT RAMPS
  // =========================================================================
  const rampMat = new THREE.MeshStandardMaterial({ color: 0x3b444e, roughness: 0.72, metalness: 0.25 });
  const rampTrimMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xf59e0b, emissiveIntensity: 0.45 });

  for (const r of WORLD_RAMPS) {
    const shape = new THREE.Shape();
    shape.moveTo(-r.length / 2, 0);
    shape.lineTo(r.length / 2, 0);
    shape.lineTo(r.length / 2, r.height);
    shape.closePath();

    const geo = new THREE.ExtrudeGeometry(shape, { depth: r.width, bevelEnabled: false });
    geo.translate(0, 0, -r.width / 2);
    geo.rotateY(-Math.PI / 2);

    const baseH = getTerrainHeight(r.x, r.z);
    const rampGroup = new THREE.Group();
    rampGroup.position.set(r.x, baseH - r.height * 0.04, r.z);
    rampGroup.rotation.y = r.yaw;

    const rampMesh = new THREE.Mesh(geo, rampMat);
    rampMesh.castShadow = !isSoftwareGl;
    rampMesh.receiveShadow = true;
    rampGroup.add(rampMesh);

    const lip = new THREE.Mesh(new THREE.BoxGeometry(r.width, 0.14, 0.5), rampTrimMat);
    lip.position.set(0, r.height - 0.04, r.length / 2 - 0.25);
    rampGroup.add(lip);

    getChunkGroup(r.x, r.z).add(rampGroup);
  }

  // =========================================================================
  // 5. STREAMED ARCHITECTURAL BUILDINGS & DISTRICT LANDMARKS
  // =========================================================================
  const facadeSets = [
    createArchitecturalFacadePbrSet(anisotropy, 6, 12, 11, true),
    createArchitecturalFacadePbrSet(anisotropy, 5, 10, 27, true),
    createArchitecturalFacadePbrSet(anisotropy, 5, 8, 43, false),
    createArchitecturalFacadePbrSet(anisotropy, 4, 7, 71, false),
  ];
  const facadeTints = [0xd6e1ec, 0xc4d4e0, 0xe8dfd2, 0xd8cab8];
  const windowMaterials: THREE.MeshStandardMaterial[] = facadeSets.map((tex, idx) =>
    new THREE.MeshStandardMaterial({
      color: facadeTints[idx],
      map: tex.map,
      normalMap: tex.normalMap,
      normalScale: new THREE.Vector2(0.7, 0.7),
      roughnessMap: tex.roughnessMap,
      emissive: new THREE.Color(0xffe0a8),
      emissiveMap: tex.emissiveMap,
      emissiveIntensity: 0.08,
      roughness: idx < 2 ? 0.68 : 0.88,
      metalness: idx < 2 ? 0.34 : 0.08,
    })
  );
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x383e46, roughness: 0.85 });
  const sidewalkPbr = createSidewalkPaverPbrSet(anisotropy);
  const sidewalkMat = new THREE.MeshStandardMaterial({
    color: 0xd0d4da,
    map: sidewalkPbr.map,
    normalMap: sidewalkPbr.normalMap,
    normalScale: new THREE.Vector2(0.65, 0.65),
    roughnessMap: sidewalkPbr.roughnessMap,
    roughness: 0.88,
    metalness: 0.02,
  });

  for (let bi = 0; bi < WORLD_BUILDINGS.length; bi++) {
    const b = WORLD_BUILDINGS[bi];
    const chunk = getChunkGroup(b.x, b.z);
    const groundY = getTerrainHeight(b.x, b.z);

    const sw = new THREE.Mesh(new THREE.BoxGeometry(b.w + 4.8, 0.14, b.d + 4.8), sidewalkMat);
    sw.position.set(b.x, groundY + 0.01, b.z);
    sw.receiveShadow = true;
    chunk.add(sw);

    const matIdx = b.style === 0 ? bi % 2 : 2 + (bi % 2);
    const facadeMat = windowMaterials[matIdx];

    // Physical per-face UV scaling so window floor heights stay natural across 12m villas & 96m skyscrapers
    const bGeo = new THREE.BoxGeometry(b.w, b.h, b.d);
    const buv = bGeo.attributes.uv as THREE.BufferAttribute;
    const repV = Math.max(0.5, b.h / 32);
    const repUX = Math.max(0.6, b.d / 18);
    const repUZ = Math.max(0.6, b.w / 18);
    for (let vi = 0; vi < buv.count; vi++) {
      const u = buv.getX(vi);
      const v = buv.getY(vi);
      if (vi < 8) {
        buv.setXY(vi, u * repUX, v * repV);
      } else if (vi < 16) {
        buv.setXY(vi, 0.02, 0.02); // Top/Bottom roof slabs stay concrete
      } else {
        buv.setXY(vi, u * repUZ, v * repV);
      }
    }

    const bMesh = new THREE.Mesh(bGeo, facadeMat);
    bMesh.position.set(b.x, groundY + b.h / 2, b.z);
    bMesh.castShadow = !isSoftwareGl;
    bMesh.receiveShadow = true;
    chunk.add(bMesh);
    wallCollidersForCamera.push(bMesh);

    // Architectural roof crown / spire for tall towers
    const crown = new THREE.Mesh(new THREE.BoxGeometry(b.w + 0.6, 0.75, b.d + 0.6), roofMat);
    crown.position.set(b.x, groundY + b.h + 0.35, b.z);
    chunk.add(crown);

    if (b.h > 50) {
      const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.5, 9, 8), roofMat);
      spire.position.set(b.x, groundY + b.h + 4.8, b.z);
      chunk.add(spire);
    }

    colliders.push({
      id: b.id,
      minX: b.x - b.w / 2,
      maxX: b.x + b.w / 2,
      minZ: b.z - b.d / 2,
      maxZ: b.z + b.d / 2,
      maxY: groundY + b.h,
    });
  }

  // Port Shipping Containers (Single InstancedMesh!)
  const containerColors = [0xb91c1c, 0x1d4ed8, 0x0f766e, 0xd97706];
  const contGeo = new THREE.BoxGeometry(2.5, 2.6, 6.2);
  const contMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    normalMap: sidewalkPbr.normalMap,
    normalScale: new THREE.Vector2(0.35, 0.35),
    roughness: 0.62,
    metalness: 0.34,
  });
  const contInst = new THREE.InstancedMesh(contGeo, contMat, 16);
  contInst.castShadow = !isSoftwareGl;
  contInst.receiveShadow = true;
  const contColor = new THREE.Color();
  for (let i = 0; i < 16; i++) {
    const cx = -425 - (i % 4) * 14;
    const cz = 295 + Math.floor(i / 4) * 18;
    const cy = getTerrainHeight(cx, cz);
    dummy.position.set(cx, cy + 1.3, cz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    contInst.setMatrixAt(i, dummy.matrix);
    contColor.setHex(containerColors[i % containerColors.length]);
    contInst.setColorAt(i, contColor);
    colliders.push({
      id: `port-cont-${i}`,
      minX: cx - 1.3,
      maxX: cx + 1.3,
      minZ: cz - 3.15,
      maxZ: cz + 3.15,
    });
  }
  contInst.instanceMatrix.needsUpdate = true;
  if (contInst.instanceColor) contInst.instanceColor.needsUpdate = true;
  contInst.computeBoundingSphere();
  getChunkGroup(-445, 320).add(contInst);
  wallCollidersForCamera.push(contInst);

  // =========================================================================
  // 6. FUNCTIONAL GAS STATIONS & PAY'N'SPRAY GARAGES
  // =========================================================================
  const canopyMat = new THREE.MeshStandardMaterial({ color: 0xe6edf4, roughness: 0.38, metalness: 0.2 });
  const gasTrimMat = new THREE.MeshStandardMaterial({ color: 0x1fb8c9, emissive: 0x1fb8c9, emissiveIntensity: 0.7 });
  const garageTrimMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xf59e0b, emissiveIntensity: 0.7 });

  for (const st of WORLD_STATIONS) {
    if (st.id === 'garage-home') continue; // Home courtyard has its own dedicated rig
    const chunk = getChunkGroup(st.x, st.z);
    const gy = getTerrainHeight(st.x, st.z);
    const g = new THREE.Group();
    g.position.set(st.x, gy, st.z);
    chunk.add(g);

    const pad = new THREE.Mesh(new THREE.BoxGeometry(17, 0.14, 11), sidewalkMat);
    pad.position.y = 0.02;
    pad.receiveShadow = true;
    g.add(pad);

    const canopy = new THREE.Mesh(new THREE.BoxGeometry(13.5, 0.65, 8.5), canopyMat);
    canopy.position.set(0, 4.3, 0);
    canopy.castShadow = !isSoftwareGl;
    g.add(canopy);

    const trim = new THREE.Mesh(
      new THREE.BoxGeometry(13.7, 0.24, 8.7),
      st.kind === 'gas' ? gasTrimMat : garageTrimMat
    );
    trim.position.set(0, 4.58, 0);
    g.add(trim);

    for (const px of [-4.5, 4.5]) {
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 4.3, 10), canopyMat);
      pillar.position.set(px, 2.15, 0);
      g.add(pillar);
      colliders.push({
        id: `${st.id}-pil-${px}`,
        minX: st.x + px - 0.5,
        maxX: st.x + px + 0.5,
        minZ: st.z - 0.5,
        maxZ: st.z + 0.5,
      });
    }
  }

  // City Park Plaza Fountain
  const parkFloor = new THREE.Mesh(
    new THREE.BoxGeometry(26, 0.1, 18),
    new THREE.MeshStandardMaterial({ color: 0x3b6c40, roughness: 0.94 })
  );
  parkFloor.position.set(31, 0.0, -33);
  parkFloor.receiveShadow = true;
  getChunkGroup(31, -33).add(parkFloor);
  const fountainRim = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.4, 0.55, 20), sidewalkMat);
  fountainRim.position.set(31, 0.28, -33);
  getChunkGroup(31, -33).add(fountainRim);
  const fountainWater = new THREE.Mesh(
    new THREE.CylinderGeometry(2.85, 2.85, 0.45, 20),
    new THREE.MeshPhysicalMaterial({ color: 0x2689b8, roughness: 0.08, clearcoat: 1.0 })
  );
  fountainWater.position.set(31, 0.34, -33);
  getChunkGroup(31, -33).add(fountainWater);
  colliders.push({ id: 'park-fountain', minX: 27.7, maxX: 34.3, minZ: -36.3, maxZ: -29.7 });

  // =========================================================================
  // 7. INSTANCED STREETLIGHTS, PINE/URBAN TREES & DESERT ROCKS
  // =========================================================================
  const lampBulbMaterial = new THREE.MeshStandardMaterial({
    color: 0xfff2d2,
    emissive: 0xffd78e,
    emissiveIntensity: 0.15,
    roughness: 0.2,
  });
  const lampPoleMat = new THREE.MeshStandardMaterial({ color: 0x31363d, metalness: 0.65, roughness: 0.4 });
  const lampSpots: { x: number; z: number; rotY: number }[] = [];

  for (let x = -280; x <= 280; x += 36) {
    if (Math.abs(x) < 14) continue;
    lampSpots.push({ x, z: -24, rotY: 0 });
    lampSpots.push({ x, z: -80, rotY: 0 });
    lampSpots.push({ x, z: -150, rotY: 0 });
    lampSpots.push({ x, z: 210, rotY: 0 });
  }
  for (let z = -230; z <= 180; z += 42) {
    lampSpots.push({ x: -124, z, rotY: Math.PI / 2 });
    lampSpots.push({ x: 124, z, rotY: -Math.PI / 2 });
  }

  const poleInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.09, 0.13, 6.4, 7), lampPoleMat, lampSpots.length);
  const bulbInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.7, 0.16, 0.32), lampBulbMaterial, lampSpots.length);
  lampSpots.forEach((lp, i) => {
    const gy = getTerrainHeight(lp.x, lp.z);
    dummy.position.set(lp.x, gy + 3.2, lp.z);
    dummy.rotation.set(0, lp.rotY, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    poleInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(lp.x + Math.sin(lp.rotY) * 0.6, gy + 6.3, lp.z + Math.cos(lp.rotY) * 0.6);
    dummy.updateMatrix();
    bulbInst.setMatrixAt(i, dummy.matrix);
  });
  poleInst.instanceMatrix.needsUpdate = true;
  bulbInst.instanceMatrix.needsUpdate = true;
  poleInst.computeBoundingSphere();
  bulbInst.computeBoundingSphere();
  root.add(poleInst, bulbInst);

  // Instanced Forest & Urban Trees (180 trees distributed across Forest, Hills, Park & Countryside)
  const treeCoords: [number, number, number][] = [
    [21, -26, 1.0], [41, -26, 1.0], [21, -40, 1.1], [41, -40, 0.95],
    [-12, -24, 1.0], [12, -24, 1.0], [-48, -24, 1.05], [48, -24, 1.05],
  ];
  let tSeed = 918273;
  const tRand = () => {
    tSeed = (tSeed * 1664525 + 1013904223) >>> 0;
    return (tSeed & 0xffff) / 0xffff;
  };
  // Northern Forest Grove
  for (let i = 0; i < 85; i++) {
    const tx = -490 + tRand() * 440;
    const tz = -620 + tRand() * 230;
    if (Math.abs(tx + 150) < 12 || Math.abs(tz + 580) < 12) continue;
    treeCoords.push([tx, tz, 0.9 + tRand() * 0.7]);
  }
  // Countryside & Luxury Hills Trees
  for (let i = 0; i < 55; i++) {
    const tx = tRand() > 0.5 ? 175 + tRand() * 130 : -410 + tRand() * 230;
    const tz = -330 + tRand() * 480;
    if (Math.abs(tz + 16) < 14 || Math.abs(tz + 72) < 14 || Math.abs(tz - 220) < 16) continue;
    treeCoords.push([tx, tz, 0.85 + tRand() * 0.55]);
  }

  // Multi-lobe Organic Tree Canopy + Bark Relief (Single InstancedMesh!)
  const lobeMain = new THREE.DodecahedronGeometry(1.48, 1);
  lobeMain.scale(1.12, 1.05, 1.02);
  const lobeLeft = new THREE.DodecahedronGeometry(1.08, 1);
  lobeLeft.translate(-0.88, -0.35, 0.36);
  const lobeRight = new THREE.DodecahedronGeometry(1.12, 1);
  lobeRight.translate(0.84, -0.22, -0.45);
  const lobeTop = new THREE.DodecahedronGeometry(0.95, 1);
  lobeTop.translate(0.08, 0.85, 0.14);
  const mergedCrownGeo = mergeGeometries([lobeMain, lobeLeft, lobeRight, lobeTop], false);
  lobeMain.dispose();
  lobeLeft.dispose();
  lobeRight.dispose();
  lobeTop.dispose();

  const trunkInst = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.18, 0.32, 2.9, 7),
    new THREE.MeshStandardMaterial({
      color: 0x5c4332,
      normalMap: dirtPbr.normalMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughness: 0.92,
    }),
    treeCoords.length
  );
  const crownInst = new THREE.InstancedMesh(
    mergedCrownGeo,
    new THREE.MeshStandardMaterial({
      color: 0x42753b,
      normalMap: terrainDetail.normalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.84,
      metalness: 0.02,
    }),
    treeCoords.length
  );
  const cVar = new THREE.Color();
  treeCoords.forEach(([tx, tz, sc], i) => {
    const gy = getTerrainHeight(tx, tz);
    dummy.position.set(tx, gy + 1.45 * sc, tz);
    dummy.rotation.set(0, i * 0.7, 0);
    dummy.scale.setScalar(sc);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(tx, gy + 3.55 * sc, tz);
    dummy.rotation.set(0, i * 1.15, 0);
    dummy.scale.set(sc, sc * 1.18, sc);
    dummy.updateMatrix();
    crownInst.setMatrixAt(i, dummy.matrix);

    cVar.setHSL(0.3 + (tRand() - 0.5) * 0.05, 0.42, 0.28 + tRand() * 0.14);
    crownInst.setColorAt(i, cVar);
  });
  trunkInst.instanceMatrix.needsUpdate = true;
  crownInst.instanceMatrix.needsUpdate = true;
  if (crownInst.instanceColor) crownInst.instanceColor.needsUpdate = true;
  trunkInst.computeBoundingSphere();
  crownInst.computeBoundingSphere();
  crownInst.castShadow = !isSoftwareGl;
  root.add(trunkInst, crownInst);

  // Desert Sandstone Rocks & Mountain Boulders (InstancedMesh)
  const rockInst = new THREE.InstancedMesh(
    new THREE.DodecahedronGeometry(2.6, 0),
    new THREE.MeshStandardMaterial({
      color: 0x9c7b56,
      normalMap: dirtPbr.normalMap,
      normalScale: new THREE.Vector2(0.65, 0.65),
      roughness: 0.92,
    }),
    48
  );
  for (let i = 0; i < 48; i++) {
    const isDesert = i < 28;
    const rx = isDesert ? 355 + tRand() * 250 : 20 + tRand() * 340;
    const rz = isDesert ? -40 + tRand() * 340 : -620 + tRand() * 240;
    const gy = getTerrainHeight(rx, rz);
    const s = 0.7 + tRand() * 1.6;
    dummy.position.set(rx, gy + s * 0.8, rz);
    dummy.rotation.set(tRand() * 3, tRand() * 3, 0);
    dummy.scale.set(s * 1.2, s * 0.85, s);
    dummy.updateMatrix();
    rockInst.setMatrixAt(i, dummy.matrix);
  }
  rockInst.instanceMatrix.needsUpdate = true;
  rockInst.computeBoundingSphere();
  root.add(rockInst);

  colliderGrid.insertMany(colliders);

  // =========================================================================
  // 8. MISSION / RACE CHECKPOINT BEACON RING
  // =========================================================================
  const checkpointGroup = new THREE.Group();
  checkpointGroup.visible = false;
  root.add(checkpointGroup);

  const ringMat = new THREE.MeshStandardMaterial({
    color: 0x1fb8c9,
    emissive: 0x1fb8c9,
    emissiveIntensity: 1.8,
    roughness: 0.2,
  });
  const ringMesh = new THREE.Mesh(new THREE.TorusGeometry(3.8, 0.2, 12, 36), ringMat);
  ringMesh.rotation.x = Math.PI / 2;
  ringMesh.position.y = 0.3;
  checkpointGroup.add(ringMesh);

  const beamMat = new THREE.MeshBasicMaterial({
    color: 0x1fb8c9,
    transparent: true,
    opacity: 0.28,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const beamMesh = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.2, 24, 24, 1, true), beamMat);
  beamMesh.position.y = 12.0;
  checkpointGroup.add(beamMesh);

  return {
    root,
    colliderGrid,
    wallCollidersForCamera,
    roadMaterial,
    windowMaterials,
    lampBulbMaterial,
    oceanMaterial,
    stations: WORLD_STATIONS,
    buildings: WORLD_BUILDINGS,
    setCheckpoint(pos, isFinish = false) {
      if (!pos) {
        checkpointGroup.visible = false;
        return;
      }
      checkpointGroup.visible = true;
      const gy = getTerrainHeight(pos.x, pos.z);
      checkpointGroup.position.set(pos.x, gy, pos.z);
      const col = isFinish ? 0xf5c451 : 0x1fb8c9;
      ringMat.color.setHex(col);
      ringMat.emissive.setHex(col);
      beamMat.color.setHex(col);
    },
    update(elapsed, camX, camZ, quality) {
      // Chunk distance visibility streaming
      const streamDist =
        quality === 'low' ? 360 : quality === 'medium' ? 520 : quality === 'high' ? 700 : 940;
      const camChunkX = Math.floor(camX / CHUNK_SIZE);
      const camChunkZ = Math.floor(camZ / CHUNK_SIZE);
      const maxChunkRad = Math.ceil(streamDist / CHUNK_SIZE);

      chunks.forEach((ch) => {
        const dx = Math.abs(ch.cx - camChunkX);
        const dz = Math.abs(ch.cz - camChunkZ);
        ch.group.visible = dx <= maxChunkRad && dz <= maxChunkRad;
      });

      if (checkpointGroup.visible) {
        const pulse = 1.0 + Math.sin(elapsed * 4.5) * 0.06;
        ringMesh.scale.set(pulse, pulse, 1);
        beamMesh.rotation.y = elapsed * 1.1;
      }
    },
    dispose() {
      root.traverse((c) => {
        if (c instanceof THREE.Mesh) {
          c.geometry.dispose();
        }
      });
    },
  };
}
