import * as THREE from 'three';
import { VEHICLE_SPECS, type VehicleCustomization, type VehicleId } from '../types/game';
import {
  buildExhaustTips,
  buildFullCabinInterior,
  buildProjectorHeadlight,
  buildProWheelAssembly,
  buildWingMirror,
  createCarbonMaterial,
  createCarPaintMaterial,
  createLoftedMesh,
  createRotorMaterial,
  createTintedGlassMaterial,
  createTireMaterial,
  type RimStyle,
} from './automotiveDetail';
import { applyCarClearCoat } from './carPaintClearCoat';
import type { TrafficTemplate, VehicleRig } from './vehicleLoader';

interface ProChassisLayout {
  id: 'apex_sports' | 'executive_suv' | 'police_interceptor' | 'city_taxi';
  halfWidth: number;
  frontOverhangZ: number;
  rearOverhangZ: number;
  wheelFrontZ: number;
  wheelRearZ: number;
  wheelRadius: number;
  wheelWidth: number;
  trackHalfWidth: number;
  rockerY: number;
  beltY: number;
  roofY: number;
  roofFrontZ: number;
  roofRearZ: number;
  hoodFrontY: number;
  hoodRearZ: number;
  trunkY: number;
  rimStyle: RimStyle;
  caliperColor: number;
}

const PRO_LAYOUTS: Record<ProChassisLayout['id'], ProChassisLayout> = {
  apex_sports: {
    id: 'apex_sports',
    halfWidth: 0.98,
    frontOverhangZ: 2.24,
    rearOverhangZ: -2.2,
    wheelFrontZ: 1.38,
    wheelRearZ: -1.34,
    wheelRadius: 0.345,
    wheelWidth: 0.28,
    trackHalfWidth: 0.87,
    rockerY: 0.16,
    beltY: 0.82,
    roofY: 1.25,
    roofFrontZ: 0.42,
    roofRearZ: -0.78,
    hoodFrontY: 0.61,
    hoodRearZ: 0.88,
    trunkY: 0.89,
    rimStyle: 'sport_10spoke',
    caliperColor: 0xd91c1c,
  },
  executive_suv: {
    id: 'executive_suv',
    halfWidth: 1.04,
    frontOverhangZ: 2.42,
    rearOverhangZ: -2.38,
    wheelFrontZ: 1.48,
    wheelRearZ: -1.44,
    wheelRadius: 0.39,
    wheelWidth: 0.29,
    trackHalfWidth: 0.91,
    rockerY: 0.27,
    beltY: 1.08,
    roofY: 1.78,
    roofFrontZ: 0.68,
    roofRearZ: -1.86,
    hoodFrontY: 0.98,
    hoodRearZ: 1.04,
    trunkY: 1.12,
    rimStyle: 'y_spoke',
    caliperColor: 0xd49b2a,
  },
  police_interceptor: {
    id: 'police_interceptor',
    halfWidth: 0.96,
    frontOverhangZ: 2.34,
    rearOverhangZ: -2.3,
    wheelFrontZ: 1.42,
    wheelRearZ: -1.38,
    wheelRadius: 0.345,
    wheelWidth: 0.26,
    trackHalfWidth: 0.85,
    rockerY: 0.19,
    beltY: 0.91,
    roofY: 1.44,
    roofFrontZ: 0.62,
    roofRearZ: -0.82,
    hoodFrontY: 0.72,
    hoodRearZ: 0.98,
    trunkY: 0.95,
    rimStyle: 'muscle_5spoke',
    caliperColor: 0xd91c1c,
  },
  city_taxi: {
    id: 'city_taxi',
    halfWidth: 0.92,
    frontOverhangZ: 2.26,
    rearOverhangZ: -2.24,
    wheelFrontZ: 1.38,
    wheelRearZ: -1.34,
    wheelRadius: 0.325,
    wheelWidth: 0.24,
    trackHalfWidth: 0.82,
    rockerY: 0.2,
    beltY: 0.91,
    roofY: 1.45,
    roofFrontZ: 0.62,
    roofRearZ: -0.8,
    hoodFrontY: 0.73,
    hoodRearZ: 0.96,
    trunkY: 0.94,
    rimStyle: 'sport_10spoke',
    caliperColor: 0x64748b,
  },
};

/**
 * Builds a single-side curved automotive side-body quarter/door skin with
 * realistic tumblehome (inward lean near shoulder), flared fender arches,
 * and rounded bumper corner wrap-around.
 */
