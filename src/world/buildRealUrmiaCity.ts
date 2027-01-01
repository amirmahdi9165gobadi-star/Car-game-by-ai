import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SpatialHashGrid, type SpatialAABB } from '../engine/spatialGrid';
import {
  createBitumenRoofPbrSet,
  createLeafClusterTexture,
  createMetricGroundShopPbrSet,
  createMetricUpperFacadePbrSet,
  createParkGrassPbrSet,
  createPineBoughTexture,
  createPlaneTreeBarkTexture,
  createRiverBankPbrSet,
  createSidewalkPaverPbrSet,
  createTerrainDetailPbrSet,
  createUrbanGroundPbrSet,
} from '../scene/realisticTextures';
import {
  ASPHALT_UV_SCALE,
  applyWorldSpaceAsphaltUVs,
  computeWorldSpaceAsphaltUV,
  createGlobalAsphaltSystem,
} from '../scene/asphaltSystem';
import {
  DEFAULT_TERRAIN_NOISE_CONFIG,
  MOUNTAIN_TERRAIN_NOISE_CONFIG,
  PARK_GRASS_NOISE_CONFIG,
  RIVER_BANK_NOISE_CONFIG,
  URBAN_GROUND_NOISE_CONFIG,
  attachTerrainProceduralNoise,
} from '../scene/proceduralSurfaceNoise';
import {
  createCrackedRockPbrSet,
  createSculptedBoulderGeometry,
} from '../scene/rockNormalMap';
import {
  attachArchitecturalCornerAO,
  attachGutterEdgeAO,
  createCornerGradientAOMaterial,
  createVehicleContactAOTexture,
} from '../scene/ambientOcclusion';
import {
  buildParkedCarModelCatalog,
  createParkedCarMaterialSet,
  mountInstancedParkedCarGroup,
  selectParkedCarModel,
  type ParkedCarModelId,
} from '../scene/highPolyParkedCars';
import {
  attachMountainHeightFog,
  type VolumetricMountainUniformState,
} from '../scene/volumetricMountainAtmosphere';
import type { GraphicsQuality } from '../types/game';
import {
  findNearestUrmiaRoad,
  getUrmiaBuildingColliders,
  getUrmiaRoadElevationOffset,
  getUrmiaRoadHalfWidth,
  getUrmiaSidewalkWidth,
  getUrmiaWorldBounds,
  isPointInsidePolygon2D,
  type UrmiaBuilding,
  type UrmiaCityData,
  type UrmiaPolygonFeature,
  type UrmiaRoad,
  type UrmiaWaterway,
} from './realUrmiaData';
import {
  SATELLITE_IMAGERY_PROVIDERS,
  getUrmiaDemData,
  getUrmiaElevationASL,
  getUrmiaTerrainHeight,
  type SatelliteImageryMode,
  type UrmiaDemData,
} from './urmiaTerrain';
import {
  buildChaharrahMafiLandmarks,
  MAFI_CENTER,
  MAFI_INFILL_EXCLUSION_RADIUS,
} from './buildMafiIntersection';
import {
  buildDastgheibAndResalatCorridors,
  COURTHOUSE_POS,
} from './buildDastgheibResalat';
import {
  RoadSegmentSpatialIndex,
  buildCornerCurbReturnGeometry,
  buildIntersectionCrosswalkAndStopLine,
  buildMunicipalCurbTexture,
  buildRaisedCurbstoneSegment,
  computeIntersectionCornerReturns,
  computeUnblockedCurbSpans,
  detectRoadIntersections,
  getLocalRoadTangent,
  type RoadIntersection,
} from './roadIntersectionSystem';

export interface RealUrmiaCityRig {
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
  syncMountainAtmosphere: (state: VolumetricMountainUniformState) => void;
  windowMaterials: THREE.MeshStandardMaterial[];
  lampBulbMaterial: THREE.MeshStandardMaterial;
  setCheckpoint: (pos: { x: number; z: number } | null, isFinish?: boolean) => void;
  setVegetationDensity: (density: number) => void;
  setSatelliteImagery: (mode: SatelliteImageryMode) => Promise<void>;
  getSatelliteImagery: () => SatelliteImageryMode;
  setGisOverlayEnabled: (enabled: boolean) => void;
  isGisOverlayEnabled: () => boolean;
  hasRealDem: () => boolean;
  getStreamingStats: () => { activeChunks: number; totalChunks: number };
  getCityDensityStats: () => {
    realOsmBuildings: number;
    activeInfillBuildings: number;
    activeParkedCars: number;
    activeTrees: number;
  };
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

const CHUNK_SIZE = 320;

interface RoadSegData {
  road: UrmiaRoad;
  ax: number;
  az: number;
  bx: number;
  bz: number;
}

interface WaterwaySegData {
  ww: UrmiaWaterway;
  ax: number;
  az: number;
  bx: number;
  bz: number;
}

interface ChunkSource {
  key: string;
  cx: number;
  cz: number;
  roadSegs: RoadSegData[];
  roundabouts: UrmiaRoad[];
  buildings: UrmiaBuilding[];
  parks: UrmiaPolygonFeature[];
  landuses: UrmiaPolygonFeature[];
  parkings: UrmiaPolygonFeature[];
  waterwaySegs: WaterwaySegData[];
  signals: [number, number][];
  crossings: [number, number][];
  busStops: [number, number][];
  intersections: RoadIntersection[];
}

interface BuiltChunk {
  key: string;
  cx: number;
  cz: number;
  group: THREE.Group;
  geos: THREE.BufferGeometry[];
  cameraWalls: THREE.Object3D[];
  treeObjects: THREE.Object3D[];
  infillCount: number;
  parkedCarCount: number;
  treeCount: number;
  lastUsedFrame: number;
}

function getChunkCoords(x: number, z: number): { cx: number; cz: number; key: string } {
  const cx = Math.floor(x / CHUNK_SIZE);
  const cz = Math.floor(z / CHUNK_SIZE);
  return { cx, cz, key: `${cx},${cz}` };
}

function hash2D(x: number, z: number, seed = 0): number {
  let h = Math.imul(Math.floor(x * 7.13), 374761393) ^ Math.imul(Math.floor(z * 11.17), 668265263) ^ Math.imul(seed + 13, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 0xffffffff;
}

function getRoadElevation(road: UrmiaRoad): number {
  return getUrmiaRoadElevationOffset(road);
}

function getRoadHalfWidth(road: UrmiaRoad): number {
  return getUrmiaRoadHalfWidth(road);
}

function prepForMerge(raw: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = raw.index ? raw.toNonIndexed() : raw.clone();
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  if (!g.getAttribute('uv')) {
    const count = g.getAttribute('position').count;
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  for (const attrName of Object.keys(g.attributes)) {
    if (attrName !== 'position' && attrName !== 'normal' && attrName !== 'uv') {
      g.deleteAttribute(attrName);
    }
  }
  raw.dispose();
  return g;
}

function pushTriNormal(
  out: number[],
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  cx: number,
  cy: number,
  cz: number
) {
  const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
  const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
  let nx = e1y * e2z - e1z * e2y;
  let ny = e1z * e2x - e1x * e2z;
  let nz = e1x * e2y - e1y * e2x;
  if (ny < 0) {
    nx = -nx;
    ny = -ny;
    nz = -nz;
  }
  const len = Math.hypot(nx, ny, nz) || 1;
  nx /= len;
  ny /= len;
  nz /= len;
  for (let k = 0; k < 3; k++) out.push(nx, ny, nz);
}

function buildSegmentRibbon(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  halfWidth: number,
  ya: number,
  yb: number,
  uvScale = 0.085,
  addCaps = true,
  sampleY?: (x: number, z: number) => number,
  metricU = false,
  worldSpaceUv = false
): THREE.BufferGeometry | null {
  const dx = bx - ax;
  const dz = bz - az;
  const segLen = Math.hypot(dx, dz);
  if (segLen < 0.05) return null;

  const nx = (-dz / segLen) * halfWidth;
  const nz = (dx / segLen) * halfWidth;
  const v1 = segLen * uvScale;
  const u1 = metricU ? halfWidth * 2 * uvScale : 1;

  const x0 = ax + nx, z0 = az + nz;
  const x1 = ax - nx, z1 = az - nz;
  const x2 = bx + nx, z2 = bz + nz;
  const x3 = bx - nx, z3 = bz - nz;

  const y0 = sampleY ? sampleY(x0, z0) : ya;
  const y1 = sampleY ? sampleY(x1, z1) : ya;
  const y2 = sampleY ? sampleY(x2, z2) : yb;
  const y3 = sampleY ? sampleY(x3, z3) : yb;

  const positions: number[] = [
    x0, y0, z0, x2, y2, z2, x1, y1, z1,
    x1, y1, z1, x2, y2, z2, x3, y3, z3,
  ];
  const normals: number[] = [];
  pushTriNormal(normals, x0, y0, z0, x2, y2, z2, x1, y1, z1);
  pushTriNormal(normals, x1, y1, z1, x2, y2, z2, x3, y3, z3);
  let uvs: number[];
  if (worldSpaceUv) {
    const [u0, v0] = computeWorldSpaceAsphaltUV(x0, z0, uvScale);
    const [u1w, v1w] = computeWorldSpaceAsphaltUV(x1, z1, uvScale);
    const [u2, v2] = computeWorldSpaceAsphaltUV(x2, z2, uvScale);
    const [u3, v3] = computeWorldSpaceAsphaltUV(x3, z3, uvScale);
    uvs = [u0, v0, u2, v2, u1w, v1w, u1w, v1w, u2, v2, u3, v3];
  } else {
    uvs = [0, 0, 0, v1, u1, 0, u1, 0, 0, v1, u1, v1];
  }

  if (addCaps) {
    const capSegs = halfWidth >= 5.0 ? 8 : 6;
    const caps: [number, number, number][] = [
      [ax, sampleY ? sampleY(ax, az) : ya, az],
      [bx, sampleY ? sampleY(bx, bz) : yb, bz],
    ];
    for (const [cx, cy, cz] of caps) {
      for (let s = 0; s < capSegs; s++) {
        const a0 = (s / capSegs) * Math.PI * 2;
        const a1 = ((s + 1) / capSegs) * Math.PI * 2;
        const px1 = cx + Math.cos(a1) * halfWidth;
        const pz1 = cz + Math.sin(a1) * halfWidth;
        const py1 = sampleY ? sampleY(px1, pz1) : cy;
        const px0 = cx + Math.cos(a0) * halfWidth;
        const pz0 = cz + Math.sin(a0) * halfWidth;
        const py0 = sampleY ? sampleY(px0, pz0) : cy;
        positions.push(cx, cy, cz, px1, py1, pz1, px0, py0, pz0);
        pushTriNormal(normals, cx, cy, cz, px1, py1, pz1, px0, py0, pz0);
        if (worldSpaceUv) {
          const [cu, cv] = computeWorldSpaceAsphaltUV(cx, cz, uvScale);
          const [p1u, p1v] = computeWorldSpaceAsphaltUV(px1, pz1, uvScale);
          const [p0u, p0v] = computeWorldSpaceAsphaltUV(px0, pz0, uvScale);
          uvs.push(cu, cv, p1u, p1v, p0u, p0v);
        } else {
          uvs.push(
            0.5, 0.5,
            0.5 + Math.cos(a1) * 0.5, 0.5 + Math.sin(a1) * 0.5,
            0.5 + Math.cos(a0) * 0.5, 0.5 + Math.sin(a0) * 0.5
          );
        }
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  return geo;
}

function buildCurbStrips(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  halfWidth: number,
  ya: number,
  yb: number,
  stripWidth = 0.28,
  sampleY?: (x: number, z: number) => number
): THREE.BufferGeometry | null {
  const dx = bx - ax;
  const dz = bz - az;
  const segLen = Math.hypot(dx, dz);
  if (segLen < 0.4) return null;
  const px = -dz / segLen;
  const pz = dx / segLen;
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const v1 = segLen * 0.35;

  for (const side of [-1, 1]) {
    const inner = halfWidth + 0.01;
    const outer = inner + stripWidth;
    const x0 = ax + px * side * inner, z0 = az + pz * side * inner;
    const x1 = ax + px * side * outer, z1 = az + pz * side * outer;
    const x2 = bx + px * side * inner, z2 = bz + pz * side * inner;
    const x3 = bx + px * side * outer, z3 = bz + pz * side * outer;
    const y0 = sampleY ? sampleY(x0, z0) : ya;
    const y1 = sampleY ? sampleY(x1, z1) : ya;
    const y2 = sampleY ? sampleY(x2, z2) : yb;
    const y3 = sampleY ? sampleY(x3, z3) : yb;
    if (side > 0) {
      positions.push(x0, y0, z0, x2, y2, z2, x1, y1, z1, x1, y1, z1, x2, y2, z2, x3, y3, z3);
      pushTriNormal(normals, x0, y0, z0, x2, y2, z2, x1, y1, z1);
      pushTriNormal(normals, x1, y1, z1, x2, y2, z2, x3, y3, z3);
    } else {
      positions.push(x1, y1, z1, x3, y3, z3, x0, y0, z0, x0, y0, z0, x3, y3, z3, x2, y2, z2);
      pushTriNormal(normals, x1, y1, z1, x3, y3, z3, x0, y0, z0);
      pushTriNormal(normals, x0, y0, z0, x3, y3, z3, x2, y2, z2);
    }
    uvs.push(0, 0, 0, v1, 1, 0, 1, 0, 0, v1, 1, v1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  return geo;
}

/**
 * Builds soft-gradient gutter contact AO ribbons hugging the asphalt side of both road curbs
 * (v=0 flush at the curb face, v=1 feathered cleanly outward across the gutter lane).
 */
function buildGutterAORibbons(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  halfWidth: number,
  ya: number,
  yb: number,
  aoWidth = 0.68,
  sampleY?: (x: number, z: number) => number,
  onlySide?: -1 | 1
): THREE.BufferGeometry | null {
  const dx = bx - ax;
  const dz = bz - az;
  const segLen = Math.hypot(dx, dz);
  if (segLen < 0.4) return null;
  const px = -dz / segLen;
  const pz = dx / segLen;
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const u1 = segLen * 0.25;

  const sides: readonly (-1 | 1)[] = onlySide !== undefined ? [onlySide] : [-1, 1];
  for (const side of sides) {
    const outer = halfWidth + 0.015; // Flush against curb face
    const inner = Math.max(0.2, outer - aoWidth); // Feather inward toward road center
    const x0 = ax + px * side * outer, z0 = az + pz * side * outer;
    const x1 = ax + px * side * inner, z1 = az + pz * side * inner;
    const x2 = bx + px * side * outer, z2 = bz + pz * side * outer;
    const x3 = bx + px * side * inner, z3 = bz + pz * side * inner;
    const y0 = (sampleY ? sampleY(x0, z0) : ya) + 0.014;
    const y1 = (sampleY ? sampleY(x1, z1) : ya) + 0.014;
    const y2 = (sampleY ? sampleY(x2, z2) : yb) + 0.014;
    const y3 = (sampleY ? sampleY(x3, z3) : yb) + 0.014;
    const crossY = (z2 - z0) * (x1 - x0) - (x2 - x0) * (z1 - z0);
    if (crossY >= 0) {
      positions.push(x0, y0, z0, x2, y2, z2, x1, y1, z1, x1, y1, z1, x2, y2, z2, x3, y3, z3);
      uvs.push(0, 0, u1, 0, 0, 1, 0, 1, u1, 0, u1, 1);
    } else {
      positions.push(x0, y0, z0, x1, y1, z1, x2, y2, z2, x1, y1, z1, x3, y3, z3, x2, y2, z2);
      uvs.push(0, 0, 0, 1, u1, 0, 0, 1, u1, 1, u1, 0);
    }
    normals.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  return geo;
}

function buildBridgeParapets(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  halfWidth: number,
  ya: number,
  yb: number
): THREE.BufferGeometry | null {
  const dx = bx - ax;
  const dz = bz - az;
  const segLen = Math.hypot(dx, dz);
  if (segLen < 1.0) return null;
  const yaw = Math.atan2(dx, dz);
  const pitch = -Math.atan2(yb - ya, segLen);
  const fullLen = Math.hypot(segLen, yb - ya);
  const mx = (ax + bx) * 0.5;
  const mz = (az + bz) * 0.5;
  const my = (ya + yb) * 0.5;
  const nx = -dz / segLen;
  const nz = dx / segLen;

  const geos: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const rail = new THREE.BoxGeometry(0.45, 0.96, fullLen);
    rail.rotateX(pitch);
    rail.rotateY(yaw);
    rail.translate(mx + nx * side * (halfWidth + 0.2), my + 0.46, mz + nz * side * (halfWidth + 0.2));
    geos.push(prepForMerge(rail));
  }
  const merged = mergeGeometries(geos, false);
  geos.forEach((g) => g.dispose());
  return merged;
}

function buildSegmentDash(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  ya: number,
  yb: number,
  dashLen = 3.8,
  gapLen = 5.2,
  halfW = 0.095,
  lateralOffset = 0
): THREE.BufferGeometry | null {
  const dx = bx - ax;
  const dz = bz - az;
  const segLen = Math.hypot(dx, dz);
  if (segLen < 6.0) return null;
  const dirX = dx / segLen;
  const dirZ = dz / segLen;
  const perpX = -dirZ;
  const perpZ = dirX;
  const ox = perpX * lateralOffset;
  const oz = perpZ * lateralOffset;
  const nx = perpX * halfW;
  const nz = perpZ * halfW;

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const cycle = dashLen + gapLen;

  for (let d = 3.8; d + dashLen < segLen - 3.6; d += cycle) {
    const t0 = d / segLen;
    const t1 = (d + dashLen) / segLen;
    const sy = ya + (yb - ya) * t0;
    const ey = ya + (yb - ya) * t1;
    const sx = ax + dirX * d + ox;
    const sz = az + dirZ * d + oz;
    const ex = ax + dirX * (d + dashLen) + ox;
    const ez = az + dirZ * (d + dashLen) + oz;
    positions.push(
      sx + nx, sy, sz + nz, ex + nx, ey, ez + nz, sx - nx, sy, sz - nz,
      sx - nx, sy, sz - nz, ex + nx, ey, ez + nz, ex - nx, ey, ez - nz
    );
    for (let k = 0; k < 6; k++) normals.push(0, 1, 0);
    uvs.push(0, 0, 0, 1, 1, 0, 1, 0, 0, 1, 1, 1);
  }
  if (positions.length === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  return geo;
}

function buildSegmentSolidLine(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  ya: number,
  yb: number,
  halfW = 0.075,
  lateralOffset = 0
): THREE.BufferGeometry | null {
  const dx = bx - ax;
  const dz = bz - az;
  const segLen = Math.hypot(dx, dz);
  if (segLen < 8.5) return null;
  const dirX = dx / segLen;
  const dirZ = dz / segLen;
  const perpX = -dirZ;
  const perpZ = dirX;
  const ox = perpX * lateralOffset;
  const oz = perpZ * lateralOffset;
  const nx = perpX * halfW;
  const nz = perpZ * halfW;

  const trim = Math.min(3.5, segLen * 0.18);
  const t0 = trim / segLen;
  const t1 = 1 - t0;
  const sy = ya + (yb - ya) * t0;
  const ey = ya + (yb - ya) * t1;
  const sx = ax + dirX * trim + ox;
  const sz = az + dirZ * trim + oz;
  const ex = bx - dirX * trim + ox;
  const ez = bz - dirZ * trim + oz;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      [
        sx + nx, sy, sz + nz, ex + nx, ey, ez + nz, sx - nx, sy, sz - nz,
        sx - nx, sy, sz - nz, ex + nx, ey, ez + nz, ex - nx, ey, ez - nz,
      ],
      3
    )
  );
  geo.setAttribute(
    'normal',
    new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3)
  );
  geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 0, 1, 1, 0, 1, 0, 0, 1, 1, 1], 2));
  return geo;
}

function buildZebraCrosswalk(
  cx: number,
  cz: number,
  roadWidth: number,
  yaw: number,
  y: number
): THREE.BufferGeometry {
  const stripeCount = Math.max(4, Math.min(10, Math.floor(roadWidth / 1.15)));
  const span = roadWidth - 0.9;
  const step = span / stripeCount;
  const stripeW = step * 0.52;
  const stripeLen = 2.6;

  const geos: THREE.BufferGeometry[] = [];
  for (let i = 0; i < stripeCount; i++) {
    const off = -span * 0.5 + (i + 0.5) * step;
    const g = new THREE.PlaneGeometry(stripeW, stripeLen);
    g.rotateX(-Math.PI / 2);
    g.translate(off, y, 0);
    g.rotateY(yaw);
    g.translate(cx, 0, cz);
    geos.push(prepForMerge(g));
  }
  const merged = mergeGeometries(geos, false)!;
  geos.forEach((g) => g.dispose());
  return merged;
}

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

const GROUND_FLOOR_H = 3.8; // Exact Iranian commercial/pilot ground floor height (m)
const FLOOR_H = 3.15; // Exact Iranian upper floor-to-floor height (m)
const FACADE_TILE_W = 14.4; // 4 architectural bays × 3.60 m
const SHOP_TILE_W = FACADE_TILE_W * 2; // 8 unique Persian shop bays × 3.60 m = 28.8 m
const FACADE_TILE_H = 12.6; // 4 upper floors × 3.15 m

/**
 * Exact Wall-Tangent 1:1 Metric UV Mapper:
 * Projects horizontal coordinate U along the triangle's true wall tangent (zero diagonal stretching)
 * and anchors vertical coordinate V strictly to baseY (zero sidewalk clipping or floating shopfronts).
 */
function applyMetricWallTangentUvs(
  geo: THREE.BufferGeometry,
  baseY: number,
  tileW = FACADE_TILE_W,
  tileH = FACADE_TILE_H
): void {
  const pos = geo.getAttribute('position');
  const norm = geo.getAttribute('normal');
  let uv = geo.getAttribute('uv');
  if (!uv || uv.count !== pos.count) {
    uv = new THREE.BufferAttribute(new Float32Array(pos.count * 2), 2);
    geo.setAttribute('uv', uv);
  }
  for (let i = 0; i < pos.count; i++) {
    const nx = norm.getX(i);
    const ny = norm.getY(i);
    const nz = norm.getZ(i);
    if (Math.abs(ny) > 0.7) {
      uv.setXY(i, pos.getX(i) / 10, pos.getZ(i) / 10);
    } else {
      const hLen = Math.hypot(nx, nz) || 1;
      const tx = nz / hLen;
      const tz = -nx / hLen;
      const horiz = pos.getX(i) * tx + pos.getZ(i) * tz;
      uv.setXY(i, horiz / tileW, (pos.getY(i) - baseY) / tileH);
    }
  }
  uv.needsUpdate = true;
}

/**
 * Builds a solid 3D perimeter parapet ring along an arbitrary OSM building footprint polygon.
 */
function buildPolygonParapetRing(
  pts: [number, number][],
  yBase: number,
  height = 0.95,
  thickness = 0.34
): THREE.BufferGeometry | null {
  if (pts.length < 3) return null;
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < pts.length; i++) {
    const [ax, az] = pts[i];
    const [bx, bz] = pts[(i + 1) % pts.length];
    const dx = bx - ax;
    const dz = bz - az;
    const len = Math.hypot(dx, dz);
    if (len < 0.8 || len > 180) continue;
    const g = new THREE.BoxGeometry(thickness, height, len + thickness * 0.6);
    g.rotateY(Math.atan2(dx, dz));
    g.translate((ax + bx) * 0.5, yBase + height * 0.5, (az + bz) * 0.5);
    parts.push(prepForMerge(g));
  }
  if (parts.length === 0) return null;
  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return merged ?? null;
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

  const plaza = new THREE.Mesh(new THREE.CylinderGeometry(16, 16.5, 0.16, 28), stoneMat);
  plaza.position.y = 0.08;
  plaza.receiveShadow = true;
  g.add(plaza);

  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(5.4, 5.7, 2.4, 12), stoneMat);
  plinth.position.y = 1.2;
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  g.add(plinth);

  const tower = new THREE.Mesh(new THREE.CylinderGeometry(4.45, 4.6, 11.4, 24), brickMat);
  tower.position.y = 8.1;
  tower.castShadow = true;
  tower.receiveShadow = true;
  g.add(tower);

  const cornice = new THREE.Mesh(new THREE.CylinderGeometry(4.85, 4.55, 1.35, 24), stoneMat);
  cornice.position.y = 14.2;
  cornice.castShadow = true;
  g.add(cornice);

  const band = new THREE.Mesh(new THREE.CylinderGeometry(4.56, 4.56, 0.48, 24), turquoiseMat);
  band.position.y = 13.05;
  g.add(band);

  const dome = new THREE.Mesh(new THREE.ConeGeometry(4.75, 4.6, 24), brickMat);
  dome.position.y = 17.1;
  dome.castShadow = true;
  g.add(dome);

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
    colliders: [{ id: 'landmark-se-gonbad', minX: x - 5.5, maxX: x + 5.5, minZ: z - 5.5, maxZ: z + 5.5, maxY: 19 }],
  };
}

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

  const floor = new THREE.Mesh(new THREE.BoxGeometry(36, 0.18, 28), stoneMat);
  floor.position.y = 0.09;
  floor.receiveShadow = true;
  g.add(floor);

  const hall = new THREE.Mesh(new THREE.BoxGeometry(22, 9.2, 16), brickMat);
  hall.position.set(0, 4.6, -4.5);
  hall.castShadow = true;
  hall.receiveShadow = true;
  g.add(hall);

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

