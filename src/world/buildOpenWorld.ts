import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SpatialHashGrid, type SpatialAABB } from '../engine/spatialGrid';
import {
  createArchitecturalFacadePbrSet,
  createDirtRoadPbrSet,
  createIranianFacadePbrSet,
  createRunwayConcretePbrSet,
  createSidewalkPaverPbrSet,
  createTerrainDetailPbrSet,
} from '../scene/realisticTextures';
import {
  ASPHALT_UV_SCALE,
  computeWorldSpaceAsphaltUV,
  createGlobalAsphaltSystem,
} from '../scene/asphaltSystem';
import {
  DEFAULT_TERRAIN_NOISE_CONFIG,
  DIRT_ROAD_NOISE_CONFIG,
  attachTerrainProceduralNoise,
} from '../scene/proceduralSurfaceNoise';
import {
  createCrackedRockPbrSet,
  createSculptedBoulderGeometry,
} from '../scene/rockNormalMap';
import {
  attachArchitecturalCornerAO,
  createVehicleContactAOTexture,
} from '../scene/ambientOcclusion';
import {
  buildParkedCarModelCatalog,
  createParkedCarMaterialSet,
  mountInstancedParkedCarGroup,
  type ParkedCarModelId,
} from '../scene/highPolyParkedCars';
import type { GraphicsQuality } from '../types/game';
import {
  getRegionAt,
  getTerrainHeight,
  isOnPavedRoad,
  WORLD_RAMPS,
  WORLD_ROADS,
  WORLD_SPEED_BUMPS,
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
  syncAsphaltWetness: (
    roughness: number,
    metalness: number,
    envMapIntensity: number,
    puddleCoverage?: number,
    skyColor?: THREE.Color
  ) => void;
  setPlanarReflection: (state: import('../scene/planarRoadReflection').PlanarReflectionState | null) => void;
  getAsphaltMaterials: () => readonly THREE.MeshStandardMaterial[];
  windowMaterials: THREE.MeshStandardMaterial[];
  lampBulbMaterial: THREE.MeshStandardMaterial;
  oceanMaterial: THREE.MeshStandardMaterial;
  stations: WorldStationMarker[];
  buildings: BuildingFootprint[];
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

  // Mafi Neighborhood of Urmia (محله مافی ارومیه: بلوار رسالت، دستغیب، پیروزی، ساحلی + کوچه‌های متراکم و واقعی مافی)
  // West edge along Dastgheib Blvd
  { id: 'mafi-tower-nw', x: 152, z: -214, w: 18, d: 18, h: 22, color: 0xd9c2a3, style: 1, region: 'mafi_urmia' },
  { id: 'mafi-apt-nw2', x: 152, z: -178, w: 16, d: 20, h: 18, color: 0xe6dac8, style: 1, region: 'mafi_urmia' },
  { id: 'mafi-shop-sw1', x: 152, z: -116, w: 16, d: 16, h: 14, color: 0xdac7b0, style: 1, region: 'mafi_urmia' },
  { id: 'mafi-shop-sw2', x: 152, z: -92, w: 16, d: 14, h: 16, color: 0xe2d5c4, style: 0, region: 'mafi_urmia' },

  // Alley Block A: West of کوی شهید کوه‌کمری (x=184.4..199.2), North of کوی مروت (z=-230..-195.5)
  { id: 'mafi-res-nw-q1a', x: 191.8, z: -224.0, w: 14.8, d: 11.4, h: 14, color: 0xdecbb3, style: 1, region: 'mafi_urmia' },
  { id: 'mafi-res-nw-q1b', x: 191.8, z: -211.8, w: 14.8, d: 11.4, h: 17, color: 0xe6d9c6, style: 0, region: 'mafi_urmia' },
  { id: 'mafi-res-nw-q1c', x: 191.8, z: -200.5, w: 14.8, d: 9.8, h: 13, color: 0xd4ba9b, style: 1, region: 'mafi_urmia' },

  // Alley Block B: West of کوی شهید کوه‌کمری, South of کوی مروت (z=-184.8..-149.6)
  { id: 'mafi-res-nw-q2a', x: 191.8, z: -179.6, w: 14.8, d: 10.2, h: 16, color: 0xd7bfa2, style: 1, region: 'mafi_urmia' },
  { id: 'mafi-res-nw-q2b', x: 191.8, z: -168.0, w: 14.8, d: 11.6, h: 13, color: 0xe4d6c4, style: 0, region: 'mafi_urmia' },
  { id: 'mafi-shop-nw-q2c', x: 191.8, z: -155.4, w: 14.8, d: 11.6, h: 15, color: 0xd9c2a5, style: 1, region: 'mafi_urmia' },

  // Alley Block C: Between کوی شهید کوه‌کمری & پیروزی (flanking gas-mafi & مسجد امام حسین)
  { id: 'mafi-c-top', x: 219.0, z: -225.8, w: 16.2, d: 8.6, h: 16, color: 0xe1d3bf, style: 1, region: 'mafi_urmia' },
  { id: 'mafi-c-north1', x: 219.0, z: -201.0, w: 16.2, d: 9.8, h: 14, color: 0xd6bfa2, style: 1, region: 'mafi_urmia' },
  { id: 'mafi-c-morovvat-edge', x: 219.0, z: -182.1, w: 15.8, d: 5.2, h: 10, color: 0xe5d8c6, style: 0, region: 'mafi_urmia' },
  { id: 'mafi-c-south1', x: 219.0, z: -156.0, w: 16.2, d: 11.2, h: 15, color: 0xd9c6ae, style: 1, region: 'mafi_urmia' },

  // Alley Block D: Between پیروزی & کوی ۴ مافی (x=242.6..258.6)
  { id: 'mafi-res-ne1a', x: 250.6, z: -224.2, w: 16.0, d: 11.2, h: 18, color: 0xd6b898, style: 1, region: 'mafi_urmia' },
  { id: 'mafi-res-ne1b', x: 250.6, z: -212.0, w: 16.0, d: 11.2, h: 14, color: 0xe5dac8, style: 0, region: 'mafi_urmia' },
  { id: 'mafi-res-ne1c', x: 250.6, z: -200.4, w: 16.0, d: 9.8, h: 16, color: 0xd8c1a5, style: 1, region: 'mafi_urmia' },
  { id: 'mafi-res-ne1d', x: 250.6, z: -179.6, w: 16.0, d: 10.2, h: 15, color: 0xe3d6c4, style: 1, region: 'mafi_urmia' },
  { id: 'mafi-res-ne1e', x: 250.6, z: -168.0, w: 16.0, d: 11.4, h: 18, color: 0xd5bc9e, style: 0, region: 'mafi_urmia' },
  { id: 'mafi-res-ne1f', x: 250.6, z: -155.4, w: 16.0, d: 11.4, h: 14, color: 0xe2d3bf, style: 1, region: 'mafi_urmia' },

  // Alley Block E: Between کوی ۴ مافی & خیابان ساحلی شهرچای (x=269.4..281.8)
  { id: 'mafi-res-ne2a', x: 275.6, z: -224.2, w: 12.4, d: 11.2, h: 16, color: 0xd4b692, style: 1, region: 'mafi_urmia' },
  { id: 'mafi-res-ne2b', x: 275.6, z: -212.0, w: 12.4, d: 11.2, h: 14, color: 0xe6dac9, style: 0, region: 'mafi_urmia' },
  { id: 'mafi-res-ne2c', x: 275.6, z: -200.4, w: 12.4, d: 9.8, h: 17, color: 0xdac4a8, style: 1, region: 'mafi_urmia' },
  { id: 'mafi-res-ne2d', x: 275.6, z: -179.6, w: 12.4, d: 10.2, h: 15, color: 0xe5d8c7, style: 1, region: 'mafi_urmia' },
  { id: 'mafi-res-ne2e', x: 275.6, z: -168.0, w: 12.4, d: 11.4, h: 13, color: 0xd7bfa2, style: 0, region: 'mafi_urmia' },
  { id: 'mafi-res-ne2f', x: 275.6, z: -155.4, w: 12.4, d: 11.4, h: 16, color: 0xe2d5c4, style: 1, region: 'mafi_urmia' },

  // Alley Block F: South of خیابان مافی — lining کوی ۲ مافی & کوی نهم پیروزی
  { id: 'mafi-shop-c1a', x: 191.8, z: -125.6, w: 14.8, d: 9.6, h: 14, color: 0xdecbb5, style: 1, region: 'mafi_urmia' },
  { id: 'mafi-shop-c1b', x: 191.8, z: -116.8, w: 14.8, d: 6.8, h: 12, color: 0xe5d9c8, style: 0, region: 'mafi_urmia' },
  { id: 'mafi-shop-c2a', x: 218.8, z: -124.2, w: 16.2, d: 9.2, h: 16, color: 0xe4d9c9, style: 0, region: 'mafi_urmia' },
  { id: 'mafi-shop-c2b', x: 218.8, z: -116.2, w: 16.2, d: 5.8, h: 13, color: 0xd8c3aa, style: 1, region: 'mafi_urmia' },
  { id: 'mafi-res-sw1a', x: 191.8, z: -97.6, w: 14.8, d: 10.2, h: 15, color: 0xd9c7b2, style: 1, region: 'mafi_urmia' },
  { id: 'mafi-res-sw1b', x: 191.8, z: -86.2, w: 14.8, d: 10.6, h: 13, color: 0xe3d6c4, style: 0, region: 'mafi_urmia' },
  { id: 'mafi-res-se1a', x: 218.8, z: -97.6, w: 16.2, d: 10.2, h: 15, color: 0xd8c3ab, style: 1, region: 'mafi_urmia' },
  { id: 'mafi-res-se1b', x: 218.8, z: -86.2, w: 16.2, d: 10.6, h: 17, color: 0xe4d8c6, style: 0, region: 'mafi_urmia' },

  // South of Farhang Blvd
  { id: 'mafi-s1', x: 204, z: -44, w: 24, d: 18, h: 16, color: 0xd6c6b2, style: 1, region: 'mafi_urmia' },
  { id: 'mafi-s2', x: 262, z: -44, w: 22, d: 18, h: 15, color: 0xd9cebe, style: 0, region: 'mafi_urmia' },
];

