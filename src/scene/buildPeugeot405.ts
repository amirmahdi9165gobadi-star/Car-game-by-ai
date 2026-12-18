import * as THREE from 'three';
import type { VehicleCustomization } from '../types/game';
import {
  buildProWheelAssembly,
  createRotorMaterial,
  createTireMaterial,
} from './automotiveDetail';
import {
  createContactShadowTexture,
  createDashboardClusterTexture,
  createHeadlightLensTexture,
  createLicensePlateTexture,
  createPeugeotBadgeTexture,
  createRearShelfTexture,
  createSeatFabricTexture,
  createTaillightLensTexture,
  createWindshieldStickerTexture,
} from './proceduralTextures';

export interface Peugeot405Rig {
  root: THREE.Group;
  bodyTiltGroup: THREE.Group;
  driverDoorPivot: THREE.Group;
  steeringWheel: THREE.Group;
  frontLeftSteer: THREE.Group;
  frontRightSteer: THREE.Group;
  wheelSpins: THREE.Group[];
  headlightSpots: THREE.SpotLight[];
  headlightGlowMeshes: THREE.Mesh[];
  taillightGlowMeshes: THREE.Mesh[];
  reverseGlowMeshes: THREE.Mesh[];
  setDoorOpen: (amount: number) => void;
  setSteerAngle: (angle: number) => void;
  setWheelSpin: (spin: number) => void;
  setHeadlights: (on: boolean) => void;
  setBraking: (braking: boolean) => void;
  setReversing: (reversing: boolean) => void;
  setBodySpring: (pitch: number, roll: number, heave?: number) => void;
  setWheelCompression?: (compress: [number, number, number, number]) => void;
  applyCustomization: (cust: VehicleCustomization) => void;
}

/**
 * Builds a smooth lofted BufferGeometry from a grid of 3D rows (each row has equal length).
 */