function buildSquareMonument(
  id: string,
  x: number,
  z: number,
  radius: number,
  title: string,
  subtitle: string,
  bgHex: string,
  stoneMat: THREE.Material,
  waterMat: THREE.Material,
  grassMat: THREE.Material,
  accentMat: THREE.Material,
  poleMat: THREE.Material,
  trackedTextures: THREE.Texture[],
  tallSpire = true
): { group: THREE.Group; colliders: SpatialAABB[] } {
  const g = new THREE.Group();
  g.position.set(x, 0, z);

  const curb = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius + 0.4, 0.34, 32), stoneMat);
  curb.position.y = 0.17;
  curb.receiveShadow = true;
  g.add(curb);

  const lawnGeo = new THREE.CylinderGeometry(radius - 0.8, radius - 0.8, 0.38, 32);
  const lawnUv = lawnGeo.getAttribute('uv');
  if (lawnUv) {
    const lawnSpan = Math.max(6, (radius - 0.8) * 2);
    for (let i = 0; i < lawnUv.count; i++) {
      lawnUv.setXY(i, lawnUv.getX(i) * lawnSpan, lawnUv.getY(i) * lawnSpan);
    }
    lawnUv.needsUpdate = true;
  }
  const lawn = new THREE.Mesh(lawnGeo, grassMat);
  lawn.position.y = 0.19;
  lawn.receiveShadow = true;
  g.add(lawn);

  const poolR = Math.max(3.6, radius * 0.54);
  const poolRim = new THREE.Mesh(new THREE.CylinderGeometry(poolR, poolR + 0.35, 0.74, 28), stoneMat);
  poolRim.position.y = 0.37;
  g.add(poolRim);

  const water = new THREE.Mesh(new THREE.CylinderGeometry(poolR - 0.55, poolR - 0.55, 0.14, 28), waterMat);
  water.position.y = 0.73;
  g.add(water);

  if (tallSpire) {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 2.5, 2.2, 8), stoneMat);
    base.position.y = 1.6;
    base.castShadow = true;
    g.add(base);

    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 1.3, 9.2, 8), accentMat);
    spire.position.y = 7.1;
    spire.castShadow = true;
    g.add(spire);
  } else {
    // Refined stepped travertine plinth + interlocking architectural teal/bronze arches sculpture
    const base = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.1, 1.0, 12), stoneMat);
    base.position.y = 0.9;
    base.castShadow = true;
    g.add(base);
    const tier2 = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 2.2, 0.75, 12), stoneMat);
    tier2.position.y = 1.75;
    g.add(tier2);
    const archR = Math.max(2.2, poolR * 0.34);
    for (let k = 0; k < 3; k++) {
      const arch = new THREE.Mesh(new THREE.TorusGeometry(archR, 0.24, 10, 28, Math.PI), accentMat);
      arch.rotation.y = (k * Math.PI) / 3;
      arch.position.y = 2.12;
      arch.castShadow = true;
      g.add(arch);
    }
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.42, 4.8, 12), stoneMat);
    core.position.y = 4.3;
    core.castShadow = true;
    g.add(core);
  }

  addOverheadSign(g, 0, radius - 0.4, 0, title, subtitle, bgHex, poleMat, trackedTextures);

  const cr = Math.max(4.5, radius - 2.2);
  return {
    group: g,
    colliders: [{ id: `landmark-${id}`, minX: x - cr, maxX: x + cr, minZ: z - cr, maxZ: z + cr, maxY: 11 }],
  };
}