function buildSculptedBodySide(
  side: -1 | 1,
  layout: ProChassisLayout,
  paintMat: THREE.Material,
  doorMat: THREE.Material,
  isPolice: boolean
): THREE.Group {
  const g = new THREE.Group();
  const hw = layout.halfWidth;
  const fZ = layout.frontOverhangZ;
  const rZ = layout.rearOverhangZ;
  const wfZ = layout.wheelFrontZ;
  const wrZ = layout.wheelRearZ;
  const archR = layout.wheelRadius + 0.085;

  // Build 3 sculpted Z zones per side: Front Fender, Mid Door, Rear Quarter
  const makeSidePanel = (
    zStart: number,
    zEnd: number,
    yLowFn: (z: number) => number,
    yHighFn: (z: number) => number,
    widthFactorFn: (z: number) => number,
    mat: THREE.Material,
    steps = 10
  ) => {
    const rows: THREE.Vector3[][] = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const z = THREE.MathUtils.lerp(zStart, zEnd, t);
      const y0 = yLowFn(z);
      const y3 = yHighFn(z);
      const y1 = THREE.MathUtils.lerp(y0, y3, 0.34);
      const y2 = THREE.MathUtils.lerp(y0, y3, 0.74);
      const wf = widthFactorFn(z);
      const xRocker = side * hw * (0.87 * wf);
      const xBulge = side * hw * (1.0 * wf);
      const xCrease = side * hw * (0.98 * wf);
      const xBelt = side * hw * (0.87 * wf);

      // Keep outward normal pointing away from car center (+/- X)
      // createLoftedMesh uses (d-a) x (b-a) = (+Z) x (row[c+1]-row[c]):
      //   side > 0 needs +X = (+Z) x (-Y) => Y decreasing (Belt -> Rocker)
      //   side < 0 needs -X = (+Z) x (+Y) => Y increasing (Rocker -> Belt)
      if (side > 0) {
        rows.push([
          new THREE.Vector3(xBelt, y3, z),
          new THREE.Vector3(xCrease, y2, z),
          new THREE.Vector3(xBulge, y1, z),
          new THREE.Vector3(xRocker, y0, z),
        ]);
      } else {
        rows.push([
          new THREE.Vector3(xRocker, y0, z),
          new THREE.Vector3(xBulge, y1, z),
          new THREE.Vector3(xCrease, y2, z),
          new THREE.Vector3(xBelt, y3, z),
        ]);
      }
    }
    return createLoftedMesh(rows, mat, false);
  };

  // Smooth bumper corner width taper at nose and tail
  const noseTaper = (z: number) => {
    if (z > wfZ + archR * 0.65) {
      const u = THREE.MathUtils.clamp((z - (wfZ + archR * 0.65)) / (fZ - (wfZ + archR * 0.65)), 0, 1);
      return 1.0 - 0.14 * u * u;
    }
    if (z < wrZ - archR * 0.65) {
      const u = THREE.MathUtils.clamp(((wrZ - archR * 0.65) - z) / ((wrZ - archR * 0.65) - rZ), 0, 1);
      return 1.0 - 0.11 * u * u;
    }
    return 1.0;
  };

  const beltHigh = (z: number) => {
    if (z >= layout.hoodRearZ) {
      const u = (z - layout.hoodRearZ) / Math.max(0.1, fZ - layout.hoodRearZ);
      return THREE.MathUtils.lerp(layout.beltY, layout.hoodFrontY - 0.02, Math.pow(u, 1.35));
    }
    if (z <= layout.roofRearZ - 0.25) {
      const u = ((layout.roofRearZ - 0.25) - z) / Math.max(0.1, (layout.roofRearZ - 0.25) - rZ);
      return THREE.MathUtils.lerp(layout.beltY + 0.02, layout.trunkY - 0.04, u);
    }
    return layout.beltY + 0.015;
  };

  // Arch cutout height function (arcs gracefully over each wheel center!)
  const archOrRockerLow = (z: number) => {
    const df = Math.abs(z - wfZ);
    if (df < archR) {
      const h = Math.sqrt(Math.max(0, archR * archR - df * df));
      return Math.max(layout.rockerY, layout.wheelRadius + h * 0.98);
    }
    const dr = Math.abs(z - wrZ);
    if (dr < archR) {
      const h = Math.sqrt(Math.max(0, archR * archR - dr * dr));
      return Math.max(layout.rockerY, layout.wheelRadius + h * 0.98);
    }
    if (z > wfZ + archR) {
      const u = (z - (wfZ + archR)) / Math.max(0.1, fZ - (wfZ + archR));
      return layout.rockerY + u * 0.06;
    }
    if (z < wrZ - archR) {
      const u = ((wrZ - archR) - z) / Math.max(0.1, (wrZ - archR) - rZ);
      return layout.rockerY + u * 0.08;
    }
    return layout.rockerY;
  };

  if (isPolice) {
    // Three distinct seamless panels for authentic black-and-white police doors
    g.add(makeSidePanel(rZ, wrZ - archR * 0.2, archOrRockerLow, beltHigh, noseTaper, paintMat, 10));
    g.add(makeSidePanel(wrZ - archR * 0.2, wfZ + archR * 0.2, archOrRockerLow, beltHigh, noseTaper, doorMat, 14));
    g.add(makeSidePanel(wfZ + archR * 0.2, fZ, archOrRockerLow, beltHigh, noseTaper, paintMat, 10));
  } else {
    g.add(makeSidePanel(rZ, fZ, archOrRockerLow, beltHigh, noseTaper, paintMat, 28));
  }

  return g;
}

/**
 * Curved wrap-around front and rear bumper fascia shells (convex bow in plan view + sloped chin/apron).
 */
function buildWraparoundFascia(
  isFront: boolean,
  layout: ProChassisLayout,
  paintMat: THREE.Material
): THREE.Mesh {
  const hw = layout.halfWidth;
  const endZ = isFront ? layout.frontOverhangZ : layout.rearOverhangZ;
  const yBot = layout.rockerY + (isFront ? 0.06 : 0.08);
  const yTop = isFront ? layout.hoodFrontY - 0.02 : layout.trunkY - 0.04;
  const yMid = THREE.MathUtils.lerp(yBot, yTop, 0.54);
  const sign = isFront ? 1 : -1;
  const wfEnd = isFront ? 0.86 : 0.89;

  const xFractions = [-1.0, -0.78, -0.44, 0, 0.44, 0.78, 1.0];
  const makeRow = (y: number, zPush: number, sideWidthRatio: number) =>
    xFractions.map((xf) => {
      const cornerWrap = Math.pow(Math.abs(xf), 2.4) * 0.14;
      const bow = (1 - xf * xf) * 0.085;
      return new THREE.Vector3(
        xf * hw * wfEnd * sideWidthRatio,
        y,
        endZ + sign * (zPush + bow - cornerWrap)
      );
    });

  // Ensure outward normals face +Z for front, -Z for rear
  const rows = isFront
    ? [makeRow(yTop, 0.015, 0.87), makeRow(yMid, 0.065, 1.0), makeRow(yBot, 0.01, 0.87)]
    : [makeRow(yBot, 0.01, 0.87), makeRow(yMid, 0.06, 1.0), makeRow(yTop, 0.015, 0.87)];

  return createLoftedMesh(rows, paintMat, false);
}

function addWheelArchFlare(
  parent: THREE.Group,
  x: number,
  yCenter: number,
  zCenter: number,
  radius: number,
  tubeRadius: number,
  mat: THREE.Material,
  innerLinerMat: THREE.Material
): void {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 14; i++) {
    const a = (i / 14) * Math.PI;
    pts.push(new THREE.Vector3(x, yCenter + Math.sin(a) * radius, zCenter + Math.cos(a) * radius));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const flare = new THREE.Mesh(new THREE.TubeGeometry(curve, 16, tubeRadius, 8, false), mat);
  flare.scale.set(0.65, 1.0, 1.02);
  flare.castShadow = true;
  parent.add(flare);

  // Dark inner wheel-well arch liner
  const linerGeo = new THREE.CylinderGeometry(radius * 0.98, radius * 0.98, 0.34, 18, 1, true, 0, Math.PI);
  linerGeo.rotateZ(Math.PI / 2);
  const linerMat = innerLinerMat.clone();
  linerMat.side = THREE.DoubleSide;
  const liner = new THREE.Mesh(linerGeo, linerMat);
  liner.position.set(x - Math.sign(x) * 0.16, yCenter, zCenter);
  parent.add(liner);
}

/**
 * Builds high-polygon, sculpted curved-body vehicles for apex_sports, executive_suv,
 * police_interceptor, and city_taxi with curved side tumblehome, wrap-around bumpers,
 * full cabin interiors, visible recessed LED taillamps & projector headlights, and pro wheels.
 */