function createLoftedSurface(rows: THREE.Vector3[][], flipWinding = false): THREE.BufferGeometry {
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
      uvs[idx * 2] = c / (numCols - 1);
      uvs[idx * 2 + 1] = r / (numRows - 1);
    }
  }

  for (let r = 0; r < numRows - 1; r++) {
    for (let c = 0; c < numCols - 1; c++) {
      const a = r * numCols + c;
      const b = a + 1;
      const d = (r + 1) * numCols + c;
      const e = d + 1;
      if (flipWinding) {
        indices.push(a, b, d);
        indices.push(b, e, d);
      } else {
        indices.push(a, d, b);
        indices.push(b, d, e);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Helper: creates a smooth rounded-rectangle beveled extrusion (no sharp primitive BoxGeometry edges).
 */
function createRoundedPanelGeo(
  w: number,
  h: number,
  depth: number,
  radius = 0.014,
  bevel = 0.008
): THREE.ExtrudeGeometry {
  const hw = Math.max(0.005, w / 2 - bevel);
  const hh = Math.max(0.005, h / 2 - bevel);
  const r = Math.min(radius, hw * 0.85, hh * 0.85);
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

  const innerDepth = Math.max(0.002, depth - bevel * 2);
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: innerDepth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 6,
  });
  geo.translate(0, 0, -innerDepth / 2);
  return geo;
}

/**
 * Creates a rounded U-shaped bumper plan extrusion with smooth corner radii.
 */
function createRoundedBumperMesh(
  width: number,
  depth: number,
  height: number,
  cornerRadius: number,
  thickness: number,
  mat: THREE.Material
): THREE.Mesh {
  const hw = width / 2;
  const r = cornerRadius;
  const shape = new THREE.Shape();
  shape.moveTo(-hw, -depth);
  shape.lineTo(-hw, -r);
  shape.quadraticCurveTo(-hw, 0, -hw + r, 0);
  shape.lineTo(hw - r, 0);
  shape.quadraticCurveTo(hw, 0, hw, -r);
  shape.lineTo(hw, -depth);

  const ihw = hw - thickness;
  const ir = Math.max(0.02, r - thickness);
  shape.lineTo(ihw, -depth);
  shape.lineTo(ihw, -r);
  shape.quadraticCurveTo(ihw, -thickness, ihw - ir, -thickness);
  shape.lineTo(-ihw + ir, -thickness);
  shape.quadraticCurveTo(-ihw, -thickness, -ihw, -r);
  shape.lineTo(-ihw, -depth);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: true,
    bevelThickness: 0.020,
    bevelSize: 0.018,
    bevelSegments: 4,
    curveSegments: 14,
  });
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export function buildPeugeot405(
  anisotropy: number,
  isSoftwareGl: boolean
): Peugeot405Rig {
  const root = new THREE.Group();
  root.name = 'peugeot-405';

  // Ground contact shadow
  const shadowTex = createContactShadowTexture();
  const contactShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(2.35, 4.95),
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    })
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.015;
  root.add(contactShadow);

  const bodyTiltGroup = new THREE.Group();
  root.add(bodyTiltGroup);

  // --- Calibrated PBR Automotive Materials (natural metallic paint, smoked glass, matte trim) ---
  const bodyPaintMat = new THREE.MeshPhysicalMaterial({
    color: 0x7c858e,
    metalness: 0.42,
    roughness: 0.27,
    clearcoat: isSoftwareGl ? 0.35 : 0.62,
    clearcoatRoughness: 0.11,
    envMapIntensity: 0.6,
    reflectivity: 0.58,
  });

  const darkTrimMat = new THREE.MeshStandardMaterial({
    color: 0x1b1e22,
    roughness: 0.78,
    metalness: 0.08,
    envMapIntensity: 0.45,
  });

  const bumperMat = new THREE.MeshStandardMaterial({
    color: 0x22262b,
    roughness: 0.72,
    metalness: 0.08,
    envMapIntensity: 0.48,
  });

  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xd0d6de,
    roughness: 0.2,
    metalness: 0.86,
    envMapIntensity: 0.72,
  });

  const rubStripMat = new THREE.MeshStandardMaterial({
    color: 0x16191d,
    roughness: 0.82,
    metalness: 0.05,
    envMapIntensity: 0.35,
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x14222e,
    metalness: 0.14,
    roughness: 0.08,
    transparent: true,
    opacity: 0.56,
    clearcoat: 0.68,
    clearcoatRoughness: 0.07,
    envMapIntensity: 0.72,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const rearGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x101c26,
    metalness: 0.14,
    roughness: 0.09,
    transparent: true,
    opacity: 0.64,
    clearcoat: 0.65,
    clearcoatRoughness: 0.08,
    envMapIntensity: 0.68,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const amberMarkerMat = new THREE.MeshStandardMaterial({
    color: 0xe68419,
    emissive: 0x552800,
    emissiveIntensity: 0.3,
    roughness: 0.22,
    metalness: 0.1,
  });

  const dashMatFabricMat = new THREE.MeshStandardMaterial({
    color: 0x45494e,
    roughness: 0.96,
    metalness: 0.0,
  });

  const brownMatFloorMat = new THREE.MeshStandardMaterial({
    color: 0x6a4632,
    roughness: 0.84,
    metalness: 0.02,
  });

  const headlinerMat = new THREE.MeshStandardMaterial({
    color: 0xb7b5af,
    roughness: 0.9,
    metalness: 0.0,
  });

  const seatSideMat = new THREE.MeshStandardMaterial({
    color: 0x66645a,
    roughness: 0.88,
    metalness: 0.0,
  });

  const seatBackPocketMat = new THREE.MeshStandardMaterial({
    color: 0x8e8674,
    roughness: 0.78,
    metalness: 0.0,
  });

  // --- Procedural Textures ---
  const plateTex = createLicensePlateTexture(anisotropy);
  const plateMat = new THREE.MeshStandardMaterial({
    map: plateTex,
    roughness: 0.32,
    metalness: 0.16,
  });

  const badgeTex = createPeugeotBadgeTexture(anisotropy);
  const badgeMat = new THREE.MeshStandardMaterial({
    map: badgeTex,
    roughness: 0.24,
    metalness: 0.65,
  });

  const headlightTex = createHeadlightLensTexture(anisotropy);
  const taillightRedTex = createTaillightLensTexture(anisotropy, true);
  const taillightSmokeTex = createTaillightLensTexture(anisotropy, false);

  const seatTex = createSeatFabricTexture(anisotropy, false);
  const seatMat = new THREE.MeshStandardMaterial({ map: seatTex, roughness: 0.88, metalness: 0.0 });

  const headrestTex = createSeatFabricTexture(anisotropy, true);
  const headrestMat = new THREE.MeshStandardMaterial({ map: headrestTex, roughness: 0.88, metalness: 0.0 });

  const rearShelfTex = createRearShelfTexture(anisotropy);
  const rearShelfMat = new THREE.MeshStandardMaterial({ map: rearShelfTex, roughness: 0.82, metalness: 0.08 });

  const clusterTex = createDashboardClusterTexture(anisotropy);
  const clusterMat = new THREE.MeshStandardMaterial({
    map: clusterTex,
    emissive: 0xffffff,
    emissiveMap: clusterTex,
    emissiveIntensity: 0.6,
    roughness: 0.32,
  });

  const stickerTex = createWindshieldStickerTexture(anisotropy);
  const stickerMat = new THREE.MeshBasicMaterial({
    map: stickerTex,
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  const addPanel = (
    parent: THREE.Object3D,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    mat: THREE.Material,
    castShadow = true,
    radius = 0.012,
    bevel = 0.006
  ) => {
    const mesh = new THREE.Mesh(createRoundedPanelGeo(w, h, d, radius, bevel), mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };

  // =========================================================================
  // 1. UNDERBODY CHASSIS, FLOOR PAN & SCULPTED WHEEL WELL ARCHES
  // =========================================================================
  addPanel(bodyTiltGroup, 1.50, 0.06, 3.84, 0, 0.245, 0.0, darkTrimMat, true, 0.04, 0.01);
  addPanel(bodyTiltGroup, 1.42, 0.016, 2.06, 0, 0.285, 0.05, brownMatFloorMat, false, 0.02, 0.004);
  addPanel(bodyTiltGroup, 0.24, 0.13, 1.92, 0, 0.345, 0.08, darkTrimMat, true, 0.03, 0.01);

  for (const side of [1, -1]) {
    const sillGeo = new THREE.CylinderGeometry(0.064, 0.064, 2.02, 12);
    sillGeo.rotateX(Math.PI / 2);
    const sill = new THREE.Mesh(sillGeo, bodyPaintMat);
    sill.position.set(side * 0.76, 0.29, -0.02);
    sill.castShadow = true;
    bodyTiltGroup.add(sill);
  }

  const wheelArchPositions: [number, number][] = [
    [0.68, 1.34],
    [-0.68, 1.34],
    [0.68, -1.32],
    [-0.68, -1.32],
  ];
  const archFlareGeo = new THREE.TorusGeometry(0.376, 0.022, 10, 24, Math.PI);
  archFlareGeo.rotateY(Math.PI / 2);

  const archLinerMat = darkTrimMat.clone();
  archLinerMat.side = THREE.DoubleSide;
  for (const [wx, wz] of wheelArchPositions) {
    const archGeo = new THREE.CylinderGeometry(0.37, 0.37, 0.28, 20, 1, true, 0, Math.PI);
    archGeo.rotateZ(Math.PI / 2);
    const arch = new THREE.Mesh(archGeo, archLinerMat);
    arch.position.set(wx, 0.31, wz);
    bodyTiltGroup.add(arch);

    const sideSign = Math.sign(wx);
    const flare = new THREE.Mesh(archFlareGeo, bodyPaintMat);
    flare.position.set(sideSign * 0.805, 0.31, wz);
    flare.castShadow = true;
    bodyTiltGroup.add(flare);
  }

  // =========================================================================
  // 2. CONTINUOUS MONOCOQUE FRONT FENDERS, LOFTED HOOD & CURVED FASCIA
  // =========================================================================
  const fenderShape = new THREE.Shape();
  fenderShape.moveTo(0.82, 0.27);
  fenderShape.lineTo(0.95, 0.27);
  fenderShape.absarc(1.34, 0.31, 0.375, Math.PI, 0, true);
  fenderShape.lineTo(2.07, 0.32);
  fenderShape.quadraticCurveTo(2.11, 0.54, 2.09, 0.675);
  fenderShape.lineTo(1.92, 0.715);
  fenderShape.lineTo(0.82, 0.892);
  fenderShape.closePath();

  const fenderGeo = new THREE.ExtrudeGeometry(fenderShape, {
    depth: 0.11,
    bevelEnabled: true,
    bevelThickness: 0.020,
    bevelSize: 0.016,
    bevelSegments: 4,
    curveSegments: 18,
  });
  fenderGeo.rotateY(-Math.PI / 2);

  const leftFender = new THREE.Mesh(fenderGeo, bodyPaintMat);
  leftFender.position.set(0.80, 0, 0);
  leftFender.castShadow = true;
  leftFender.receiveShadow = true;
  bodyTiltGroup.add(leftFender);

  const rightFender = new THREE.Mesh(fenderGeo, bodyPaintMat);
  rightFender.position.set(-0.69, 0, 0);
  rightFender.castShadow = true;
  rightRearShadows(rightFender);
  bodyTiltGroup.add(rightFender);

  function rightRearShadows(m: THREE.Mesh) {
    m.castShadow = true;
    m.receiveShadow = true;
  }

  addPanel(bodyTiltGroup, 0.018, 0.028, 0.048, 0.816, 0.61, 0.96, amberMarkerMat, false, 0.008, 0.004);
  addPanel(bodyTiltGroup, 0.018, 0.028, 0.048, -0.816, 0.61, 0.96, amberMarkerMat, false, 0.008, 0.004);

  // Continuous Curved Lofted Hood + Nose Waterfall
  const hoodRows: THREE.Vector3[][] = [];
  const hoodZSteps = 12;
  const hoodXSteps = 16;
  for (let r = 0; r <= hoodZSteps; r++) {
    const t = r / hoodZSteps;
    const z = THREE.MathUtils.lerp(0.83, 2.105, t);
    const baseY =
      t < 0.84
        ? THREE.MathUtils.lerp(0.895, 0.718, t / 0.84)
        : THREE.MathUtils.lerp(0.718, 0.672, (t - 0.84) / 0.16);
    const widthAtZ = THREE.MathUtils.lerp(1.44, 1.38, t);
    const row: THREE.Vector3[] = [];
    for (let c = 0; c <= hoodXSteps; c++) {
      const u = (c / hoodXSteps) * 2 - 1;
      const x = u * (widthAtZ / 2);
      const bow = Math.cos(u * Math.PI * 0.5) * 0.022;
      const crown = Math.cos(u * Math.PI * 0.5) * 0.024 * (1 - t * 0.25);
      const rib = Math.exp(-Math.pow((Math.abs(u) - 0.56) / 0.10, 2)) * 0.008;
      row.push(new THREE.Vector3(x, baseY + crown + rib, z + bow * (t > 0.7 ? (t - 0.7) * 1.1 : 0)));
    }
    hoodRows.push(row);
  }
  const hoodMesh = new THREE.Mesh(createLoftedSurface(hoodRows), bodyPaintMat);
  hoodMesh.castShadow = true;
  hoodMesh.receiveShadow = true;
  bodyTiltGroup.add(hoodMesh);

  // Curved Lofted Front Fascia Mask & Grille Recess
  const fasciaRows: THREE.Vector3[][] = [];
  for (let r = 0; r <= 4; r++) {
    const ty = r / 4;
    const y = THREE.MathUtils.lerp(0.678, 0.505, ty);
    const row: THREE.Vector3[] = [];
    for (let c = 0; c <= 12; c++) {
      const u = (c / 12) * 2 - 1;
      const x = u * 0.74;
      const bow = Math.cos(u * Math.PI * 0.5) * 0.032;
      row.push(new THREE.Vector3(x, y, 2.045 + bow - ty * 0.015));
    }
    fasciaRows.push(row);
  }
  const fasciaMesh = new THREE.Mesh(createLoftedSurface(fasciaRows), darkTrimMat);
  bodyTiltGroup.add(fasciaMesh);

  // Windshield cowl vent + authentic 3-slat Pininfarina Peugeot 405 grille
  addPanel(bodyTiltGroup, 1.42, 0.036, 0.14, 0, 0.89, 0.84, darkTrimMat, false, 0.015, 0.006);
  for (const gy of [0.656, 0.624, 0.592]) {
    const slatCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.36, gy, 2.075),
      new THREE.Vector3(0, gy, 2.104),
      new THREE.Vector3(0.36, gy, 2.075),
    ]);
    const slat = new THREE.Mesh(new THREE.TubeGeometry(slatCurve, 16, 0.0085, 8, false), bodyPaintMat);
    slat.castShadow = !isSoftwareGl;
    bodyTiltGroup.add(slat);
  }
  addPanel(bodyTiltGroup, 0.135, 0.12, 0.04, 0, 0.624, 2.092, darkTrimMat, false, 0.018, 0.006);
  const frontBadge = new THREE.Mesh(new THREE.PlaneGeometry(0.095, 0.095), badgeMat);
  frontBadge.position.set(0, 0.624, 2.116);
  bodyTiltGroup.add(frontBadge);

  // Recessed Contoured Halogen Headlights + Wrap-around Corner Blinkers
  const headlightMatOff = new THREE.MeshPhysicalMaterial({
    map: headlightTex,
    color: 0xd4dde5,
    emissive: 0xffe4b5,
    emissiveIntensity: 0.08,
    roughness: 0.14,
    metalness: 0.2,
    clearcoat: 0.65,
    envMapIntensity: 0.65,
  });
  const headlightMatOn = new THREE.MeshPhysicalMaterial({
    map: headlightTex,
    color: 0xffffff,
    emissive: 0xfff0cc,
    emissiveIntensity: 2.3,
    roughness: 0.08,
    metalness: 0.2,
    clearcoat: 0.7,
  });
  const cornerLampMat = new THREE.MeshPhysicalMaterial({
    color: 0xe2e8ee,
    emissive: 0xff9f28,
    emissiveIntensity: 0.16,
    roughness: 0.16,
    metalness: 0.16,
    clearcoat: 0.65,
    envMapIntensity: 0.6,
  });

  const headlightGlowMeshes: THREE.Mesh[] = [];
  const headlightSpots: THREE.SpotLight[] = [];
  const headlightLensGeo = createRoundedPanelGeo(0.305, 0.115, 0.028, 0.018, 0.008);

  for (const side of [1, -1]) {
    addPanel(bodyTiltGroup, 0.335, 0.132, 0.036, side * 0.535, 0.615, 2.065, darkTrimMat, false, 0.018, 0.006);
    const lens = new THREE.Mesh(headlightLensGeo, headlightMatOff);
    lens.position.set(side * 0.535, 0.615, 2.082);
    lens.rotation.y = side * -0.06; // Gently follows curved front nose
    bodyTiltGroup.add(lens);
    headlightGlowMeshes.push(lens);

    const cornerGeo = new THREE.CylinderGeometry(0.056, 0.056, 0.114, 14, 1, false, 0, Math.PI * 0.65);
    const corner = new THREE.Mesh(cornerGeo, cornerLampMat);
    corner.position.set(side * 0.715, 0.615, 2.038);
    corner.rotation.y = side === 1 ? -0.18 : Math.PI + 0.18;
    bodyTiltGroup.add(corner);
  }

  // Authentic Peugeot 405 GLX Front Bumper: matte dark lower valance, ribbed black rub strip & fine chrome trim
  const frontBumper = createRoundedBumperMesh(1.56, 0.30, 0.19, 0.14, 0.11, bumperMat);
  frontBumper.position.set(0, 0.29, 2.16);
  frontBumper.rotation.y = Math.PI;
  bodyTiltGroup.add(frontBumper);

  const frontRubStrip = createRoundedBumperMesh(1.57, 0.29, 0.024, 0.14, 0.03, rubStripMat);
  frontRubStrip.position.set(0, 0.455, 2.166);
  frontRubStrip.rotation.y = Math.PI;
  frontRubStrip.castShadow = false;
  bodyTiltGroup.add(frontRubStrip);

  const frontChromeAccent = createRoundedBumperMesh(1.575, 0.28, 0.01, 0.14, 0.026, chromeMat);
  frontChromeAccent.position.set(0, 0.494, 2.166);
  frontChromeAccent.rotation.y = Math.PI;
  frontChromeAccent.castShadow = false;
  bodyTiltGroup.add(frontChromeAccent);

  const frontPlate = new THREE.Mesh(createRoundedPanelGeo(0.52, 0.115, 0.016, 0.008, 0.003), plateMat);
  frontPlate.position.set(0, 0.39, 2.185);
  bodyTiltGroup.add(frontPlate);

  // =========================================================================
  // 3. CURVED REAR FENDERS, LOFTED TRUNK, RIBBED TAILLIGHTS & REAR BUMPER
  // =========================================================================
  const rearFenderShape = new THREE.Shape();
  rearFenderShape.moveTo(-2.12, 0.35);
  rearFenderShape.lineTo(-1.69, 0.31);
  rearFenderShape.absarc(-1.32, 0.31, 0.375, Math.PI, 0, true);
  rearFenderShape.lineTo(-0.98, 0.27);
  rearFenderShape.lineTo(-0.98, 0.892);
  rearFenderShape.lineTo(-1.30, 0.915);
  rearFenderShape.quadraticCurveTo(-1.85, 0.89, -2.10, 0.855);
  rearFenderShape.closePath();

  const rearFenderGeo = new THREE.ExtrudeGeometry(rearFenderShape, {
    depth: 0.11,
    bevelEnabled: true,
    bevelThickness: 0.020,
    bevelSize: 0.016,
    bevelSegments: 4,
    curveSegments: 18,
  });
  rearFenderGeo.rotateY(-Math.PI / 2);

  const leftRearFender = new THREE.Mesh(rearFenderGeo, bodyPaintMat);
  leftRearFender.position.set(0.80, 0, 0);
  rightRearShadows(leftRearFender);
  bodyTiltGroup.add(leftRearFender);

  const rightRearFender = new THREE.Mesh(rearFenderGeo, bodyPaintMat);
  rightRearFender.position.set(-0.69, 0, 0);
  rightRearShadows(rightRearFender);
  bodyTiltGroup.add(rightRearFender);

  // Continuous Lofted Trunk Deck + Curved Rear Valence Waterfall
  const trunkRows: THREE.Vector3[][] = [];
  for (let r = 0; r <= 8; r++) {
    const t = r / 8;
    const z = t <= 0.65
      ? THREE.MathUtils.lerp(-1.32, -2.10, t / 0.65)
      : THREE.MathUtils.lerp(-2.10, -2.115, (t - 0.65) / 0.35);
    const baseY = t <= 0.65
      ? THREE.MathUtils.lerp(0.915, 0.855, t / 0.65)
      : THREE.MathUtils.lerp(0.855, 0.52, (t - 0.65) / 0.35);
    const row: THREE.Vector3[] = [];
    for (let c = 0; c <= 12; c++) {
      const u = (c / 12) * 2 - 1;
      const crown = Math.cos(u * Math.PI * 0.5) * 0.022 * (1 - Math.max(0, t - 0.65));
      const rearBow = Math.cos(u * Math.PI * 0.5) * 0.025 * Math.max(0, (t - 0.45) / 0.55);
      row.push(new THREE.Vector3(u * 0.70, baseY + crown, z - rearBow));
    }
    trunkRows.push(row);
  }
  const trunkMesh = new THREE.Mesh(createLoftedSurface(trunkRows, true), bodyPaintMat);
  rightRearShadows(trunkMesh);
  bodyTiltGroup.add(trunkMesh);

  // Classic Peugeot 405 ribbed black rear trunk garnish bridge between taillights + chrome trunk lock
  addPanel(bodyTiltGroup, 0.77, 0.155, 0.026, 0, 0.625, -2.132, rubStripMat, false, 0.01, 0.004);
  addPanel(bodyTiltGroup, 0.75, 0.012, 0.028, 0, 0.635, -2.134, darkTrimMat, false, 0.004, 0.002);
  addPanel(bodyTiltGroup, 0.055, 0.032, 0.02, 0, 0.565, -2.144, chromeMat, false, 0.01, 0.004);

  const tailRedOffMat = new THREE.MeshPhysicalMaterial({
    map: taillightRedTex,
    emissive: 0x4a0505,
    emissiveIntensity: 0.25,
    roughness: 0.16,
    metalness: 0.18,
    clearcoat: 0.9,
  });
  const tailRedBrakeMat = new THREE.MeshPhysicalMaterial({
    map: taillightRedTex,
    emissive: 0xff2222,
    emissiveIntensity: 2.1,
    roughness: 0.12,
    clearcoat: 1.0,
  });
  const tailSmokeOffMat = new THREE.MeshPhysicalMaterial({
    map: taillightSmokeTex,
    emissive: 0x000000,
    roughness: 0.20,
    metalness: 0.22,
    clearcoat: 0.85,
  });
  const tailReverseOnMat = new THREE.MeshPhysicalMaterial({
    map: taillightSmokeTex,
    emissive: 0xffffff,
    emissiveIntensity: 1.5,
    roughness: 0.14,
  });

  const taillightGlowMeshes: THREE.Mesh[] = [];
  const reverseGlowMeshes: THREE.Mesh[] = [];
  const redTailGeo = createRoundedPanelGeo(0.41, 0.090, 0.044, 0.014, 0.006);
  const smokeTailGeo = createRoundedPanelGeo(0.41, 0.080, 0.044, 0.014, 0.006);

  for (const side of [1, -1]) {
    const redUpper = new THREE.Mesh(redTailGeo, tailRedOffMat);
    redUpper.position.set(side * 0.59, 0.665, -2.132);
    redUpper.rotation.y = side * 0.05;
    bodyTiltGroup.add(redUpper);
    taillightGlowMeshes.push(redUpper);

    const smokeLower = new THREE.Mesh(smokeTailGeo, tailSmokeOffMat);
    smokeLower.position.set(side * 0.59, 0.578, -2.132);
    smokeLower.rotation.y = side * 0.05;
    bodyTiltGroup.add(smokeLower);
    reverseGlowMeshes.push(smokeLower);
  }

  const rearBumper = createRoundedBumperMesh(1.56, 0.30, 0.20, 0.14, 0.11, bumperMat);
  rearBumper.position.set(0, 0.29, -2.18);
  bodyTiltGroup.add(rearBumper);

  const rearChrome = createRoundedBumperMesh(1.58, 0.28, 0.014, 0.14, 0.028, chromeMat);
  rearChrome.position.set(0, 0.502, -2.185);
  rearChrome.castShadow = false;
  bodyTiltGroup.add(rearChrome);

  const rearPlate = new THREE.Mesh(createRoundedPanelGeo(0.52, 0.115, 0.016, 0.008, 0.003), plateMat);
  rearPlate.position.set(0, 0.405, -2.205);
  rearPlate.rotation.y = Math.PI;
  bodyTiltGroup.add(rearPlate);

  const exhaustGeo = new THREE.CylinderGeometry(0.028, 0.028, 0.24, 14);
  exhaustGeo.rotateX(Math.PI / 2);
  const exhaust = new THREE.Mesh(exhaustGeo, chromeMat);
  exhaust.position.set(0.46, 0.24, -2.16);
  bodyTiltGroup.add(exhaust);

  // =========================================================================
  // 4. ARCHED ROOF CROWN, SCULPTED PILLARS, CURVED GLASS & ANTENNA
  // =========================================================================
  const roofRows: THREE.Vector3[][] = [];
  for (let r = 0; r <= 8; r++) {
    const t = r / 8;
    const z = THREE.MathUtils.lerp(0.37, -1.03, t);
    const zArch = Math.sin(t * Math.PI) * 0.018;
    const row: THREE.Vector3[] = [];
    for (let c = 0; c <= 14; c++) {
      const u = (c / 14) * 2 - 1;
      const x = u * 0.645;
      const xArch = Math.cos(u * Math.PI * 0.5) * 0.034;
      row.push(new THREE.Vector3(x, 1.395 + xArch + zArch, z));
    }
    roofRows.push(row);
  }
  const roofMesh = new THREE.Mesh(createLoftedSurface(roofRows, true), bodyPaintMat);
  rightRearShadows(roofMesh);
  bodyTiltGroup.add(roofMesh);

  addPanel(bodyTiltGroup, 1.22, 0.018, 1.26, 0, 1.384, -0.32, headlinerMat, false, 0.03, 0.005);

  const antennaBase = new THREE.Mesh(createRoundedPanelGeo(0.03, 0.024, 0.044, 0.008, 0.004), darkTrimMat);
  antennaBase.position.set(0, 1.435, 0.28);
  bodyTiltGroup.add(antennaBase);
  const antennaRod = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.006, 0.42, 8), darkTrimMat);
  antennaRod.position.set(0, 1.545, 0.11);
  antennaRod.rotation.x = -1.02;
  bodyTiltGroup.add(antennaRod);

  const cPillarShape = new THREE.Shape();
  cPillarShape.moveTo(-1.36, 0.0);
  cPillarShape.lineTo(-0.96, 0.0);
  cPillarShape.lineTo(-0.76, 0.53);
  cPillarShape.lineTo(-1.02, 0.53);
  cPillarShape.closePath();
  const cPillarGeo = new THREE.ExtrudeGeometry(cPillarShape, {
    depth: 0.044,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.008,
    bevelSegments: 3,
  });
  cPillarGeo.rotateY(-Math.PI / 2);
  cPillarGeo.translate(0.022, 0, 0);

  for (const side of [1, -1]) {
    const greenhouseSide = new THREE.Group();
    greenhouseSide.position.set(side * 0.775, 0.88, 0);
    greenhouseSide.rotation.z = side * 0.245;
    bodyTiltGroup.add(greenhouseSide);

    // Sculpted Tube A-pillar & curved roof rail
    const aCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * -0.015, 0.01, 0.84),
      new THREE.Vector3(side * -0.015, 0.27, 0.60),
      new THREE.Vector3(side * -0.015, 0.53, 0.36),
      new THREE.Vector3(side * -0.015, 0.53, -1.02),
    ]);
    const railTube = new THREE.Mesh(new THREE.TubeGeometry(aCurve, 18, 0.026, 8, false), bodyPaintMat);
    railTube.castShadow = true;
    greenhouseSide.add(railTube);

    addPanel(greenhouseSide, 0.040, 0.52, 0.095, side * -0.015, 0.265, -0.14, darkTrimMat, true, 0.012, 0.006);

    const cPillarMesh = new THREE.Mesh(cPillarGeo, bodyPaintMat);
    cPillarMesh.position.set(side * -0.015, 0, 0);
    cPillarMesh.castShadow = true;
    greenhouseSide.add(cPillarMesh);

    const qGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.44), glassMat);
    qGlass.position.set(side * -0.015, 0.25, -0.84);
    qGlass.rotation.y = Math.PI / 2;
    qGlass.renderOrder = 5;
    greenhouseSide.add(qGlass);
  }

  // Bowed Curved Windshield & Rear Window
  const wsRows: THREE.Vector3[][] = [];
  for (let r = 0; r <= 6; r++) {
    const t = r / 6;
    const z = THREE.MathUtils.lerp(0.84, 0.36, t);
    const y = THREE.MathUtils.lerp(0.90, 1.40, t);
    const w = THREE.MathUtils.lerp(1.40, 1.24, t);
    const row: THREE.Vector3[] = [];
    for (let c = 0; c <= 12; c++) {
      const u = (c / 12) * 2 - 1;
      const bow = Math.cos(u * Math.PI * 0.5) * 0.028 * Math.sin(t * Math.PI * 0.8 + 0.2);
      row.push(new THREE.Vector3(u * (w / 2), y + bow * 0.4, z + bow));
    }
    wsRows.push(row);
  }
  const windshield = new THREE.Mesh(createLoftedSurface(wsRows, true), glassMat);
  windshield.renderOrder = 5;
  bodyTiltGroup.add(windshield);

  const sticker = new THREE.Mesh(new THREE.PlaneGeometry(0.085, 0.065), stickerMat);
  sticker.position.set(-0.46, 1.29, 0.45);
  sticker.rotation.x = -Math.PI / 2 + 0.77;
  sticker.renderOrder = 6;
  bodyTiltGroup.add(sticker);

  for (const wx of [0.24, -0.28]) {
    const armCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(wx - 0.24, 0.915, 0.855),
      new THREE.Vector3(wx, 0.922, 0.865),
      new THREE.Vector3(wx + 0.24, 0.912, 0.855),
    ]);
    const arm = new THREE.Mesh(new THREE.TubeGeometry(armCurve, 8, 0.008, 6, false), darkTrimMat);
    arm.rotation.y = 0.14;
    bodyTiltGroup.add(arm);
  }

  const rwRows: THREE.Vector3[][] = [];
  for (let r = 0; r <= 6; r++) {
    const t = r / 6;
    const z = THREE.MathUtils.lerp(-1.02, -1.42, t);
    const y = THREE.MathUtils.lerp(1.40, 0.92, t);
    const w = THREE.MathUtils.lerp(1.24, 1.38, t);
    const row: THREE.Vector3[] = [];
    for (let c = 0; c <= 12; c++) {
      const u = (c / 12) * 2 - 1;
      const bow = Math.cos(u * Math.PI * 0.5) * 0.024;
      row.push(new THREE.Vector3(u * (w / 2), y + bow * 0.3, z - bow));
    }
    rwRows.push(row);
  }
  const rearWindow = new THREE.Mesh(createLoftedSurface(rwRows, true), rearGlassMat);
  rearWindow.renderOrder = 5;
  bodyTiltGroup.add(rearWindow);

  // =========================================================================
  // 5. SCULPTED CONVEX DOORS & AERODYNAMIC TEARDROP MIRRORS
  // =========================================================================
  const doorSkinShape = new THREE.Shape();
  doorSkinShape.moveTo(0, 0);
  doorSkinShape.quadraticCurveTo(-0.042, 0.24, -0.012, 0.57);
  doorSkinShape.lineTo(0.055, 0.57);
  doorSkinShape.lineTo(0.055, 0);
  doorSkinShape.closePath();

  const createCurvedDoorPanel = (length: number) => {
    const g = new THREE.ExtrudeGeometry(doorSkinShape, {
      depth: length,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.010,
      bevelSegments: 3,
      curveSegments: 10,
    });
    g.translate(0, 0, -length / 2);
    return g;
  };

  const frontDoorSkinGeo = createCurvedDoorPanel(0.95);
  const rearDoorSkinGeo = createCurvedDoorPanel(0.85);

  // Aerodynamic rounded mirror shell via ExtrudeGeometry
  const mirrorShape = new THREE.Shape();
  mirrorShape.moveTo(-0.06, -0.04);
  mirrorShape.quadraticCurveTo(0.06, -0.045, 0.065, 0);
  mirrorShape.quadraticCurveTo(0.06, 0.045, -0.06, 0.04);
  mirrorShape.quadraticCurveTo(-0.075, 0, -0.06, -0.04);
  const mirrorHousingGeo = new THREE.ExtrudeGeometry(mirrorShape, {
    depth: 0.055,
    bevelEnabled: true,
    bevelThickness: 0.014,
    bevelSize: 0.012,
    bevelSegments: 3,
  });
  mirrorHousingGeo.translate(0, 0, -0.025);

  const buildMirrorGroup = (side: number) => {
    const m = new THREE.Group();
    const housing = new THREE.Mesh(mirrorHousingGeo, darkTrimMat);
    housing.castShadow = true;
    m.add(housing);
    addPanel(m, 0.055, 0.036, 0.048, side * -0.065, -0.018, 0, darkTrimMat, false, 0.01, 0.005);
    addPanel(m, 0.105, 0.068, 0.008, 0, 0, -0.036, chromeMat, false, 0.012, 0.002);
    return m;
  };

  const buildClosedDoor = (side: number, zCenter: number, length: number, isFront: boolean) => {
    const panel = new THREE.Mesh(isFront ? frontDoorSkinGeo : rearDoorSkinGeo, bodyPaintMat);
    panel.position.set(side * 0.768, 0.315, zCenter);
    if (side === -1) panel.rotation.y = Math.PI;
    rightRearShadows(panel);
    bodyTiltGroup.add(panel);

    addPanel(bodyTiltGroup, 0.028, 0.058, length - 0.02, side * 0.818, 0.44, zCenter, bumperMat, false, 0.008, 0.005);
    addPanel(bodyTiltGroup, 0.030, 0.012, length - 0.02, side * 0.820, 0.470, zCenter, chromeMat, false, 0.004, 0.002);
    addPanel(
      bodyTiltGroup,
      0.024,
      0.036,
      0.125,
      side * 0.818,
      0.77,
      zCenter - (isFront ? 0.31 : 0.25),
      darkTrimMat,
      false,
      0.01,
      0.004
    );
    addPanel(bodyTiltGroup, 0.028, 0.022, length - 0.02, side * 0.765, 0.88, zCenter, darkTrimMat, false, 0.008, 0.004);

    if (isFront) {
      const mirror = buildMirrorGroup(side);
      mirror.position.set(side * 0.88, 0.93, 0.66);
      bodyTiltGroup.add(mirror);

      const fGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.76, 0.48), glassMat);
      fGlass.position.set(side * 0.71, 1.12, 0.26);
      fGlass.rotation.y = Math.PI / 2;
      fGlass.rotation.x = side * 0.245;
      fGlass.renderOrder = 5;
      bodyTiltGroup.add(fGlass);
    } else {
      const rGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.68, 0.48), glassMat);
      rGlass.position.set(side * 0.71, 1.12, -0.56);
      rGlass.rotation.y = Math.PI / 2;
      rGlass.rotation.x = side * 0.245;
      rGlass.renderOrder = 5;
      bodyTiltGroup.add(rGlass);

      addPanel(bodyTiltGroup, 0.028, 0.44, length - 0.06, side * 0.74, 0.62, zCenter, darkTrimMat, false, 0.01, 0.005);
      addPanel(bodyTiltGroup, 0.048, 0.052, 0.36, side * 0.71, 0.64, zCenter, darkTrimMat, false, 0.014, 0.006);
      addPanel(bodyTiltGroup, 0.032, 0.02, 0.08, side * 0.71, 0.72, zCenter + 0.15, bumperMat, false, 0.006, 0.003);
    }
  };

  buildClosedDoor(-1, 0.34, 0.96, true);
  buildClosedDoor(-1, -0.58, 0.86, false);
  buildClosedDoor(1, -0.58, 0.86, false);

  // HINGED FRONT LEFT (DRIVER) DOOR
  const driverDoorPivot = new THREE.Group();
  driverDoorPivot.position.set(0.805, 0.24, 0.82);
  bodyTiltGroup.add(driverDoorPivot);

  const driverSkin = new THREE.Mesh(frontDoorSkinGeo, bodyPaintMat);
  driverSkin.position.set(-0.037, 0.075, -0.48);
  rightRearShadows(driverSkin);
  driverDoorPivot.add(driverSkin);

  addPanel(driverDoorPivot, 0.028, 0.058, 0.94, 0.014, 0.20, -0.48, bumperMat, false, 0.008, 0.005);
  addPanel(driverDoorPivot, 0.030, 0.012, 0.94, 0.016, 0.23, -0.48, chromeMat, false, 0.004, 0.002);
  addPanel(driverDoorPivot, 0.024, 0.036, 0.125, 0.014, 0.53, -0.80, darkTrimMat, false, 0.01, 0.004);

  const doorUpperFrame = new THREE.Group();
  doorUpperFrame.position.set(-0.035, 0.64, 0);
  doorUpperFrame.rotation.z = 0.245;
  driverDoorPivot.add(doorUpperFrame);
  const doorFrameCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, -0.02),
    new THREE.Vector3(0, 0.53, -0.46),
    new THREE.Vector3(0, 0.53, -0.94),
    new THREE.Vector3(0, 0, -0.94),
  ]);
  doorUpperFrame.add(new THREE.Mesh(new THREE.TubeGeometry(doorFrameCurve, 16, 0.016, 6, false), darkTrimMat));

  const driverMirror = buildMirrorGroup(1);
  driverMirror.position.set(0.08, 0.69, -0.16);
  driverDoorPivot.add(driverMirror);

  addPanel(driverDoorPivot, 0.028, 0.44, 0.88, -0.06, 0.38, -0.48, darkTrimMat, false, 0.01, 0.005);
  addPanel(driverDoorPivot, 0.052, 0.056, 0.40, -0.085, 0.40, -0.52, bumperMat, false, 0.014, 0.006);
  addPanel(driverDoorPivot, 0.02, 0.11, 0.13, -0.075, 0.22, -0.20, bumperMat, false, 0.01, 0.004);

  // =========================================================================
  // 6. SCULPTED CABIN INTERIOR (DASH, CLUSTER, SEATS, REAR PARCEL SHELF)
  // =========================================================================
  addPanel(bodyTiltGroup, 1.40, 0.54, 0.08, 0, 0.56, 0.92, darkTrimMat, true, 0.03, 0.01);

  // Low-Profile Curved Dashboard & Sleek Gauge Binnacle
  addPanel(bodyTiltGroup, 1.38, 0.16, 0.36, 0, 0.71, 0.72, darkTrimMat, true, 0.03, 0.015);
  const binnacleGeo = new THREE.CylinderGeometry(0.085, 0.095, 0.38, 16, 1, false, 0, Math.PI);
  binnacleGeo.rotateZ(Math.PI / 2);
  binnacleGeo.rotateX(-Math.PI / 2);
  const binnacle = new THREE.Mesh(binnacleGeo, darkTrimMat);
  binnacle.position.set(0.36, 0.80, 0.65);
  bodyTiltGroup.add(binnacle);

  const clusterPlane = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.095), clusterMat);
  clusterPlane.position.set(0.36, 0.825, 0.565);
  clusterPlane.rotation.y = Math.PI;
  bodyTiltGroup.add(clusterPlane);

  addPanel(bodyTiltGroup, 1.32, 0.014, 0.28, 0, 0.795, 0.73, dashMatFabricMat, false, 0.015, 0.003);
  const matHood = new THREE.Mesh(binnacleGeo, dashMatFabricMat);
  matHood.scale.set(1.03, 1.04, 1.03);
  matHood.position.set(0.36, 0.804, 0.652);
  bodyTiltGroup.add(matHood);

  addPanel(bodyTiltGroup, 0.26, 0.36, 0.24, 0, 0.58, 0.65, darkTrimMat, true, 0.025, 0.012);
  addPanel(bodyTiltGroup, 0.18, 0.055, 0.02, 0, 0.69, 0.525, bumperMat, false, 0.008, 0.004);
  for (const kx of [-0.05, 0, 0.05]) {
    const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.025, 12), chromeMat);
    knob.rotation.x = Math.PI / 2;
    knob.position.set(kx, 0.61, 0.525);
    bodyTiltGroup.add(knob);
  }

  // Steering Column + Animated 4-Spoke Peugeot Steering Wheel
  const steeringCol = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 0.28, 12), darkTrimMat);
  steeringCol.position.set(0.36, 0.74, 0.56);
  steeringCol.rotation.x = Math.PI / 2 - 0.32;
  bodyTiltGroup.add(steeringCol);

  const steeringWheelTilt = new THREE.Group();
  steeringWheelTilt.position.set(0.36, 0.785, 0.435);
  steeringWheelTilt.rotation.x = -0.32;
  bodyTiltGroup.add(steeringWheelTilt);

  const steeringWheel = new THREE.Group();
  steeringWheelTilt.add(steeringWheel);

  steeringWheel.add(new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.019, 12, 32), darkTrimMat));
  const topStripe = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.04, 0.042), chromeMat);
  topStripe.position.set(0, 0.17, 0);
  steeringWheel.add(topStripe);

  const hornPad = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.072, 0.036, 16), darkTrimMat);
  hornPad.rotation.x = Math.PI / 2;
  steeringWheel.add(hornPad);
  addPanel(steeringWheel, 0.31, 0.026, 0.02, 0, -0.015, 0.0, darkTrimMat, false, 0.006, 0.003);
  addPanel(steeringWheel, 0.028, 0.14, 0.02, -0.04, -0.08, 0.0, darkTrimMat, false, 0.006, 0.003);
  addPanel(steeringWheel, 0.028, 0.14, 0.02, 0.04, -0.08, 0.0, darkTrimMat, false, 0.006, 0.003);
  const wheelLion = new THREE.Mesh(new THREE.PlaneGeometry(0.048, 0.048), badgeMat);
  wheelLion.position.set(0, 0.0, -0.02);
  wheelLion.rotation.y = Math.PI;
  steeringWheel.add(wheelLion);

  const shiftBoot = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.06, 0.13, 12), darkTrimMat);
  shiftBoot.position.set(0, 0.46, 0.34);
  shiftBoot.rotation.x = 0.08;
  bodyTiltGroup.add(shiftBoot);
  const shiftKnob = new THREE.Mesh(new THREE.SphereGeometry(0.028, 14, 14), chromeMat);
  shiftKnob.position.set(0, 0.54, 0.35);
  bodyTiltGroup.add(shiftKnob);

  const handbrake = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.02, 0.22, 10), darkTrimMat);
  handbrake.position.set(0.02, 0.44, 0.08);
  handbrake.rotation.x = Math.PI / 2 - 0.25;
  bodyTiltGroup.add(handbrake);
  addPanel(bodyTiltGroup, 0.02, 0.02, 0.02, 0.02, 0.468, 0.18, new THREE.MeshStandardMaterial({ color: 0xcc2222 }), false, 0.005, 0.002);

  addPanel(bodyTiltGroup, 0.18, 0.16, 0.22, 0, 0.38, -0.22, darkTrimMat, true, 0.02, 0.008);
  addPanel(bodyTiltGroup, 0.18, 0.045, 0.025, 0, 1.30, 0.43, darkTrimMat, false, 0.01, 0.004);
  addPanel(bodyTiltGroup, 0.36, 0.018, 0.12, 0.34, 1.35, 0.36, headlinerMat, false, 0.01, 0.004);
  addPanel(bodyTiltGroup, 0.36, 0.018, 0.12, -0.34, 1.35, 0.36, headlinerMat, false, 0.01, 0.004);

  // Contoured Front Bucket Seats + Headrests
  const cushionProfile = new THREE.Shape();
  cushionProfile.moveTo(-0.22, 0);
  cushionProfile.lineTo(0.24, 0);
  cushionProfile.quadraticCurveTo(0.27, 0.06, 0.23, 0.11);
  cushionProfile.lineTo(-0.20, 0.10);
  cushionProfile.quadraticCurveTo(-0.24, 0.05, -0.22, 0);
  const cushionGeo = new THREE.ExtrudeGeometry(cushionProfile, {
    depth: 0.46,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.015,
    bevelSegments: 3,
  });
  cushionGeo.rotateY(Math.PI / 2);
  cushionGeo.translate(-0.23, 0, 0);

  const backrestProfile = new THREE.Shape();
  backrestProfile.moveTo(-0.05, 0);
  backrestProfile.lineTo(0.05, 0);
  backrestProfile.quadraticCurveTo(0.065, 0.28, 0.045, 0.56);
  backrestProfile.lineTo(-0.045, 0.56);
  backrestProfile.quadraticCurveTo(-0.06, 0.28, -0.05, 0);
  const backrestGeo = new THREE.ExtrudeGeometry(backrestProfile, {
    depth: 0.44,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.016,
    bevelSegments: 3,
  });
  backrestGeo.rotateY(Math.PI / 2);
  backrestGeo.translate(-0.22, 0, 0);

  const bolsterGeo = new THREE.CapsuleGeometry(0.042, 0.38, 6, 10);

  for (const sx of [0.36, -0.36]) {
    const seatGroup = new THREE.Group();
    seatGroup.position.set(sx, 0.31, 0.02);
    bodyTiltGroup.add(seatGroup);

    const cushion = new THREE.Mesh(cushionGeo, seatMat);
    cushion.position.set(0, 0.02, 0.04);
    cushion.castShadow = true;
    seatGroup.add(cushion);

    for (const bx of [-0.23, 0.23]) {
      const cb = new THREE.Mesh(bolsterGeo, seatSideMat);
      cb.rotation.x = Math.PI / 2;
      cb.position.set(bx, 0.08, 0.05);
      seatGroup.add(cb);
    }

    const backGroup = new THREE.Group();
    backGroup.position.set(0, 0.11, -0.17);
    backGroup.rotation.x = -0.22;
    seatGroup.add(backGroup);

    const backrest = new THREE.Mesh(backrestGeo, seatMat);
    backrest.castShadow = true;
    backGroup.add(backrest);

    for (const bx of [-0.22, 0.22]) {
      const bb = new THREE.Mesh(bolsterGeo, seatSideMat);
      bb.position.set(bx, 0.28, 0.02);
      backGroup.add(bb);
    }

    addPanel(backGroup, 0.34, 0.24, 0.014, 0, 0.27, -0.062, seatBackPocketMat, false, 0.012, 0.003);

    for (const px of [-0.07, 0.07]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.12, 8), chromeMat);
      post.position.set(px, 0.59, 0);
      backGroup.add(post);
    }

    const hr = new THREE.Mesh(createRoundedPanelGeo(0.24, 0.19, 0.11, 0.032, 0.016), headrestMat);
    hr.position.set(0, 0.69, 0.01);
    backGroup.add(hr);
  }

  // Rear Bench Seat & 4-Speaker Pioneer Rear Parcel Shelf
  const rearBench = new THREE.Mesh(cushionGeo, seatMat);
  rearBench.scale.set(2.85, 1.0, 1.05);
  rearBench.position.set(0, 0.33, -0.78);
  bodyTiltGroup.add(rearBench);

  const rearBack = new THREE.Mesh(backrestGeo, seatMat);
  rearBack.scale.set(2.85, 0.85, 1.0);
  rearBack.position.set(0, 0.42, -0.99);
  rearBack.rotation.x = -0.20;
  bodyTiltGroup.add(rearBack);

  const parcelShelf = new THREE.Mesh(createRoundedPanelGeo(1.32, 0.022, 0.42, 0.02, 0.005), rearShelfMat);
  parcelShelf.position.set(0, 0.88, -1.16);
  bodyTiltGroup.add(parcelShelf);

  for (const spx of [-0.46, 0.46]) {
    const speakerRing = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.012, 8, 20), darkTrimMat);
    speakerRing.rotation.x = Math.PI / 2;
    speakerRing.scale.set(1.25, 0.85, 1);
    speakerRing.position.set(spx, 0.896, -1.16);
    bodyTiltGroup.add(speakerRing);
  }

  // =========================================================================
  // 7. WHEELS, PEUGEOT 3D 8-SLOT RIMS, BRAKE CALIPERS & RADIAL TIRES
  // =========================================================================
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xcfd5dc,
    roughness: 0.26,
    metalness: 0.8,
    envMapIntensity: 0.72,
  });
  const wheelChromeMat = new THREE.MeshStandardMaterial({
    color: 0xdce3ec,
    roughness: 0.2,
    metalness: 0.86,
    envMapIntensity: 0.72,
  });
  const tireMat = createTireMaterial(anisotropy);
  const rotorMat = createRotorMaterial(anisotropy);

  const fl = buildProWheelAssembly({
    radius: 0.31,
    width: 0.205,
    rimStyle: 'classic_slot',
    isLeft: true,
    caliperColor: 0x475569,
    tireMat,
    rimMat,
    rotorMat,
    darkTrimMat,
    chromeMat: wheelChromeMat,
  });
  fl.steerGroup.position.set(0.755, 0.31, 1.34);
  root.add(fl.steerGroup);

  const fr = buildProWheelAssembly({
    radius: 0.31,
    width: 0.205,
    rimStyle: 'classic_slot',
    isLeft: false,
    caliperColor: 0x475569,
    tireMat,
    rimMat,
    rotorMat,
    darkTrimMat,
    chromeMat: wheelChromeMat,
  });
  fr.steerGroup.position.set(-0.755, 0.31, 1.34);
  root.add(fr.steerGroup);

  const rl = buildProWheelAssembly({
    radius: 0.31,
    width: 0.205,
    rimStyle: 'classic_slot',
    isLeft: true,
    caliperColor: 0x475569,
    tireMat,
    rimMat,
    rotorMat,
    darkTrimMat,
    chromeMat: wheelChromeMat,
  });
  rl.steerGroup.position.set(0.755, 0.31, -1.32);
  root.add(rl.steerGroup);

  const rr = buildProWheelAssembly({
    radius: 0.31,
    width: 0.205,
    rimStyle: 'classic_slot',
    isLeft: false,
    caliperColor: 0x475569,
    tireMat,
    rimMat,
    rotorMat,
    darkTrimMat,
    chromeMat: wheelChromeMat,
  });
  rr.steerGroup.position.set(-0.755, 0.31, -1.32);
  root.add(rr.steerGroup);

  const wheelSpins = [fl.spinGroup, fr.spinGroup, rl.spinGroup, rr.spinGroup];

  let headlightsOn = false;
  let braking = false;
  let reversing = false;

  const updateLightVisuals = () => {
    for (const m of headlightGlowMeshes) {
      m.material = headlightsOn ? headlightMatOn : headlightMatOff;
    }
    for (const s of headlightSpots) {
      s.intensity = headlightsOn ? 3.8 : 0;
    }
    for (const m of taillightGlowMeshes) {
      m.material = braking || headlightsOn ? tailRedBrakeMat : tailRedOffMat;
    }
    for (const m of reverseGlowMeshes) {
      m.material = reversing ? tailReverseOnMat : tailSmokeOffMat;
    }
  };

  return {
    root,
    bodyTiltGroup,
    driverDoorPivot,
    steeringWheel,
    frontLeftSteer: fl.steerGroup,
    frontRightSteer: fr.steerGroup,
    wheelSpins,
    headlightSpots,
    headlightGlowMeshes,
    taillightGlowMeshes,
    reverseGlowMeshes,
    setDoorOpen(amount: number) {
      driverDoorPivot.rotation.y = amount * 1.05;
    },
    setSteerAngle(angle: number) {
      fl.steerGroup.rotation.y = angle;
      fr.steerGroup.rotation.y = angle;
      steeringWheel.rotation.z = -angle * 1.65;
    },
    setWheelSpin(spin: number) {
      for (const ws of wheelSpins) {
        ws.rotation.x = spin;
      }
    },
    setHeadlights(on: boolean) {
      headlightsOn = on;
      updateLightVisuals();
    },
    setBraking(b: boolean) {
      braking = b;
      updateLightVisuals();
    },
    setReversing(r: boolean) {
      reversing = r;
      updateLightVisuals();
    },
    setBodySpring(pitch: number, roll: number, heave = 0) {
      bodyTiltGroup.rotation.x = pitch;
      bodyTiltGroup.rotation.z = roll;
      bodyTiltGroup.position.y = heave;
    },
    setWheelCompression(compress: [number, number, number, number]) {
      fl.steerGroup.position.y = 0.31 + compress[0];
      fr.steerGroup.position.y = 0.31 + compress[1];
      rl.steerGroup.position.y = 0.31 + compress[2];
      rr.steerGroup.position.y = 0.31 + compress[3];
    },
    applyCustomization(cust: VehicleCustomization) {
      bodyPaintMat.color.set(cust.paintColor);
      bodyPaintMat.metalness = THREE.MathUtils.clamp(cust.metalness, 0.14, 0.56);
      bodyPaintMat.roughness = THREE.MathUtils.clamp(cust.roughness, 0.22, 0.72);
      bodyPaintMat.clearcoat = THREE.MathUtils.clamp(cust.clearcoat, 0, 1) * 0.65;
      rimMat.color.set(cust.rimColor);
    },
  };
}