export const WORLD_STATIONS: WorldStationMarker[] = [
  { id: 'gas-commercial', kind: 'gas', name: 'پمپ بنزین تجاری', x: -32, z: -30, radius: 9.0 },
  { id: 'gas-mafi', kind: 'gas', name: 'جایگاه سوخت بلوار رسالت (مافی)', x: 219, z: -214, radius: 9.5 },
  { id: 'gas-highway', kind: 'gas', name: 'جایگاه سوخت بزرگراه', x: -120, z: 196, radius: 9.5 },
  { id: 'gas-desert', kind: 'gas', name: 'جایگاه سوخت جاده کویر', x: 346, z: 120, radius: 9.5 },
  { id: 'garage-home', kind: 'garage', name: 'گاراژ حیاط (خانه)', x: 0, z: 0, radius: 7.5 },
  { id: 'garage-mafi', kind: 'garage', name: 'تعمیرگاه تخصصی مافی ارومیه', x: 152, z: -45, radius: 9.0 },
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
  const vegInstanced: { mesh: THREE.InstancedMesh; fullCount: number; minCount: number }[] = [];
  let activeChunkCount = 0;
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
    } else if (x > 298.5 && x < 309.5 && z > -270 && z < 195 && y < -0.15) {
      cTmp.setHex(0x4b5c5b); // Shahar Chay wet cobblestone riverbed
    } else if (x >= 244 && x <= 280 && z >= -128 && z <= -84) {
      cTmp.setHex(0x3f6e3a); // Boosetan Niayesh lush grass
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
    } else if (reg === 'mafi_urmia') {
      cTmp.setHex(0x5a564f); // Warm Iranian stone/paver earth tone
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
  const terrainMat = attachTerrainProceduralNoise(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: terrainDetail.map,
      normalMap: terrainDetail.normalMap,
      normalScale: new THREE.Vector2(1.05, 1.05),
      roughnessMap: terrainDetail.roughnessMap,
      roughness: 0.94,
      metalness: 0.02,
    }),
    { ...DEFAULT_TERRAIN_NOISE_CONFIG, variantId: 'ow-terrain' }
  );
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
  const asphaltSystem = createGlobalAsphaltSystem(anisotropy);
  const roadMaterial = new THREE.MeshStandardMaterial({
    color: 0xf4eee6,
    map: asphaltSystem.map,
    normalMap: asphaltSystem.normalMap,
    normalScale: new THREE.Vector2(0.48, 0.48),
    roughnessMap: asphaltSystem.roughnessMap,
    roughness: 1.0,
    metalness: 0.04,
    envMapIntensity: 1.1,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  asphaltSystem.enhanceMaterial(roadMaterial, {
    variantId: 'open-world-main',
    macroStrength: 0.44,
    wearStrength: 0.36,
    roughnessVar: 0.14,
    tintStrength: 0.85,
  });

  const dirtPbr = createDirtRoadPbrSet(anisotropy);
  const dirtRoadMat = attachTerrainProceduralNoise(
    new THREE.MeshStandardMaterial({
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
    }),
    DIRT_ROAD_NOISE_CONFIG
  );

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

      // Continuous metric world-space UVs prevent any stretching across 100m..1040m roads
      if (mat === roadMaterial) {
        const [uVal, vVal] = computeWorldSpaceAsphaltUV(wx, wz, ASPHALT_UV_SCALE);
        uvAttr.setXY(i, uVal, vVal);
      } else {
        const alongMeters = (axis === 'x' ? lx : lz) + length * 0.5;
        const acrossNorm = (axis === 'x' ? lz : lx) / width + 0.5;
        const uVal = isRunway ? acrossNorm : acrossNorm * Math.max(1, width / 10.5);
        const vVal = alongMeters * (isRunway ? 0.045 : 0.095);
        uvAttr.setXY(i, uVal, vVal);
      }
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
    if (r.kind === 'dirt_road' || r.kind === 'alley') continue;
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
    createIranianFacadePbrSet(anisotropy, 105, true), // Iranian warm brick + shop shutters (Mafi Urmia)
    createIranianFacadePbrSet(anisotropy, 211, false), // Iranian travertine stone + shop shutters (Mafi Urmia)
  ];
  const facadeTints = [0xd6e1ec, 0xc4d4e0, 0xe8dfd2, 0xd8cab8, 0xf2e8dc, 0xf0e9de];
  const windowMaterials: THREE.MeshStandardMaterial[] = facadeSets.map((tex, idx) =>
    attachArchitecturalCornerAO(
      new THREE.MeshStandardMaterial({
        color: facadeTints[idx],
        map: tex.map,
        normalMap: tex.normalMap,
        normalScale: new THREE.Vector2(0.75, 0.75),
        roughnessMap: tex.roughnessMap,
        emissive: new THREE.Color(0xffe0a8),
        emissiveMap: tex.emissiveMap,
        emissiveIntensity: 0.08,
        roughness: idx < 2 ? 0.68 : 0.86,
        metalness: idx < 2 ? 0.32 : 0.06,
      }),
      {
        minAo: 0.46,
        baseFadeUv: 0.14,
        topCreaseStrength: 0.12,
        edgeCreaseStrength: 0.10,
        variantId: `ow-bldg-${idx}`,
      }
    )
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

    const swPad = b.region === 'mafi_urmia' ? 1.8 : 4.4;
    const sw = new THREE.Mesh(new THREE.BoxGeometry(b.w + swPad, 0.14, b.d + swPad), sidewalkMat);
    sw.position.set(b.x, groundY + 0.01, b.z);
    sw.receiveShadow = true;
    chunk.add(sw);

    const matIdx =
      b.region === 'mafi_urmia'
        ? b.style === 0
          ? 5
          : 4 + (bi % 2)
        : b.style === 0
          ? bi % 2
          : 2 + (bi % 2);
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
  // 6B. MAFI URMIA LANDMARKS: SHAHAR CHAY RIVER, BRIDGES, MOSQUE, PARK, SIGNS
  // =========================================================================
  const makePersianSignMaterial = (
    bgHex: string,
    borderHex: string,
    textHex: string,
    title: string,
    subtitle?: string
  ): THREE.MeshStandardMaterial => {
    const cvs = document.createElement('canvas');
    cvs.width = 512;
    cvs.height = subtitle ? 160 : 128;
    const c = cvs.getContext('2d')!;
    c.fillStyle = bgHex;
    c.fillRect(0, 0, cvs.width, cvs.height);
    c.strokeStyle = borderHex;
    c.lineWidth = 8;
    c.strokeRect(6, 6, cvs.width - 12, cvs.height - 12);
    c.fillStyle = textHex;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = 'bold 42px Tahoma, Arial, sans-serif';
    c.fillText(title, cvs.width / 2, subtitle ? cvs.height * 0.38 : cvs.height * 0.5);
    if (subtitle) {
      c.font = 'bold 26px Tahoma, Arial, sans-serif';
      c.fillStyle = '#e2f1ff';
      c.fillText(subtitle, cvs.width / 2, cvs.height * 0.74);
    }
    const tex = new THREE.CanvasTexture(cvs);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = Math.min(8, anisotropy);
    return new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.38,
      metalness: 0.08,
      emissive: new THREE.Color(bgHex),
      emissiveMap: tex,
      emissiveIntensity: 0.18,
    });
  };

  // Shahar Chay River Channel Water, Stone Embankments & 4 Road Bridges
  const shaharChayGroup = getChunkGroup(304, -140);
  const riverWaterMat = new THREE.MeshPhysicalMaterial({
    color: 0x167892,
    normalMap: oceanRippleNormal,
    normalScale: new THREE.Vector2(0.24, 0.24),
    roughness: 0.12,
    metalness: 0.18,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
    envMapIntensity: 1.35,
  });
  const riverRibbon = new THREE.Mesh(new THREE.PlaneGeometry(9.6, 456), riverWaterMat);
  riverRibbon.rotation.x = -Math.PI / 2;
  riverRibbon.position.set(304, -0.32, -37);
  riverRibbon.receiveShadow = true;
  shaharChayGroup.add(riverRibbon);

  const embankmentMat = new THREE.MeshStandardMaterial({
    color: 0x7b756b,
    map: sidewalkPbr.map,
    normalMap: sidewalkPbr.normalMap,
    roughness: 0.9,
  });
  const bankWest = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.4, 460), embankmentMat);
  bankWest.position.set(298.8, -0.55, -37);
  const bankEast = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.4, 460), embankmentMat);
  bankEast.position.set(309.2, -0.55, -37);
  shaharChayGroup.add(bankWest, bankEast);

  // 4 Shahar Chay Concrete & Steel Bridges (z = -240, -140, -72, -16)
  const bridgeRailMat = new THREE.MeshStandardMaterial({ color: 0x14b8a6, metalness: 0.45, roughness: 0.4 });
  const bridgeSpecs: [number, number][] = [
    [-240, 16.4],
    [-140, 16.4],
    [-72, 14.4],
    [-16, 14.4],
  ];
  for (const [bz, bw] of bridgeSpecs) {
    const bChunk = getChunkGroup(304, bz);
    const deck = new THREE.Mesh(new THREE.BoxGeometry(12.2, 0.35, bw), embankmentMat);
    deck.position.set(304, -0.14, bz);
    deck.receiveShadow = true;
    bChunk.add(deck);
    for (const side of [-1, 1]) {
      const rz = bz + side * (bw * 0.5 + 0.15);
      const rail = new THREE.Mesh(new THREE.BoxGeometry(12.2, 0.85, 0.28), bridgeRailMat);
      rail.position.set(304, 0.45, rz);
      bChunk.add(rail);
      colliders.push({
        id: `shahar-bridge-rail-${bz}-${side}`,
        minX: 297.9,
        maxX: 310.1,
        minZ: rz - 0.25,
        maxZ: rz + 0.25,
      });
    }
  }

  // Meydan Saheli Mafi Roundabout (میدان ساحلی مافی at 290, -140)
  const saheliChunk = getChunkGroup(290, -140);
  const roundaboutCurb = new THREE.Mesh(new THREE.CylinderGeometry(4.3, 4.5, 0.32, 28), sidewalkMat);
  roundaboutCurb.position.set(290, 0.16, -140);
  roundaboutCurb.receiveShadow = true;
  const roundaboutLawn = new THREE.Mesh(
    new THREE.CylinderGeometry(3.85, 3.85, 0.36, 24),
    new THREE.MeshStandardMaterial({ color: 0x3b783c, roughness: 0.9 })
  );
  roundaboutLawn.position.set(290, 0.19, -140);
  const roundaboutPool = new THREE.Mesh(
    new THREE.CylinderGeometry(2.5, 2.5, 0.42, 22),
    new THREE.MeshPhysicalMaterial({ color: 0x1ea8c7, roughness: 0.1, clearcoat: 1.0 })
  );
  roundaboutPool.position.set(290, 0.24, -140);
  const monumentBase = new THREE.Mesh(
    new THREE.CylinderGeometry(0.65, 1.05, 3.6, 8),
    new THREE.MeshStandardMaterial({ color: 0xe5dfd4, roughness: 0.45, metalness: 0.15 })
  );
  monumentBase.position.set(290, 2.0, -140);
  monumentBase.castShadow = !isSoftwareGl;
  const monumentSpire = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.85, 0),
    new THREE.MeshStandardMaterial({
      color: 0x14b8a6,
      emissive: 0x0d9488,
      emissiveIntensity: 0.45,
      metalness: 0.65,
      roughness: 0.25,
    })
  );
  monumentSpire.position.set(290, 4.4, -140);
  saheliChunk.add(roundaboutCurb, roundaboutLawn, roundaboutPool, monumentBase, monumentSpire);
  colliders.push({ id: 'mafi-saheli-roundabout', minX: 286.0, maxX: 294.0, minZ: -144.0, maxZ: -136.0 });

  // Chahar-Rah Mafi Overhead Green Highway Gantry & Signal Sign (175, -240)
  const lampPoleMat = new THREE.MeshStandardMaterial({ color: 0x31363d, metalness: 0.65, roughness: 0.4 });
  const chaharRahChunk = getChunkGroup(175, -240);
  const gantryPoleL = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 6.2, 8), lampPoleMat);
  gantryPoleL.position.set(175, 3.1, -249.2);
  const gantryPoleR = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 6.2, 8), lampPoleMat);
  gantryPoleR.position.set(175, 3.1, -230.8);
  const gantryBeam = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.32, 18.8), lampPoleMat);
  gantryBeam.position.set(175, 6.1, -240);
  const mafiGantryMat = makePersianSignMaterial(
    '#0b5d3b',
    '#ffffff',
    '#ffffff',
    'چهارراه مافی  |  بلوار رسالت',
    'خیابان دستغیب  ⬇  |  میدان ساحلی مافی  ➔'
  );
  const gantryBoard = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.1, 8.6), [
    lampPoleMat,
    mafiGantryMat,
    lampPoleMat,
    lampPoleMat,
    lampPoleMat,
    mafiGantryMat,
  ]);
  gantryBoard.position.set(175, 5.8, -240);
  chaharRahChunk.add(gantryPoleL, gantryPoleR, gantryBeam, gantryBoard);
  colliders.push(
    { id: 'mafi-gantry-l', minX: 174.6, maxX: 175.4, minZ: -249.6, maxZ: -248.8 },
    { id: 'mafi-gantry-r', minX: 174.6, maxX: 175.4, minZ: -231.2, maxZ: -230.4 }
  );

  // Mafi Street Shop, Civic & Named Alley Signage (تابلوهای واقعی خیابان‌ها و کوچه‌های محله مافی)
  const signConfigs: { x: number; z: number; yaw: number; bg: string; title: string; sub?: string; w?: number }[] = [
    { x: 192, z: -130.2, yaw: Math.PI, bg: '#1e3a8a', title: 'مجتمع تجاری مافی', sub: 'کافه و خدمات خودرو ارومیه' },
    { x: 219, z: -130.2, yaw: Math.PI, bg: '#7c2d12', title: 'نانوایی سنگک مافی', sub: 'سوپرمارکت نیایش و شیرینی‌سرا' },
    { x: 262, z: -130.2, yaw: Math.PI, bg: '#065f46', title: 'بوستان نیایش (محله مافی)', sub: 'فضای سبز و پیاده‌رو محله' },
    { x: 279, z: -130.2, yaw: -Math.PI / 2, bg: '#0f4c81', title: 'میدان ساحلی مافی', sub: 'پل رودخانه شهرچای ارومیه' },
    // Named Mafi Alley Corner Signs
    { x: 183.5, z: -185.2, yaw: -Math.PI / 2, bg: '#1d4ed8', title: 'کوی مروت', sub: 'منطقه ۴ ارومیه - محله مافی', w: 2.7 },
    { x: 200.2, z: -149.0, yaw: Math.PI, bg: '#1d4ed8', title: 'کوی شهید کوه‌کمری', sub: 'خیابان مافی', w: 2.8 },
    { x: 259.4, z: -149.0, yaw: Math.PI, bg: '#1d4ed8', title: 'کوی ۴ مافی', sub: 'خیابان پیروزی - مافی', w: 2.6 },
    { x: 228.0, z: -103.5, yaw: Math.PI / 2, bg: '#1d4ed8', title: 'کوی نهم پیروزی', sub: 'محله مافی ارومیه', w: 2.7 },
    { x: 200.2, z: -130.8, yaw: 0, bg: '#1d4ed8', title: 'کوی ۲ مافی', sub: 'خیابان فرهنگ', w: 2.6 },
  ];
  for (let si = 0; si < signConfigs.length; si++) {
    const sc = signConfigs[si];
    const sch = getChunkGroup(sc.x, sc.z);
    const sMat = makePersianSignMaterial(sc.bg, '#e2e8f0', '#ffffff', sc.title, sc.sub);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 3.0, 7), lampPoleMat);
    post.position.set(sc.x, 1.5, sc.z);
    const board = new THREE.Mesh(new THREE.BoxGeometry(sc.w ?? 3.6, 1.05, 0.11), [
      lampPoleMat, lampPoleMat, lampPoleMat, lampPoleMat, sMat, sMat,
    ]);
    board.position.set(sc.x, 3.05, sc.z);
    board.rotation.y = sc.yaw;
    sch.add(post, board);
    colliders.push({ id: `mafi-sign-${si}`, minX: sc.x - 0.3, maxX: sc.x + 0.3, minZ: sc.z - 0.3, maxZ: sc.z + 0.3 });
  }

  // Authentic Mafi Residential Alley Architecture: Gutters (جوی آب), Courtyard Walls, Iron Gates, Steel Bridges, Corner Shops & Parked Cars
  const alleyCurbMat = new THREE.MeshStandardMaterial({ color: 0xbcb6aa, roughness: 0.88 });
  const alleyGutterMat = new THREE.MeshStandardMaterial({ color: 0x4b5158, roughness: 0.92 });
  const steelBridgeMat = new THREE.MeshStandardMaterial({ color: 0x3b444e, roughness: 0.45, metalness: 0.65 });
  const yardWallMat = new THREE.MeshStandardMaterial({ color: 0xdacbb8, roughness: 0.86 });
  const yardBrickTrimMat = new THREE.MeshStandardMaterial({ color: 0xa66a46, roughness: 0.82 });
  const yardGateMat = new THREE.MeshStandardMaterial({ color: 0x20262e, roughness: 0.48, metalness: 0.6 });
  const shutterMat = new THREE.MeshStandardMaterial({ color: 0x9aa2ab, roughness: 0.55, metalness: 0.42 });
  const plaqueMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.4, emissive: 0x1e40af, emissiveIntensity: 0.15 });
  const speedBumpYellowMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.55 });
  const speedBumpBlackMat = new THREE.MeshStandardMaterial({ color: 0x1e2228, roughness: 0.65 });

  // Continuous Sidewalk Curbs + Concrete Drainage Gutters (جوی آب بتنی) along all 5 Mafi alleys
  const alleyChannelSegments: { axis: 'x' | 'z'; coord: number; halfW: number; min: number; max: number }[] = [
    // کوی مروت (split cleanly by street/alley intersections)
    { axis: 'x', coord: -190, halfW: 4.0, min: 183.5, max: 200.2 },
    { axis: 'x', coord: -190, halfW: 4.0, min: 209.8, max: 228.2 },
    { axis: 'x', coord: -190, halfW: 4.0, min: 241.8, max: 259.4 },
    { axis: 'x', coord: -190, halfW: 4.0, min: 268.6, max: 282.8 },
    // کوی نهم پیروزی
    { axis: 'x', coord: -108, halfW: 3.75, min: 183.5, max: 200.4 },
    { axis: 'x', coord: -108, halfW: 3.75, min: 209.6, max: 228.2 },
    // کوی شهید کوه‌کمری
    { axis: 'z', coord: 205, halfW: 4.0, min: -231.0, max: -194.8 },
    { axis: 'z', coord: 205, halfW: 4.0, min: -185.2, max: -149.0 },
    // کوی ۴ مافی
    { axis: 'z', coord: 264, halfW: 3.75, min: -231.0, max: -194.8 },
    { axis: 'z', coord: 264, halfW: 3.75, min: -185.2, max: -149.0 },
    // کوی ۲ مافی
    { axis: 'z', coord: 205, halfW: 3.75, min: -131.0, max: -112.4 },
    { axis: 'z', coord: 205, halfW: 3.75, min: -103.6, max: -80.0 },
  ];

  const gutterPieces: THREE.Matrix4[] = [];
  const curbPieces: THREE.Matrix4[] = [];
  const bridgePieces: THREE.Matrix4[] = [];

  for (const seg of alleyChannelSegments) {
    const len = seg.max - seg.min;
    const mid = (seg.min + seg.max) * 0.5;
    for (const side of [-1, 1]) {
      const rotY = seg.axis === 'x' ? 0 : Math.PI / 2;
      // Gutter trough right inside alley curb edge
      const gutterOffset = seg.halfW - 0.24;
      dummy.position.set(
        seg.axis === 'x' ? mid : seg.coord + side * gutterOffset,
        0.048,
        seg.axis === 'x' ? seg.coord + side * gutterOffset : mid
      );
      dummy.rotation.set(0, rotY, 0);
      dummy.scale.set(len, 1, 1);
      dummy.updateMatrix();
      gutterPieces.push(dummy.matrix.clone());

      // Raised concrete alley curb + pedestrian strip outside road width
      const curbOffset = seg.halfW + 0.55;
      dummy.position.set(
        seg.axis === 'x' ? mid : seg.coord + side * curbOffset,
        0.10,
        seg.axis === 'x' ? seg.coord + side * curbOffset : mid
      );
      dummy.rotation.set(0, rotY, 0);
      dummy.scale.set(len, 1, 1);
      dummy.updateMatrix();
      curbPieces.push(dummy.matrix.clone());

      // Steel parking bridge (پل آهنی پارکینگ) centered on the segment driveway gate
      dummy.position.set(
        seg.axis === 'x' ? mid : seg.coord + side * (seg.halfW - 0.16),
        0.075,
        seg.axis === 'x' ? seg.coord + side * (seg.halfW - 0.16) : mid
      );
      dummy.rotation.set(0, rotY, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      bridgePieces.push(dummy.matrix.clone());
    }
  }

  const mafiAlleyChunk = getChunkGroup(215, -170);
  const gutterInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.045, 0.44), alleyGutterMat, gutterPieces.length);
  gutterPieces.forEach((m, i) => gutterInst.setMatrixAt(i, m));
  gutterInst.instanceMatrix.needsUpdate = true;
  gutterInst.computeBoundingSphere();

  const curbInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.2, 1.05), alleyCurbMat, curbPieces.length);
  curbPieces.forEach((m, i) => curbInst.setMatrixAt(i, m));
  curbInst.instanceMatrix.needsUpdate = true;
  curbInst.receiveShadow = true;
  curbInst.computeBoundingSphere();

  const bridgeInst = new THREE.InstancedMesh(new THREE.BoxGeometry(3.4, 0.075, 0.72), steelBridgeMat, bridgePieces.length);
  bridgePieces.forEach((m, i) => bridgeInst.setMatrixAt(i, m));
  bridgeInst.instanceMatrix.needsUpdate = true;
  bridgeInst.computeBoundingSphere();

  mafiAlleyChunk.add(gutterInst, curbInst, bridgeInst);

  // Residential Courtyard Garden Walls, Brick Coping, Dark Iron Parking Gates & Blue House Plaques
  const yardWallSpecs: { x: number; z: number; len: number; yaw: number }[] = [
    // کوی مروت walls (both N & S curbs)
    { x: 191.8, z: -194.8, len: 14.4, yaw: 0 },
    { x: 191.8, z: -185.2, len: 14.4, yaw: 0 },
    { x: 219.0, z: -194.8, len: 15.2, yaw: 0 },
    { x: 219.0, z: -185.2, len: 15.2, yaw: 0 },
    { x: 250.6, z: -194.8, len: 15.4, yaw: 0 },
    { x: 250.6, z: -185.2, len: 15.4, yaw: 0 },
    { x: 275.6, z: -194.8, len: 12.2, yaw: 0 },
    { x: 275.6, z: -185.2, len: 12.2, yaw: 0 },
    // کوی نهم پیروزی walls
    { x: 191.8, z: -112.4, len: 14.4, yaw: 0 },
    { x: 191.8, z: -103.6, len: 14.4, yaw: 0 },
    { x: 218.8, z: -112.4, len: 15.6, yaw: 0 },
    { x: 218.8, z: -103.6, len: 15.6, yaw: 0 },
    // کوی شهید کوه‌کمری walls (W & E sides)
    { x: 200.2, z: -212.0, len: 28.0, yaw: Math.PI / 2 },
    { x: 200.2, z: -168.0, len: 28.0, yaw: Math.PI / 2 },
    { x: 209.8, z: -166.5, len: 22.0, yaw: Math.PI / 2 },
    // کوی ۴ مافی walls (W & E sides)
    { x: 259.4, z: -212.0, len: 28.0, yaw: Math.PI / 2 },
    { x: 268.6, z: -212.0, len: 28.0, yaw: Math.PI / 2 },
    { x: 259.4, z: -168.0, len: 28.0, yaw: Math.PI / 2 },
    { x: 268.6, z: -168.0, len: 28.0, yaw: Math.PI / 2 },
    // کوی ۲ مافی walls (W & E sides)
    { x: 200.4, z: -93.0, len: 18.0, yaw: Math.PI / 2 },
    { x: 209.6, z: -93.0, len: 18.0, yaw: Math.PI / 2 },
  ];
  for (let yi = 0; yi < yardWallSpecs.length; yi++) {
    const yw = yardWallSpecs[yi];
    const ych = getChunkGroup(yw.x, yw.z);
    const wallGrp = new THREE.Group();
    wallGrp.position.set(yw.x, 0, yw.z);
    wallGrp.rotation.y = yw.yaw;

    const wMesh = new THREE.Mesh(new THREE.BoxGeometry(yw.len, 2.25, 0.36), yardWallMat);
    wMesh.position.y = 1.12;
    wMesh.castShadow = !isSoftwareGl;
    wMesh.receiveShadow = true;
    const coping = new THREE.Mesh(new THREE.BoxGeometry(yw.len + 0.14, 0.18, 0.50), yardBrickTrimMat);
    coping.position.y = 2.3;
    const gate = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.15, 0.44), yardGateMat);
    gate.position.y = 1.07;
    const plaque = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.28, 0.48), plaqueMat);
    plaque.position.set(2.1, 1.85, 0);
    wallGrp.add(wMesh, coping, gate, plaque);
    ych.add(wallGrp);

    const halfX = Math.abs(Math.cos(yw.yaw)) * yw.len * 0.5 + 0.28;
    const halfZ = Math.abs(Math.sin(yw.yaw)) * yw.len * 0.5 + 0.28;
    colliders.push({
      id: `mafi-yard-wall-${yi}`,
      minX: yw.x - halfX,
      maxX: yw.x + halfX,
      minZ: yw.z - halfZ,
      maxZ: yw.z + halfZ,
    });
  }

  // Corner Neighborhood Shopfronts at Mafi Alley Entrances (مغازه‌های سر کوچه با کرکره و سایبان)
  const cornerShops: { x: number; z: number; yaw: number; awningColor: number; title: string }[] = [
    { x: 184.0, z: -161.5, yaw: -Math.PI / 2, awningColor: 0x0f766e, title: 'سوپرمارکت کوه کمری' },
    { x: 218.8, z: -129.2, yaw: Math.PI, awningColor: 0xb45309, title: 'نانوایی و شیرینی مافی' },
    { x: 250.6, z: -195.0, yaw: 0, awningColor: 0x1d4ed8, title: 'الکتریکی و لوازم مافی' },
    { x: 191.8, z: -112.9, yaw: 0, awningColor: 0x991b1b, title: 'قصابی و پروتئینی مافی' },
  ];
  for (const cs of cornerShops) {
    const ch = getChunkGroup(cs.x, cs.z);
    const shopGrp = new THREE.Group();
    shopGrp.position.set(cs.x, 0, cs.z);
    shopGrp.rotation.y = cs.yaw;

    const shutter = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.7, 0.16), shutterMat);
    shutter.position.set(0, 1.35, 0);
    const awning = new THREE.Mesh(
      new THREE.BoxGeometry(4.6, 0.18, 1.25),
      new THREE.MeshStandardMaterial({ color: cs.awningColor, roughness: 0.65 })
    );
    awning.position.set(0, 2.85, 0.52);
    awning.rotation.x = 0.22;
    const fasciaMat = makePersianSignMaterial('#111827', '#f59e0b', '#ffffff', cs.title);
    const fascia = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.72, 0.18), fasciaMat);
    fascia.position.set(0, 3.42, 0.14);
    shopGrp.add(shutter, awning, fascia);
    ch.add(shopGrp);
  }

  // Alley Utility Poles (تیر برق بتنی داخل کوچه‌ها) & Curb-Parked Neighborhood Cars
  const alleyPoleSpots: [number, number][] = [
    [188, -194.3], [216, -185.7], [248, -194.3], [274, -185.7],
    [200.7, -218], [209.3, -166], [260.0, -216], [268.0, -166],
    [188, -112.0], [216, -104.0], [200.9, -92],
  ];
  const alleyPoleInst = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.11, 0.15, 6.2, 7),
    alleyCurbMat,
    alleyPoleSpots.length
  );
  alleyPoleSpots.forEach(([px, pz], i) => {
    dummy.position.set(px, 3.1, pz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    alleyPoleInst.setMatrixAt(i, dummy.matrix);
    colliders.push({ id: `mafi-pole-${i}`, minX: px - 0.24, maxX: px + 0.24, minZ: pz - 0.24, maxZ: pz + 0.24 });
  });
  alleyPoleInst.instanceMatrix.needsUpdate = true;
  alleyPoleInst.computeBoundingSphere();
  mafiAlleyChunk.add(alleyPoleInst);

  // High-poly curb-parked Iranian sedans (Peugeot 405 GLX & classic Paykan 1600) tucked along Mafi alley edges
  const parkedCarSpots: { x: number; z: number; yaw: number; colorIdx: number; modelId: ParkedCarModelId }[] = [
    { x: 193.5, z: -187.25, yaw: Math.PI / 2, colorIdx: 0, modelId: 'peugeot_405' }, // کوی مروت (South curb)
    { x: 253.0, z: -192.75, yaw: -Math.PI / 2, colorIdx: 1, modelId: 'paykan' }, // کوی مروت (North curb)
    { x: 202.25, z: -171.0, yaw: 0, colorIdx: 3, modelId: 'paykan' }, // کوی شهید کوه‌کمری (West curb)
    { x: 266.6, z: -206.0, yaw: Math.PI, colorIdx: 4, modelId: 'peugeot_405' }, // کوی ۴ مافی (East curb)
    { x: 215.5, z: -105.4, yaw: Math.PI / 2, colorIdx: 5, modelId: 'paykan' }, // کوی نهم پیروزی (Taxi Saffron)
  ];
  const parkedCatalog = buildParkedCarModelCatalog();
  const parkedMats = createParkedCarMaterialSet(isSoftwareGl);
  mountInstancedParkedCarGroup(
    mafiAlleyChunk,
    parkedCatalog.peugeot_405,
    parkedMats,
    parkedCarSpots
      .filter((pc) => pc.modelId === 'peugeot_405')
      .map((pc) => ({ x: pc.x, y: 0, z: pc.z, yaw: pc.yaw, colorIdx: pc.colorIdx })),
    !isSoftwareGl
  );
  mountInstancedParkedCarGroup(
    mafiAlleyChunk,
    parkedCatalog.paykan,
    parkedMats,
    parkedCarSpots
      .filter((pc) => pc.modelId === 'paykan')
      .map((pc) => ({ x: pc.x, y: 0, z: pc.z, yaw: pc.yaw, colorIdx: pc.colorIdx })),
    !isSoftwareGl
  );
  parkedCarSpots.forEach((pc, idx) => {
    const isX = Math.abs(Math.sin(pc.yaw)) > 0.7;
    const hw = isX ? 2.15 : 0.88;
    const hd = isX ? 0.88 : 2.15;
    colliders.push({
      id: `mafi-parked-car-${idx}`,
      minX: pc.x - hw,
      maxX: pc.x + hw,
      minZ: pc.z - hd,
      maxZ: pc.z + hd,
      maxY: 1.5,
    });
  });
  const parkedAoGeo = new THREE.PlaneGeometry(2.55, 5.15);
  parkedAoGeo.rotateX(-Math.PI / 2);
  const parkedAoInst = new THREE.InstancedMesh(
    parkedAoGeo,
    new THREE.MeshBasicMaterial({
      map: createVehicleContactAOTexture('car', anisotropy),
      transparent: true,
      opacity: 0.84,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
    parkedCarSpots.length
  );
  parkedCarSpots.forEach((pc, idx) => {
    dummy.position.set(pc.x, 0.025, pc.z);
    dummy.rotation.set(0, pc.yaw, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    parkedAoInst.setMatrixAt(idx, dummy.matrix);
  });
  parkedAoInst.instanceMatrix.needsUpdate = true;
  parkedAoInst.computeBoundingSphere();
  parkedAoInst.renderOrder = 2;
  mafiAlleyChunk.add(parkedAoInst);

  // Physical & visual yellow-black neighborhood speed bumps (سرعت‌گیر کوچه)
  for (const sb of WORLD_SPEED_BUMPS) {
    const sbChunk = getChunkGroup(sb.x, sb.z);
    const sbGroup = new THREE.Group();
    sbGroup.position.set(sb.x, sb.height * 0.5, sb.z);
    sbGroup.rotation.y = sb.yaw;
    const segCount = 7;
    const segW = sb.w / segCount;
    for (let k = 0; k < segCount; k++) {
      const seg = new THREE.Mesh(
        new THREE.BoxGeometry(segW - 0.04, sb.height, sb.halfLen * 1.75),
        k % 2 === 0 ? speedBumpYellowMat : speedBumpBlackMat
      );
      seg.position.x = -sb.w * 0.5 + (k + 0.5) * segW;
      sbGroup.add(seg);
    }
    sbChunk.add(sbGroup);
  }

  // Masjid Imam Hossein (AS) Mafi (مسجد امام حسین (ع) محله مافی at 219.5, -171 — clean sub-block between کوی شهید کوه‌کمری & پیروزی)
  const mosqueChunk = getChunkGroup(219.5, -171);
  const mosqueStoneMat = new THREE.MeshStandardMaterial({ color: 0xe6dac5, roughness: 0.78 });
  const mosqueBrickMat = new THREE.MeshStandardMaterial({ color: 0xc9a578, roughness: 0.82 });
  const turquoiseDomeMat = new THREE.MeshPhysicalMaterial({
    color: 0x0f8ea3,
    roughness: 0.24,
    metalness: 0.14,
    clearcoat: 0.75,
    clearcoatRoughness: 0.16,
  });
  const goldTrimMat = new THREE.MeshStandardMaterial({ color: 0xeab308, metalness: 0.75, roughness: 0.28 });

  const mBase = new THREE.Mesh(new THREE.BoxGeometry(16, 0.32, 15), sidewalkMat);
  mBase.position.set(219.5, 0.16, -171);
  const mHall = new THREE.Mesh(new THREE.BoxGeometry(13, 7.2, 12), mosqueBrickMat);
  mHall.position.set(219.5, 3.7, -172);
  mHall.castShadow = !isSoftwareGl;
  mHall.receiveShadow = true;
  const mPortalArch = new THREE.Mesh(new THREE.BoxGeometry(4.4, 5.4, 0.7), turquoiseDomeMat);
  mPortalArch.position.set(219.5, 2.8, -165.8);
  const mDrum = new THREE.Mesh(new THREE.CylinderGeometry(3.3, 3.5, 2.0, 20), mosqueStoneMat);
  mDrum.position.set(219.5, 8.2, -172);
  const mDome = new THREE.Mesh(new THREE.SphereGeometry(3.4, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.62), turquoiseDomeMat);
  mDome.position.set(219.5, 9.0, -172);
  const mFinial = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.16, 1.8, 8), goldTrimMat);
  mFinial.position.set(219.5, 13.1, -172);
  mosqueChunk.add(mBase, mHall, mPortalArch, mDrum, mDome, mFinial);
  for (const mx of [-4.6, 4.6]) {
    const minaret = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.64, 12.8, 12), mosqueBrickMat);
    minaret.position.set(219.5 + mx, 6.5, -165.4);
    minaret.castShadow = !isSoftwareGl;
    const balcony = new THREE.Mesh(new THREE.CylinderGeometry(0.84, 0.7, 0.58, 12), turquoiseDomeMat);
    balcony.position.set(219.5 + mx, 10.8, -165.4);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.58, 1.9, 12), turquoiseDomeMat);
    cap.position.set(219.5 + mx, 13.7, -165.4);
    mosqueChunk.add(minaret, balcony, cap);
  }
  colliders.push({ id: 'mafi-mosque', minX: 211.5, maxX: 227.5, minZ: -178.5, maxZ: -163.5, maxY: 14 });
  wallCollidersForCamera.push(mHall);

  // Boosetan Niayesh Park, Gazebos & Wooden Benches (بوستان نیایش at 262, -106)
  const niayeshChunk = getChunkGroup(262, -106);
  const niayeshPath1 = new THREE.Mesh(new THREE.BoxGeometry(34, 0.08, 2.6), sidewalkMat);
  niayeshPath1.position.set(262, 0.04, -106);
  const niayeshPath2 = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.08, 40), sidewalkMat);
  niayeshPath2.position.set(262, 0.04, -106);
  const pergolaRoof = new THREE.Mesh(new THREE.ConeGeometry(3.6, 1.4, 6), turquoiseDomeMat);
  pergolaRoof.position.set(262, 3.7, -106);
  niayeshChunk.add(niayeshPath1, niayeshPath2, pergolaRoof);
  for (let pi = 0; pi < 4; pi++) {
    const ang = (pi * Math.PI) / 2 + Math.PI / 4;
    const px = 262 + Math.cos(ang) * 2.2;
    const pz = -106 + Math.sin(ang) * 2.2;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 3.1, 8), mosqueBrickMat);
    post.position.set(px, 1.55, pz);
    niayeshChunk.add(post);
  }
  const benchWoodMat = new THREE.MeshStandardMaterial({ color: 0x7c4b2a, roughness: 0.78 });
  for (const [bx, bz, byaw] of [
    [255, -103.5, 0],
    [269, -108.5, Math.PI],
    [259.5, -96, Math.PI / 2],
    [264.5, -116, -Math.PI / 2],
  ] as [number, number, number][]) {
    const bench = new THREE.Group();
    bench.position.set(bx, 0.08, bz);
    bench.rotation.y = byaw;
    const seat = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.1, 0.56), benchWoodMat);
    seat.position.y = 0.45;
    const back = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.46, 0.08), benchWoodMat);
    back.position.set(0, 0.72, -0.24);
    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.45, 0.52), lampPoleMat);
    legL.position.set(-0.85, 0.225, 0);
    const legR = legL.clone();
    legR.position.x = 0.85;
    bench.add(seat, back, legL, legR);
    niayeshChunk.add(bench);
  }
  colliders.push({ id: 'niayesh-pergola', minX: 260.0, maxX: 264.0, minZ: -108.0, maxZ: -104.0 });

  // =========================================================================
  // 7. INSTANCED STREETLIGHTS, PINE/URBAN TREES & DESERT ROCKS
  // =========================================================================
  const lampBulbMaterial = new THREE.MeshStandardMaterial({
    color: 0xfff2d2,
    emissive: 0xffd78e,
    emissiveIntensity: 0.15,
    roughness: 0.2,
  });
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

    colliders.push({
      id: `lamp-${i}`,
      minX: lp.x - 0.18,
      maxX: lp.x + 0.18,
      minZ: lp.z - 0.18,
      maxZ: lp.z + 0.18,
      maxY: gy + 6.5,
    });
  });
  poleInst.instanceMatrix.needsUpdate = true;
  bulbInst.instanceMatrix.needsUpdate = true;
  poleInst.computeBoundingSphere();
  bulbInst.computeBoundingSphere();
  root.add(poleInst, bulbInst);

  // Realistic Forest, Mountain Conifer & Urban Broadleaf Trees (with solid trunk colliders)
  const treeCoords = generateWorldTreePlacements();
  const broadleafCoords = treeCoords.filter((t) => t.kind === 'broadleaf');
  const pineCoords = treeCoords.filter((t) => t.kind === 'pine');

  const barkMat = new THREE.MeshStandardMaterial({
    color: 0x543e2d,
    normalMap: dirtPbr.normalMap,
    normalScale: new THREE.Vector2(0.7, 0.7),
    roughness: 0.94,
  });

  // Procedural leafy foliage texture so tree crowns show organic leaf clusters instead of smooth plastic blobs
  const foliageCanvas = document.createElement('canvas');
  foliageCanvas.width = 256;
  foliageCanvas.height = 256;
  const fCtx = foliageCanvas.getContext('2d')!;
  fCtx.fillStyle = '#33592c';
  fCtx.fillRect(0, 0, 256, 256);
  let fSeed = 77123;
  const fRand = () => {
    fSeed = (fSeed * 1664525 + 1013904223) >>> 0;
    return (fSeed & 0xffff) / 0xffff;
  };
  for (let i = 0; i < 420; i++) {
    const lx = fRand() * 256;
    const ly = fRand() * 256;
    const rx = 5 + fRand() * 8;
    const ry = 3 + fRand() * 5;
    const shade = 38 + Math.floor(fRand() * 55);
    fCtx.fillStyle = `rgb(${Math.floor(shade * 0.62)}, ${Math.floor(shade * 1.15)}, ${Math.floor(shade * 0.45)})`;
    fCtx.save();
    fCtx.translate(lx, ly);
    fCtx.rotate(fRand() * Math.PI * 2);
    fCtx.beginPath();
    fCtx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    fCtx.fill();
    fCtx.restore();
  }
  const foliageTex = new THREE.CanvasTexture(foliageCanvas);
  foliageTex.colorSpace = THREE.SRGBColorSpace;
  foliageTex.wrapS = THREE.RepeatWrapping;
  foliageTex.wrapT = THREE.RepeatWrapping;
  foliageTex.repeat.set(2, 2);

  // 1) Broadleaf Deciduous Trees (Flared Root + Curved Trunk + 4 Forked Branches + 11 Layered Leaf Clusters)
  if (broadleafCoords.length > 0) {
    const trunkParts: THREE.BufferGeometry[] = [];
    const rootFlare = new THREE.CylinderGeometry(0.24, 0.45, 0.72, 8);
    rootFlare.translate(0, 0.36, 0);
    trunkParts.push(rootFlare);

    const mainCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.35, 0),
      new THREE.Vector3(0.05, 1.25, 0.04),
      new THREE.Vector3(-0.04, 2.25, -0.03),
      new THREE.Vector3(0.0, 2.95, 0.02),
    ]);
    trunkParts.push(new THREE.TubeGeometry(mainCurve, 10, 0.21, 8, false));

    const branchOffsets: [number, number, number, number, number][] = [
      [1.08, 3.62, 0.78, 0.11, 2.3],
      [-1.02, 3.55, -0.72, 0.1, 2.2],
      [-0.78, 3.72, 0.98, 0.1, 2.4],
      [0.88, 3.48, -0.96, 0.1, 2.15],
    ];
    for (const [bx, by, bz, br, startY] of branchOffsets) {
      const bc = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, startY, 0),
        new THREE.Vector3(bx * 0.52, (startY + by) * 0.52, bz * 0.52),
        new THREE.Vector3(bx, by, bz),
      ]);
      trunkParts.push(new THREE.TubeGeometry(bc, 6, br, 6, false));
    }
    const mergedTrunkGeo = mergeGeometries(trunkParts, false);
    trunkParts.forEach((g) => g.dispose());

    const crownParts: THREE.BufferGeometry[] = [];
    const crownLobes: [number, number, number, number, number, number][] = [
      [0.0, 4.35, 0.0, 1.38, 0.92, 1.32],
      [1.1, 3.75, 0.8, 1.08, 0.78, 1.05],
      [-1.05, 3.68, -0.75, 1.06, 0.76, 1.02],
      [-0.82, 3.85, 0.98, 1.02, 0.74, 0.98],
      [0.92, 3.62, -0.95, 1.0, 0.75, 0.96],
      [0.52, 4.65, -0.35, 0.92, 0.68, 0.88],
      [-0.48, 4.68, 0.38, 0.88, 0.66, 0.86],
      [0.12, 5.02, 0.05, 0.82, 0.62, 0.82],
      [-1.35, 3.35, 0.25, 0.74, 0.58, 0.74],
      [1.32, 3.32, -0.18, 0.72, 0.56, 0.72],
    ];
    for (const [lx, ly, lz, sx, sy, sz] of crownLobes) {
      const lobe = new THREE.IcosahedronGeometry(1.0, 1);
      lobe.scale(sx, sy, sz);
      lobe.translate(lx, ly, lz);
      crownParts.push(lobe);
    }
    const mergedCrownGeo = mergeGeometries(crownParts, false);
    crownParts.forEach((g) => g.dispose());

    const trunkInst = new THREE.InstancedMesh(mergedTrunkGeo, barkMat, broadleafCoords.length);
    const crownInst = new THREE.InstancedMesh(
      mergedCrownGeo,
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: foliageTex,
        normalMap: terrainDetail.normalMap,
        normalScale: new THREE.Vector2(0.55, 0.55),
        roughness: 0.88,
        metalness: 0.02,
      }),
      broadleafCoords.length
    );

    const cVar = new THREE.Color();
    broadleafCoords.forEach((tr, i) => {
      dummy.position.set(tr.x, tr.y, tr.z);
      dummy.rotation.set(0, tr.rotY, 0);
      dummy.scale.setScalar(tr.scale);
      dummy.updateMatrix();
      trunkInst.setMatrixAt(i, dummy.matrix);
      crownInst.setMatrixAt(i, dummy.matrix);

      cVar.setHSL(0.27 + ((i * 17) % 10) * 0.005, 0.36 + ((i * 7) % 5) * 0.03, 0.58 + ((i * 13) % 7) * 0.04);
      crownInst.setColorAt(i, cVar);

      colliders.push({
        id: `tree-b-${i}`,
        minX: tr.x - 0.36 * tr.scale,
        maxX: tr.x + 0.36 * tr.scale,
        minZ: tr.z - 0.36 * tr.scale,
        maxZ: tr.z + 0.36 * tr.scale,
        maxY: tr.y + 4.8 * tr.scale,
      });
    });
    trunkInst.instanceMatrix.needsUpdate = true;
    crownInst.instanceMatrix.needsUpdate = true;
    if (crownInst.instanceColor) crownInst.instanceColor.needsUpdate = true;
    trunkInst.computeBoundingSphere();
    crownInst.computeBoundingSphere();
    trunkInst.castShadow = !isSoftwareGl;
    crownInst.castShadow = !isSoftwareGl;
    crownInst.receiveShadow = true;
    vegInstanced.push(
      { mesh: trunkInst, fullCount: broadleafCoords.length, minCount: Math.min(12, broadleafCoords.length) },
      { mesh: crownInst, fullCount: broadleafCoords.length, minCount: Math.min(12, broadleafCoords.length) }
    );
    root.add(trunkInst, crownInst);
  }

  // 2) Mountain & Forest Tiered Pine Conifers
  if (pineCoords.length > 0) {
    const pTrunkParts: THREE.BufferGeometry[] = [];
    const pRoot = new THREE.CylinderGeometry(0.2, 0.38, 0.7, 7);
    pRoot.translate(0, 0.35, 0);
    const pStem = new THREE.CylinderGeometry(0.09, 0.24, 5.1, 7);
    pStem.translate(0, 2.55, 0);
    pTrunkParts.push(pRoot, pStem);
    const pineTrunkGeo = mergeGeometries(pTrunkParts, false);
    pTrunkParts.forEach((g) => g.dispose());

    const tierParts: THREE.BufferGeometry[] = [];
    const tierDefs: [number, number, number, number][] = [
      [1.75, 2.35, 2.05, 0],
      [1.45, 3.45, 1.85, 0.45],
      [1.12, 4.45, 1.65, 0.9],
      [0.75, 5.35, 1.45, 1.35],
    ];
    for (const [rad, ty, th, rot] of tierDefs) {
      const cone = new THREE.ConeGeometry(rad, th, 9);
      cone.rotateY(rot);
      cone.translate(0, ty, 0);
      tierParts.push(cone);
    }
    const pineCrownGeo = mergeGeometries(tierParts, false);
    tierParts.forEach((g) => g.dispose());

    const pTrunkInst = new THREE.InstancedMesh(pineTrunkGeo, barkMat, pineCoords.length);
    const pCrownInst = new THREE.InstancedMesh(
      pineCrownGeo,
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: foliageTex,
        normalMap: terrainDetail.normalMap,
        normalScale: new THREE.Vector2(0.5, 0.5),
        roughness: 0.9,
      }),
      pineCoords.length
    );

    const pVar = new THREE.Color();
    pineCoords.forEach((tr, i) => {
      dummy.position.set(tr.x, tr.y, tr.z);
      dummy.rotation.set(0, tr.rotY, 0);
      dummy.scale.setScalar(tr.scale);
      dummy.updateMatrix();
      pTrunkInst.setMatrixAt(i, dummy.matrix);
      pCrownInst.setMatrixAt(i, dummy.matrix);

      pVar.setHSL(0.35 + ((i * 11) % 7) * 0.006, 0.38, 0.36 + ((i * 19) % 6) * 0.035);
      pCrownInst.setColorAt(i, pVar);

      colliders.push({
        id: `tree-p-${i}`,
        minX: tr.x - 0.34 * tr.scale,
        maxX: tr.x + 0.34 * tr.scale,
        minZ: tr.z - 0.34 * tr.scale,
        maxZ: tr.z + 0.34 * tr.scale,
        maxY: tr.y + 5.6 * tr.scale,
      });
    });
    pTrunkInst.instanceMatrix.needsUpdate = true;
    pCrownInst.instanceMatrix.needsUpdate = true;
    if (pCrownInst.instanceColor) pCrownInst.instanceColor.needsUpdate = true;
    pTrunkInst.computeBoundingSphere();
    pCrownInst.computeBoundingSphere();
    pTrunkInst.castShadow = !isSoftwareGl;
    pCrownInst.castShadow = !isSoftwareGl;
    vegInstanced.push(
      { mesh: pTrunkInst, fullCount: pineCoords.length, minCount: Math.min(16, pineCoords.length) },
      { mesh: pCrownInst, fullCount: pineCoords.length, minCount: Math.min(16, pineCoords.length) }
    );
    root.add(pTrunkInst, pCrownInst);
  }

  // Desert Sandstone Rocks & Mountain Boulders (Sculpted Triplanar UV + Deep Cracked Normal Map)
  const rockCoords: { x: number; y: number; z: number; s: number; rx: number; ry: number }[] = [];
  let rSeed = 44519;
  const rRand = () => {
    rSeed = (rSeed * 1664525 + 1013904223) >>> 0;
    return (rSeed & 0xffff) / 0xffff;
  };
  for (let i = 0; i < 48; i++) {
    const isDesert = i < 28;
    const rx = isDesert ? 355 + rRand() * 250 : 20 + rRand() * 340;
    const rz = isDesert ? -40 + rRand() * 340 : -620 + rRand() * 240;
    if (isOnPavedRoad(rx, rz)) continue;
    const gy = getTerrainHeight(rx, rz);
    const s = 0.7 + rRand() * 1.6;
    rockCoords.push({ x: rx, y: gy, z: rz, s, rx: rRand() * 3, ry: rRand() * 3 });
  }

  // Prominent desert & mountain sightline boulders near gas-desert roadside (off asphalt!)
  const showcaseRockSeeds: [number, number, number][] = [
    [356, 108, 1.55],
    [362, 114, 1.05],
    [355, 131, 1.3],
    [340, 146, 1.15],
  ];
  for (const [rx, rz, s] of showcaseRockSeeds) {
    if (!isOnPavedRoad(rx, rz)) {
      rockCoords.push({ x: rx, y: getTerrainHeight(rx, rz), z: rz, s, rx: (rx * 0.17) % 1.4, ry: (rz * 0.23) % 6.28 });
    }
  }

  if (rockCoords.length > 0) {
    const sandstoneRockPbr = createCrackedRockPbrSet(anisotropy, 'sandstone', 1.0, 512);
    const boulderGeo = createSculptedBoulderGeometry(2.6, 2, 31, 6.2);
    const rockMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: sandstoneRockPbr.map,
      normalMap: sandstoneRockPbr.normalMap,
      normalScale: new THREE.Vector2(1.95, 1.95),
      roughnessMap: sandstoneRockPbr.roughnessMap,
      roughness: 0.96,
      metalness: 0.02,
    });
    const rockInst = new THREE.InstancedMesh(boulderGeo, rockMat, rockCoords.length);
    const rockTint = new THREE.Color();
    rockCoords.forEach((rk, i) => {
      dummy.position.set(rk.x, rk.y + rk.s * 0.42, rk.z);
      dummy.rotation.set(rk.rx * 0.25, rk.ry, ((i % 7) - 3) * 0.06);
      dummy.scale.set(rk.s * 1.24, rk.s * 0.84, rk.s * 1.06);
      dummy.updateMatrix();
      rockInst.setMatrixAt(i, dummy.matrix);

      // Subtle natural sandstone/ochre/reddish-buff variation across boulders
      const tShift = ((i * 73) % 100) / 100;
      const isMountainRock = rk.z < -260;
      if (isMountainRock) {
        rockTint.setRGB(0.76 + tShift * 0.16, 0.74 + tShift * 0.14, 0.72 + tShift * 0.14);
      } else {
        rockTint.setRGB(0.92 + tShift * 0.1, 0.86 + tShift * 0.1, 0.78 + tShift * 0.1);
      }
      rockInst.setColorAt(i, rockTint);

      colliders.push({
        id: `rock-${i}`,
        minX: rk.x - rk.s * 1.45,
        maxX: rk.x + rk.s * 1.45,
        minZ: rk.z - rk.s * 1.45,
        maxZ: rk.z + rk.s * 1.45,
        maxY: rk.y + rk.s * 2.2,
      });
    });
    rockInst.instanceMatrix.needsUpdate = true;
    if (rockInst.instanceColor) rockInst.instanceColor.needsUpdate = true;
    rockInst.castShadow = !isSoftwareGl;
    rockInst.receiveShadow = true;
    rockInst.computeBoundingSphere();
    root.add(rockInst);
  }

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
    syncAsphaltWetness: asphaltSystem.syncWetness,
    setPlanarReflection: asphaltSystem.setPlanarReflection,
    getAsphaltMaterials: asphaltSystem.getMaterials,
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
    setVegetationDensity(density: number) {
      const clamped = Math.max(0.25, Math.min(1.0, density));
      for (const entry of vegInstanced) {
        entry.mesh.count = Math.max(
          entry.minCount,
          Math.min(entry.fullCount, Math.round(entry.fullCount * clamped))
        );
      }
    },
    getStreamingStats() {
      return { activeChunks: activeChunkCount, totalChunks: chunks.size };
    },
    update(elapsed, camX, camZ, quality, velX = 0, velZ = 0, viewDistOverride) {
      // Predictive velocity-biased chunk streaming prevents pop-in at highway speeds
      const baseDist =
        typeof viewDistOverride === 'number'
          ? viewDistOverride
          : quality === 'low'
            ? 380
            : quality === 'medium'
              ? 560
              : quality === 'high'
                ? 740
                : 1020;
      const lookaheadSec = 1.6;
      const focusX = camX + Math.max(-110, Math.min(110, velX * lookaheadSec));
      const focusZ = camZ + Math.max(-110, Math.min(110, velZ * lookaheadSec));
      const camChunkX = Math.floor(camX / CHUNK_SIZE);
      const camChunkZ = Math.floor(camZ / CHUNK_SIZE);
      const focusChunkX = Math.floor(focusX / CHUNK_SIZE);
      const focusChunkZ = Math.floor(focusZ / CHUNK_SIZE);
      const maxChunkRad = Math.max(1, Math.ceil(baseDist / CHUNK_SIZE));

      let visibleCount = 0;
      chunks.forEach((ch) => {
        const dxCam = Math.abs(ch.cx - camChunkX);
        const dzCam = Math.abs(ch.cz - camChunkZ);
        const dxFoc = Math.abs(ch.cx - focusChunkX);
        const dzFoc = Math.abs(ch.cz - focusChunkZ);
        const visible =
          (dxCam <= maxChunkRad && dzCam <= maxChunkRad) ||
          (dxFoc <= maxChunkRad && dzFoc <= maxChunkRad);
        ch.group.visible = visible;
        if (visible) visibleCount++;
      });
      activeChunkCount = visibleCount;

      if (checkpointGroup.visible) {
        const pulse = 1.0 + Math.sin(elapsed * 4.5) * 0.06;
        ringMesh.scale.set(pulse, pulse, 1);
        beamMesh.rotation.y = elapsed * 1.1;
      }
    },
    dispose() {
      const disposedGeos = new Set<THREE.BufferGeometry>();
      const disposedMats = new Set<THREE.Material>();
      const disposedTex = new Set<THREE.Texture>();
      root.traverse((c) => {
        if (c instanceof THREE.Mesh) {
          if (c.geometry && !disposedGeos.has(c.geometry)) {
            disposedGeos.add(c.geometry);
            c.geometry.dispose();
          }
          const mats = Array.isArray(c.material) ? c.material : [c.material];
          for (const m of mats) {
            if (!m || disposedMats.has(m)) continue;
            disposedMats.add(m);
            const std = m as THREE.MeshStandardMaterial;
            const maps = [std.map, std.normalMap, std.roughnessMap, std.metalnessMap, std.emissiveMap];
            for (const tx of maps) {
              if (tx && !disposedTex.has(tx)) {
                disposedTex.add(tx);
                tx.dispose();
              }
            }
            m.dispose();
          }
        }
      });
    },
  };
}