export function buildRealUrmiaCity(
  data: UrmiaCityData,
  anisotropy: number,
  isSoftwareGl: boolean
): RealUrmiaCityRig {
  const root = new THREE.Group();
  root.name = 'real-urmia-city';

  const trackedMats = new Set<THREE.Material>();
  const trackedTextures = new Set<THREE.Texture>();
  const landmarkGeos = new Set<THREE.BufferGeometry>();

  const registerTex = (t: THREE.Texture) => {
    trackedTextures.add(t);
    return t;
  };
  const registerMat = <T extends THREE.Material>(m: T): T => {
    trackedMats.add(m);
    return m;
  };

  // Shared PBR texture sets (1:1 true metric architectural & landscape scale!)
  const asphaltSystem = createGlobalAsphaltSystem(anisotropy, registerTex);
  const sidewalkPbr = createSidewalkPaverPbrSet(anisotropy);
  const terrainPbr = createTerrainDetailPbrSet(anisotropy, 560);
  const outerTerrainMap = terrainPbr.map.clone();
  outerTerrainMap.repeat.set(840, 840);
  outerTerrainMap.needsUpdate = true;
  const outerTerrainNormal = terrainPbr.normalMap.clone();
  outerTerrainNormal.repeat.set(840, 840);
  outerTerrainNormal.needsUpdate = true;
  const outerTerrainRough = terrainPbr.roughnessMap.clone();
  outerTerrainRough.repeat.set(840, 840);
  outerTerrainRough.needsUpdate = true;
  registerTex(outerTerrainMap);
  registerTex(outerTerrainNormal);
  registerTex(outerTerrainRough);
  const outerTerrainPbr = {
    map: outerTerrainMap,
    normalMap: outerTerrainNormal,
    roughnessMap: outerTerrainRough,
  };
  const parkGrassPbr = createParkGrassPbrSet(anisotropy, 0.095);
  const riverBankPbr = createRiverBankPbrSet(anisotropy, 1.0);
  const urbanGroundPbr = createUrbanGroundPbrSet(anisotropy, 0.065);
  const brickWarmPbr = createMetricUpperFacadePbrSet(anisotropy, 'brick_warm', 11);
  const brickOchrePbr = createMetricUpperFacadePbrSet(anisotropy, 'brick_ochre', 19);
  const travertinePbr = createMetricUpperFacadePbrSet(anisotropy, 'travertine_roman', 29);
  const stuccoBeigePbr = createMetricUpperFacadePbrSet(anisotropy, 'stucco_beige', 37);
  const commercialFacade = createMetricUpperFacadePbrSet(anisotropy, 'glass_modern', 41);
  const civicFacade = createMetricUpperFacadePbrSet(anisotropy, 'civic_limestone', 77);
  const groundShopPbr = createMetricGroundShopPbrSet(anisotropy, 7);
  const bitumenRoofPbr = createBitumenRoofPbrSet(anisotropy);
  const barkTex = createPlaneTreeBarkTexture(anisotropy);
  const leafClusterTex = createLeafClusterTexture(anisotropy);
  const pineBoughTex = createPineBoughTexture(anisotropy);
  const graniteRockPbr = createCrackedRockPbrSet(anisotropy, 'granite', 1.0, 512);
  const slateRockPbr = createCrackedRockPbrSet(anisotropy, 'slate', 1.0, 512);

  [
    sidewalkPbr,
    terrainPbr,
    outerTerrainPbr,
    parkGrassPbr,
    riverBankPbr,
    urbanGroundPbr,
    brickWarmPbr,
    brickOchrePbr,
    travertinePbr,
    stuccoBeigePbr,
    commercialFacade,
    civicFacade,
    groundShopPbr,
    graniteRockPbr,
    slateRockPbr,
  ].forEach((set) => {
    registerTex(set.map);
    registerTex(set.normalMap);
    registerTex(set.roughnessMap);
    if ('emissiveMap' in set) registerTex((set as { emissiveMap: THREE.Texture }).emissiveMap);
  });
  registerTex(bitumenRoofPbr.map);
  registerTex(bitumenRoofPbr.roughnessMap);
  registerTex(barkTex);
  registerTex(leafClusterTex);
  registerTex(pineBoughTex);

  const dem: UrmiaDemData | null = getUrmiaDemData();
  const demY = (x: number, z: number) => (dem ? getUrmiaTerrainHeight(x, z, dem) : 0);

  const conformGeometryToDem = (geo: THREE.BufferGeometry, yOffset: number) => {
    const pos = geo.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      pos.setY(i, demY(pos.getX(i), pos.getZ(i)) + yOffset);
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
  };

  // Build real DEM-displaced terrain mesh (inner high-res playable city + outer 25x21km Zagros horizon!)
  const bounds = getUrmiaWorldBounds(data);
  const centerX = (bounds.minX + bounds.maxX) * 0.5;
  const centerZ = (bounds.minZ + bounds.maxZ) * 0.5;
  const spanX = bounds.maxX - bounds.minX;
  const spanZ = bounds.maxZ - bounds.minZ;

  const baseTerrainColorMat = attachTerrainProceduralNoise(
    registerMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        vertexColors: true,
        map: terrainPbr.map,
        normalMap: terrainPbr.normalMap,
        normalScale: new THREE.Vector2(1.15, 1.15),
        roughnessMap: terrainPbr.roughnessMap,
        roughness: 0.94,
        metalness: 0.0,
      })
    ),
    DEFAULT_TERRAIN_NOISE_CONFIG
  );
  const outerMountainMat = attachTerrainProceduralNoise(
    registerMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        vertexColors: true,
        map: outerTerrainPbr.map,
        normalMap: outerTerrainPbr.normalMap,
        normalScale: new THREE.Vector2(1.35, 1.35),
        roughnessMap: outerTerrainPbr.roughnessMap,
        roughness: 0.96,
        metalness: 0.0,
      })
    ),
    MOUNTAIN_TERRAIN_NOISE_CONFIG
  );
  const mountainFogUniforms = attachMountainHeightFog(outerMountainMat);

  // Authentic Urmia valley, orchard basin & Zagros limestone biome palette
  // THREE.Color.setHex() properly converts sRGB hex values into linear vertex color space!
  const cBasinLoam = new THREE.Color(0x6e7346);
  const cBasinEarth = new THREE.Color(0x8e7958);
  const cUrbanEarth = new THREE.Color(0x948367);
  const cUrbanWarm = new THREE.Color(0x847258);
  const cFoothillSteppe = new THREE.Color(0x7e764a);
  const cFoothillOchre = new THREE.Color(0x8f704b);
  const cMidZagros = new THREE.Color(0x755e44);
  const cMidScrub = new THREE.Color(0x565d3b);
  const cHighRidge = new THREE.Color(0x867b6e);
  const cCrestStone = new THREE.Color(0x9d9384);
  const cSlopeRock = new THREE.Color(0x605040);
  const cSteepSlate = new THREE.Color(0x4e463d);
  const _tmpTerrainCol = new THREE.Color();

  const smoothstep01 = (e0: number, e1: number, x: number) => {
    const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0 || 1)));
    return t * t * (3 - 2 * t);
  };

  const computeUrmiaTerrainColor = (
    wx: number,
    wz: number,
    asl: number,
    slope: number,
    out: THREE.Color
  ) => {
    // Low-frequency organic mottling so Urmia valley & foothills never read as uniform bands
    const n1 =
      Math.sin(wx * 0.0014 + wz * 0.0011) * 0.5 +
      Math.cos(wx * 0.0008 - wz * 0.0017) * 0.5;
    const n2 =
      Math.sin(wx * 0.0037 - wz * 0.0029) * 0.5 +
      Math.cos(wx * 0.0025 + wz * 0.0041) * 0.5;
    const mottle = (n1 * 0.65 + n2 * 0.35) * 0.5 + 0.5; // 0..1

    if (asl < 1325) {
      out.copy(cBasinLoam).lerp(cBasinEarth, 0.35 + mottle * 0.45);
    } else if (asl < 1368) {
      const t = smoothstep01(1325, 1368, asl);
      out.copy(cBasinEarth).lerp(cUrbanEarth, 0.45 + t * 0.45);
      out.lerp(cUrbanWarm, mottle * 0.38);
    } else if (asl < 1465) {
      const t = smoothstep01(1368, 1465, asl);
      _tmpTerrainCol.copy(cFoothillSteppe).lerp(cFoothillOchre, mottle * 0.72);
      out.copy(cUrbanEarth).lerp(_tmpTerrainCol, t);
    } else if (asl < 1760) {
      const t = smoothstep01(1465, 1760, asl);
      _tmpTerrainCol.copy(cMidZagros).lerp(cMidScrub, Math.max(0, 0.55 - t * 0.45) * (0.4 + mottle * 0.6));
      out.copy(cFoothillOchre).lerp(_tmpTerrainCol, 0.35 + t * 0.65);
    } else {
      const t = smoothstep01(1760, 2120, asl);
      out.copy(cMidZagros).lerp(cHighRidge, 0.35 + t * 0.5);
      out.lerp(cCrestStone, smoothstep01(1920, 2220, asl) * (0.4 + mottle * 0.5));
    }

    // Slope-based limestone/slate rock exposure on real Band/Sir & Zagros escarpments
    const rockMask = smoothstep01(0.09, 0.28, slope);
    if (rockMask > 0.001) {
      _tmpTerrainCol.copy(cSlopeRock).lerp(cSteepSlate, smoothstep01(0.2, 0.42, slope));
      out.lerp(_tmpTerrainCol, rockMask * 0.78);
    }

    // Subtle elevation-weighted organic brightness variation (never washes out!)
    const bright = 0.91 + mottle * 0.14;
    out.multiplyScalar(bright);
  };

  let innerTerrainMesh: THREE.Mesh;

  if (dem) {
    const ib = dem.inner.bounds;
    const iw = ib.maxX - ib.minX;
    const id = ib.maxZ - ib.minZ;
    const icx = (ib.minX + ib.maxX) * 0.5;
    const icz = (ib.minZ + ib.maxZ) * 0.5;
    const iGeo = new THREE.PlaneGeometry(iw, id, dem.inner.cols - 1, dem.inner.rows - 1);
    iGeo.rotateX(-Math.PI / 2);
    const iPos = iGeo.getAttribute('position');
    for (let i = 0; i < iPos.count; i++) {
      const wx = iPos.getX(i) + icx;
      const wz = iPos.getZ(i) + icz;
      const asl = getUrmiaElevationASL(wx, wz, dem);
      iPos.setY(i, asl - dem.meta.originElevM - 0.22);
    }
    iGeo.computeVertexNormals();
    const iNorm = iGeo.getAttribute('normal');
    const iColors = new Float32Array(iPos.count * 3);
    const vertCol = new THREE.Color();
    for (let i = 0; i < iPos.count; i++) {
      const wx = iPos.getX(i) + icx;
      const wz = iPos.getZ(i) + icz;
      const asl = getUrmiaElevationASL(wx, wz, dem);
      const slope = Math.max(0, 1 - iNorm.getY(i));
      computeUrmiaTerrainColor(wx, wz, asl, slope, vertCol);
      iColors[i * 3] = vertCol.r;
      iColors[i * 3 + 1] = vertCol.g;
      iColors[i * 3 + 2] = vertCol.b;
    }
    iGeo.setAttribute('color', new THREE.BufferAttribute(iColors, 3));
    landmarkGeos.add(iGeo);
    innerTerrainMesh = new THREE.Mesh(iGeo, baseTerrainColorMat);
    innerTerrainMesh.position.set(icx, 0, icz);
    innerTerrainMesh.receiveShadow = true;
    root.add(innerTerrainMesh);

    // Outer real DEM Zagros mountain range & Urmia plain (25.1 x 20.9 km!)
    const ob = dem.outer.bounds;
    const ow = ob.maxX - ob.minX;
    const od = ob.maxZ - ob.minZ;
    const ocx = (ob.minX + ob.maxX) * 0.5;
    const ocz = (ob.minZ + ob.maxZ) * 0.5;
    const oGeo = new THREE.PlaneGeometry(ow, od, dem.outer.cols - 1, dem.outer.rows - 1);
    oGeo.rotateX(-Math.PI / 2);
    const oPos = oGeo.getAttribute('position');
    const insideMask = new Uint8Array(oPos.count);
    for (let i = 0; i < oPos.count; i++) {
      const wx = oPos.getX(i) + ocx;
      const wz = oPos.getZ(i) + ocz;
      const strictlyInside = wx > ib.minX + 120 && wx < ib.maxX - 120 && wz > ib.minZ + 120 && wz < ib.maxZ - 120;
      const nearInner = wx > ib.minX - 60 && wx < ib.maxX + 60 && wz > ib.minZ - 60 && wz < ib.maxZ + 60;
      insideMask[i] = strictlyInside ? 1 : 0;
      const asl = getUrmiaElevationASL(wx, wz, dem);
      // Tuck interior overlap cleanly below inner city mesh so outer Zagros triangles NEVER poke through roads/cars!
      oPos.setY(i, asl - dem.meta.originElevM - (strictlyInside ? 18.0 : nearInner ? 1.8 : 0.4));
    }
    const oIdx = oGeo.getIndex();
    if (oIdx) {
      const keep: number[] = [];
      for (let t = 0; t < oIdx.count; t += 3) {
        const a = oIdx.getX(t);
        const b = oIdx.getX(t + 1);
        const c = oIdx.getX(t + 2);
        // Drop triangles strictly inside playable Urmia city bbox (inner high-res DEM covers them!)
        if (insideMask[a] && insideMask[b] && insideMask[c]) continue;
        keep.push(a, b, c);
      }
      oGeo.setIndex(keep);
    }
    oGeo.computeVertexNormals();
    const oNorm = oGeo.getAttribute('normal');
    const oColors = new Float32Array(oPos.count * 3);
    for (let i = 0; i < oPos.count; i++) {
      const wx = oPos.getX(i) + ocx;
      const wz = oPos.getZ(i) + ocz;
      const asl = getUrmiaElevationASL(wx, wz, dem);
      const slope = Math.max(0, 1 - oNorm.getY(i));
      computeUrmiaTerrainColor(wx, wz, asl, slope, vertCol);
      oColors[i * 3] = vertCol.r;
      oColors[i * 3 + 1] = vertCol.g;
      oColors[i * 3 + 2] = vertCol.b;
    }
    oGeo.setAttribute('color', new THREE.BufferAttribute(oColors, 3));
    landmarkGeos.add(oGeo);
    const outerMesh = new THREE.Mesh(oGeo, outerMountainMat);
    outerMesh.position.set(ocx, 0, ocz);
    outerMesh.receiveShadow = true;
    root.add(outerMesh);
  } else {
    const groundSize = Math.max(13000, Math.max(spanX, spanZ) + 4600);
    const groundGeo = new THREE.PlaneGeometry(groundSize, groundSize);
    groundGeo.rotateX(-Math.PI / 2);
    landmarkGeos.add(groundGeo);
    innerTerrainMesh = new THREE.Mesh(
      groundGeo,
      attachTerrainProceduralNoise(
        registerMat(
          new THREE.MeshStandardMaterial({
            color: 0x998b71,
            map: terrainPbr.map,
            normalMap: terrainPbr.normalMap,
            roughnessMap: terrainPbr.roughnessMap,
            roughness: 0.94,
            metalness: 0.0,
          })
        ),
        DEFAULT_TERRAIN_NOISE_CONFIG
      )
    );
    innerTerrainMesh.position.set(centerX, -0.14, centerZ);
    innerTerrainMesh.receiveShadow = true;
    root.add(innerTerrainMesh);
  }

  // Optional runtime satellite imagery texture drape aligned to real Web Mercator bounds
  let currentSatelliteMode: SatelliteImageryMode = 'off';
  let activeSatTex: THREE.CanvasTexture | null = null;
  let activeSatMat: THREE.MeshStandardMaterial | null = null;
  const setSatelliteImagery = async (mode: SatelliteImageryMode): Promise<void> => {
    currentSatelliteMode = mode;
    if (mode === 'off' || !dem) {
      innerTerrainMesh.material = baseTerrainColorMat;
      return;
    }
    const provider = SATELLITE_IMAGERY_PROVIDERS[mode];
    const bbox = dem.inner.bbox;
    const z = 14;
    const lon2x = (lon: number) => ((lon + 180) / 360) * 2 ** z;
    const lat2y = (lat: number) => {
      const rad = (lat * Math.PI) / 180;
      return ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * 2 ** z;
    };
    const fx0 = lon2x(bbox.minLon);
    const fx1 = lon2x(bbox.maxLon);
    const fy0 = lat2y(bbox.maxLat);
    const fy1 = lat2y(bbox.minLat);
    const minTX = Math.floor(fx0);
    const maxTX = Math.floor(fx1);
    const minTY = Math.floor(fy0);
    const maxTY = Math.floor(fy1);
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 1024;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#9c9282';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const spanTX = Math.max(1e-6, fx1 - fx0);
    const spanTY = Math.max(1e-6, fy1 - fy0);
    const loadImg = (url: string) =>
      new Promise<HTMLImageElement | null>((resolve) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => resolve(img);
        img.onerror = () => resolve(null);
        img.src = url;
      });

    let loadedTiles = 0;
    const jobs: Promise<void>[] = [];
    for (let ty = minTY; ty <= maxTY; ty++) {
      for (let tx = minTX; tx <= maxTX; tx++) {
        const url = provider.tileUrl
          .replace('{z}', String(z))
          .replace('{x}', String(tx))
          .replace('{y}', String(ty));
        jobs.push(
          loadImg(url).then((img) => {
            if (!img) return;
            loadedTiles++;
            const dx = ((tx - fx0) / spanTX) * canvas.width;
            const dy = ((ty - fy0) / spanTY) * canvas.height;
            const dw = (1 / spanTX) * canvas.width + 1;
            const dh = (1 / spanTY) * canvas.height + 1;
            ctx.drawImage(img, dx, dy, dw, dh);
          })
        );
      }
    }
    await Promise.all(jobs);
    if (currentSatelliteMode !== mode || loadedTiles < 2) return;
    if (activeSatTex) {
      trackedTextures.delete(activeSatTex);
      activeSatTex.dispose();
    }
    activeSatTex = new THREE.CanvasTexture(canvas);
    activeSatTex.colorSpace = THREE.SRGBColorSpace;
    activeSatTex.anisotropy = anisotropy;
    trackedTextures.add(activeSatTex);
    if (!activeSatMat) {
      activeSatMat = registerMat(
        new THREE.MeshStandardMaterial({
          map: activeSatTex,
          roughness: 0.94,
          metalness: 0.0,
        })
      );
    } else {
      activeSatMat.map = activeSatTex;
      activeSatMat.needsUpdate = true;
    }
    innerTerrainMesh.material = activeSatMat;
  };

  // Shared PBR city materials — global world-space asphalt system across all road classes
  const roadMaterial = registerMat(
    new THREE.MeshStandardMaterial({
      color: 0xf4eee6,
      map: asphaltSystem.map,
      normalMap: asphaltSystem.normalMap,
      normalScale: new THREE.Vector2(0.46, 0.46),
      roughnessMap: asphaltSystem.roughnessMap,
      roughness: 0.9,
      metalness: 0.03,
      side: THREE.DoubleSide,
    })
  );
  asphaltSystem.enhanceMaterial(roadMaterial, {
    variantId: 'main',
    macroStrength: 0.44,
    wearStrength: 0.34,
    roughnessVar: 0.14,
    tintStrength: 0.9,
  });

  const alleyMat = registerMat(
    new THREE.MeshStandardMaterial({
      color: 0xd9cfc2,
      map: asphaltSystem.map,
      normalMap: asphaltSystem.normalMap,
      normalScale: new THREE.Vector2(0.54, 0.54),
      roughnessMap: asphaltSystem.roughnessMap,
      roughness: 0.93,
      metalness: 0.02,
      side: THREE.DoubleSide,
    })
  );
  asphaltSystem.enhanceMaterial(alleyMat, {
    variantId: 'alley',
    macroStrength: 0.5,
    wearStrength: 0.48,
    roughnessVar: 0.18,
    tintStrength: 1.0,
  });

  const bridgeDeckMat = registerMat(
    new THREE.MeshStandardMaterial({
      color: 0xe6e7e8,
      map: asphaltSystem.map,
      normalMap: asphaltSystem.normalMap,
      normalScale: new THREE.Vector2(0.42, 0.42),
      roughnessMap: asphaltSystem.roughnessMap,
      roughness: 0.84,
      metalness: 0.05,
      side: THREE.DoubleSide,
    })
  );
  asphaltSystem.enhanceMaterial(bridgeDeckMat, {
    variantId: 'bridge',
    macroStrength: 0.36,
    wearStrength: 0.28,
    roughnessVar: 0.12,
    tintStrength: 0.55,
  });
  const sidewalkMat = registerMat(
    new THREE.MeshStandardMaterial({
      color: 0xe5ded2,
      map: sidewalkPbr.map,
      normalMap: sidewalkPbr.normalMap,
      roughness: 0.88,
      metalness: 0.0,
      side: THREE.FrontSide,
    })
  );
  const curbMat = attachGutterEdgeAO(
    registerMat(new THREE.MeshStandardMaterial({ color: 0xcbc3b6, roughness: 0.86, metalness: 0.0 })),
    { minAo: 0.52, fadeUv: 0.58, variantId: 'urmia-curb' }
  );
  const municipalCurbTex = registerTex(buildMunicipalCurbTexture(anisotropy));
  const municipalCurbMat = registerMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: municipalCurbTex,
      roughness: 0.84,
      metalness: 0.0,
    })
  );
  const curbTopMat = registerMat(
    new THREE.MeshStandardMaterial({ color: 0xd9d3c8, roughness: 0.88, metalness: 0.0 })
  );
  const gutterAoMat = registerMat(createCornerGradientAOMaterial(0.56, anisotropy));
  const parkedCarAoTex = registerTex(createVehicleContactAOTexture('car', anisotropy));
  const parkedCarAoMat = registerMat(
    new THREE.MeshBasicMaterial({
      map: parkedCarAoTex,
      transparent: true,
      opacity: 0.84,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );
  const parkedCarAoGeo = new THREE.PlaneGeometry(2.55, 5.15);
  parkedCarAoGeo.rotateX(-Math.PI / 2);
  landmarkGeos.add(parkedCarAoGeo);
  const laneMarkMat = registerMat(new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.72, side: THREE.DoubleSide }));
  const yellowLineMat = registerMat(new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.7, side: THREE.DoubleSide }));
  const parkGrassMat = attachTerrainProceduralNoise(
    registerMat(
      new THREE.MeshStandardMaterial({
        color: 0xe6edd8,
        map: parkGrassPbr.map,
        normalMap: parkGrassPbr.normalMap,
        normalScale: new THREE.Vector2(0.95, 0.95),
        roughnessMap: parkGrassPbr.roughnessMap,
        roughness: 0.95,
        metalness: 0.0,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    ),
    PARK_GRASS_NOISE_CONFIG
  );
  const landuseCommercialMat = attachTerrainProceduralNoise(
    registerMat(
      new THREE.MeshStandardMaterial({
        color: 0xe3dac8,
        map: urbanGroundPbr.map,
        normalMap: urbanGroundPbr.normalMap,
        roughnessMap: urbanGroundPbr.roughnessMap,
        roughness: 0.95,
        metalness: 0.0,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    ),
    { ...URBAN_GROUND_NOISE_CONFIG, variantId: 'urban-comm' }
  );
  const landuseIndustrialMat = attachTerrainProceduralNoise(
    registerMat(
      new THREE.MeshStandardMaterial({
        color: 0xbcb6aa,
        map: urbanGroundPbr.map,
        normalMap: urbanGroundPbr.normalMap,
        roughnessMap: urbanGroundPbr.roughnessMap,
        roughness: 0.96,
        metalness: 0.0,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    ),
    { ...URBAN_GROUND_NOISE_CONFIG, variantId: 'urban-ind', gritStrength: 0.34 }
  );
  const parkingLotMat = registerMat(
    new THREE.MeshStandardMaterial({
      color: 0xcbc7c0,
      map: asphaltSystem.map,
      normalMap: asphaltSystem.normalMap,
      normalScale: new THREE.Vector2(0.5, 0.5),
      roughnessMap: asphaltSystem.roughnessMap,
      roughness: 0.91,
      metalness: 0.02,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  asphaltSystem.enhanceMaterial(parkingLotMat, {
    variantId: 'parking',
    macroStrength: 0.52,
    wearStrength: 0.44,
    roughnessVar: 0.16,
    tintStrength: 0.8,
  });
  const riverWaterMat = registerMat(
    new THREE.MeshStandardMaterial({
      color: 0x116b92,
      roughness: 0.2,
      metalness: 0.18,
      side: THREE.DoubleSide,
    })
  );
  const lakeWaterMat = registerMat(
    new THREE.MeshStandardMaterial({
      color: 0x0f6894,
      roughness: 0.24,
      metalness: 0.14,
      side: THREE.DoubleSide,
    })
  );
  const lakeRimMat = attachTerrainProceduralNoise(
    registerMat(
      new THREE.MeshStandardMaterial({
        color: 0xdfcfb4,
        map: riverBankPbr.map,
        normalMap: riverBankPbr.normalMap,
        roughnessMap: riverBankPbr.roughnessMap,
        roughness: 0.9,
        metalness: 0.0,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    ),
    { ...RIVER_BANK_NOISE_CONFIG, variantId: 'lake-rim' }
  );
  const riverBankMat = attachTerrainProceduralNoise(
    registerMat(
      new THREE.MeshStandardMaterial({
        color: 0xe6ddd0,
        map: riverBankPbr.map,
        normalMap: riverBankPbr.normalMap,
        normalScale: new THREE.Vector2(1.15, 1.15),
        roughnessMap: riverBankPbr.roughnessMap,
        roughness: 0.94,
        metalness: 0.0,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    ),
    RIVER_BANK_NOISE_CONFIG
  );

  // Building facade materials (6 authentic Urmia upper styles + dedicated 3.8m ground-floor shopfront + granite plinth + bitumen roof)
  const makeFacadeMat = (
    pbr: ReturnType<typeof createMetricUpperFacadePbrSet>,
    emHex: number,
    roughness: number,
    metalness: number
  ) =>
    registerMat(
      new THREE.MeshStandardMaterial({
        map: pbr.map,
        normalMap: pbr.normalMap,
        roughnessMap: pbr.roughnessMap,
        emissive: new THREE.Color(emHex),
        emissiveMap: pbr.emissiveMap,
        emissiveIntensity: 0.0,
        roughness,
        metalness,
      })
    );

  const warmBrickMat = attachArchitecturalCornerAO(makeFacadeMat(brickWarmPbr, 0xffdfa8, 0.84, 0.04), {
    minAo: 0.62,
    baseFadeUv: 0.28,
    topCreaseStrength: 0.14,
    edgeCreaseStrength: 0.12,
    variantId: 'urmia-warmbrick',
  });
  const ochreBrickMat = attachArchitecturalCornerAO(makeFacadeMat(brickOchrePbr, 0xffe4b8, 0.82, 0.04), {
    minAo: 0.62,
    baseFadeUv: 0.28,
    topCreaseStrength: 0.14,
    edgeCreaseStrength: 0.12,
    variantId: 'urmia-ochrebrick',
  });
  const creamTravertineMat = attachArchitecturalCornerAO(makeFacadeMat(travertinePbr, 0xffe8c2, 0.78, 0.05), {
    minAo: 0.64,
    baseFadeUv: 0.26,
    topCreaseStrength: 0.14,
    edgeCreaseStrength: 0.11,
    variantId: 'urmia-travertine',
  });
  const stuccoBeigeMat = attachArchitecturalCornerAO(makeFacadeMat(stuccoBeigePbr, 0xffebd0, 0.88, 0.02), {
    minAo: 0.60,
    baseFadeUv: 0.30,
    topCreaseStrength: 0.14,
    edgeCreaseStrength: 0.12,
    variantId: 'urmia-stucco',
  });
  const commercialGlassMat = attachArchitecturalCornerAO(makeFacadeMat(commercialFacade, 0xdbeafe, 0.34, 0.38), {
    minAo: 0.68,
    baseFadeUv: 0.24,
    topCreaseStrength: 0.10,
    edgeCreaseStrength: 0.08,
    variantId: 'urmia-commglass',
  });
  const civicStoneMat = attachArchitecturalCornerAO(makeFacadeMat(civicFacade, 0xfff0c8, 0.76, 0.06), {
    minAo: 0.56,
    baseFadeUv: 0.32,
    topCreaseStrength: 0.15,
    edgeCreaseStrength: 0.12,
    variantId: 'urmia-civic',
  });
  const groundShopMat = attachArchitecturalCornerAO(makeFacadeMat(groundShopPbr, 0xffe2ad, 0.68, 0.14), {
    minAo: 0.42,
    baseFadeUv: 0.46,
    topCreaseStrength: 0.18,
    topFadeUv: 0.16,
    edgeCreaseStrength: 0.12,
    variantId: 'urmia-shop',
  });

  const plinthStoneMat = registerMat(new THREE.MeshStandardMaterial({ color: 0x3b3936, roughness: 0.82, metalness: 0.05 }));
  const roofMat = registerMat(
    new THREE.MeshStandardMaterial({
      map: bitumenRoofPbr.map,
      roughnessMap: bitumenRoofPbr.roughnessMap,
      roughness: 0.94,
      metalness: 0.02,
    })
  );
  const trimMat = registerMat(new THREE.MeshStandardMaterial({ color: 0xdbd3c6, roughness: 0.84, metalness: 0.02 }));
  const monumentStoneMat = registerMat(
    new THREE.MeshStandardMaterial({
      color: 0xf2ece2,
      map: graniteRockPbr.map,
      normalMap: graniteRockPbr.normalMap,
      normalScale: new THREE.Vector2(1.55, 1.55),
      roughnessMap: graniteRockPbr.roughnessMap,
      roughness: 0.92,
      metalness: 0.02,
    })
  );
  const slateBoulderMat = registerMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: slateRockPbr.map,
      normalMap: slateRockPbr.normalMap,
      normalScale: new THREE.Vector2(1.95, 1.95),
      roughnessMap: slateRockPbr.roughnessMap,
      roughness: 0.95,
      metalness: 0.02,
    })
  );
  const balconyRailMat = registerMat(new THREE.MeshStandardMaterial({ color: 0x262b30, roughness: 0.45, metalness: 0.65 }));
  const coolerMetalMat = registerMat(new THREE.MeshStandardMaterial({ color: 0xc2c9cf, roughness: 0.48, metalness: 0.55 }));
  const seljukBrickMat = registerMat(new THREE.MeshStandardMaterial({ color: 0xb67d47, roughness: 0.9, metalness: 0.02 }));
  const turquoiseMat = registerMat(new THREE.MeshStandardMaterial({ color: 0x168ea1, roughness: 0.28, metalness: 0.1 }));
  const darkArchMat = registerMat(new THREE.MeshStandardMaterial({ color: 0x26201a, roughness: 0.95 }));
  const goldMat = registerMat(new THREE.MeshStandardMaterial({ color: 0xd4a446, roughness: 0.32, metalness: 0.78 }));
  const poleMat = registerMat(new THREE.MeshStandardMaterial({ color: 0x3b424c, roughness: 0.55, metalness: 0.65 }));
  const busStopBlueMat = registerMat(new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.4, metalness: 0.3 }));
  const busGlassMat = registerMat(new THREE.MeshStandardMaterial({ color: 0xbae6fd, roughness: 0.15, metalness: 0.2, transparent: true, opacity: 0.55 }));
  const awningMats = [
    registerMat(new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.85 })),
    registerMat(new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.85 })),
    registerMat(new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.85 })),
    registerMat(new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.85 })),
  ];
  const parkedCarMats = createParkedCarMaterialSet(isSoftwareGl);
  if (parkedCarMats.clearCoatNormalMap) registerTex(parkedCarMats.clearCoatNormalMap);
  parkedCarMats.bodyMats.forEach((m) => registerMat(m));
  if (parkedCarMats.bodyInstancedMat) registerMat(parkedCarMats.bodyInstancedMat);
  registerMat(parkedCarMats.glassMat);
  registerMat(parkedCarMats.trimMat);
  registerMat(parkedCarMats.chromeMat);
  registerMat(parkedCarMats.tireMat);
  registerMat(parkedCarMats.rimMat);
  registerMat(parkedCarMats.headMat);
  registerMat(parkedCarMats.amberMat);
  registerMat(parkedCarMats.tailMat);
  registerMat(parkedCarMats.plateMat);
  if (parkedCarMats.metalVertMat) registerMat(parkedCarMats.metalVertMat);
  if (parkedCarMats.matteVertMat) registerMat(parkedCarMats.matteVertMat);
  if (parkedCarMats.lampVertMat) registerMat(parkedCarMats.lampVertMat);
  const bollardMat = registerMat(new THREE.MeshStandardMaterial({ color: 0x3b424c, roughness: 0.52, metalness: 0.45 }));
  const awningValanceMat = registerMat(new THREE.MeshStandardMaterial({ color: 0xf1ece1, roughness: 0.88 }));
  const lampBulbMaterial = registerMat(
    new THREE.MeshStandardMaterial({
      color: 0xfef3c7,
      emissive: new THREE.Color(0xffd27d),
      emissiveIntensity: 0.25,
      roughness: 0.28,
    })
  );
  const sigRedMat = registerMat(new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 1.5 }));
  const sigAmberMat = registerMat(new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xf59e0b, emissiveIntensity: 0.2 }));
  const sigGreenMat = registerMat(new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x22c55e, emissiveIntensity: 0.3 }));
  const sigBackplateMat = registerMat(new THREE.MeshStandardMaterial({ color: 0x1b2026, roughness: 0.7, metalness: 0.3 }));
  const trunkMat = registerMat(
    new THREE.MeshStandardMaterial({
      color: 0xd8cfc2,
      map: barkTex,
      roughness: 0.94,
    })
  );
  const leafBroadMat = registerMat(
    new THREE.MeshStandardMaterial({
      map: leafClusterTex,
      alphaTest: 0.38,
      side: THREE.DoubleSide,
      roughness: 0.88,
      metalness: 0.0,
    })
  );
  const leafPineMat = registerMat(
    new THREE.MeshStandardMaterial({
      map: pineBoughTex,
      alphaTest: 0.38,
      side: THREE.DoubleSide,
      roughness: 0.9,
      metalness: 0.0,
    })
  );

  const windowMaterials = [
    warmBrickMat,
    ochreBrickMat,
    creamTravertineMat,
    stuccoBeigeMat,
    commercialGlassMat,
    civicStoneMat,
    groundShopMat,
  ];

  // Branching Oriental plane tree (چنار) trunk + primary limbs + flush sidewalk tree pit rim
  const trunkParts: THREE.BufferGeometry[] = [
    prepForMerge(new THREE.CylinderGeometry(0.14, 0.26, 3.8, 7).translate(0, 1.9, 0)),
    // Flush concrete pit border around base
    prepForMerge(new THREE.BoxGeometry(1.12, 0.06, 1.12).translate(0, 0.03, 0)),
  ];
  const limbs: Array<[number, number, number, number, number]> = [
    [0.52, 0.2, 2.3, 2.85, 0.1],
    [-0.48, 0.9, 2.1, 3.05, 2.2],
    [0.44, -0.5, 2.0, 2.95, 4.1],
    [-0.32, 0.4, 1.8, 3.35, 5.4],
  ];
  for (const [tiltX, tiltZ, len, y, rotY] of limbs) {
    const limb = new THREE.CylinderGeometry(0.055, 0.105, len, 5);
    limb.translate(0, len * 0.5, 0);
    limb.rotateX(tiltX);
    limb.rotateZ(tiltZ);
    limb.rotateY(rotY);
    limb.translate(0, y, 0);
    trunkParts.push(prepForMerge(limb));
  }
  const trunkGeo = mergeGeometries(trunkParts, false)!;
  trunkParts.forEach((g) => g.dispose());

  // Airy multi-angle alpha-cutout leaf cluster crown (zero Minecraft spheres!)
  const broadParts: THREE.BufferGeometry[] = [];
  const crownClusters: Array<[number, number, number, number]> = [
    [0, 5.5, 0, 2.8],
    [1.1, 4.7, 0.7, 2.3],
    [-1.15, 4.8, 0.65, 2.25],
    [0.75, 4.9, -1.05, 2.3],
    [-0.85, 4.65, -0.95, 2.2],
    [0.15, 6.25, 0.35, 2.15],
    [-0.3, 6.1, -0.45, 2.1],
    [1.55, 4.15, -0.25, 1.95],
    [-1.5, 4.2, -0.1, 1.9],
  ];
  for (let i = 0; i < crownClusters.length; i++) {
    const [cx, cy, cz, s] = crownClusters[i];
    // Crossed oblique planes per cluster for rich 360° foliage volume
    const p1 = new THREE.PlaneGeometry(s, s * 0.92);
    p1.rotateX((i % 2 === 0 ? 0.35 : -0.35) + (i % 3) * 0.12);
    p1.rotateY(i * 0.95);
    p1.translate(cx, cy, cz);
    broadParts.push(prepForMerge(p1));

    const p2 = new THREE.PlaneGeometry(s * 0.95, s * 0.88);
    p2.rotateX(0.45 - (i % 3) * 0.25);
    p2.rotateY(i * 0.95 + Math.PI * 0.5);
    p2.translate(cx, cy + 0.08, cz);
    broadParts.push(prepForMerge(p2));
  }
  const broadGeo = mergeGeometries(broadParts, false)!;
  broadParts.forEach((g) => g.dispose());

  // Layered conifer pine/cypress using alpha-cutout radiating bough tiers
  const pineParts: THREE.BufferGeometry[] = [];
  for (let layer = 0; layer < 5; layer++) {
    const t = layer / 4;
    const r = 2.65 - t * 1.48;
    const y = 2.35 + layer * 0.98;
    const disc = new THREE.PlaneGeometry(r * 2, r * 2);
    disc.rotateX(-Math.PI / 2 + (layer % 2 === 0 ? 0.08 : -0.08));
    disc.rotateY(layer * 0.65);
    disc.translate(0, y, 0);
    pineParts.push(prepForMerge(disc));

    const skirt = new THREE.ConeGeometry(r * 0.92, 1.35 - t * 0.35, 7, 1, true);
    skirt.translate(0, y + 0.22, 0);
    pineParts.push(prepForMerge(skirt));
  }
  const pineGeo = mergeGeometries(pineParts, false)!;
  pineParts.forEach((g) => g.dispose());

  // Sleek tapered curved highway streetlamp with concrete base collar & cobra-head housing
  const lampPoleParts = [
    prepForMerge(new THREE.CylinderGeometry(0.18, 0.22, 0.45, 8).translate(0, 0.225, 0)),
    prepForMerge(new THREE.CylinderGeometry(0.068, 0.125, 6.7, 8).translate(0, 3.65, 0)),
  ];
  const lampPoleGeo = mergeGeometries(lampPoleParts, false)!;
  lampPoleParts.forEach((g) => g.dispose());

  const armCurve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(0, 6.9, 0),
    new THREE.Vector3(0, 7.65, 0.45),
    new THREE.Vector3(0, 7.75, 1.75)
  );
  const armTube = new THREE.TubeGeometry(armCurve, 8, 0.055, 6, false);
  const cobraHead = new THREE.BoxGeometry(0.38, 0.14, 0.68);
  cobraHead.translate(0, 7.76, 1.92);
  const lampArmGeo = mergeGeometries([prepForMerge(armTube), prepForMerge(cobraHead)], false)!;
  armTube.dispose();
  cobraHead.dispose();
  const lampFrameGeo = mergeGeometries([prepForMerge(lampPoleGeo), prepForMerge(lampArmGeo)], false)!;

  const lampBulbGeo = new THREE.BoxGeometry(0.28, 0.06, 0.46);
  lampBulbGeo.translate(0, 7.68, 1.94);

  const bollardGeo = new THREE.CylinderGeometry(0.085, 0.10, 0.84, 8);
  bollardGeo.translate(0, 0.42, 0);

  const sigPoleGeo = new THREE.CylinderGeometry(0.095, 0.135, 5.4, 8);
  const sigArmGeo = new THREE.BoxGeometry(3.6, 0.14, 0.14);
  const sigFrameGeo = mergeGeometries(
    [
      prepForMerge(sigPoleGeo.clone().translate(0, 2.75, 0)),
      prepForMerge(sigArmGeo.clone().translate(-1.6, 5.25, 0)),
    ],
    false
  )!;
  const sigBoxGeo = new THREE.BoxGeometry(0.56, 1.52, 0.36);
  sigBoxGeo.translate(-2.6, 5.0, 0);
  const sigLightRGeo = new THREE.SphereGeometry(0.14, 8, 8);
  sigLightRGeo.translate(-2.6, 5.43, 0.17);
  const sigLightAGeo = new THREE.SphereGeometry(0.14, 8, 8);
  sigLightAGeo.translate(-2.6, 5.0, 0.17);
  const sigLightGGeo = new THREE.SphereGeometry(0.14, 8, 8);
  sigLightGGeo.translate(-2.6, 4.57, 0.17);

  const busPoleGeo = new THREE.CylinderGeometry(0.06, 0.08, 2.7, 6);
  const busRoofGeo = new THREE.BoxGeometry(3.4, 0.12, 1.6);
  const busFrameGeo = mergeGeometries(
    [
      prepForMerge(busPoleGeo.clone().translate(-1.45, 1.35, -0.5)),
      prepForMerge(busPoleGeo.clone().translate(1.45, 1.35, -0.5)),
      prepForMerge(busRoofGeo.clone().translate(0, 2.7, 0)),
    ],
    false
  )!;
  const busBackGeo = new THREE.BoxGeometry(3.2, 2.1, 0.08);
  busBackGeo.translate(0, 1.35, -0.65);
  const busBenchGeo = new THREE.BoxGeometry(2.2, 0.12, 0.48);
  busBenchGeo.translate(0, 0.55, -0.25);
  const busSignGeo = new THREE.BoxGeometry(0.82, 0.52, 0.1);
  busSignGeo.translate(1.9, 2.55, 0.25);

  const parkedCarCatalog = buildParkedCarModelCatalog();
  [
    trunkGeo,
    broadGeo,
    pineGeo,
    lampPoleGeo,
    lampArmGeo,
    lampFrameGeo,
    lampBulbGeo,
    bollardGeo,
    sigPoleGeo,
    sigArmGeo,
    sigFrameGeo,
    sigBoxGeo,
    sigLightRGeo,
    sigLightAGeo,
    sigLightGGeo,
    busPoleGeo,
    busRoofGeo,
    busFrameGeo,
    busBackGeo,
    busBenchGeo,
    busSignGeo,
    ...parkedCarCatalog.peugeot_405.allGeos,
    ...parkedCarCatalog.paykan.allGeos,
  ].forEach((g) => landmarkGeos.add(g));

  // Fast spatial lookup grids for infill safety checks (never overlap real buildings, parks, water, parkings!)
  const realBldBoxes = getUrmiaBuildingColliders(data);
  const realBldGrid = new SpatialHashGrid(32);
  realBldGrid.insertMany(realBldBoxes);

  const excludeZoneGrid = new SpatialHashGrid(48);
  const polyBbox = (pts: [number, number][]) => {
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const [px, pz] of pts) {
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (pz < minZ) minZ = pz;
      if (pz > maxZ) maxZ = pz;
    }
    return { minX, maxX, minZ, maxZ, w: maxX - minX, d: maxZ - minZ };
  };

  const largeParks: UrmiaPolygonFeature[] = [];
  const parkBboxes: { poly: UrmiaPolygonFeature; minX: number; maxX: number; minZ: number; maxZ: number }[] = [];
  for (const p of data.parks) {
    if (p.pts.length < 3) continue;
    const bb = polyBbox(p.pts);
    parkBboxes.push({ poly: p, minX: bb.minX, maxX: bb.maxX, minZ: bb.minZ, maxZ: bb.maxZ });
    if (bb.w >= 110 || bb.d >= 110) largeParks.push(p);
    excludeZoneGrid.insert({ id: `park-${p.id}`, minX: bb.minX, maxX: bb.maxX, minZ: bb.minZ, maxZ: bb.maxZ });
  }
  const parkingBboxes: { poly: UrmiaPolygonFeature; minX: number; maxX: number; minZ: number; maxZ: number }[] = [];
  for (const pk of data.parkings) {
    if (pk.pts.length < 3) continue;
    const bb = polyBbox(pk.pts);
    parkingBboxes.push({ poly: pk, minX: bb.minX, maxX: bb.maxX, minZ: bb.minZ, maxZ: bb.maxZ });
    excludeZoneGrid.insert({ id: `pk-${pk.id}`, minX: bb.minX, maxX: bb.maxX, minZ: bb.minZ, maxZ: bb.maxZ });
  }
  const waterPolyBboxes: { poly: UrmiaPolygonFeature; minX: number; maxX: number; minZ: number; maxZ: number }[] = [];
  for (const wp of data.waterPolygons || []) {
    if (wp.pts.length < 3) continue;
    const bb = polyBbox(wp.pts);
    waterPolyBboxes.push({ poly: wp, minX: bb.minX, maxX: bb.maxX, minZ: bb.minZ, maxZ: bb.maxZ });
    excludeZoneGrid.insert({ id: `wp-${wp.id}`, minX: bb.minX - 6, maxX: bb.maxX + 6, minZ: bb.minZ - 6, maxZ: bb.maxZ + 6 });
  }
  // Register waterway segments in exclusion grid so infill buildings never stand inside Shahr Chay river!
  for (const ww of data.waterways) {
    const hw = ww.width * 0.5 + 8;
    for (let i = 0; i < ww.pts.length - 1; i++) {
      const [ax, az] = ww.pts[i];
      const [bx, bz] = ww.pts[i + 1];
      excludeZoneGrid.insert({
        id: `ww-${ww.id}-${i}`,
        minX: Math.min(ax, bx) - hw,
        maxX: Math.max(ax, bx) + hw,
        minZ: Math.min(az, bz) - hw,
        maxZ: Math.max(az, bz) + hw,
      });
    }
  }

  const customMonumentZones = [
    { x: MAFI_CENTER.x, z: MAFI_CENTER.z, r: MAFI_INFILL_EXCLUSION_RADIUS }, // Chaharrah Mafi hero landmarks
    { x: COURTHOUSE_POS.x, z: COURTHOUSE_POS.z, r: COURTHOUSE_POS.radius + 4 }, // Urmia Civil Courthouse
    { x: -362.65, z: 196.72, r: 22 }, // Se Gonbad
    { x: -425.31, z: -658.83, r: 38 }, // Jameh Mosque
    { x: -385.40, z: -879.31, r: 22 }, // Velayat Sq
    { x: -1389.4, z: 125.2, r: 24 }, // Enghelab Sq
    { x: -889.3, z: 282.7, r: 20 }, // Khayyam Sq
    { x: -1259.1, z: -460.5, r: 20 }, // Emam Hossein Sq
  ];

  // Mount real-world photographed Chaharrah Mafi landmarks (built from user's 12 Neshan street photos!)
  const mafiHeroGroup = buildChaharrahMafiLandmarks({
    demY,
    anisotropy,
    registerTex,
    registerMat,
    addGeo: (g) => {
      landmarkGeos.add(g);
      return g;
    },
    trunkGeo,
    broadGeo,
    trunkMat,
    leafBroadMat,
  });
  root.add(mafiHeroGroup);

  // Global water polygons (incl. Ellar Baghi Artificial Lake) — flat real water level anchored to terrain!
  for (const wp of data.waterPolygons || []) {
    if (wp.pts.length < 3) continue;
    const shape = buildFootprintShape(wp.pts);
    if (!shape) continue;
    let avgY = 0;
    for (const [px, pz] of wp.pts) avgY += demY(px, pz);
    avgY /= wp.pts.length;
    const lakeY = avgY + 0.062;

    const rimGeo = new THREE.ShapeGeometry(shape);
    rimGeo.rotateX(-Math.PI / 2);
    rimGeo.scale(1.008, 1, 1.008);
    const wBox = polyBbox(wp.pts);
    const wCx = (wBox.minX + wBox.maxX) * 0.5;
    const wCz = (wBox.minZ + wBox.maxZ) * 0.5;
    rimGeo.translate(-wCx * 0.008, 0, -wCz * 0.008);
    const rPos = rimGeo.getAttribute('position');
    for (let i = 0; i < rPos.count; i++) {
      rPos.setY(i, Math.max(lakeY - 0.02, demY(rPos.getX(i), rPos.getZ(i)) + 0.042));
    }
    rPos.needsUpdate = true;
    rimGeo.computeVertexNormals();
    landmarkGeos.add(rimGeo);
    const rimMesh = new THREE.Mesh(rimGeo, lakeRimMat);
    rimMesh.frustumCulled = false;
    rimMesh.receiveShadow = true;
    root.add(rimMesh);

    const wGeo = new THREE.ShapeGeometry(shape);
    wGeo.rotateX(-Math.PI / 2);
    wGeo.translate(0, lakeY, 0);
    landmarkGeos.add(wGeo);
    const wMesh = new THREE.Mesh(wGeo, lakeWaterMat);
    wMesh.frustumCulled = false;
    wMesh.receiveShadow = true;
    root.add(wMesh);
  }

  // Global large parks (Ellar Baghi, Al-Ghadir, Forest Park, Fadak, etc.) — zero chunk pop-out!
  const globalParkTreeList: { x: number; z: number; scale: number; isPine: boolean }[] = [];
  for (const park of largeParks) {
    const shape = buildFootprintShape(park.pts);
    if (!shape) continue;
    const geo = new THREE.ShapeGeometry(shape);
    geo.rotateX(-Math.PI / 2);
    conformGeometryToDem(geo, 0.048);
    landmarkGeos.add(geo);
    const mesh = new THREE.Mesh(geo, parkGrassMat);
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    root.add(mesh);

    const bb = polyBbox(park.pts);
    const count = Math.min(280, Math.max(30, Math.floor((bb.w * bb.d) / 680)));
    for (let i = 0; i < count; i++) {
      const h1 = hash2D(park.id + i * 1.37, i * 3.11, 1);
      const h2 = hash2D(i * 2.71, park.id + i * 0.93, 2);
      const tx = bb.minX + 4 + h1 * Math.max(1, bb.w - 8);
      const tz = bb.minZ + 4 + h2 * Math.max(1, bb.d - 8);
      if (!isPointInsidePolygon2D(tx, tz, park.pts)) continue;
      if (customMonumentZones.some((m) => Math.hypot(tx - m.x, tz - m.z) < m.r)) continue;
      if (waterPolyBboxes.some((w) => tx >= w.minX && tx <= w.maxX && tz >= w.minZ && tz <= w.maxZ && isPointInsidePolygon2D(tx, tz, w.poly.pts))) continue;
      const near = findNearestUrmiaRoad(data, tx, tz, 35);
      if (near && near.distance < getRoadHalfWidth(near.road) + 2.0) continue;
      globalParkTreeList.push({ x: tx, z: tz, scale: 0.9 + (i % 5) * 0.16, isPine: i % 3 === 0 });
    }
  }
  const globalTreeObjects: THREE.Object3D[] = [];
  if (globalParkTreeList.length > 0) {
    const dummy = new THREE.Object3D();
    const gBroadList = globalParkTreeList.filter((t) => !t.isPine);
    const gPineList = globalParkTreeList.filter((t) => t.isPine);
    const mountSpecies = (list: typeof globalParkTreeList, crownGeo: THREE.BufferGeometry, crownMat: THREE.Material, yawStep: number) => {
      if (list.length === 0) return;
      const trInst = new THREE.InstancedMesh(trunkGeo, trunkMat, list.length);
      const crInst = new THREE.InstancedMesh(crownGeo, crownMat, list.length);
      list.forEach((t, i) => {
        dummy.position.set(t.x, demY(t.x, t.z), t.z);
        dummy.rotation.set(0, i * yawStep, 0);
        dummy.scale.setScalar(t.scale);
        dummy.updateMatrix();
        trInst.setMatrixAt(i, dummy.matrix);
        crInst.setMatrixAt(i, dummy.matrix);
      });
      trInst.instanceMatrix.needsUpdate = true;
      crInst.instanceMatrix.needsUpdate = true;
      root.add(trInst, crInst);
      globalTreeObjects.push(trInst, crInst);
    };
    mountSpecies(gBroadList, broadGeo, leafBroadMat, 1.13);
    mountSpecies(gPineList, pineGeo, leafPineMat, 1.37);
  }

  // Index ALL raw OSM features into ChunkSource buckets
  const chunkSources = new Map<string, ChunkSource>();
  const ensureSource = (x: number, z: number): ChunkSource => {
    const { cx, cz, key } = getChunkCoords(x, z);
    let s = chunkSources.get(key);
    if (!s) {
      s = {
        key,
        cx,
        cz,
        roadSegs: [],
        roundabouts: [],
        buildings: [],
        parks: [],
        landuses: [],
        parkings: [],
        waterwaySegs: [],
        signals: [],
        crossings: [],
        busStops: [],
        intersections: [],
      };
      chunkSources.set(key, s);
    }
    return s;
  };

  for (const r of data.roads) {
    for (let i = 0; i < r.pts.length - 1; i++) {
      const [ax, az] = r.pts[i];
      const [bx, bz] = r.pts[i + 1];
      ensureSource((ax + bx) * 0.5, (az + bz) * 0.5).roadSegs.push({ road: r, ax, az, bx, bz });
    }
    if (r.roundabout && r.pts.length >= 6) {
      const first = r.pts[0];
      const last = r.pts[r.pts.length - 1];
      if (Math.hypot(first[0] - last[0], first[1] - last[1]) < 4.5) {
        let cx = 0;
        let cz = 0;
        for (const [px, pz] of r.pts) {
          cx += px;
          cz += pz;
        }
        ensureSource(cx / r.pts.length, cz / r.pts.length).roundabouts.push(r);
      }
    }
  }

  const polyCentroid = (pts: [number, number][]): [number, number] => {
    let cx = 0;
    let cz = 0;
    for (const [px, pz] of pts) {
      cx += px;
      cz += pz;
    }
    return [cx / pts.length, cz / pts.length];
  };

  const largeParkSet = new Set(largeParks.map((p) => p.id));
  for (const b of data.buildings) ensureSource(b.cx, b.cz).buildings.push(b);
  for (const p of data.parks) {
    if (p.pts.length < 3 || largeParkSet.has(p.id)) continue;
    const [pcx, pcz] = polyCentroid(p.pts);
    ensureSource(pcx, pcz).parks.push(p);
  }
  for (const lu of data.landuses || []) {
    if (lu.pts.length < 3) continue;
    const [lcx, lcz] = polyCentroid(lu.pts);
    ensureSource(lcx, lcz).landuses.push(lu);
  }
  for (const pk of data.parkings) {
    if (pk.pts.length < 3) continue;
    const [kcx, kcz] = polyCentroid(pk.pts);
    ensureSource(kcx, kcz).parkings.push(pk);
  }
  for (const ww of data.waterways) {
    for (let i = 0; i < ww.pts.length - 1; i++) {
      const [ax, az] = ww.pts[i];
      const [bx, bz] = ww.pts[i + 1];
      ensureSource((ax + bx) * 0.5, (az + bz) * 0.5).waterwaySegs.push({ ww, ax, az, bx, bz });
    }
  }
  for (const s of data.signals) ensureSource(s[0], s[1]).signals.push(s);
  for (const c of data.crossings || []) ensureSource(c[0], c[1]).crossings.push(c);
  for (const bs of data.busStops || []) ensureSource(bs[0], bs[1]).busStops.push(bs);

  // Build spatial road index + real road-graph intersections once for clean curbing & 4-way junctions
  const roadSpatialIndex = new RoadSegmentSpatialIndex(data.roads);
  const allIntersections = detectRoadIntersections(data);
  for (const ix of allIntersections) {
    ensureSource(ix.x, ix.z).intersections.push(ix);
  }
  const hasRealIntersectionNear = (px: number, pz: number, radius: number): boolean => {
    for (const ix of allIntersections) {
      if (Math.hypot(ix.x - px, ix.z - pz) < radius) return true;
    }
    return false;
  };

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
      default: {
        const pick = Math.abs(b.id) % 4;
        if (pick === 0) return warmBrickMat;
        if (pick === 1) return creamTravertineMat;
        if (pick === 2) return ochreBrickMat;
        return stuccoBeigeMat;
      }
    }
  };

  let vegetationDensity = 1.0;

  const isInExcludedZone = (x: number, z: number): boolean => {
    if (customMonumentZones.some((m) => Math.hypot(x - m.x, z - m.z) < m.r)) return true;
    const hits = excludeZoneGrid.queryRadius(x, z, 2.0);
    if (hits.length === 0) return false;
    for (const h of hits) {
      if (h.id.startsWith('ww-')) return true;
    }
    for (const p of parkBboxes) {
      if (x >= p.minX && x <= p.maxX && z >= p.minZ && z <= p.maxZ && isPointInsidePolygon2D(x, z, p.poly.pts)) return true;
    }
    for (const pk of parkingBboxes) {
      if (x >= pk.minX && x <= pk.maxX && z >= pk.minZ && z <= pk.maxZ && isPointInsidePolygon2D(x, z, pk.poly.pts)) return true;
    }
    for (const wp of waterPolyBboxes) {
      if (x >= wp.minX && x <= wp.maxX && z >= wp.minZ && z <= wp.maxZ && isPointInsidePolygon2D(x, z, wp.poly.pts)) return true;
    }
    return false;
  };

  // Rebuild the full Shahid Dastgheib Blvd & Resalat Blvd corridors from real OSM data!
  const corridorBoxes: SpatialAABB[] = [];
  const dastgheibResalatGroup = buildDastgheibAndResalatCorridors({
    data,
    demY,
    anisotropy,
    registerTex,
    registerMat,
    addGeo: (g) => {
      landmarkGeos.add(g);
      return g;
    },
    addCollider: (box) => {
      corridorBoxes.push(box);
    },
    isExcluded: isInExcludedZone,
    hasRealBuildingNear: (x, z, r) => realBldGrid.queryRadius(x, z, r).length > 0,
    sharedMats: {
      brickWarm: warmBrickMat,
      brickOchre: ochreBrickMat,
      travertine: creamTravertineMat,
      stuccoBeige: stuccoBeigeMat,
      commercialGlass: commercialGlassMat,
      civic: civicStoneMat,
      groundShop: groundShopMat,
      plinthStone: plinthStoneMat,
      roofBitumen: roofMat,
      trunk: trunkMat,
      leafBroad: leafBroadMat,
      leafPine: leafPineMat,
    },
    trunkGeo,
    broadGeo,
    pineGeo,
  });
  root.add(dastgheibResalatGroup);
  const corridorBldGrid = new SpatialHashGrid(32);
  corridorBldGrid.insertMany(corridorBoxes);

  // Builds a single dense city chunk on demand!
  const buildChunk = (src: ChunkSource, frameNo: number): BuiltChunk => {
    const group = new THREE.Group();
    group.name = `urmia-chunk-${src.key}`;
    const byMat = new Map<THREE.Material, THREE.BufferGeometry[]>();
    const push = (mat: THREE.Material, geo: THREE.BufferGeometry) => {
      let list = byMat.get(mat);
      if (!list) {
        list = [];
        byMat.set(mat, list);
      }
      list.push(prepForMerge(geo));
    };

    const lampCandidates: { x: number; z: number; yaw: number }[] = [];
    const treeCandidates: { x: number; z: number; scale: number; isPine: boolean }[] = [];
    const bollardCandidates: { x: number; z: number }[] = [];
    const signalCandidates: { x: number; y: number; z: number; yaw: number }[] = [];
    const busStopCandidates: { x: number; y: number; z: number; yaw: number }[] = [];
    const parkedCars: { x: number; z: number; yaw: number; colorIdx: number; modelId: ParkedCarModelId }[] = [];
    const placedInfill: { x: number; z: number; r: number }[] = [];
    let infillCount = 0;

    // 1. Subtle Landuse Zones (terrain-conformed; skip huge un-subdivided hillside sheets > 8m relief so hills never poke/bury cars!)
    for (const lu of src.landuses) {
      if (dem) {
        let minLuY = Infinity;
        let maxLuY = -Infinity;
        for (const [px, pz] of lu.pts) {
          const py = demY(px, pz);
          if (py < minLuY) minLuY = py;
          if (py > maxLuY) maxLuY = py;
        }
        if (maxLuY - minLuY > 8.0) continue;
      }
      const shape = buildFootprintShape(lu.pts);
      if (!shape) continue;
      const geo = new THREE.ShapeGeometry(shape);
      geo.rotateX(-Math.PI / 2);
      conformGeometryToDem(geo, 0.015);
      push(lu.kind === 'industrial' ? landuseIndustrialMat : landuseCommercialMat, geo);
    }

    // 2. Waterways (Shahr Chay River & Canals) + Stone Embankments (per-vertex terrain-conformed)
    const sampleBankY = (x: number, z: number) => demY(x, z) + 0.018;
    const sampleWaterY = (x: number, z: number) => demY(x, z) + 0.032;
    for (const { ww, ax, az, bx, bz } of src.waterwaySegs) {
      const hw = ww.width * 0.5;
      const segL = Math.hypot(bx - ax, bz - az);
      const subSteps = Math.max(1, Math.min(10, Math.ceil(segL / 22)));
      for (let k = 0; k < subSteps; k++) {
        const t0 = k / subSteps;
        const t1 = (k + 1) / subSteps;
        const sax = ax + (bx - ax) * t0;
        const saz = az + (bz - az) * t0;
        const sbx = ax + (bx - ax) * t1;
        const sbz = az + (bz - az) * t1;
        const ya = demY(sax, saz);
        const yb = demY(sbx, sbz);
        const bank = buildSegmentRibbon(sax, saz, sbx, sbz, hw + 2.4, ya + 0.018, yb + 0.018, 0.06, k === 0 || k === subSteps - 1, dem ? sampleBankY : undefined);
        if (bank) push(riverBankMat, bank);
        const water = buildSegmentRibbon(sax, saz, sbx, sbz, hw, ya + 0.032, yb + 0.032, 0.05, k === 0 || k === subSteps - 1, dem ? sampleWaterY : undefined);
        if (water) push(riverWaterMat, water);
      }
    }

    // 3. ALL Roads, Alleys, Link Ramps, Sidewalks, Curbs, Lane Markings, Bridges, Trees, Lamps, Parked Cars & Street-Aligned Urban Infill!
    for (let sIdx = 0; sIdx < src.roadSegs.length; sIdx++) {
      const { road: r, ax, az, bx, bz } = src.roadSegs[sIdx];
      const isMajor =
        r.kind === 'motorway' ||
        r.kind === 'trunk' ||
        r.kind === 'primary' ||
        r.kind === 'secondary' ||
        r.kind.endsWith('_link');
      const isCollector = r.kind === 'tertiary' || r.kind === 'unclassified';
      const isRes = r.kind === 'residential' || r.kind === 'road';
      const isAlley =
        r.kind === 'living_street' || r.kind === 'service' || r.kind === 'track' || r.kind === 'pedestrian';

      const yOff = getRoadElevation(r);
      const halfW = getRoadHalfWidth(r);
      const mat = r.bridge ? bridgeDeckMat : isAlley ? alleyMat : roadMaterial;
      const swAdd = getUrmiaSidewalkWidth(r);
      const segLen = Math.hypot(bx - ax, bz - az);
      const sampleRoadY = dem ? (x: number, z: number) => demY(x, z) + yOff : undefined;
      const sampleSwY = dem ? (x: number, z: number) => demY(x, z) + 0.048 : undefined;
      const sampleCurbY = dem ? (x: number, z: number) => demY(x, z) + 0.058 : undefined;

      // Subdivide road segments and sample every corner/cap vertex at exact DEM height (0.000m mismatch!)
      const subSteps = dem ? Math.max(1, Math.min(10, Math.ceil(segLen / 18))) : 1;
      for (let k = 0; k < subSteps; k++) {
        const t0 = k / subSteps;
        const t1 = (k + 1) / subSteps;
        const sax = ax + (bx - ax) * t0;
        const saz = az + (bz - az) * t0;
        const sbx = ax + (bx - ax) * t1;
        const sbz = az + (bz - az) * t1;
        const yaBase = demY(sax, saz);
        const ybBase = demY(sbx, sbz);
        const ya = yaBase + yOff;
        const yb = ybBase + yOff;

        const ribbon = buildSegmentRibbon(
          sax,
          saz,
          sbx,
          sbz,
          halfW,
          ya,
          yb,
          ASPHALT_UV_SCALE,
          k === 0 || k === subSteps - 1,
          sampleRoadY,
          false,
          true
        );
        if (ribbon) push(mat, ribbon);

        if (r.bridge) {
          const parapets = buildBridgeParapets(sax, saz, sbx, sbz, halfW, ya, yb);
          if (parapets) push(curbMat, parapets);
        }

        const subLen = Math.hypot(sbx - sax, sbz - saz);
        if (swAdd > 0 && !r.bridge && !r.roundabout && subLen >= 0.8) {
          const sDirX = (sbx - sax) / subLen;
          const sDirZ = (sbz - saz) / subLen;
          const curbH = isMajor || isCollector ? 0.165 : 0.132;
          const curbW = isMajor || isCollector ? 0.28 : 0.22;
          const swTopOffset = yOff + curbH - 0.015; // Sits flush with raised 3D curb top, NEVER buried under asphalt!
          const sideRoadY = (px: number, pz: number) => demY(px, pz) + yOff;
          const swYAt = (px: number, pz: number) => demY(px, pz) + swTopOffset;
          const sideCurbMat = isMajor || isCollector ? municipalCurbMat : curbTopMat;

          for (const side of [-1, 1] as const) {
            const perpX = -sDirZ * side;
            const perpZ = sDirX * side;
            const spans = computeUnblockedCurbSpans(
              sax,
              saz,
              sbx,
              sbz,
              halfW,
              side,
              r.id,
              roadSpatialIndex,
              1.0,
              0.72,
              0
            );
            for (const sp of spans) {
              const p0x = sax + sDirX * sp.d0;
              const p0z = saz + sDirZ * sp.d0;
              const p1x = sax + sDirX * sp.d1;
              const p1z = saz + sDirZ * sp.d1;

              // 1) Raised 3D beveled curbstone (vertical green-white municipal bands on boulevards/collectors)
              const curbSeg = buildRaisedCurbstoneSegment(
                p0x + perpX * (halfW + 0.01),
                p0z + perpZ * (halfW + 0.01),
                p1x + perpX * (halfW + 0.01),
                p1z + perpZ * (halfW + 0.01),
                perpX,
                perpZ,
                curbW,
                curbH,
                sideRoadY,
                0.09
              );
              if (curbSeg) {
                push(sideCurbMat, curbSeg.sideGeo);
                push(curbTopMat, curbSeg.topGeo);
              }

              // 2) Raised paver sidewalk strictly OUTSIDE the curbstone (never overlapping road asphalt!)
              const swIn = halfW + curbW + 0.005;
              const swOut = halfW + swAdd;
              if (swOut > swIn + 0.25) {
                const i0x = p0x + perpX * swIn, i0z = p0z + perpZ * swIn;
                const o0x = p0x + perpX * swOut, o0z = p0z + perpZ * swOut;
                const i1x = p1x + perpX * swIn, i1z = p1z + perpZ * swIn;
                const o1x = p1x + perpX * swOut, o1z = p1z + perpZ * swOut;
                const yi0 = swYAt(i0x, i0z), yo0 = swYAt(o0x, o0z);
                const yi1 = swYAt(i1x, i1z), yo1 = swYAt(o1x, o1z);
                const swGeo = new THREE.BufferGeometry();
                // Guarantee upward (+Y) CCW winding: crossY of (i1 - i0) x (o0 - i0) must be >= 0
                const swCrossY = (i1z - i0z) * (o0x - i0x) - (i1x - i0x) * (o0z - i0z);
                const uvU = (swOut - swIn) * 0.25;
                const uvV = (sp.d1 - sp.d0) * 0.25;
                if (swCrossY >= 0) {
                  swGeo.setAttribute(
                    'position',
                    new THREE.Float32BufferAttribute(
                      [i0x, yi0, i0z, i1x, yi1, i1z, o0x, yo0, o0z, o0x, yo0, o0z, i1x, yi1, i1z, o1x, yo1, o1z],
                      3
                    )
                  );
                  swGeo.setAttribute(
                    'uv',
                    new THREE.Float32BufferAttribute([0, 0, 0, uvV, uvU, 0, uvU, 0, 0, uvV, uvU, uvV], 2)
                  );
                } else {
                  swGeo.setAttribute(
                    'position',
                    new THREE.Float32BufferAttribute(
                      [i0x, yi0, i0z, o0x, yo0, o0z, i1x, yi1, i1z, o0x, yo0, o0z, o1x, yo1, o1z, i1x, yi1, i1z],
                      3
                    )
                  );
                  swGeo.setAttribute(
                    'uv',
                    new THREE.Float32BufferAttribute([0, 0, uvU, 0, 0, uvV, uvU, 0, uvU, uvV, 0, uvV], 2)
                  );
                }
                swGeo.setAttribute(
                  'normal',
                  new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3)
                );
                push(sidewalkMat, swGeo);
              }

              // 3) Soft gutter contact AO right against the raised curb face (only on this unblocked side!)
              if (isMajor || isCollector) {
                const gAo = buildGutterAORibbons(
                  p0x,
                  p0z,
                  p1x,
                  p1z,
                  halfW,
                  sideRoadY(p0x, p0z),
                  sideRoadY(p1x, p1z),
                  0.68,
                  sideRoadY,
                  side
                );
                if (gAo) push(gutterAoMat, gAo);
              }

              // 4) Crisp white solid shoulder edge line on major avenues & boulevards
              if (isMajor && halfW >= 4.0 && sp.d1 - sp.d0 >= 4.0) {
                const edgeOff = side * (halfW - 0.34);
                const edgeLine = buildSegmentSolidLine(
                  p0x,
                  p0z,
                  p1x,
                  p1z,
                  sideRoadY(p0x, p0z) + 0.019,
                  sideRoadY(p1x, p1z) + 0.019,
                  0.055,
                  edgeOff
                );
                if (edgeLine) push(laneMarkMat, edgeLine);
              }
            }
          }
        }

        if (!r.oneway && !r.roundabout && halfW >= 5.2 && subLen >= 10) {
          const yL = buildSegmentSolidLine(sax, saz, sbx, sbz, ya + 0.019, yb + 0.019, 0.075, -0.17);
          const yR = buildSegmentSolidLine(sax, saz, sbx, sbz, ya + 0.019, yb + 0.019, 0.075, 0.17);
          if (yL) push(yellowLineMat, yL);
          if (yR) push(yellowLineMat, yR);
        } else if (isMajor && halfW >= 4.2 && !r.roundabout && !r.kind.endsWith('_link') && subLen >= 12) {
          const dash = buildSegmentDash(sax, saz, sbx, sbz, ya + 0.019, yb + 0.019, 3.8, 5.2, 0.095, 0);
          if (dash) push(laneMarkMat, dash);
        } else if (isCollector && halfW >= 4.4 && !r.roundabout && subLen >= 14) {
          const dash = buildSegmentDash(sax, saz, sbx, sbz, ya + 0.018, yb + 0.018, 3.0, 5.5, 0.08, 0);
          if (dash) push(laneMarkMat, dash);
        }
      }

      if (segLen < 12 || r.roundabout || r.bridge) continue;

      const dirX = (bx - ax) / segLen;
      const dirZ = (bz - az) / segLen;
      const nx = -dirZ;
      const nz = dirX;
      const yaw = Math.atan2(dirX, dirZ);

      // Boulevard Lamps + Dense Avenue Trees (چنار)
      if ((isMajor || isCollector) && !r.kind.endsWith('_link')) {
        const step = isMajor ? 38 : 56;
        let count = 0;
        for (let d = 10; d < segLen - 8; d += step) {
          const side = count % 2 === 0 ? 1 : -1;
          const lampOut = isMajor ? 1.05 : 0.95;
          const lx = ax + dirX * d + nx * side * (halfW + lampOut);
          const lz = az + dirZ * d + nz * side * (halfW + lampOut);
          const near = findNearestUrmiaRoad(data, lx, lz, 35);
          if (!near || near.distance >= getRoadHalfWidth(near.road) + 0.65) {
            lampCandidates.push({ x: lx, z: lz, yaw: Math.atan2(-nx * side, -nz * side) });
          }
          // Plane trees on sidewalks (planted cleanly in the curb-side tree strip)
          if (d + 12 < segLen - 6) {
            const treeOut = isMajor ? 1.85 : 1.35;
            const tx = ax + dirX * (d + 12) + nx * -side * (halfW + treeOut);
            const tz = az + dirZ * (d + 12) + nz * -side * (halfW + treeOut);
            const nearT = findNearestUrmiaRoad(data, tx, tz, 35);
            if (!nearT || nearT.distance >= getRoadHalfWidth(nearT.road) + (isMajor ? 1.25 : 0.95)) {
              treeCandidates.push({ x: tx, z: tz, scale: 0.88 + hash2D(tx, tz, 7) * 0.35, isPine: (sIdx + count) % 5 === 0 });
            }
          }
          // Curb-side steel sidewalk bollards on main boulevards
          if (isMajor && bollardCandidates.length < 90 && d + 6 < segLen - 6) {
            for (const bSide of [-1, 1]) {
              const bxB = ax + dirX * (d + 6) + nx * bSide * (halfW + 0.56);
              const bzB = az + dirZ * (d + 6) + nz * bSide * (halfW + 0.56);
              const nearB = findNearestUrmiaRoad(data, bxB, bzB, 35);
              if (!nearB || nearB.distance >= getRoadHalfWidth(nearB.road) + 0.42) {
                bollardCandidates.push({ x: bxB, z: bzB });
              }
            }
          }
          count++;
        }
      }

      // Parked Iranian cars neatly lining curb shoulder on boulevards, secondary, collector, and residential streets
      if ((isRes || isCollector || r.kind === 'secondary' || (r.kind === 'primary' && halfW >= 5.0)) && halfW >= 3.3 && segLen >= 16 && parkedCars.length < 42) {
        const h = hash2D(ax, az, 99);
        if (h > 0.16) {
          const side = h > 0.58 ? 1 : -1;
          const d = 7 + h * Math.max(2, segLen - 14);
          const px = ax + dirX * d + nx * side * (halfW - 1.05);
          const pz = az + dirZ * d + nz * side * (halfW - 1.05);
          parkedCars.push({
            x: px,
            z: pz,
            yaw: side > 0 ? yaw : yaw + Math.PI,
            colorIdx: Math.floor(hash2D(px, pz, 55) * parkedCarMats.bodyMats.length),
            modelId: selectParkedCarModel(hash2D(px, pz, 137)),
          });
        }
      }

      // DENSE REAL-STREET-ALIGNED IRANIAN URBAN BLOCK INFILL (strictly clear of ALL real OSM features!)
      if (!isAlley && !r.kind.endsWith('_link') && infillCount < 130) {
        const stepLot = isMajor ? 18 : isCollector ? 16 : 15;
        const maxPerSeg = isMajor ? 5 : 4;
        let segPlaced = 0;
        for (let d = 9; d < segLen - 7 && segPlaced < maxPerSeg && infillCount < 130; d += stepLot) {
          for (const side of [-1, 1]) {
            if (infillCount >= 130) break;
            const rand1 = hash2D(ax + d * dirX, az + d * dirZ, side + 10);
            const rand2 = hash2D(az + d * dirZ, ax + d * dirX, side + 20);
            const bw = isMajor ? 11 + rand1 * 6.5 : isCollector ? 9.5 + rand1 * 5.0 : 8.0 + rand1 * 4.2;
            const bd = isMajor ? 10 + rand2 * 4.0 : isCollector ? 9 + rand2 * 3.5 : 8.0 + rand2 * 3.0;
            const offset = halfW + swAdd + bd * 0.5 + (isMajor ? 2.2 : isCollector ? 1.2 : 0.8);
            const cx = ax + dirX * d + nx * side * offset;
            const cz = az + dirZ * d + nz * side * offset;
            const plotR = Math.hypot(bw, bd) * 0.44;

            // Skip if touching another infill plot in this chunk
            if (placedInfill.some((p) => Math.hypot(p.x - cx, p.z - cz) < p.r + plotR - 1.2)) continue;
            // Skip if touching any real OSM park, parking lot, lake, river, or landmark plaza
            if (isInExcludedZone(cx, cz)) continue;
            // Skip if touching any real OSM or rebuilt corridor building footprint
            if (realBldGrid.queryRadius(cx, cz, plotR + 1.5).length > 0) continue;
            if (corridorBldGrid.queryRadius(cx, cz, plotR + 1.5).length > 0) continue;

            // Strict center + 4-corner road & sidewalk clearance check so buildings sit cleanly behind main-street sidewalks!
            const hx = dirX * (bw * 0.46);
            const hz = dirZ * (bw * 0.46);
            const dxD = nx * side * (bd * 0.46);
            const dzD = nz * side * (bd * 0.46);
            const probes: [number, number][] = [
              [cx, cz],
              [cx - hx - dxD, cz - hz - dzD],
              [cx + hx - dxD, cz + hz - dzD],
              [cx - hx + dxD, cz - hz + dzD],
              [cx + hx + dxD, cz + hz + dzD],
            ];
            let roadClear = true;
            for (const [px, pz] of probes) {
              const near = findNearestUrmiaRoad(data, px, pz, 32);
              if (near) {
                const nearSw = getUrmiaSidewalkWidth(near.road);
                const isNearMajor =
                  near.road.kind === 'motorway' ||
                  near.road.kind === 'trunk' ||
                  near.road.kind === 'primary' ||
                  near.road.kind === 'secondary';
                const requiredSetback = isNearMajor
                  ? Math.min(nearSw, 4.0)
                  : Math.max(1.8, nearSw * 0.85);
                if (near.distance < getRoadHalfWidth(near.road) + requiredSetback) {
                  roadClear = false;
                  break;
                }
              }
            }
            if (!roadClear) continue;

            const upperFloors = isMajor
              ? 3 + Math.floor(rand1 * 4) // 3..6 upper floors + ground shop (13.2..22.7 m)
              : isCollector
                ? 2 + Math.floor(rand1 * 3) // 2..4 upper floors + ground shop (10.1..16.4 m)
                : 1 + Math.floor(rand1 * 3); // 1..3 upper floors + ground floor (6.9..13.2 m)
            const upperH = upperFloors * FLOOR_H;
            const totalAbove = GROUND_FLOOR_H + upperH;

            // Terrain-grounded dark granite plinth skirt (eliminates hillside floating!)
            let bMinY = Infinity;
            let bMaxY = -Infinity;
            for (const [px, pz] of probes) {
              const py = demY(px, pz);
              if (py < bMinY) bMinY = py;
              if (py > bMaxY) bMaxY = py;
            }
            const skirtH = dem ? Math.max(1.8, bMaxY - bMinY + 1.4) : 0.4;
            const gfBaseY = bMaxY;
            const upperBaseY = gfBaseY + GROUND_FLOOR_H;
            const roofY = upperBaseY + upperH;

            // 1) Dark granite foundation skirt below sidewalk level
            const skirtGeo = new THREE.BoxGeometry(bd + 0.08, skirtH + 0.35, bw + 0.08);
            skirtGeo.rotateY(yaw);
            skirtGeo.translate(cx, gfBaseY + 0.35 - (skirtH + 0.35) * 0.5, cz);
            push(plinthStoneMat, skirtGeo);

            // 2) Authentic 6-material Iranian upper-floor palette
            const resPick = Math.floor(rand1 * 4);
            const upperMat =
              isMajor && rand2 > 0.72
                ? commercialGlassMat
                : isMajor && rand2 < 0.16
                  ? civicStoneMat
                  : resPick === 0
                    ? warmBrickMat
                    : resPick === 1
                      ? creamTravertineMat
                      : resPick === 2
                        ? ochreBrickMat
                        : stuccoBeigeMat;

            // 3) Dedicated 3.80 m Ground Floor (8-bay Persian retail shops on boulevards/collectors)
            const gfGeo = new THREE.BoxGeometry(bd, GROUND_FLOOR_H, bw);
            gfGeo.rotateY(yaw);
            gfGeo.translate(cx, gfBaseY + GROUND_FLOOR_H * 0.5, cz);
            const hasRetail = isMajor || isCollector || rand2 > 0.52;
            applyMetricWallTangentUvs(gfGeo, gfBaseY, hasRetail ? SHOP_TILE_W : FACADE_TILE_W, GROUND_FLOOR_H);
            push(hasRetail ? groundShopMat : upperMat, gfGeo);

            // 3b) 3D sloped storefront fabric awnings projecting over the sidewalk on commercial streets
            if (hasRetail && (isMajor || isCollector) && rand1 > 0.24) {
              const awMat = awningMats[Math.floor((rand1 * 13 + rand2 * 7) * awningMats.length) % awningMats.length];
              const awDepth = 1.22;
              const awW = Math.min(bw - 0.8, 3.6 + Math.floor(rand2 * 3) * 2.8);
              const awDist = bd * 0.5 + awDepth * 0.44;
              const axW = cx - nx * side * awDist;
              const azW = cz - nz * side * awDist;
              const awRoof = new THREE.BoxGeometry(awDepth, 0.08, awW);
              awRoof.rotateZ(side > 0 ? 0.28 : -0.28);
              awRoof.rotateY(yaw);
              awRoof.translate(axW, gfBaseY + 2.92, azW);
              push(awMat, awRoof);

              const valGeo = new THREE.BoxGeometry(0.06, 0.24, awW);
              valGeo.rotateY(yaw);
              valGeo.translate(
                cx - nx * side * (bd * 0.5 + awDepth * 0.92),
                gfBaseY + 2.68,
                cz - nz * side * (bd * 0.5 + awDepth * 0.92)
              );
              push(awningValanceMat, valGeo);
            }

            // 4) Projecting stone belt course / cornice ledge separating retail podium from upper floors
            const beltGeo = new THREE.BoxGeometry(bd + 0.36, 0.24, bw + 0.36);
            beltGeo.rotateY(yaw);
            beltGeo.translate(cx, upperBaseY, cz);
            push(trimMat, beltGeo);

            // 5) Upper Floors (EXACT wall-tangent 1:1 metric UVs anchored to upperBaseY!)
            const uGeo = new THREE.BoxGeometry(bd, upperH, bw);
            uGeo.rotateY(yaw);
            uGeo.translate(cx, upperBaseY + upperH * 0.5, cz);
            applyMetricWallTangentUvs(uGeo, upperBaseY, FACADE_TILE_W, FACADE_TILE_H);
            push(upperMat, uGeo);

            // 6) Real 3D street-facing balconies with dark wrought-iron railings on residential apartments
            if (upperMat !== commercialGlassMat && upperFloors >= 2 && rand2 > 0.32) {
              const balW = Math.min(3.8, bw * 0.34);
              const balDepth = 1.05;
              const balOffset = bd * 0.5 + balDepth * 0.45;
              const bx = cx - nx * side * balOffset;
              const bz = cz - nz * side * balOffset;
              const balFloors = Math.min(upperFloors - 1, 3);
              for (let fl = 0; fl < balFloors; fl++) {
                const by = upperBaseY + fl * FLOOR_H + 0.1;
                const slab = new THREE.BoxGeometry(balDepth, 0.18, balW);
                slab.rotateY(yaw);
                slab.translate(bx, by, bz);
                push(trimMat, slab);

                const railFront = new THREE.BoxGeometry(0.08, 0.96, balW);
                railFront.rotateY(yaw);
                railFront.translate(bx - nx * side * (balDepth * 0.46), by + 0.54, bz - nz * side * (balDepth * 0.46));
                push(balconyRailMat, railFront);
              }
            }

            // 7) Textured Isogam roof slab + projecting stone cornice + 4-sided 0.95m perimeter parapet walls!
            const roofCornice = new THREE.BoxGeometry(bd + 0.42, 0.26, bw + 0.42);
            roofCornice.rotateY(yaw);
            roofCornice.translate(cx, roofY + 0.08, cz);
            push(trimMat, roofCornice);

            const roofSlab = new THREE.BoxGeometry(bd, 0.14, bw);
            roofSlab.rotateY(yaw);
            roofSlab.translate(cx, roofY + 0.16, cz);
            push(roofMat, roofSlab);

            const pH = 0.95;
            const pT = 0.32;
            const pLong = (dist: number) => {
              const pg = new THREE.BoxGeometry(pT, pH, bw);
              pg.rotateY(yaw);
              pg.translate(cx + nx * side * dist, roofY + pH * 0.5 + 0.12, cz + nz * side * dist);
              push(trimMat, pg);
            };
            const pShort = (dist: number) => {
              const pg = new THREE.BoxGeometry(bd, pH, pT);
              pg.rotateY(yaw);
              pg.translate(cx + dirX * dist, roofY + pH * 0.5 + 0.12, cz + dirZ * dist);
              push(trimMat, pg);
            };
            pLong(bd * 0.5 - pT * 0.5);
            pLong(-(bd * 0.5 - pT * 0.5));
            pShort(bw * 0.5 - pT * 0.5);
            pShort(-(bw * 0.5 - pT * 0.5));

            // 8) Scaled Rooftop Equipment (خرپشته stair room + evaporative cooler + water tank)
            if (upperFloors >= 2 && rand2 > 0.30) {
              const phGeo = new THREE.BoxGeometry(Math.min(3.4, bd * 0.34), 2.55, Math.min(3.8, bw * 0.32));
              phGeo.rotateY(yaw);
              phGeo.translate(cx, roofY + 1.38, cz);
              push(trimMat, phGeo);
            }
            if (rand1 > 0.35) {
              const acGeo = new THREE.BoxGeometry(0.95, 0.95, 1.0);
              acGeo.rotateY(yaw);
              acGeo.translate(cx + dirX * (bw * 0.22), roofY + 0.68, cz + dirZ * (bw * 0.22));
              push(coolerMetalMat, acGeo);
            }
            if (upperFloors >= 3 && rand2 < 0.55) {
              const wtGeo = new THREE.CylinderGeometry(0.52, 0.52, 1.45, 10);
              wtGeo.translate(cx - dirX * (bw * 0.22), roofY + 0.92, cz - dirZ * (bw * 0.22));
              push(coolerMetalMat, wtGeo);
            }

            placedInfill.push({ x: cx, z: cz, r: plotR });
            infillCount++;
            segPlaced++;
          }
        }
      }
    }

    // 4. Real Roundabout Landscaped Central Islands
    for (const rb of src.roundabouts) {
      let cx = 0;
      let cz = 0;
      for (const [px, pz] of rb.pts) {
        cx += px;
        cz += pz;
      }
      cx /= rb.pts.length;
      cz /= rb.pts.length;
      if (customMonumentZones.some((z) => Math.hypot(cx - z.x, cz - z.z) < z.r + 6)) continue;

      let avgR = 0;
      for (const [px, pz] of rb.pts) avgR += Math.hypot(px - cx, pz - cz);
      avgR /= rb.pts.length;
      const islandR = avgR - rb.width * 0.5 - 0.5;
      if (islandR < 2.2 || islandR > 48) continue;

      const rbY = demY(cx, cz);
      const curbGeo = new THREE.CylinderGeometry(islandR, islandR + 0.3, 0.9, 20);
      curbGeo.translate(cx, rbY - 0.15, cz);
      push(curbMat, curbGeo);

      const grassGeo = new THREE.CylinderGeometry(islandR - 0.45, islandR - 0.45, 0.36, 20);
      const gUv = grassGeo.getAttribute('uv');
      if (gUv) {
        const uvSpan = Math.max(4, islandR * 2);
        for (let i = 0; i < gUv.count; i++) {
          gUv.setXY(i, gUv.getX(i) * uvSpan, gUv.getY(i) * uvSpan);
        }
        gUv.needsUpdate = true;
      }
      grassGeo.translate(cx, rbY + 0.18, cz);
      push(parkGrassMat, grassGeo);
    }

    // 5. Surface Parking Lots (terrain-conformed)
    for (const pk of src.parkings) {
      const shape = buildFootprintShape(pk.pts);
      if (!shape) continue;
      const geo = new THREE.ShapeGeometry(shape);
      geo.rotateX(-Math.PI / 2);
      conformGeometryToDem(geo, 0.045);
      applyWorldSpaceAsphaltUVs(geo, ASPHALT_UV_SCALE);
      push(parkingLotMat, geo);
    }

    // 6. Smaller Local OSM Parks + Park Trees (terrain-conformed)
    for (const park of src.parks) {
      const shape = buildFootprintShape(park.pts);
      if (!shape) continue;
      const geo = new THREE.ShapeGeometry(shape);
      geo.rotateX(-Math.PI / 2);
      conformGeometryToDem(geo, 0.052);
      push(parkGrassMat, geo);

      const bb = polyBbox(park.pts);
      const count = Math.min(48, Math.max(4, Math.floor((bb.w * bb.d) / 140)));
      for (let i = 0; i < count; i++) {
        const h1 = hash2D(park.id + i * 1.19, i * 2.41, 3);
        const h2 = hash2D(i * 1.87, park.id + i * 0.77, 4);
        const tx = bb.minX + 2.5 + h1 * Math.max(1, bb.w - 5);
        const tz = bb.minZ + 2.5 + h2 * Math.max(1, bb.d - 5);
        if (!isPointInsidePolygon2D(tx, tz, park.pts)) continue;
        if (customMonumentZones.some((m) => Math.hypot(tx - m.x, tz - m.z) < m.r + 1.5)) continue;
        const nearRoad = findNearestUrmiaRoad(data, tx, tz, 30);
        if (nearRoad && nearRoad.distance < getRoadHalfWidth(nearRoad.road) + 1.8) continue;
        treeCandidates.push({ x: tx, z: tz, scale: 0.78 + (i % 5) * 0.14, isPine: i % 3 === 0 });
      }
    }

    // 7. Real Road Intersections: Rounded 3D Corner Curb Returns, Sidewalk Fillets, Junction Aprons, Crosswalks & Stop Lines
    for (const ix of src.intersections) {
      const ixRoadY = (px: number, pz: number) => demY(px, pz) + ix.elevation;

      // 7a) Seamless unified asphalt intersection apron matching surrounding road grade
      const apronR = Math.max(4.4, ix.throatRadius - 0.8);
      const apronSegs = 12;
      const aPos: number[] = [];
      const aNrm: number[] = [];
      const aUv: number[] = [];
      const cy = ixRoadY(ix.x, ix.z) + 0.004;
      for (let s = 0; s < apronSegs; s++) {
        const a0 = (s / apronSegs) * Math.PI * 2;
        const a1 = ((s + 1) / apronSegs) * Math.PI * 2;
        const x1 = ix.x + Math.cos(a1) * apronR;
        const z1 = ix.z + Math.sin(a1) * apronR;
        const x0 = ix.x + Math.cos(a0) * apronR;
        const z0 = ix.z + Math.sin(a0) * apronR;
        const y1 = ixRoadY(x1, z1) + 0.004;
        const y0 = ixRoadY(x0, z0) + 0.004;
        aPos.push(ix.x, cy, ix.z, x1, y1, z1, x0, y0, z0);
        aNrm.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
        const [cu, cv] = computeWorldSpaceAsphaltUV(ix.x, ix.z, ASPHALT_UV_SCALE);
        const [u1, v1] = computeWorldSpaceAsphaltUV(x1, z1, ASPHALT_UV_SCALE);
        const [u0, v0] = computeWorldSpaceAsphaltUV(x0, z0, ASPHALT_UV_SCALE);
        aUv.push(cu, cv, u1, v1, u0, v0);
      }
      const apronGeo = new THREE.BufferGeometry();
      apronGeo.setAttribute('position', new THREE.Float32BufferAttribute(aPos, 3));
      apronGeo.setAttribute('normal', new THREE.Float32BufferAttribute(aNrm, 3));
      apronGeo.setAttribute('uv', new THREE.Float32BufferAttribute(aUv, 2));
      push(roadMaterial, apronGeo);

      // 7b) Curved 3D corner curb-return arcs & corner sidewalk fillets
      const corners = computeIntersectionCornerReturns(ix, 6);
      for (const arc of corners) {
        const ret = buildCornerCurbReturnGeometry(
          arc,
          ix.x,
          ix.z,
          ixRoadY,
          arc.striped ? 0.28 : 0.22,
          arc.striped ? 0.165 : 0.132
        );
        if (ret.sideGeo) push(arc.striped ? municipalCurbMat : curbTopMat, ret.sideGeo);
        if (ret.topGeo) push(curbTopMat, ret.topGeo);
        if (ret.apronGeo) push(sidewalkMat, ret.apronGeo);
      }

      // 7c) Perpendicular zebra crosswalks + right-hand stop lines on major/collector intersections
      if (ix.hasMajorArm || ix.isSignalized) {
        for (const arm of ix.arms) {
          if (!arm.isMajor && !arm.isCollector) continue;
          const xw = buildIntersectionCrosswalkAndStopLine(ix, arm, ixRoadY, ix.isSignalized);
          push(laneMarkMat, xw.zebraGeo);
          if (xw.stopGeo) push(laneMarkMat, xw.stopGeo);
        }
      }

      // 7d) Oriented 3-light cantilever traffic signals on corner fillets facing oncoming traffic
      if (ix.isSignalized) {
        const sigArms = ix.arms.filter((a) => a.hasInboundLane && (a.isMajor || a.isCollector)).slice(0, 4);
        for (const arm of sigArms) {
          // Place on the approaching right-hand corner fillet (Iran RHT: +dirZ, -dirX)
          // Local -X then extends directly inward over the approaching lane while +Z lamps face traffic!
          const cornerPerpX = arm.dirZ;
          const cornerPerpZ = -arm.dirX;
          const distAlong = Math.max(4.8, ix.throatRadius + 0.4);
          const distOut = arm.halfWidth + 1.15;
          const px = ix.x + arm.dirX * distAlong + cornerPerpX * distOut;
          const pz = ix.z + arm.dirZ * distAlong + cornerPerpZ * distOut;
          // Rotate pole so lamps face directly toward cars approaching from +arm.dir!
          signalCandidates.push({
            x: px,
            y: demY(px, pz) + ix.elevation + 0.12,
            z: pz,
            yaw: Math.atan2(arm.dirX, arm.dirZ),
          });
        }
      }
    }

    // 7e. Remaining standalone OSM Zebra Crosswalks (fixed with exact local road tangent!)
    for (const [cx, cz] of src.crossings) {
      if (hasRealIntersectionNear(cx, cz, 16)) continue;
      const near = findNearestUrmiaRoad(data, cx, cz, 25);
      if (!near || near.road.roundabout) continue;
      const tan = getLocalRoadTangent(near.road.pts, cx, cz);
      const zebra = buildZebraCrosswalk(
        tan.snappedX,
        tan.snappedZ,
        getRoadHalfWidth(near.road) * 2,
        tan.yaw,
        demY(tan.snappedX, tan.snappedZ) + getRoadElevation(near.road) + 0.022
      );
      push(laneMarkMat, zebra);
    }

    // 8. Extruded Real OSM Building Footprints (100% faithful 1:1 + terrain-grounded foundation skirts!)
    for (const b of src.buildings) {
      if (customMonumentZones.some((m) => Math.hypot(b.cx - m.x, b.cz - m.z) < m.r)) continue;
      const shape = buildFootprintShape(b.pts);
      if (!shape) continue;

      let bMinY = demY(b.cx, b.cz);
      let bMaxY = bMinY;
      for (const [px, pz] of b.pts) {
        const py = demY(px, pz);
        if (py < bMinY) bMinY = py;
        if (py > bMaxY) bMaxY = py;
      }
      const skirtBase = dem ? bMinY - 2.4 : -0.2;
      const roofTop = bMaxY + b.height;
      const wallMat = chooseFacadeMat(b);
      const isSpecialMat = b.archetype === 'religious' || b.archetype === 'parking';

      // 1) Dark granite foundation skirt below ground (zero floating footprints on western hills!)
      const skirtDepth = Math.max(0.5, bMaxY + 0.45 - skirtBase);
      const skirtGeo = new THREE.ExtrudeGeometry(shape, { depth: skirtDepth, bevelEnabled: false, curveSegments: 1 });
      skirtGeo.rotateX(-Math.PI / 2);
      skirtGeo.translate(0, skirtBase, 0);
      applyMetricWallTangentUvs(skirtGeo, skirtBase, 8, 4);
      push(isSpecialMat ? wallMat : plinthStoneMat, skirtGeo);

      if (!isSpecialMat && b.height >= GROUND_FLOOR_H + 2.2) {
        // 2) Dedicated 3.80 m ground floor retail/lobby podium
        const gfGeo = new THREE.ExtrudeGeometry(shape, { depth: GROUND_FLOOR_H, bevelEnabled: false, curveSegments: 1 });
        gfGeo.rotateX(-Math.PI / 2);
        gfGeo.translate(0, bMaxY, 0);
        const useShops = b.archetype === 'commercial' || b.archetype === 'apartment' || b.area >= 180;
        applyMetricWallTangentUvs(gfGeo, bMaxY, useShops ? SHOP_TILE_W : FACADE_TILE_W, GROUND_FLOOR_H);
        push(useShops ? groundShopMat : wallMat, gfGeo);

        // 3) Upper floors strictly anchored at (bMaxY + 3.80 m) -> ZERO clipped/stretched windows!
        const upperH = Math.max(2.6, b.height - GROUND_FLOOR_H);
        const upperGeo = new THREE.ExtrudeGeometry(shape, { depth: upperH, bevelEnabled: false, curveSegments: 1 });
        upperGeo.rotateX(-Math.PI / 2);
        upperGeo.translate(0, bMaxY + GROUND_FLOOR_H, 0);
        applyMetricWallTangentUvs(upperGeo, bMaxY + GROUND_FLOOR_H, FACADE_TILE_W, FACADE_TILE_H);
        push(wallMat, upperGeo);
      } else {
        // Single-story or special landmark building (religious/parking)
        const mainGeo = new THREE.ExtrudeGeometry(shape, { depth: Math.max(2.5, b.height), bevelEnabled: false, curveSegments: 1 });
        mainGeo.rotateX(-Math.PI / 2);
        mainGeo.translate(0, bMaxY, 0);
        applyMetricWallTangentUvs(mainGeo, bMaxY, FACADE_TILE_W, FACADE_TILE_H);
        push(wallMat, mainGeo);
      }

      // 4) Textured bitumen/isogam roof cap
      const roofCap = new THREE.ShapeGeometry(shape);
      roofCap.rotateX(-Math.PI / 2);
      roofCap.translate(0, roofTop + 0.08, 0);
      applyMetricWallTangentUvs(roofCap, roofTop, 10, 10);
      push(roofMat, roofCap);

      // 5) Real 3D perimeter parapet walls along polygon edges (0.95 m tall)
      const parapetGeo = buildPolygonParapetRing(b.pts, roofTop, 0.95, 0.34);
      if (parapetGeo) push(trimMat, parapetGeo);

      // 6) Human-scale rooftop penthouse + cooler + tank
      if (b.height >= 8.5 && b.area >= 95) {
        const boxW = Math.min(4.2, Math.sqrt(b.area) * 0.22);
        const boxH = 2.45 + (b.id % 2) * 0.45;
        const boxGeo = new THREE.BoxGeometry(boxW, boxH, boxW * 0.8);
        boxGeo.translate(b.cx, roofTop + boxH * 0.5, b.cz);
        push(trimMat, boxGeo);
        if (b.area >= 160) {
          const acGeo = new THREE.BoxGeometry(1.0, 0.95, 1.0);
          acGeo.translate(b.cx + boxW * 0.85, roofTop + 0.55, b.cz);
          push(coolerMetalMat, acGeo);
        }
      }

      if (b.archetype === 'religious') {
        const r = Math.min(4.6, Math.max(2.2, Math.sqrt(b.area) * 0.22));
        const domeGeo = new THREE.SphereGeometry(r, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55);
        domeGeo.translate(b.cx, roofTop + 0.1, b.cz);
        push(turquoiseMat, domeGeo);
      }
    }

    // Merge static chunk meshes
    const geos: THREE.BufferGeometry[] = [];
    const cameraWalls: THREE.Object3D[] = [];
    for (const [mat, geoList] of byMat) {
      if (geoList.length === 0) continue;
      const merged = geoList.length === 1 ? geoList[0] : mergeGeometries(geoList, false);
      if (geoList.length > 1) geoList.forEach((g) => g.dispose());
      if (!merged) continue;
      geos.push(merged);
      const mesh = new THREE.Mesh(merged, mat);
      const isFacade =
        mat === warmBrickMat ||
        mat === ochreBrickMat ||
        mat === creamTravertineMat ||
        mat === stuccoBeigeMat ||
        mat === commercialGlassMat ||
        mat === civicStoneMat ||
        mat === groundShopMat ||
        mat === seljukBrickMat;
      mesh.castShadow = !isSoftwareGl && isFacade;
      mesh.receiveShadow = true;
      if (mat === gutterAoMat) mesh.renderOrder = 1;
      group.add(mesh);
      if (isFacade) cameraWalls.push(mesh);
    }

    // Instanced Trees (boulevard + local parks)
    const treeObjects: THREE.Object3D[] = [];
    const dummy = new THREE.Object3D();
    if (treeCandidates.length > 0) {
      const broadList = treeCandidates.filter((t) => !t.isPine);
      const pineList = treeCandidates.filter((t) => t.isPine);
      const mountChunkSpecies = (list: typeof treeCandidates, crownGeo: THREE.BufferGeometry, crownMat: THREE.Material, yawStep: number) => {
        if (list.length === 0) return;
        const count = Math.floor(list.length * vegetationDensity);
        const trInst = new THREE.InstancedMesh(trunkGeo, trunkMat, list.length);
        const crInst = new THREE.InstancedMesh(crownGeo, crownMat, list.length);
        list.forEach((t, i) => {
          dummy.position.set(t.x, demY(t.x, t.z), t.z);
          dummy.rotation.set(0, i * yawStep, 0);
          dummy.scale.setScalar(t.scale);
          dummy.updateMatrix();
          trInst.setMatrixAt(i, dummy.matrix);
          crInst.setMatrixAt(i, dummy.matrix);
        });
        trInst.count = count;
        crInst.count = count;
        trInst.instanceMatrix.needsUpdate = true;
        crInst.instanceMatrix.needsUpdate = true;
        group.add(trInst, crInst);
        treeObjects.push(trInst, crInst);
      };
      mountChunkSpecies(broadList, broadGeo, leafBroadMat, 1.07);
      mountChunkSpecies(pineList, pineGeo, leafPineMat, 1.31);
    }

    // Instanced High-Poly Parked Roadside Iranian Sedans (Peugeot 405 GLX & classic Paykan 1600)
    if (parkedCars.length > 0) {
      const peugeotSpots = parkedCars
        .filter((pc) => pc.modelId === 'peugeot_405')
        .map((pc) => ({ x: pc.x, y: demY(pc.x, pc.z) + 0.08, z: pc.z, yaw: pc.yaw, colorIdx: pc.colorIdx }));
      const paykanSpots = parkedCars
        .filter((pc) => pc.modelId === 'paykan')
        .map((pc) => ({ x: pc.x, y: demY(pc.x, pc.z) + 0.08, z: pc.z, yaw: pc.yaw, colorIdx: pc.colorIdx }));

      mountInstancedParkedCarGroup(group, parkedCarCatalog.peugeot_405, parkedCarMats, peugeotSpots, !isSoftwareGl);
      mountInstancedParkedCarGroup(group, parkedCarCatalog.paykan, parkedCarMats, paykanSpots, !isSoftwareGl);

      const aoInst = new THREE.InstancedMesh(parkedCarAoGeo, parkedCarAoMat, parkedCars.length);
      parkedCars.forEach((pc, i) => {
        dummy.position.set(pc.x, demY(pc.x, pc.z) + 0.068, pc.z);
        dummy.rotation.set(0, pc.yaw, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        aoInst.setMatrixAt(i, dummy.matrix);
      });
      aoInst.instanceMatrix.needsUpdate = true;
      aoInst.renderOrder = 2;
      group.add(aoInst);
    }

    // Instanced Sidewalk Bollards
    if (bollardCandidates.length > 0) {
      const bollInst = new THREE.InstancedMesh(bollardGeo, bollardMat, bollardCandidates.length);
      bollardCandidates.forEach((b, i) => {
        dummy.position.set(b.x, demY(b.x, b.z) + 0.048, b.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        bollInst.setMatrixAt(i, dummy.matrix);
      });
      bollInst.instanceMatrix.needsUpdate = true;
      group.add(bollInst);
    }

    // Instanced Streetlamps (terrain-snapped!)
    if (lampCandidates.length > 0) {
      const capLamps = Math.min(60, lampCandidates.length);
      const lf = new THREE.InstancedMesh(lampFrameGeo, poleMat, capLamps);
      const lb = new THREE.InstancedMesh(lampBulbGeo, lampBulbMaterial, capLamps);
      for (let i = 0; i < capLamps; i++) {
        const l = lampCandidates[i];
        dummy.position.set(l.x, demY(l.x, l.z), l.z);
        dummy.rotation.set(0, l.yaw, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        lf.setMatrixAt(i, dummy.matrix);
        lb.setMatrixAt(i, dummy.matrix);
      }
      lf.instanceMatrix.needsUpdate = true;
      lb.instanceMatrix.needsUpdate = true;
      group.add(lf, lb);
    }

    // Remaining isolated OSM traffic signals (batched with intersection signals into InstancedMeshes!)
    src.signals.forEach(([sx, sz]) => {
      if (hasRealIntersectionNear(sx, sz, 28)) return;
      const near = findNearestUrmiaRoad(data, sx, sz, 35);
      let px = sx + 8.5;
      let pz = sz + 8.5;
      let sigYaw = 0;
      if (near && !near.road.roundabout) {
        const tan = getLocalRoadTangent(near.road.pts, sx, sz);
        const side = 1;
        px = tan.snappedX + (-tan.dirZ * side) * (getRoadHalfWidth(near.road) + 1.15);
        pz = tan.snappedZ + (tan.dirX * side) * (getRoadHalfWidth(near.road) + 1.15);
        sigYaw = tan.yaw;
      }
      signalCandidates.push({ x: px, y: demY(px, pz) + 0.14, z: pz, yaw: sigYaw });
    });

    if (signalCandidates.length > 0) {
      const nSig = signalCandidates.length;
      const sFrame = new THREE.InstancedMesh(sigFrameGeo, poleMat, nSig);
      const sBox = new THREE.InstancedMesh(sigBoxGeo, sigBackplateMat, nSig);
      const sRed = new THREE.InstancedMesh(sigLightRGeo, sigRedMat, nSig);
      const sAmb = new THREE.InstancedMesh(sigLightAGeo, sigAmberMat, nSig);
      const sGrn = new THREE.InstancedMesh(sigLightGGeo, sigGreenMat, nSig);
      for (let i = 0; i < nSig; i++) {
        const s = signalCandidates[i];
        dummy.position.set(s.x, s.y, s.z);
        dummy.rotation.set(0, s.yaw, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        sFrame.setMatrixAt(i, dummy.matrix);
        sBox.setMatrixAt(i, dummy.matrix);
        sRed.setMatrixAt(i, dummy.matrix);
        sAmb.setMatrixAt(i, dummy.matrix);
        sGrn.setMatrixAt(i, dummy.matrix);
      }
      sFrame.instanceMatrix.needsUpdate = true;
      sBox.instanceMatrix.needsUpdate = true;
      sRed.instanceMatrix.needsUpdate = true;
      sAmb.instanceMatrix.needsUpdate = true;
      sGrn.instanceMatrix.needsUpdate = true;
      group.add(sFrame, sBox, sRed, sAmb, sGrn);
    }

    // Modern city bus stop shelters (batched into 4 InstancedMeshes per chunk!)
    src.busStops.forEach(([bx, bz]) => {
      const near = findNearestUrmiaRoad(data, bx, bz, 30);
      let px = bx;
      let pz = bz;
      let yaw = 0;
      if (near) {
        const pts = near.road.pts;
        if (pts.length >= 2) yaw = Math.atan2(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]);
        if (near.distance < getRoadHalfWidth(near.road) + 1.4) {
          const dx = bx - near.snappedX;
          const dz = bz - near.snappedZ;
          const len = Math.hypot(dx, dz) || 1;
          px = near.snappedX + (dx / len) * (getRoadHalfWidth(near.road) + 2.2);
          pz = near.snappedZ + (dz / len) * (getRoadHalfWidth(near.road) + 2.2);
        }
      }
      busStopCandidates.push({ x: px, y: demY(px, pz), z: pz, yaw });
    });

    if (busStopCandidates.length > 0) {
      const nBus = busStopCandidates.length;
      const bFrame = new THREE.InstancedMesh(busFrameGeo, poleMat, nBus);
      const bBack = new THREE.InstancedMesh(busBackGeo, busGlassMat, nBus);
      const bBench = new THREE.InstancedMesh(busBenchGeo, trimMat, nBus);
      const bSign = new THREE.InstancedMesh(busSignGeo, busStopBlueMat, nBus);
      for (let i = 0; i < nBus; i++) {
        const b = busStopCandidates[i];
        dummy.position.set(b.x, b.y, b.z);
        dummy.rotation.set(0, b.yaw, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        bFrame.setMatrixAt(i, dummy.matrix);
        bBack.setMatrixAt(i, dummy.matrix);
        bBench.setMatrixAt(i, dummy.matrix);
        bSign.setMatrixAt(i, dummy.matrix);
      }
      bFrame.instanceMatrix.needsUpdate = true;
      bBack.instanceMatrix.needsUpdate = true;
      bBench.instanceMatrix.needsUpdate = true;
      bSign.instanceMatrix.needsUpdate = true;
      group.add(bFrame, bBack, bBench, bSign);
    }

    root.add(group);
    return {
      key: src.key,
      cx: src.cx,
      cz: src.cz,
      group,
      geos,
      cameraWalls,
      treeObjects,
      infillCount,
      parkedCarCount: parkedCars.length,
      treeCount: treeCandidates.length,
      lastUsedFrame: frameNo,
    };
  };

  // Dedicated hero landmarks across Urmia (always loaded!)
  const allStaticBoxes: SpatialAABB[] = [...realBldBoxes, ...corridorBoxes];
  const wallCollidersForCamera: THREE.Object3D[] = [];
  const signTextures: THREE.Texture[] = [];

  const seGonbad = buildSeGonbadLandmark(-362.65, 196.72, seljukBrickMat, monumentStoneMat, turquoiseMat, darkArchMat, poleMat, signTextures);
  seGonbad.group.position.y = demY(-362.65, 196.72);
  root.add(seGonbad.group);
  allStaticBoxes.push(...seGonbad.colliders);
  wallCollidersForCamera.push(seGonbad.group);

  const jameh = buildJamehMosqueLandmark(-425.31, -658.83, seljukBrickMat, monumentStoneMat, turquoiseMat, darkArchMat, goldMat, poleMat, signTextures);
  jameh.group.position.y = demY(-425.31, -658.83);
  root.add(jameh.group);
  allStaticBoxes.push(...jameh.colliders);
  wallCollidersForCamera.push(jameh.group);

  const velayat = buildSquareMonument('velayat-sq', -385.40, -879.31, 12.2, 'میدان ولایت فقیه', 'مرکز شهر ارومیه', '#1e3a8a', monumentStoneMat, turquoiseMat, parkGrassMat, goldMat, poleMat, signTextures, true);
  velayat.group.position.y = demY(-385.40, -879.31);
  root.add(velayat.group);
  allStaticBoxes.push(...velayat.colliders);

  const enghelab = buildSquareMonument('enghelab-sq', -1389.4, 125.2, 14.5, 'میدان انقلاب (ایالت)', 'قلب اداری ارومیه', '#312e81', monumentStoneMat, riverWaterMat, parkGrassMat, turquoiseMat, poleMat, signTextures, false);
  enghelab.group.position.y = demY(-1389.4, 125.2);
  root.add(enghelab.group);
  allStaticBoxes.push(...enghelab.colliders);

  const khayyam = buildSquareMonument('khayyam-sq', -889.3, 282.7, 11.5, 'فلکه خیام ارومیه', 'مرکز پرتردد شهر', '#831843', monumentStoneMat, riverWaterMat, parkGrassMat, goldMat, poleMat, signTextures, false);
  khayyam.group.position.y = demY(-889.3, 282.7);
  root.add(khayyam.group);
  allStaticBoxes.push(...khayyam.colliders);

  const emamHossein = buildSquareMonument('emam-hossein-sq', -1259.1, -460.5, 12.0, 'میدان امام حسین', 'ارومیه واقعی (OSM)', '#0c4a6e', monumentStoneMat, riverWaterMat, parkGrassMat, goldMat, poleMat, signTextures, true);
  emamHossein.group.position.y = demY(-1259.1, -460.5);
  root.add(emamHossein.group);
  allStaticBoxes.push(...emamHossein.colliders);

  // Scattered sculpted cracked slate/limestone boulders along Shahar Chay riverbanks & Zagros foothill edges
  {
    const boulderCandidates: { x: number; z: number; s: number; ry: number }[] = [];
    let bSeed = 88211;
    const bRand = () => {
      bSeed = (bSeed * 1664525 + 1013904223) >>> 0;
      return (bSeed & 0xffff) / 0xffff;
    };
    const roadClear = (x: number, z: number, pad: number) => {
      const near = findNearestUrmiaRoad(data, x, z, 28);
      if (!near) return true;
      return near.distance >= getUrmiaRoadHalfWidth(near.road) + pad;
    };

    // Along real Shahar Chay banks & Qoyun Bridge approaches
    for (const w of data.waterways) {
      if (w.pts.length < 2) continue;
      const step = Math.max(1, Math.floor(w.pts.length / 8));
      for (let pi = 0; pi < w.pts.length; pi += step) {
        const pt = w.pts[pi];
        const next = w.pts[Math.min(w.pts.length - 1, pi + 1)];
        const tx = next[0] - pt[0];
        const tz = next[1] - pt[1];
        const tl = Math.hypot(tx, tz) || 1;
        const side = bRand() > 0.5 ? 1 : -1;
        const off = (w.width || 10) * 0.58 + 2.8 + bRand() * 4.5;
        const bx = pt[0] + (-tz / tl) * off * side;
        const bz = pt[1] + (tx / tl) * off * side;
        if (boulderCandidates.length < 44 && roadClear(bx, bz, 3.8)) {
          boulderCandidates.push({ x: bx, z: bz, s: 0.58 + bRand() * 0.95, ry: bRand() * Math.PI * 2 });
        }
      }
    }

    // Scenic Ellar Baghi park edge & outer western Zagros foothill outcrops
    const outcropCenters: [number, number, number][] = [
      [1545, 1005, 1.0], [1550, 1012, 0.72], [1592, 1045, 1.15],
      [-5440, -1240, 1.2], [-4118, 2555, 1.35], [-4062, 2520, 1.1],
      [-4820, 820, 2.1], [-5120, 1640, 2.4], [-4650, -2100, 1.9],
      [-3280, -3420, 2.2], [-2100, 3180, 1.95], [2200, 2400, 2.1],
    ];
    for (const [cx, cz, sc] of outcropCenters) {
      if (roadClear(cx, cz, 4.2)) {
        boulderCandidates.push({ x: cx, z: cz, s: sc, ry: (cx * 0.03 + cz * 0.05) % 6.28 });
      }
    }

    if (boulderCandidates.length > 0) {
      const urmiaBoulderGeo = createSculptedBoulderGeometry(2.2, 2, 53, 5.6);
      landmarkGeos.add(urmiaBoulderGeo);
      const urmiaRocks = new THREE.InstancedMesh(urmiaBoulderGeo, slateBoulderMat, boulderCandidates.length);
      const bDummy = new THREE.Object3D();
      const bCol = new THREE.Color();
      boulderCandidates.forEach((rk, i) => {
        const gy = demY(rk.x, rk.z);
        bDummy.position.set(rk.x, gy + rk.s * 0.34, rk.z);
        bDummy.rotation.set(((i * 19) % 10) * 0.04, rk.ry, ((i * 29) % 10) * 0.04);
        bDummy.scale.set(rk.s * 1.25, rk.s * 0.82, rk.s * 1.05);
        bDummy.updateMatrix();
        urmiaRocks.setMatrixAt(i, bDummy.matrix);
        const shade = 0.84 + ((i * 37) % 24) / 100;
        bCol.setRGB(shade * 1.02, shade, shade * 0.96);
        urmiaRocks.setColorAt(i, bCol);
      });
      urmiaRocks.instanceMatrix.needsUpdate = true;
      if (urmiaRocks.instanceColor) urmiaRocks.instanceColor.needsUpdate = true;
      urmiaRocks.castShadow = !isSoftwareGl;
      urmiaRocks.receiveShadow = true;
      urmiaRocks.computeBoundingSphere();
      root.add(urmiaRocks);
    }
  }

  // Welcome & landmark directional overhead signs — cleanly pushed onto non-asphalt curbs & grounded on DEM
  const placeSafeSign = (x: number, z: number, yaw: number, title: string, subtitle: string, bg: string) => {
    let sx = x;
    let sz = z;
    const near = findNearestUrmiaRoad(data, x, z, 35);
    if (near && near.distance < getRoadHalfWidth(near.road) + 3.4) {
      const dx = x - near.snappedX;
      const dz = z - near.snappedZ;
      const len = Math.hypot(dx, dz) || 1;
      sx = near.snappedX + (dx / len) * (getRoadHalfWidth(near.road) + 4.0);
      sz = near.snappedZ + (dz / len) * (getRoadHalfWidth(near.road) + 4.0);
    }
    const prevCount = root.children.length;
    addOverheadSign(root, sx, sz, yaw, title, subtitle, bg, poleMat, signTextures);
    if (root.children.length > prevCount) {
      root.children[root.children.length - 1].position.y = demY(sx, sz);
    }
  };
  placeSafeSign(312.0, 414.0, Math.atan2(227.1 - 312.0, 310.4 - 414.0), 'چهارراه مافی · بلوار رسالت', 'ارومیه کامل (OSM + بافت شهری)', '#0f5c4d');
  placeSafeSign(-4090.0, 2536.0, 0.94, 'پل قویون · رودخانه شهرچای', 'پل اصلی جنوب ارومیه', '#0369a1');
  placeSafeSign(-3404.0, 1226.0, 3.03, 'بلوار دانشکده', 'منطقه دانشکده ارومیه', '#9a3412');
  placeSafeSign(1570.0, 1020.0, -1.27, 'پارک ائللر باغی', 'دریاچه مصنوعی ارومیه', '#166534');
  placeSafeSign(-5422.0, -1255.0, 2.52, 'پارک تخم مرغی (گلستان)', 'غرب ارومیه', '#3f6212');

  signTextures.forEach((t) => trackedTextures.add(t));
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      if (obj.geometry) landmarkGeos.add(obj.geometry);
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      mats.forEach((m) => {
        if (m) trackedMats.add(m);
        if (m && 'map' in m && m.map instanceof THREE.Texture) trackedTextures.add(m.map);
      });
    }
  });

  // Checkpoint beacon
  const cpGeo = new THREE.CylinderGeometry(3.2, 3.2, 18, 24, 1, true);
  const cpMat = registerMat(new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false }));
  landmarkGeos.add(cpGeo);
  const cpBeacon = new THREE.Mesh(cpGeo, cpMat);
  cpBeacon.visible = false;
  root.add(cpBeacon);

  const colliderGrid = new SpatialHashGrid(28);
  colliderGrid.insertMany(allStaticBoxes);

  // Active lazy-streamed chunks map
  const builtChunks = new Map<string, BuiltChunk>();
  let frameCounter = 0;
  let activeChunksCount = 0;
  let activeInfillCount = 0;
  let activeParkedCarsCount = 0;
  let activeTreesCount = globalParkTreeList.length;
  let lastCamX = NaN;
  let lastCamZ = NaN;
  let lastStreamKey = '';
  let lastHadPending = false;

  const evictFarChunks = (keepMax = 96) => {
    if (builtChunks.size <= keepMax) return;
    const sorted = Array.from(builtChunks.values()).sort((a, b) => a.lastUsedFrame - b.lastUsedFrame);
    const dropCount = sorted.length - keepMax;
    for (let i = 0; i < dropCount; i++) {
      const ch = sorted[i];
      root.remove(ch.group);
      ch.geos.forEach((g) => g.dispose());
      builtChunks.delete(ch.key);
    }
  };

  const setVegetationDensity = (density: number) => {
    vegetationDensity = Math.max(0.1, Math.min(1, density));
    globalTreeObjects.forEach((obj) => {
      if (obj instanceof THREE.InstancedMesh) {
        obj.count = Math.floor(obj.instanceMatrix.count * vegetationDensity);
        obj.instanceMatrix.needsUpdate = true;
      }
    });
    builtChunks.forEach((ch) => {
      ch.treeObjects.forEach((obj) => {
        if (obj instanceof THREE.InstancedMesh) {
          obj.count = Math.floor(obj.instanceMatrix.count * vegetationDensity);
          obj.instanceMatrix.needsUpdate = true;
        }
      });
    });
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
    frameCounter++;
    const baseDist =
      viewDistOverride ??
      (quality === 'low' ? 480 : quality === 'medium' ? 700 : quality === 'high' ? 900 : 1120);
    const radius = baseDist + CHUNK_SIZE * 0.7;
    const predX = camX + velX * 1.4;
    const predZ = camZ + velZ * 1.4;

    const jumped = Number.isNaN(lastCamX) || Math.hypot(camX - lastCamX, camZ - lastCamZ) > CHUNK_SIZE * 1.6;
    lastCamX = camX;
    lastCamZ = camZ;

    const minCX = Math.floor((Math.min(camX, predX) - radius) / CHUNK_SIZE);
    const maxCX = Math.floor((Math.max(camX, predX) + radius) / CHUNK_SIZE);
    const minCZ = Math.floor((Math.min(camZ, predZ) - radius) / CHUNK_SIZE);
    const maxCZ = Math.floor((Math.max(camZ, predZ) + radius) / CHUNK_SIZE);
    const camCX = Math.floor(camX / CHUNK_SIZE);
    const camCZ = Math.floor(camZ / CHUNK_SIZE);
    const streamKey = `${minCX},${maxCX},${minCZ},${maxCZ},${camCX},${camCZ},${Math.round(baseDist)}`;

    // Skip full chunk visibility scan when camera stays in the same streaming footprint with nothing queued
    if (jumped || streamKey !== lastStreamKey || lastHadPending) {
      const needed: { src: ChunkSource; dist: number }[] = [];
      for (let cx = minCX; cx <= maxCX; cx++) {
        for (let cz = minCZ; cz <= maxCZ; cz++) {
          const key = `${cx},${cz}`;
          const src = chunkSources.get(key);
          if (!src) continue;
          const centerChunkX = (cx + 0.5) * CHUNK_SIZE;
          const centerChunkZ = (cz + 0.5) * CHUNK_SIZE;
          const d = Math.min(
            Math.hypot(centerChunkX - camX, centerChunkZ - camZ),
            Math.hypot(centerChunkX - predX, centerChunkZ - predZ)
          );
          if (d > radius) continue;
          const existing = builtChunks.get(key);
          if (existing) {
            existing.group.visible = true;
            existing.lastUsedFrame = frameCounter;
          } else {
            needed.push({ src, dist: d });
          }
        }
      }

      needed.sort((a, b) => a.dist - b.dist);
      // Build 1 chunk/frame during normal driving so streaming never causes multi-chunk stutter spikes
      const buildBudget = jumped ? (isSoftwareGl ? 14 : 22) : 1;
      for (let i = 0; i < Math.min(needed.length, buildBudget); i++) {
        const built = buildChunk(needed[i].src, frameCounter);
        builtChunks.set(built.key, built);
      }
      lastHadPending = needed.length > buildBudget;
      lastStreamKey = streamKey;

      let active = 0;
      let inf = 0;
      let pCars = 0;
      let tCount = globalParkTreeList.length;
      builtChunks.forEach((ch) => {
        const vis = ch.lastUsedFrame === frameCounter;
        ch.group.visible = vis;
        if (vis) {
          active++;
          inf += ch.infillCount;
          pCars += ch.parkedCarCount;
          tCount += ch.treeCount;
        }
      });
      activeChunksCount = active;
      activeInfillCount = inf;
      activeParkedCarsCount = pCars;
      activeTreesCount = tCount;

      if (builtChunks.size > 110) evictFarChunks(88);
    }

    const greenPhase = Math.floor(elapsed * 0.14) % 2 === 0;
    sigRedMat.emissiveIntensity = greenPhase ? 0.15 : 1.5;
    sigGreenMat.emissiveIntensity = greenPhase ? 1.5 : 0.15;

    if (cpBeacon.visible) {
      cpBeacon.material.opacity = 0.2 + Math.sin(elapsed * 3.5) * 0.08;
    }

    if (gisOverlayEnabled && Math.hypot(camX - gisOverlayCenterX, camZ - gisOverlayCenterZ) > 220) {
      rebuildGisOverlay(camX, camZ);
    }
  };

  // Optional 3D GIS Vector Verification Overlay (OFF by default, zero cost when disabled)
  let gisOverlayEnabled = false;
  let gisOverlayCenterX = Infinity;
  let gisOverlayCenterZ = Infinity;
  const gisOverlayGroup = new THREE.Group();
  gisOverlayGroup.visible = false;
  root.add(gisOverlayGroup);
  const gisRoadLineMat = registerMat(new THREE.LineBasicMaterial({ color: 0x3b82f6 }));
  const gisBldVerMat = registerMat(new THREE.LineBasicMaterial({ color: 0x10b981 }));
  const gisBldEstMat = registerMat(new THREE.LineBasicMaterial({ color: 0xf59e0b }));
  const gisChunkMat = registerMat(new THREE.LineBasicMaterial({ color: 0x22d3ee }));
  const clearGisOverlay = () => {
    for (const child of [...gisOverlayGroup.children]) {
      if ((child as THREE.LineSegments).geometry) {
        (child as THREE.LineSegments).geometry.dispose();
      }
      gisOverlayGroup.remove(child);
    }
  };
  const rebuildGisOverlay = (cx: number, cz: number) => {
    clearGisOverlay();
    gisOverlayCenterX = cx;
    gisOverlayCenterZ = cz;
    const R = 650;
    const roadVerts: number[] = [];
    for (const r of data.roads) {
      const pts = r.pts;
      for (let i = 0; i < pts.length - 1; i++) {
        const [ax, az] = pts[i];
        const [bx, bz] = pts[i + 1];
        if (
          Math.abs((ax + bx) * 0.5 - cx) > R ||
          Math.abs((az + bz) * 0.5 - cz) > R
        ) continue;
        roadVerts.push(ax, demY(ax, az) + 0.44, az, bx, demY(bx, bz) + 0.44, bz);
      }
    }
    if (roadVerts.length > 0) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(roadVerts, 3));
      gisOverlayGroup.add(new THREE.LineSegments(geo, gisRoadLineMat));
    }

    const verVerts: number[] = [];
    const estVerts: number[] = [];
    for (const b of data.buildings) {
      if (Math.abs(b.cx - cx) > R || Math.abs(b.cz - cz) > R || b.pts.length < 3) continue;
      const target = b.heightSource === 'estimated' ? estVerts : verVerts;
      for (let i = 0; i < b.pts.length; i++) {
        const [ax, az] = b.pts[i];
        const [bx, bz] = b.pts[(i + 1) % b.pts.length];
        const ya = demY(ax, az) + 0.52;
        const yb = demY(bx, bz) + 0.52;
        target.push(ax, ya, az, bx, yb, bz);
      }
    }
    if (verVerts.length > 0) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(verVerts, 3));
      gisOverlayGroup.add(new THREE.LineSegments(geo, gisBldVerMat));
    }
    if (estVerts.length > 0) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(estVerts, 3));
      gisOverlayGroup.add(new THREE.LineSegments(geo, gisBldEstMat));
    }

    const chunkVerts: number[] = [];
    const gMinX = Math.floor((cx - R) / CHUNK_SIZE) * CHUNK_SIZE;
    const gMaxX = Math.ceil((cx + R) / CHUNK_SIZE) * CHUNK_SIZE;
    const gMinZ = Math.floor((cz - R) / CHUNK_SIZE) * CHUNK_SIZE;
    const gMaxZ = Math.ceil((cz + R) / CHUNK_SIZE) * CHUNK_SIZE;
    const STEP = 40;
    for (let gx = gMinX; gx <= gMaxX; gx += CHUNK_SIZE) {
      for (let gz = gMinZ; gz < gMaxZ; gz += STEP) {
        chunkVerts.push(gx, demY(gx, gz) + 0.65, gz, gx, demY(gx, gz + STEP) + 0.65, gz + STEP);
      }
    }
    for (let gz = gMinZ; gz <= gMaxZ; gz += CHUNK_SIZE) {
      for (let gx = gMinX; gx < gMaxX; gx += STEP) {
        chunkVerts.push(gx, demY(gx, gz) + 0.65, gz, gx + STEP, demY(gx + STEP, gz) + 0.65, gz);
      }
    }
    if (chunkVerts.length > 0) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(chunkVerts, 3));
      gisOverlayGroup.add(new THREE.LineSegments(geo, gisChunkMat));
    }
  };

  const setGisOverlayEnabled = (enabled: boolean) => {
    gisOverlayEnabled = enabled;
    gisOverlayGroup.visible = enabled;
    if (enabled) {
      rebuildGisOverlay(
        Number.isFinite(lastCamX) ? lastCamX : 0,
        Number.isFinite(lastCamZ) ? lastCamZ : 0
      );
    } else {
      clearGisOverlay();
      gisOverlayCenterX = Infinity;
      gisOverlayCenterZ = Infinity;
    }
  };

  const setCheckpoint = (pos: { x: number; z: number } | null, isFinish = false) => {
    if (!pos) {
      cpBeacon.visible = false;
      return;
    }
    cpBeacon.position.set(pos.x, demY(pos.x, pos.z) + 9, pos.z);
    cpMat.color.setHex(isFinish ? 0xfacc15 : 0x22d3ee);
    cpBeacon.visible = true;
  };

  const dispose = () => {
    clearGisOverlay();
    asphaltSystem.dispose();
    builtChunks.forEach((ch) => ch.geos.forEach((g) => g.dispose()));
    builtChunks.clear();
    landmarkGeos.forEach((g) => g.dispose());
    trackedMats.forEach((m) => m.dispose());
    trackedTextures.forEach((t) => t.dispose());
    landmarkGeos.clear();
    trackedMats.clear();
    trackedTextures.clear();
  };

  return {
    root,
    colliderGrid,
    wallCollidersForCamera,
    roadMaterial,
    syncAsphaltWetness: asphaltSystem.syncWetness,
    setPlanarReflection: asphaltSystem.setPlanarReflection,
    getAsphaltMaterials: asphaltSystem.getMaterials,
    syncMountainAtmosphere(state: VolumetricMountainUniformState) {
      mountainFogUniforms.uMtnFogDensity.value = state.fogDensity;
      mountainFogUniforms.uMtnFogColor.value.setHex(state.fogColorHex);
      mountainFogUniforms.uMtnFogLitColor.value.setHex(state.fogLitColorHex);
      mountainFogUniforms.uMtnSunDir.value.copy(state.sunDir);
      mountainFogUniforms.uMtnScatterG.value = state.scatterG;
      mountainFogUniforms.uMtnHeightScale.value = state.fogHeightScaleM;
      mountainFogUniforms.uMtnFogTime.value = state.time;
    },
    windowMaterials,
    lampBulbMaterial,
    setCheckpoint,
    setVegetationDensity,
    setSatelliteImagery,
    getSatelliteImagery: () => currentSatelliteMode,
    setGisOverlayEnabled,
    isGisOverlayEnabled: () => gisOverlayEnabled,
    hasRealDem: () => Boolean(dem),
    getStreamingStats: () => ({ activeChunks: activeChunksCount, totalChunks: chunkSources.size }),
    getCityDensityStats: () => ({
      realOsmBuildings: data.buildings.length,
      activeInfillBuildings: activeInfillCount,
      activeParkedCars: activeParkedCarsCount,
      activeTrees: activeTreesCount,
    }),
    update,
    dispose,
  };
}