export function buildProPlayerVehicleRig(
  id: ProChassisLayout['id'],
  contactShadowTex: THREE.Texture,
  anisotropy: number,
  isSoftwareGl: boolean,
  customization: VehicleCustomization
): VehicleRig {
  const layout = PRO_LAYOUTS[id];
  const root = new THREE.Group();
  root.name = `vehicle-${id}`;

  const bodyTiltGroup = new THREE.Group();
  root.add(bodyTiltGroup);

  const paintMat = createCarPaintMaterial(customization, isSoftwareGl);
  const whiteLiveryMat = new THREE.MeshPhysicalMaterial({
    color: 0xf1f5f9,
    metalness: 0.25,
    roughness: 0.16,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    envMapIntensity: 1.5,
  });
  const glassMat = createTintedGlassMaterial();
  const darkTrimMat = new THREE.MeshStandardMaterial({ color: 0x15181d, roughness: 0.62, metalness: 0.24 });
  const carbonMat = createCarbonMaterial(anisotropy);
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xdce3ec, roughness: 0.14, metalness: 0.92, envMapIntensity: 1.4 });
  const rimMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(customization.rimColor),
    roughness: 0.22,
    metalness: 0.88,
    envMapIntensity: 1.4,
  });
  const tireMat = createTireMaterial(anisotropy);
  const rotorMat = createRotorMaterial(anisotropy);

  const headOffMat = new THREE.MeshStandardMaterial({
    color: 0xeef5fc,
    emissive: 0xffe4b5,
    emissiveIntensity: 0.25,
    roughness: 0.1,
  });
  const headOnMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xfff3d4,
    emissiveIntensity: 2.8,
    roughness: 0.06,
  });
  const tailOffMat = new THREE.MeshStandardMaterial({
    color: 0xb91c1c,
    emissive: 0x660000,
    emissiveIntensity: 0.45,
    roughness: 0.18,
  });
  const tailBrakeMat = new THREE.MeshStandardMaterial({
    color: 0xff2222,
    emissive: 0xff2424,
    emissiveIntensity: 2.7,
    roughness: 0.1,
  });
  const revOffMat = new THREE.MeshStandardMaterial({ color: 0xd8dee6, roughness: 0.22 });
  const revOnMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xffffff,
    emissiveIntensity: 2.4,
    roughness: 0.1,
  });

  const hw = layout.halfWidth;
  const fZ = layout.frontOverhangZ;
  const rZ = layout.rearOverhangZ;
  const isSuv = id === 'executive_suv';
  const isSports = id === 'apex_sports';
  const isPolice = id === 'police_interceptor';
  const isTaxi = id === 'city_taxi';

  // 1. Structural Dark Inner Floor Pan & Chassis Spine (narrower than wheels!)
  const innerTubW = (layout.trackHalfWidth - layout.wheelWidth * 0.58) * 2;
  const underPan = new THREE.Mesh(
    new THREE.BoxGeometry(innerTubW, 0.24, fZ - rZ - 0.16),
    darkTrimMat
  );
  underPan.position.set(0, layout.rockerY + 0.14, (fZ + rZ) * 0.5);
  underPan.castShadow = true;
  bodyTiltGroup.add(underPan);

  // 2. Sculpted Curved Side Body Panels (with tumblehome, belt crease & arch cutouts)
  bodyTiltGroup.add(buildSculptedBodySide(-1, layout, paintMat, whiteLiveryMat, isPolice));
  bodyTiltGroup.add(buildSculptedBodySide(1, layout, paintMat, whiteLiveryMat, isPolice));

  // Wrap-around curved front and rear bumper fascias
  bodyTiltGroup.add(buildWraparoundFascia(true, layout, paintMat));
  bodyTiltGroup.add(buildWraparoundFascia(false, layout, paintMat));

  // Lower Aero Side Skirts + Door Handles + Flared Wheel Arches
  const midSpanLen = layout.wheelFrontZ - layout.wheelRearZ - layout.wheelRadius * 2.05;
  const midCenterZ = (layout.wheelFrontZ + layout.wheelRearZ) * 0.5;
  const archFlareMat = isSuv ? darkTrimMat : paintMat;

  for (const side of [-1, 1] as const) {
    const skirt = new THREE.Mesh(
      new THREE.BoxGeometry(0.11, 0.065, midSpanLen * 1.04),
      isSports ? carbonMat : darkTrimMat
    );
    skirt.position.set(side * (hw * 0.9), layout.rockerY + 0.02, midCenterZ);
    bodyTiltGroup.add(skirt);

    for (const hZ of [midCenterZ + 0.24, ...(isSports ? [] : [midCenterZ - 0.48])]) {
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.028, 0.14), chromeMat);
      handle.position.set(side * (hw * 0.93), layout.beltY - 0.12, hZ);
      bodyTiltGroup.add(handle);
    }

    if (isTaxi) {
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.042, midSpanLen * 1.02), darkTrimMat);
      stripe.position.set(side * (hw * 0.97), layout.rockerY + (layout.beltY - layout.rockerY) * 0.46, midCenterZ);
      bodyTiltGroup.add(stripe);
    }

    addWheelArchFlare(
      bodyTiltGroup,
      side * (hw * 0.91),
      layout.wheelRadius,
      layout.wheelFrontZ,
      layout.wheelRadius + 0.085,
      0.048,
      archFlareMat,
      darkTrimMat
    );
    addWheelArchFlare(
      bodyTiltGroup,
      side * (hw * 0.91),
      layout.wheelRadius,
      layout.wheelRearZ,
      layout.wheelRadius + 0.085,
      0.048,
      archFlareMat,
      darkTrimMat
    );
  }

  // 3. Sculpted Lofted Hood Surface (+Z increasing -> +Y upward normal!)
  const hoodRows: THREE.Vector3[][] = [];
  for (let r = 0; r <= 7; r++) {
    const t = r / 7;
    const z = THREE.MathUtils.lerp(layout.hoodRearZ, fZ, t);
    const yEdge = THREE.MathUtils.lerp(layout.beltY + 0.015, layout.hoodFrontY - 0.02, Math.pow(t, 1.35));
    const bulge = Math.sin(t * Math.PI) * (isSports ? 0.052 : 0.06);
    const wf = z > layout.wheelFrontZ + (layout.wheelRadius + 0.085) * 0.65
      ? 1.0 - 0.14 * Math.pow(THREE.MathUtils.clamp((z - (layout.wheelFrontZ + (layout.wheelRadius + 0.085) * 0.65)) / Math.max(0.1, fZ - (layout.wheelFrontZ + (layout.wheelRadius + 0.085) * 0.65)), 0, 1), 2)
      : 1.0;
    const halfW = hw * 0.87 * wf;
    hoodRows.push([
      new THREE.Vector3(-halfW, yEdge - 0.005, z),
      new THREE.Vector3(-halfW * 0.52, yEdge + 0.038 + bulge * 0.55, z),
      new THREE.Vector3(0, yEdge + 0.062 + bulge, z),
      new THREE.Vector3(halfW * 0.52, yEdge + 0.038 + bulge * 0.55, z),
      new THREE.Vector3(halfW, yEdge - 0.005, z),
    ]);
  }
  bodyTiltGroup.add(createLoftedMesh(hoodRows, paintMat));

  if (isSports) {
    for (const vx of [-0.32, 0.32]) {
      const vent = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.025, 0.34), carbonMat);
      vent.position.set(vx, layout.beltY - 0.02, layout.hoodRearZ + 0.52);
      vent.rotation.x = 0.16;
      bodyTiltGroup.add(vent);
    }
  }

  // 4. Trunk Deck (+Z increasing -> +Y upward normal, edge flush with side beltline)
  if (!isSuv) {
    const trunkRows: THREE.Vector3[][] = [];
    const rearJoinZ = layout.roofRearZ - 0.25;
    for (let r = 0; r <= 5; r++) {
      const t = r / 5;
      const z = THREE.MathUtils.lerp(rZ, rearJoinZ, t);
      const yEdge = THREE.MathUtils.lerp(layout.trunkY - 0.04, layout.beltY + 0.02, t);
      const uTaper = THREE.MathUtils.clamp(((layout.wheelRearZ - (layout.wheelRadius + 0.085) * 0.65) - z) / Math.max(0.1, (layout.wheelRearZ - (layout.wheelRadius + 0.085) * 0.65) - rZ), 0, 1);
      const wf = z < layout.wheelRearZ - (layout.wheelRadius + 0.085) * 0.65 ? 1.0 - 0.11 * uTaper * uTaper : 1.0;
      const halfW = hw * 0.875 * wf;
      trunkRows.push([
        new THREE.Vector3(-halfW, yEdge - 0.005, z),
        new THREE.Vector3(-halfW * 0.5, yEdge + 0.024, z),
        new THREE.Vector3(0, yEdge + 0.036, z),
        new THREE.Vector3(halfW * 0.5, yEdge + 0.024, z),
        new THREE.Vector3(halfW, yEdge - 0.005, z),
      ]);
    }
    bodyTiltGroup.add(createLoftedMesh(trunkRows, paintMat));
  }

  // 5. Full Cabin Interior
  const cabin = buildFullCabinInterior(bodyTiltGroup, {
    cabinWidth: hw * 1.44,
    floorY: layout.rockerY + 0.14,
    dashZ: layout.hoodRearZ - 0.12,
    frontSeatZ: -0.04,
    rearSeatZ: isSports ? undefined : -0.82,
    driverX: 0.35,
    wheelScale: isSports ? 0.92 : 1.0,
    style: isSuv ? 'suv' : isSports ? 'sport' : 'sedan',
  });

  // 6. Greenhouse: Sculpted Crowned Roof (+Z increasing -> +Y upward normal!)
  const roofW = hw * (isSuv ? 1.5 : 1.38);
  const roofMat = isPolice ? whiteLiveryMat : paintMat;
  const roofRows: THREE.Vector3[][] = [];
  for (let r = 0; r <= 5; r++) {
    const t = r / 5;
    const z = THREE.MathUtils.lerp(layout.roofRearZ, layout.roofFrontZ, t);
    const crown = Math.sin(t * Math.PI) * 0.028;
    roofRows.push([
      new THREE.Vector3(-roofW * 0.5, layout.roofY - 0.025 + crown, z),
      new THREE.Vector3(-roofW * 0.25, layout.roofY + 0.012 + crown, z),
      new THREE.Vector3(0, layout.roofY + 0.028 + crown, z),
      new THREE.Vector3(roofW * 0.25, layout.roofY + 0.012 + crown, z),
      new THREE.Vector3(roofW * 0.5, layout.roofY - 0.025 + crown, z),
    ]);
  }
  bodyTiltGroup.add(createLoftedMesh(roofRows, roofMat));

  if (isSuv) {
    const pano = new THREE.Mesh(new THREE.BoxGeometry(roofW * 0.72, 0.025, 1.48), glassMat);
    pano.position.set(0, layout.roofY + 0.02, -0.52);
    bodyTiltGroup.add(pano);
    for (const rx of [-roofW * 0.42, roofW * 0.42]) {
      const railPts = [
        new THREE.Vector3(rx, layout.roofY + 0.01, layout.roofFrontZ - 0.1),
        new THREE.Vector3(rx, layout.roofY + 0.065, layout.roofFrontZ - 0.3),
        new THREE.Vector3(rx, layout.roofY + 0.065, layout.roofRearZ + 0.28),
        new THREE.Vector3(rx, layout.roofY + 0.01, layout.roofRearZ + 0.12),
      ];
      bodyTiltGroup.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(railPts), 14, 0.022, 8, false), chromeMat));
    }
  }

  // Windshield + Rear Glass
  const wsRows: THREE.Vector3[][] = [
    [
      new THREE.Vector3(-hw * 0.84, layout.beltY + 0.01, layout.hoodRearZ + 0.02),
      new THREE.Vector3(0, layout.beltY + 0.04, layout.hoodRearZ + 0.07),
      new THREE.Vector3(hw * 0.84, layout.beltY + 0.01, layout.hoodRearZ + 0.02),
    ],
    [
      new THREE.Vector3(-roofW * 0.49, layout.roofY - 0.02, layout.roofFrontZ),
      new THREE.Vector3(0, layout.roofY + 0.018, layout.roofFrontZ + 0.04),
      new THREE.Vector3(roofW * 0.49, layout.roofY - 0.02, layout.roofFrontZ),
    ],
  ];
  bodyTiltGroup.add(createLoftedMesh(wsRows, glassMat, true));

  const rearWinBotZ = isSuv ? rZ + 0.1 : layout.roofRearZ - 0.34;
  const rearWinBotY = isSuv ? layout.trunkY + 0.02 : layout.trunkY + 0.01;
  const rwRows: THREE.Vector3[][] = [
    [
      new THREE.Vector3(-roofW * 0.49, layout.roofY - 0.02, layout.roofRearZ),
      new THREE.Vector3(0, layout.roofY + 0.018, layout.roofRearZ - 0.03),
      new THREE.Vector3(roofW * 0.49, layout.roofY - 0.02, layout.roofRearZ),
    ],
    [
      new THREE.Vector3(-hw * 0.82, rearWinBotY, rearWinBotZ),
      new THREE.Vector3(0, rearWinBotY + 0.03, rearWinBotZ - 0.04),
      new THREE.Vector3(hw * 0.82, rearWinBotY, rearWinBotZ),
    ],
  ];
  bodyTiltGroup.add(createLoftedMesh(rwRows, glassMat, true));

  // Pillars + Cantrail Bars + Side Windows + Mirrors
  const aPillarMat = isSuv ? darkTrimMat : paintMat;
  for (const side of [-1, 1] as const) {
    const aPts = [
      new THREE.Vector3(side * hw * 0.84, layout.beltY - 0.01, layout.hoodRearZ + 0.01),
      new THREE.Vector3(side * roofW * 0.49, layout.roofY - 0.02, layout.roofFrontZ),
    ];
    bodyTiltGroup.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(aPts), 6, 0.036, 8, false), aPillarMat));

    const railEdgePts = [
      new THREE.Vector3(side * roofW * 0.49, layout.roofY - 0.02, layout.roofFrontZ),
      new THREE.Vector3(side * roofW * 0.5, layout.roofY - 0.02, (layout.roofFrontZ + layout.roofRearZ) * 0.5),
      new THREE.Vector3(side * roofW * 0.49, layout.roofY - 0.02, layout.roofRearZ),
    ];
    bodyTiltGroup.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(railEdgePts), 8, 0.03, 8, false), roofMat));

    const cPts = [
      new THREE.Vector3(side * roofW * 0.49, layout.roofY - 0.02, layout.roofRearZ),
      new THREE.Vector3(side * hw * 0.83, rearWinBotY - 0.02, rearWinBotZ),
    ];
    bodyTiltGroup.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(cPts), 6, 0.044, 8, false), paintMat));

    const bPts = [
      new THREE.Vector3(side * hw * 0.83, layout.beltY - 0.01, -0.22),
      new THREE.Vector3(side * roofW * 0.5, layout.roofY - 0.02, -0.22),
    ];
    bodyTiltGroup.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(bPts), 4, 0.034, 8, false), darkTrimMat));

    const sideGlassRows: THREE.Vector3[][] = [
      [
        new THREE.Vector3(side * hw * 0.83, layout.beltY + 0.01, layout.hoodRearZ - 0.04),
        new THREE.Vector3(side * hw * 0.82, layout.beltY + 0.01, rearWinBotZ + 0.05),
      ],
      [
        new THREE.Vector3(side * roofW * 0.49, layout.roofY - 0.03, layout.roofFrontZ - 0.04),
        new THREE.Vector3(side * roofW * 0.49, layout.roofY - 0.03, layout.roofRearZ + 0.04),
      ],
    ];
    bodyTiltGroup.add(createLoftedMesh(sideGlassRows, glassMat, true));

    bodyTiltGroup.add(
      buildWingMirror(side, side * (hw * 0.92), layout.beltY + 0.04, layout.hoodRearZ - 0.1, paintMat, darkTrimMat, chromeMat)
    );
  }

  // 7. Front Fascia: Proud Recessed Grille + Lower Splitter + Projector Headlights
  const grilleW = hw * (isSuv ? 1.0 : 0.88);
  const grilleH = isSuv ? 0.42 : 0.22;
  const grilleY = isSuv ? 0.72 : 0.43;
  const grilleZ = fZ + 0.105;
  const grilleHousing = new THREE.Mesh(new THREE.BoxGeometry(grilleW, grilleH, 0.08), darkTrimMat);
  grilleHousing.position.set(0, grilleY, grilleZ);
  bodyTiltGroup.add(grilleHousing);

  if (isSuv) {
    for (let sx = -grilleW * 0.4; sx <= grilleW * 0.4 + 0.01; sx += grilleW * 0.133) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.025, grilleH * 0.84, 0.03), chromeMat);
      slat.position.set(sx, grilleY, grilleZ + 0.038);
      bodyTiltGroup.add(slat);
    }
  } else {
    for (const sy of [-0.05, 0, 0.05]) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(grilleW * 0.9, 0.02, 0.03), chromeMat);
      slat.position.set(0, grilleY + sy, grilleZ + 0.038);
      bodyTiltGroup.add(slat);
    }
  }

  const splitter = new THREE.Mesh(
    new THREE.BoxGeometry(hw * 1.66, 0.05, 0.22),
    isSports ? carbonMat : darkTrimMat
  );
  splitter.position.set(0, layout.rockerY + 0.04, fZ + 0.075);
  bodyTiltGroup.add(splitter);

  const headDrls: THREE.Mesh[] = [];
  const headProj: THREE.Mesh[] = [];
  const tailMeshes: THREE.Mesh[] = [];
  const revMeshes: THREE.Mesh[] = [];

  for (const side of [-1, 1] as const) {
    const hl = buildProjectorHeadlight(
      side,
      0.32,
      isSuv ? 0.15 : 0.125,
      0.09,
      darkTrimMat,
      chromeMat,
      glassMat,
      headOffMat
    );
    hl.group.position.set(side * hw * 0.56, layout.hoodFrontY - 0.085, fZ + 0.055);
    hl.group.rotation.y = side * -0.18;
    bodyTiltGroup.add(hl.group);
    headDrls.push(...hl.drlMeshes);
    headProj.push(...hl.projectorMeshes);

    // Proud Sculpted Multi-Chamber LED Taillight Cluster (follows curved bumper contour)
    const tailFrame = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.13, 0.065), darkTrimMat);
    tailFrame.position.set(side * hw * 0.53, layout.trunkY - 0.155, rZ - 0.055);
    tailFrame.rotation.y = side * 0.14;
    bodyTiltGroup.add(tailFrame);

    const tailBlade = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.065, 0.03), tailOffMat);
    tailBlade.position.set(side * hw * 0.53, layout.trunkY - 0.13, rZ - 0.082);
    tailBlade.rotation.y = side * 0.14;
    bodyTiltGroup.add(tailBlade);
    tailMeshes.push(tailBlade);

    const revBlade = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.035, 0.03), revOffMat);
    revBlade.position.set(side * hw * 0.45, layout.trunkY - 0.19, rZ - 0.082);
    revBlade.rotation.y = side * 0.14;
    bodyTiltGroup.add(revBlade);
    revMeshes.push(revBlade);
  }

  // Full-width LED taillight bar accent on Apex Sports & Monarch SUV
  if (isSports || isSuv) {
    const centerBar = new THREE.Mesh(new THREE.BoxGeometry(hw * 0.78, 0.032, 0.03), tailOffMat);
    centerBar.position.set(0, layout.trunkY - 0.14, rZ - 0.105);
    bodyTiltGroup.add(centerBar);
    tailMeshes.push(centerBar);
  }

  // Rear Plate Recess + Diffuser + Chrome Exhaust Tips (proud of rear bumper!)
  const plateBg = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.11, 0.03), chromeMat);
  plateBg.position.set(0, layout.rockerY + 0.34, rZ - 0.12);
  bodyTiltGroup.add(plateBg);

  const diffuser = new THREE.Mesh(
    new THREE.BoxGeometry(hw * 1.06, 0.12, 0.11),
    isSports ? carbonMat : darkTrimMat
  );
  diffuser.position.set(0, layout.rockerY + 0.12, rZ - 0.075);
  bodyTiltGroup.add(diffuser);

  if (isSports) {
    for (const fx of [-0.36, -0.12, 0.12, 0.36]) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.12, 0.13), carbonMat);
      fin.position.set(fx, layout.rockerY + 0.12, rZ - 0.095);
      bodyTiltGroup.add(fin);
    }
  }

  buildExhaustTips(
    bodyTiltGroup,
    isSports || isPolice
      ? [-hw * 0.44, -hw * 0.33, hw * 0.33, hw * 0.44]
      : [-hw * 0.4, hw * 0.4],
    layout.rockerY + 0.11,
    rZ - 0.1,
    0.042,
    chromeMat,
    darkTrimMat
  );

  // 8. Signature Equipment
  let sirenRedMesh: THREE.Mesh | null = null;
  let sirenBlueMesh: THREE.Mesh | null = null;
  const sirenRedMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xff1111, emissiveIntensity: 0.35 });
  const sirenBlueMat = new THREE.MeshStandardMaterial({ color: 0x3b82f6, emissive: 0x1166ff, emissiveIntensity: 0.35 });

  if (isSports) {
    const wingBlade = new THREE.Mesh(new THREE.BoxGeometry(hw * 1.66, 0.038, 0.25), carbonMat);
    wingBlade.position.set(0, layout.trunkY + 0.24, rZ + 0.16);
    wingBlade.rotation.x = 0.08;
    wingBlade.castShadow = true;
    bodyTiltGroup.add(wingBlade);
    for (const sx of [-0.44, 0.44]) {
      const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.24, 0.15), darkTrimMat);
      pylon.position.set(sx, layout.trunkY + 0.12, rZ + 0.18);
      const endplate = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.14, 0.31), paintMat);
      endplate.position.set(Math.sign(sx) * hw * 0.83, layout.trunkY + 0.24, rZ + 0.16);
      bodyTiltGroup.add(pylon, endplate);
    }
  } else if (isSuv) {
    for (const side of [-1, 1]) {
      const step = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.045, midSpanLen * 0.96), chromeMat);
      step.position.set(side * (hw * 0.94), layout.rockerY - 0.01, midCenterZ);
      bodyTiltGroup.add(step);
    }
    const roofSpoiler = new THREE.Mesh(new THREE.BoxGeometry(roofW * 0.92, 0.055, 0.24), paintMat);
    roofSpoiler.position.set(0, layout.roofY + 0.01, layout.roofRearZ - 0.1);
    bodyTiltGroup.add(roofSpoiler);
  } else if (isPolice) {
    for (const px of [-0.4, 0.4]) {
      const upright = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.48, 0.08), darkTrimMat);
      upright.position.set(px, 0.45, fZ + 0.165);
      bodyTiltGroup.add(upright);
    }
    for (const py of [0.33, 0.52, 0.64]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.04, 0.05), darkTrimMat);
      bar.position.set(0, py, fZ + 0.185);
      bodyTiltGroup.add(bar);
    }
    const barHousing = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.09, 0.24), darkTrimMat);
    barHousing.position.set(0, layout.roofY + 0.055, -0.15);
    sirenRedMesh = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.075, 0.21), sirenRedMat);
    sirenRedMesh.position.set(-0.34, layout.roofY + 0.06, -0.15);
    sirenBlueMesh = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.075, 0.21), sirenBlueMat);
    sirenBlueMesh.position.set(0.34, layout.roofY + 0.06, -0.15);
    const barCenter = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.075, 0.21), chromeMat);
    barCenter.position.set(0, layout.roofY + 0.06, -0.15);
    bodyTiltGroup.add(barHousing, sirenRedMesh, sirenBlueMesh, barCenter);

    const spotPole = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.18, 8), darkTrimMat);
    spotPole.position.set(hw * 0.86, layout.beltY + 0.14, layout.hoodRearZ - 0.05);
    const spotLamp = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.06, 0.1, 12), chromeMat);
    spotLamp.rotation.x = Math.PI / 2;
    spotLamp.position.set(hw * 0.92, layout.beltY + 0.22, layout.hoodRearZ - 0.02);
    bodyTiltGroup.add(spotPole, spotLamp);

    const lip = new THREE.Mesh(new THREE.BoxGeometry(hw * 1.54, 0.045, 0.12), darkTrimMat);
    lip.position.set(0, layout.trunkY + 0.02, rZ + 0.04);
    bodyTiltGroup.add(lip);
  } else if (isTaxi) {
    const taxiBase = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.04, 0.18), darkTrimMat);
    taxiBase.position.set(0, layout.roofY + 0.03, 0.05);
    const taxiSignMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xfacc15,
      emissiveIntensity: 1.45,
      roughness: 0.2,
    });
    const taxiBox = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.11, 0.14), taxiSignMat);
    taxiBox.position.set(0, layout.roofY + 0.095, 0.05);
    bodyTiltGroup.add(taxiBase, taxiBox);
  }

  // 9. 4 High-Detail Pro Wheels + Rotors + Stationary Calipers
  const wheelCoords = [
    { x: layout.trackHalfWidth, z: layout.wheelFrontZ, front: true, left: true },
    { x: -layout.trackHalfWidth, z: layout.wheelFrontZ, front: true, left: false },
    { x: layout.trackHalfWidth, z: layout.wheelRearZ, front: false, left: true },
    { x: -layout.trackHalfWidth, z: layout.wheelRearZ, front: false, left: false },
  ];
  const steerPivots: THREE.Group[] = [];
  const spinPivots: THREE.Group[] = [];
  const wheelSuspEntries: { group: THREE.Group; baseY: number }[] = [];

  for (const wc of wheelCoords) {
    const wAsm = buildProWheelAssembly({
      radius: layout.wheelRadius,
      width: layout.wheelWidth,
      rimStyle: layout.rimStyle,
      isLeft: wc.left,
      caliperColor: layout.caliperColor,
      tireMat,
      rimMat,
      rotorMat,
      darkTrimMat,
      chromeMat,
    });
    wAsm.steerGroup.position.set(wc.x, layout.wheelRadius, wc.z);
    root.add(wAsm.steerGroup);
    if (wc.front) steerPivots.push(wAsm.steerGroup);
    spinPivots.push(wAsm.spinGroup);
    wheelSuspEntries.push({ group: wAsm.steerGroup, baseY: layout.wheelRadius });
  }

  const spec = VEHICLE_SPECS[id];
  const aoShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(spec.halfWidth * 2.75, spec.halfLength * 2.34),
    new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );
  aoShadow.rotation.x = -Math.PI / 2;
  aoShadow.position.set(0, 0.022, 0);
  aoShadow.renderOrder = 2;
  root.add(aoShadow);

  let headlightsOn = false;
  let braking = false;
  let reversing = false;

  const syncLights = () => {
    const hMat = headlightsOn ? headOnMat : headOffMat;
    for (const m of headDrls) m.material = hMat;
    for (const m of headProj) m.material = hMat;
    const tMat = braking || headlightsOn ? tailBrakeMat : tailOffMat;
    for (const m of tailMeshes) m.material = tMat;
    const rMat = reversing ? revOnMat : revOffMat;
    for (const m of revMeshes) m.material = rMat;
  };

  return {
    id: id as VehicleId,
    root,
    bodyTiltGroup,
    setDoorOpen: () => {},
    setSteerAngle: (angle) => {
      for (const sp of steerPivots) sp.rotation.y = angle;
      cabin.steeringSpinGroup.rotation.z = -angle * 1.65;
    },
    setWheelSpin: (spin) => {
      for (const sp of spinPivots) sp.rotation.x = spin;
    },
    setHeadlights: (on) => {
      headlightsOn = on;
      syncLights();
    },
    setBraking: (b) => {
      braking = b;
      syncLights();
    },
    setReversing: (r) => {
      reversing = r;
      syncLights();
    },
    setSiren: (on, elapsed) => {
      if (!sirenRedMesh || !sirenBlueMesh) return;
      if (!on) {
        sirenRedMat.emissiveIntensity = 0.25;
        sirenBlueMat.emissiveIntensity = 0.25;
        return;
      }
      const pulse = Math.sin(elapsed * 16) > 0;
      sirenRedMat.emissiveIntensity = pulse ? 3.8 : 0.2;
      sirenBlueMat.emissiveIntensity = pulse ? 0.2 : 3.8;
    },
    setBodySpring: (pitch, roll, heave = 0) => {
      bodyTiltGroup.rotation.x = pitch;
      bodyTiltGroup.rotation.z = roll;
      bodyTiltGroup.position.y = heave;
    },
    setWheelCompression: (compress) => {
      for (let i = 0; i < wheelSuspEntries.length; i++) {
        wheelSuspEntries[i].group.position.y = wheelSuspEntries[i].baseY + compress[i];
      }
    },
    applyCustomization: (cust) => {
      paintMat.color.set(cust.paintColor);
      applyCarClearCoat(paintMat, cust, isSoftwareGl, 100);
      rimMat.color.set(cust.rimColor);
    },
    dispose: () => {
      root.traverse((c) => {
        if (c instanceof THREE.Mesh) c.geometry?.dispose();
      });
      headOnMat.dispose();
      tailBrakeMat.dispose();
      revOnMat.dispose();
    },
  };
}