export interface WorldTreePlacement {
  x: number;
  y: number;
  z: number;
  scale: number;
  rotY: number;
  kind: 'broadleaf' | 'pine';
  collider: SpatialAABB;
}

export function generateWorldTreePlacements(): WorldTreePlacement[] {
  const rawCoords: [number, number, number, 'broadleaf' | 'pine'][] = [
    // City Park Plaza & Residential Boulevards (well clear of roads & sidewalks)
    [21, -26, 1.0, 'broadleaf'],
    [41, -26, 1.0, 'broadleaf'],
    [21, -40, 1.1, 'broadleaf'],
    [41, -40, 0.95, 'broadleaf'],
    [-12, -24, 1.0, 'broadleaf'],
    [12, -24, 1.0, 'broadleaf'],
    [-48, -24, 1.05, 'broadleaf'],
    [48, -24, 1.05, 'broadleaf'],
    // Neighborhood street trees just outside courtyard
    [-9.5, -10.2, 0.98, 'broadleaf'],
    [9.5, -10.2, 0.98, 'broadleaf'],
  ];

  let tSeed = 918273;
  const tRand = () => {
    tSeed = (tSeed * 1664525 + 1013904223) >>> 0;
    return (tSeed & 0xffff) / 0xffff;
  };

  // Northern Mountain & Forest Conifer Grove (pine trees!)
  for (let i = 0; i < 92; i++) {
    const tx = -490 + tRand() * 440;
    const tz = -620 + tRand() * 230;
    if (Math.abs(tx + 150) < 12 || Math.abs(tz + 580) < 12) continue;
    rawCoords.push([tx, tz, 0.9 + tRand() * 0.72, 'pine']);
  }

  // Boosetan Niayesh & Mafi Avenue Plane/Walnut Trees
  const mafiTrees: [number, number, number][] = [
    [250, -92, 1.15], [274, -92, 1.1], [250, -120, 1.1], [274, -120, 1.15],
    [254, -106, 0.95], [270, -106, 1.0],
    [186, -130, 1.0], [224, -130, 1.0], [248, -130, 1.0], [278, -130, 1.0],
    [186, -150, 1.0], [224, -150, 1.0], [248, -150, 1.0], [278, -150, 1.0],
    [296, -168, 1.05], [296, -205, 1.05], [296, -108, 1.05], [296, -42, 1.05],
  ];
  for (const [tx, tz, sc] of mafiTrees) {
    rawCoords.push([tx, tz, sc, 'broadleaf']);
  }

  // Countryside & Luxury Hills Trees (mix of broadleaf & hill pines)
  for (let i = 0; i < 58; i++) {
    const tx = tRand() > 0.5 ? 175 + tRand() * 120 : -410 + tRand() * 230;
    const tz = -330 + tRand() * 480;
    if (tx > 140 && tx < 318 && tz > -275 && tz < 0) continue;
    if (Math.abs(tz + 16) < 14 || Math.abs(tz + 72) < 14 || Math.abs(tz - 220) < 16) continue;
    rawCoords.push([tx, tz, 0.85 + tRand() * 0.55, tz < -210 ? 'pine' : 'broadleaf']);
  }

  const out: WorldTreePlacement[] = [];
  for (let i = 0; i < rawCoords.length; i++) {
    const [tx, tz, scale, kind] = rawCoords[i];
    if (isOnPavedRoad(tx, tz)) continue;
    if (tx > 297 && tx < 311 && tz > -270 && tz < 195) continue;
    let insideBuilding = false;
    for (const b of WORLD_BUILDINGS) {
      if (Math.abs(tx - b.x) < b.w * 0.5 + 1.4 && Math.abs(tz - b.z) < b.d * 0.5 + 1.4) {
        insideBuilding = true;
        break;
      }
    }
    if (insideBuilding) continue;

    const gy = getTerrainHeight(tx, tz);
    if (gy < -0.35) continue; // Keep trees out of water channels / sea

    const r = (kind === 'pine' ? 0.34 : 0.36) * scale;
    out.push({
      x: tx,
      y: gy,
      z: tz,
      scale,
      rotY: i * 0.85,
      kind,
      collider: {
        id: `tree-${kind[0]}-${i}`,
        minX: tx - r,
        maxX: tx + r,
        minZ: tz - r,
        maxZ: tz + r,
        maxY: gy + 5.2 * scale,
      },
    });
  }
  return out;
}