/**
 * Solid, complete, non-transparent AI traffic vehicle template:
 * - Closed lower chassis & underbody floorpan (no hollow bottom/front/rear gaps)
 * - Opaque dark cabin core + solid painted roof panel + A/B/C pillars
 * - Dark reflective automotive windows (zero ghostly see-through body!)
 * - Crisp bumpers, grille, headlights, taillights, side mirrors, exhausts & 4 treaded wheels
 */
export function buildProTrafficTemplate(
  kind: TrafficTemplate['kind'],
  anisotropy: number,
  isSoftwareGl: boolean
): TrafficTemplate {
  const scene = new THREE.Group();
  const isSuv = kind === 'suv';
  const isSport = kind === 'sedan_sports';
  const isTaxi = kind === 'taxi';
  const isPolice = kind === 'police';

  const paintColor = isTaxi
    ? '#eab308'
    : isPolice
      ? '#1d2633'
      : isSport
        ? '#b91c1c'
        : isSuv
          ? '#27303d'
          : '#5a6573';

  const paintMat = createCarPaintMaterial(
    { paintColor, metalness: 0.65, roughness: 0.2, clearcoat: 0.9, rimColor: '#cbd5e1' },
    isSoftwareGl
  );
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x16191e, roughness: 0.68, metalness: 0.2 });
  const cabinDarkMat = new THREE.MeshStandardMaterial({ color: 0x111419, roughness: 0.88, metalness: 0.08 });
  const solidGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0b131d,
    roughness: 0.07,
    metalness: 0.22,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    envMapIntensity: 1.6,
    transparent: false,
    opacity: 1.0,
    side: THREE.DoubleSide,
  });
  const tireMat = createTireMaterial(anisotropy);
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.26, metalness: 0.84 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xdce3ec, roughness: 0.16, metalness: 0.9 });
  const headMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff3d2, emissiveIntensity: 1.45 });
  const tailMat = new THREE.MeshStandardMaterial({ color: 0xff2222, emissive: 0xcc1111, emissiveIntensity: 1.35 });

  const hw = isSuv ? 0.98 : isSport ? 0.94 : 0.9;
  const fZ = isSuv ? 2.24 : 2.18;
  const rZ = isSuv ? -2.2 : -2.14;
  const beltY = isSuv ? 1.02 : isSport ? 0.82 : 0.89;
  const roofY = isSuv ? 1.7 : isSport ? 1.28 : 1.43;
  const wheelR = isSuv ? 0.37 : 0.33;
  const lowerY = isSuv ? 0.3 : 0.24;

  // 1. Closed lofted lower body shell + front/rear end caps
  const bodyRows: THREE.Vector3[][] = [];
  const zSteps = 10;
  for (let r = 0; r <= zSteps; r++) {
    const t = r / zSteps;
    const z = THREE.MathUtils.lerp(rZ, fZ, t);
    const endCap = r === 0 || r === zSteps ? 0.72 : 1.0;
    const taper = (Math.sin(t * Math.PI) * 0.1 + 0.9) * endCap;
    const yTop =
      t > 0.72
        ? THREE.MathUtils.lerp(beltY, isSuv ? 0.92 : 0.65, (t - 0.72) / 0.28)
        : t < 0.12
          ? THREE.MathUtils.lerp(beltY - 0.08, beltY, t / 0.12)
          : beltY;
    const yBot = r === 0 || r === zSteps ? (lowerY + yTop) * 0.5 : lowerY;
    const w = hw * taper;
    bodyRows.push([
      new THREE.Vector3(-w * 0.75, yBot, z),
      new THREE.Vector3(-w, (lowerY + yTop) * 0.52, z),
      new THREE.Vector3(-w * 0.88, yTop, z),
      new THREE.Vector3(0, yTop + 0.035, z),
      new THREE.Vector3(w * 0.88, yTop, z),
      new THREE.Vector3(w, (lowerY + yTop) * 0.52, z),
      new THREE.Vector3(w * 0.75, yBot, z),
    ]);
  }
  const shell = createLoftedMesh(bodyRows, paintMat, true);
  scene.add(shell);

  // Solid Underbody Chassis Floor + Bulkheads (eliminates hollow shell gaps)
  const underbody = new THREE.Mesh(
    new THREE.BoxGeometry(hw * 1.62, beltY - lowerY - 0.04, (fZ - rZ) * 0.96),
    cabinDarkMat
  );
  underbody.position.set(0, (lowerY + beltY) * 0.5 - 0.02, (fZ + rZ) * 0.5);
  scene.add(underbody);

  // Sculpted Bumpers & Lower Trim
  const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(hw * 1.84, 0.26, 0.18), paintMat);
  frontBumper.position.set(0, lowerY + 0.14, fZ - 0.04);
  const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(hw * 1.84, 0.28, 0.18), paintMat);
  rearBumper.position.set(0, lowerY + 0.16, rZ + 0.04);
  const chinLip = new THREE.Mesh(new THREE.BoxGeometry(hw * 1.76, 0.08, 0.22), trimMat);
  chinLip.position.set(0, lowerY + 0.02, fZ - 0.02);
  const rearDiffuser = new THREE.Mesh(new THREE.BoxGeometry(hw * 1.68, 0.12, 0.16), trimMat);
  rearDiffuser.position.set(0, lowerY + 0.04, rZ + 0.02);
  scene.add(frontBumper, rearBumper, chinLip, rearDiffuser);

  // 2. Solid Greenhouse Glazing + Painted Roof + Solid A/B/C Pillars
  const roofFrontZ = 0.52;
  const roofRearZ = isSuv ? -1.68 : -0.78;
  const cabRearBaseZ = isSuv ? -2.04 : -1.24;
  const cabFrontBaseZ = 0.98;

  const cabRows: THREE.Vector3[][] = [
    [
      new THREE.Vector3(-hw * 0.78, beltY - 0.02, cabFrontBaseZ),
      new THREE.Vector3(-hw * 0.71, roofY - 0.01, roofFrontZ),
      new THREE.Vector3(0, roofY + 0.02, roofFrontZ),
      new THREE.Vector3(hw * 0.71, roofY - 0.01, roofFrontZ),
      new THREE.Vector3(hw * 0.78, beltY - 0.02, cabFrontBaseZ),
    ],
    [
      new THREE.Vector3(-hw * 0.78, beltY - 0.02, cabRearBaseZ),
      new THREE.Vector3(-hw * 0.71, roofY - 0.01, roofRearZ),
      new THREE.Vector3(0, roofY + 0.02, roofRearZ),
      new THREE.Vector3(hw * 0.71, roofY - 0.01, roofRearZ),
      new THREE.Vector3(hw * 0.78, beltY - 0.02, cabRearBaseZ),
    ],
  ];
  scene.add(createLoftedMesh(cabRows, solidGlassMat, false));

  // Solid front & rear windshields (closes the greenhouse ends completely!)
  const fWinLen = Math.hypot(cabFrontBaseZ - roofFrontZ, roofY - beltY);
  const fWinPitch = -Math.atan2(cabFrontBaseZ - roofFrontZ, roofY - beltY);
  const frontGlass = new THREE.Mesh(new THREE.BoxGeometry(hw * 1.42, fWinLen, 0.04), solidGlassMat);
  frontGlass.position.set(0, (beltY + roofY) * 0.5, (cabFrontBaseZ + roofFrontZ) * 0.5);
  frontGlass.rotation.x = fWinPitch;

  const rWinLen = Math.hypot(roofRearZ - cabRearBaseZ, roofY - beltY);
  const rWinPitch = Math.atan2(roofRearZ - cabRearBaseZ, roofY - beltY);
  const rearGlass = new THREE.Mesh(new THREE.BoxGeometry(hw * 1.42, rWinLen, 0.04), solidGlassMat);
  rearGlass.position.set(0, (beltY + roofY) * 0.5, (cabRearBaseZ + roofRearZ) * 0.5);
  rearGlass.rotation.x = rWinPitch;
  scene.add(frontGlass, rearGlass);

  const roofLen = roofFrontZ - roofRearZ + 0.08;
  const roofCap = new THREE.Mesh(
    new THREE.BoxGeometry(hw * 1.46, 0.06, roofLen),
    paintMat
  );
  roofCap.position.set(0, roofY + 0.005, (roofFrontZ + roofRearZ) * 0.5);
  scene.add(roofCap);

  const aPillarLen = fWinLen;
  const aPillarPitch = fWinPitch;
  const cPillarLen = rWinLen;
  const cPillarPitch = rWinPitch;

  for (const side of [-1, 1]) {
    const aPillar = new THREE.Mesh(new THREE.BoxGeometry(0.065, aPillarLen, 0.085), paintMat);
    aPillar.position.set(side * hw * 0.74, (beltY + roofY) * 0.5, (cabFrontBaseZ + roofFrontZ) * 0.5);
    aPillar.rotation.x = aPillarPitch;

    const bPillar = new THREE.Mesh(new THREE.BoxGeometry(0.055, roofY - beltY + 0.03, 0.11), trimMat);
    bPillar.position.set(side * hw * 0.75, (beltY + roofY) * 0.5, (roofFrontZ + roofRearZ) * 0.5 + 0.08);

    const cPillar = new THREE.Mesh(new THREE.BoxGeometry(0.075, cPillarLen, isSuv ? 0.16 : 0.2), paintMat);
    cPillar.position.set(side * hw * 0.74, (beltY + roofY) * 0.5, (cabRearBaseZ + roofRearZ) * 0.5);
    cPillar.rotation.x = cPillarPitch;

    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 0.11), paintMat);
    mirror.position.set(side * (hw * 0.96), beltY + 0.04, 0.62);

    scene.add(aPillar, bPillar, cPillar, mirror);
  }

  if (isPolice) {
    const whiteDoorMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.24, metalness: 0.15 });
    const whiteDoors = new THREE.Mesh(new THREE.BoxGeometry(hw * 1.96, beltY - lowerY - 0.12, 1.55), whiteDoorMat);
    whiteDoors.position.set(0, (lowerY + beltY) * 0.5, 0.02);
    scene.add(whiteDoors);
  }

  const grille = new THREE.Mesh(new THREE.BoxGeometry(hw * 0.88, isSuv ? 0.3 : 0.18, 0.08), trimMat);
  grille.position.set(0, isSuv ? 0.68 : 0.46, fZ + 0.01);
  scene.add(grille);

  for (const side of [-1, 1]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.09, 0.06), headMat);
    hl.position.set(side * hw * 0.58, isSuv ? 0.82 : 0.56, fZ - 0.01);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.09, 0.06), tailMat);
    tl.position.set(side * hw * 0.56, beltY - 0.14, rZ + 0.01);
    const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.12, 8), chromeMat);
    exhaust.rotation.x = Math.PI / 2;
    exhaust.position.set(side * hw * 0.48, lowerY + 0.02, rZ - 0.02);
    scene.add(hl, tl, exhaust);
  }

  if (isTaxi) {
    const sign = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.11, 0.16),
      new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfacc15, emissiveIntensity: 1.45 })
    );
    sign.position.set(0, roofY + 0.075, 0.05);
    scene.add(sign);
  } else if (isPolice) {
    const lbar = new THREE.Mesh(
      new THREE.BoxGeometry(1.08, 0.09, 0.22),
      new THREE.MeshStandardMaterial({ color: 0x3b82f6, emissive: 0xef4444, emissiveIntensity: 1.3 })
    );
    lbar.position.set(0, roofY + 0.065, -0.1);
    const pushbar = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.4, 0.1), trimMat);
    pushbar.position.set(0, 0.45, fZ + 0.05);
    scene.add(lbar, pushbar);
  } else if (isSport) {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(hw * 1.68, 0.04, 0.22), trimMat);
    wing.position.set(0, beltY + 0.22, rZ + 0.16);
    scene.add(wing);
  }

  const wheels: THREE.Object3D[] = [];
  const wheelSpecList = [
    { name: 'wheel-front-left', x: hw * 0.81, z: 1.34, left: true },
    { name: 'wheel-front-right', x: -hw * 0.81, z: 1.34, left: false },
    { name: 'wheel-rear-left', x: hw * 0.81, z: -1.32, left: true },
    { name: 'wheel-rear-right', x: -hw * 0.81, z: -1.32, left: false },
  ];
  const rotorMat = createRotorMaterial(anisotropy);
  for (const w of wheelSpecList) {
    const asm = buildProWheelAssembly({
      radius: wheelR,
      width: 0.25,
      rimStyle: isSport ? 'sport_10spoke' : 'muscle_5spoke',
      isLeft: w.left,
      caliperColor: isSport ? 0xd91c1c : 0x475569,
      tireMat,
      rimMat,
      rotorMat,
      darkTrimMat: trimMat,
      chromeMat,
    });
    asm.steerGroup.name = w.name;
    asm.steerGroup.position.set(w.x, wheelR, w.z);
    scene.add(asm.steerGroup);
    wheels.push(asm.spinGroup);
  }

  return { kind, scene, wheels };
}
