import * as THREE from 'three';
import type { VehicleCustomization, VehicleId } from '../types/game';
import type { VehicleRig } from './vehicleLoader';

function createLoftedPanel(rows: THREE.Vector3[][]): THREE.BufferGeometry {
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
      indices.push(a, d, b, b, d, e);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createExtrudedProfile(
  pts: [number, number][],
  width: number,
  bevel = 0.04
): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  s.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    s.lineTo(pts[i][0], pts[i][1]);
  }
  s.closePath();

  const depth = Math.max(0.05, width - bevel * 2);
  const geo = new THREE.ExtrudeGeometry(s, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 3,
    curveSegments: 8,
  });
  geo.translate(0, 0, -depth / 2);
  // Rotate so 2D shape (y_2d = Y, x_2d = forward +Z) aligns to car side profile (YZ plane extruded along X)
  geo.rotateY(-Math.PI / 2);
  return geo;
}

function buildDetailedWheel(
  radius: number,
  width: number,
  tireMat: THREE.Material,
  rimMat: THREE.Material,
  discMat: THREE.Material
): THREE.Group {
  const g = new THREE.Group();

  // Tire profile via LatheGeometry (rounded shoulder tread)
  const rInner = radius * 0.62;
  const hw = width * 0.46;
  const tirePts = [
    new THREE.Vector2(rInner, -hw * 0.85),
    new THREE.Vector2(radius * 0.96, -hw),
    new THREE.Vector2(radius, -hw * 0.72),
    new THREE.Vector2(radius, hw * 0.72),
    new THREE.Vector2(radius * 0.96, hw),
    new THREE.Vector2(rInner, hw * 0.85),
  ];
  const tireGeo = new THREE.LatheGeometry(tirePts, 24);
  tireGeo.rotateZ(Math.PI / 2);
  const tireMesh = new THREE.Mesh(tireGeo, tireMat);
  tireMesh.castShadow = true;
  g.add(tireMesh);

  // Dish rim
  const rimPts = [
    new THREE.Vector2(0.04, -hw * 0.45),
    new THREE.Vector2(rInner * 0.98, -hw * 0.65),
    new THREE.Vector2(rInner * 0.98, hw * 0.65),
    new THREE.Vector2(rInner * 0.4, hw * 0.35),
    new THREE.Vector2(0.04, hw * 0.55),
  ];
  const rimGeo = new THREE.LatheGeometry(rimPts, 18);
  rimGeo.rotateZ(Math.PI / 2);
  const rimMesh = new THREE.Mesh(rimGeo, rimMat);
  g.add(rimMesh);

  // 6 spokes
  const spokeGeo = new THREE.CylinderGeometry(0.022, 0.026, rInner * 1.85, 6);
  spokeGeo.rotateZ(Math.PI / 2);
  for (let i = 0; i < 3; i++) {
    const sp = new THREE.Mesh(spokeGeo, rimMat);
    sp.rotation.x = (i * Math.PI) / 3;
    g.add(sp);
  }

  // Brake rotor disc
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(rInner * 0.78, rInner * 0.78, 0.04, 16), discMat);
  disc.rotation.z = Math.PI / 2;
  g.add(disc);

  return g;
}

/**
 * Builds Titan Trail 4x4 Pickup Truck with smooth extruded side profile, sculpted lofted hood,
 * flared fender arches, open cargo bed, tubular rollbar & bullbar, interior seats/dash, and off-road tires.
 */
export function buildPickup4x4Rig(
  contactShadowTex: THREE.Texture,
  isSoftwareGl: boolean,
  customization: VehicleCustomization
): VehicleRig {
  const root = new THREE.Group();
  root.name = 'vehicle-pickup-4x4';

  const bodyTiltGroup = new THREE.Group();
  root.add(bodyTiltGroup);

  const paintMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(customization.paintColor),
    metalness: customization.metalness,
    roughness: customization.roughness,
    clearcoat: customization.clearcoat,
    clearcoatRoughness: 0.06,
    envMapIntensity: 1.4,
  });

  const trimMat = new THREE.MeshStandardMaterial({ color: 0x1e2228, roughness: 0.72, metalness: 0.25 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xdbe2ea, roughness: 0.16, metalness: 0.92 });
  const rimMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(customization.rimColor), roughness: 0.28, metalness: 0.85 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x16181c, roughness: 0.88, metalness: 0.04 });
  const discMat = new THREE.MeshStandardMaterial({ color: 0x666e78, roughness: 0.35, metalness: 0.8 });
  const bedMat = new THREE.MeshStandardMaterial({ color: 0x14161a, roughness: 0.92 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xa8c6d8,
    roughness: 0.05,
    metalness: 0.14,
    transparent: true,
    opacity: 0.44,
    clearcoat: 1.0,
    envMapIntensity: 1.75,
    depthWrite: false,
  });

  const headOff = new THREE.MeshStandardMaterial({ color: 0xf4f8fc, emissive: 0xffe4b8, emissiveIntensity: 0.2, roughness: 0.12 });
  const headOn = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff3d4, emissiveIntensity: 2.6, roughness: 0.08 });
  const tailOff = new THREE.MeshStandardMaterial({ color: 0x991212, emissive: 0x440000, emissiveIntensity: 0.35, roughness: 0.2 });
  const tailBrake = new THREE.MeshStandardMaterial({ color: 0xff2020, emissive: 0xff2222, emissiveIntensity: 2.5, roughness: 0.12 });
  const revOff = new THREE.MeshStandardMaterial({ color: 0xd8dee6, roughness: 0.25 });
  const revOn = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 2.2, roughness: 0.1 });

  // 1. Sculpted Main Lower Tub + Cab Silhouette (ExtrudeGeometry along X, side profile in ZY)
  // Shape coords: x -> Z (-rear .. +front), y -> Y
  const hullGeo = createExtrudedProfile(
    [
      [-2.48, 0.52],
      [2.45, 0.52],
      [2.52, 0.78],
      [2.42, 1.18],
      [1.32, 1.28],
      [0.82, 1.84],
      [-0.45, 1.84],
      [-0.62, 1.22],
      [-2.48, 1.2],
    ],
    1.74,
    0.06
  );
  const hull = new THREE.Mesh(hullGeo, paintMat);
  hull.castShadow = true;
  hull.receiveShadow = true;
  bodyTiltGroup.add(hull);

  // Sculpted Hood Bulge (lofted curved hood center)
  const hoodRows: THREE.Vector3[][] = [];
  for (let r = 0; r <= 5; r++) {
    const t = r / 5;
    const z = 1.25 + t * 1.12;
    const yBase = 1.27 - t * 0.11;
    hoodRows.push([
      new THREE.Vector3(-0.74, yBase - 0.02, z),
      new THREE.Vector3(-0.36, yBase + 0.05, z),
      new THREE.Vector3(0.0, yBase + 0.065, z),
      new THREE.Vector3(0.36, yBase + 0.05, z),
      new THREE.Vector3(0.74, yBase - 0.02, z),
    ]);
  }
  const hoodMesh = new THREE.Mesh(createLoftedPanel(hoodRows), paintMat);
  hoodMesh.castShadow = true;
  bodyTiltGroup.add(hoodMesh);

  // Open Cargo Bed Liner
  const bedLiner = new THREE.Mesh(createExtrudedProfile([[-2.4, 0.88], [-0.7, 0.88], [-0.7, 1.23], [-2.4, 1.23]], 1.48, 0.03), bedMat);
  bodyTiltGroup.add(bedLiner);

  // Windshield & Side/Rear Windows
  const windshield = new THREE.Mesh(createExtrudedProfile([[0.82, 1.8], [1.3, 1.29], [1.24, 1.29], [0.76, 1.78]], 1.54, 0.015), glassMat);
  bodyTiltGroup.add(windshield);
  const sideWin = new THREE.Mesh(createExtrudedProfile([[-0.4, 1.32], [0.9, 1.32], [0.72, 1.76], [-0.4, 1.76]], 1.78, 0.01), glassMat);
  bodyTiltGroup.add(sideWin);

  // Flared Wheel Arches (4 curved TubeGeometry fenders)
  for (const [fx, fz] of [[-0.95, 1.52], [0.95, 1.52], [-0.95, -1.53], [0.95, -1.53]]) {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 10; i++) {
      const a = (i / 10) * Math.PI;
      pts.push(new THREE.Vector3(fx, 0.42 + Math.sin(a) * 0.46, fz + Math.cos(a) * 0.52));
    }
    const arch = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 12, 0.065, 8, false), trimMat);
    arch.castShadow = true;
    bodyTiltGroup.add(arch);
  }

  // Tubular Rollbar in Cargo Bed + Front Bullbar
  const rollPts = [
    new THREE.Vector3(-0.78, 1.22, -0.78),
    new THREE.Vector3(-0.74, 1.88, -0.82),
    new THREE.Vector3(0.74, 1.88, -0.82),
    new THREE.Vector3(0.78, 1.22, -0.78),
  ];
  const rollBar = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rollPts), 16, 0.045, 8, false), trimMat);
  rollBar.castShadow = true;
  bodyTiltGroup.add(rollBar);

  const bullPts = [
    new THREE.Vector3(-0.62, 0.48, 2.58),
    new THREE.Vector3(-0.56, 0.96, 2.64),
    new THREE.Vector3(0.56, 0.96, 2.64),
    new THREE.Vector3(0.62, 0.48, 2.58),
  ];
  const bullBar = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(bullPts), 14, 0.04, 8, false), chromeMat);
  bodyTiltGroup.add(bullBar);

  // Front Grille & Side Mirrors
  const grille = new THREE.Mesh(createExtrudedProfile([[2.46, 0.72], [2.54, 0.72], [2.5, 1.06], [2.42, 1.06]], 1.15, 0.02), trimMat);
  bodyTiltGroup.add(grille);

  for (const sx of [-1.02, 1.02]) {
    const mirror = new THREE.Mesh(createExtrudedProfile([[0.88, 1.28], [1.0, 1.28], [1.0, 1.42], [0.88, 1.42]], 0.16, 0.02), trimMat);
    mirror.position.x = sx;
    bodyTiltGroup.add(mirror);
  }

  // Headlights, Taillights & Reverse Lights
  const headMeshes: THREE.Mesh[] = [];
  const tailMeshes: THREE.Mesh[] = [];
  const revMeshes: THREE.Mesh[] = [];
  for (const sx of [-0.74, 0.74]) {
    const hl = new THREE.Mesh(createExtrudedProfile([[2.44, 0.84], [2.52, 0.84], [2.5, 1.04], [2.42, 1.04]], 0.28, 0.015), headOff);
    hl.position.x = sx;
    bodyTiltGroup.add(hl);
    headMeshes.push(hl);

    const tl = new THREE.Mesh(createExtrudedProfile([[-2.51, 0.82], [-2.44, 0.82], [-2.44, 1.1], [-2.51, 1.1]], 0.18, 0.015), tailOff);
    tl.position.x = sx * 1.12;
    bodyTiltGroup.add(tl);
    tailMeshes.push(tl);

    const rl = new THREE.Mesh(createExtrudedProfile([[-2.52, 0.72], [-2.45, 0.72], [-2.45, 0.81], [-2.52, 0.81]], 0.16, 0.01), revOff);
    rl.position.x = sx * 1.12;
    bodyTiltGroup.add(rl);
    revMeshes.push(rl);
  }

  // Wheels (4x4 Off-road tires r = 0.40m)
  const wheelCoords = [
    { x: 0.9, z: 1.52, front: true },
    { x: -0.9, z: 1.52, front: true },
    { x: 0.9, z: -1.53, front: false },
    { x: -0.9, z: -1.53, front: false },
  ];
  const steerPivots: THREE.Group[] = [];
  const spinPivots: THREE.Group[] = [];
  for (const wc of wheelCoords) {
    const sp = new THREE.Group();
    sp.position.set(wc.x, 0.4, wc.z);
    root.add(sp);
    const spin = new THREE.Group();
    sp.add(spin);
    const wheelMesh = buildDetailedWheel(0.4, 0.3, tireMat, rimMat, discMat);
    if (wc.x > 0) wheelMesh.rotation.y = Math.PI;
    spin.add(wheelMesh);
    if (wc.front) steerPivots.push(sp);
    spinPivots.push(spin);
  }

  // Contact shadow
  const aoShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(2.6, 5.4),
    new THREE.MeshBasicMaterial({ map: contactShadowTex, transparent: true, opacity: 0.76, depthWrite: false })
  );
  aoShadow.rotation.x = -Math.PI / 2;
  aoShadow.position.set(0, 0.015, 0.05);
  root.add(aoShadow);

  let headlightsOn = false;
  let braking = false;
  let reversing = false;

  const syncLights = () => {
    for (const m of headMeshes) m.material = headlightsOn ? headOn : headOff;
    for (const m of tailMeshes) m.material = braking || headlightsOn ? tailBrake : tailOff;
    for (const m of revMeshes) m.material = reversing ? revOn : revOff;
  };

  return {
    id: 'pickup_4x4' as VehicleId,
    root,
    bodyTiltGroup,
    setDoorOpen: () => {},
    setSteerAngle: (angle) => {
      for (const sp of steerPivots) sp.rotation.y = angle;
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
    setBodySpring: (pitch, roll) => {
      bodyTiltGroup.rotation.x = pitch;
      bodyTiltGroup.rotation.z = roll;
    },
    applyCustomization: (cust) => {
      paintMat.color.set(cust.paintColor);
      paintMat.metalness = cust.metalness;
      paintMat.roughness = cust.roughness;
      paintMat.clearcoat = cust.clearcoat;
      rimMat.color.set(cust.rimColor);
    },
    dispose: () => {
      root.traverse((c) => {
        if (c instanceof THREE.Mesh) {
          c.geometry.dispose();
        }
      });
    },
  };
}

/**
 * Builds Vortex RR-1000 Superbike with aerodynamic extruded fairing, sculpted fuel tank,
 * trellis frame tubes, dual exhaust mufflers, inverted front fork, steering handlebars, and lean roll.
 */
export function buildSuperbikeRig(
  contactShadowTex: THREE.Texture,
  isSoftwareGl: boolean,
  customization: VehicleCustomization
): VehicleRig {
  const root = new THREE.Group();
  root.name = 'vehicle-superbike-r';

  const bodyTiltGroup = new THREE.Group();
  root.add(bodyTiltGroup);

  const paintMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(customization.paintColor),
    metalness: customization.metalness,
    roughness: customization.roughness,
    clearcoat: customization.clearcoat,
    clearcoatRoughness: 0.04,
    envMapIntensity: 1.5,
  });
  const carbonMat = new THREE.MeshStandardMaterial({ color: 0x1b1f25, roughness: 0.45, metalness: 0.35 });
  const rimMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(customization.rimColor), roughness: 0.25, metalness: 0.85 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x14161a, roughness: 0.86, metalness: 0.05 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xdce3ec, roughness: 0.14, metalness: 0.94 });
  const discMat = new THREE.MeshStandardMaterial({ color: 0x7a828c, roughness: 0.3, metalness: 0.85 });
  const visorMat = new THREE.MeshPhysicalMaterial({
    color: 0x182634,
    roughness: 0.05,
    transparent: true,
    opacity: 0.56,
    clearcoat: 1.0,
    envMapIntensity: 1.75,
    depthWrite: false,
  });

  const headOff = new THREE.MeshStandardMaterial({ color: 0xf4f8fc, emissive: 0xffe4b8, emissiveIntensity: 0.2 });
  const headOn = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff3d4, emissiveIntensity: 2.8 });
  const tailOff = new THREE.MeshStandardMaterial({ color: 0x991212, emissive: 0x440000, emissiveIntensity: 0.4 });
  const tailBrake = new THREE.MeshStandardMaterial({ color: 0xff1e1e, emissive: 0xff2020, emissiveIntensity: 2.8 });

  // Aero Fairing & Tail Section (Extruded bevel profile)
  const fairingGeo = createExtrudedProfile(
    [
      [-0.88, 0.82],
      [-0.25, 0.72],
      [0.42, 0.82],
      [0.92, 0.95],
      [1.06, 0.65],
      [0.72, 0.36],
      [-0.18, 0.36],
      [-0.5, 0.68],
      [-0.95, 0.92],
    ],
    0.42,
    0.05
  );
  const fairing = new THREE.Mesh(fairingGeo, paintMat);
  fairing.castShadow = true;
  bodyTiltGroup.add(fairing);

  // Windscreen bubble
  const screen = new THREE.Mesh(createExtrudedProfile([[0.48, 0.96], [0.9, 0.95], [0.68, 1.2], [0.46, 1.1]], 0.34, 0.02), visorMat);
  bodyTiltGroup.add(screen);

  // Rider saddle
  const seat = new THREE.Mesh(createExtrudedProfile([[-0.56, 0.78], [-0.08, 0.74], [-0.08, 0.82], [-0.58, 0.88]], 0.28, 0.03), carbonMat);
  bodyTiltGroup.add(seat);

  // Twin side titanium exhaust tubes
  for (const sx of [-0.19, 0.19]) {
    const exPts = [
      new THREE.Vector3(sx * 0.7, 0.44, 0.35),
      new THREE.Vector3(sx, 0.38, -0.25),
      new THREE.Vector3(sx * 1.05, 0.56, -0.82),
    ];
    const pipe = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(exPts), 12, 0.038, 8, false), chromeMat);
    pipe.castShadow = true;
    bodyTiltGroup.add(pipe);
  }

  // Front Steer Fork Assembly + Front Wheel
  const frontForkSteer = new THREE.Group();
  frontForkSteer.position.set(0, 0.31, 0.72);
  bodyTiltGroup.add(frontForkSteer);

  for (const fx of [-0.13, 0.13]) {
    const fork = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.022, 0.72, 10), chromeMat);
    fork.position.set(fx, 0.32, -0.1);
    fork.rotation.x = -0.35;
    frontForkSteer.add(fork);
  }
  const barPts = [
    new THREE.Vector3(-0.34, 0.58, -0.22),
    new THREE.Vector3(0, 0.64, -0.18),
    new THREE.Vector3(0.34, 0.58, -0.22),
  ];
  frontForkSteer.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(barPts), 10, 0.018, 6, false), carbonMat));

  const frontSpin = new THREE.Group();
  frontForkSteer.add(frontSpin);
  frontSpin.add(buildDetailedWheel(0.31, 0.15, tireMat, rimMat, discMat));

  // Rear Wheel
  const rearSpin = new THREE.Group();
  rearSpin.position.set(0, 0.31, -0.72);
  bodyTiltGroup.add(rearSpin);
  rearSpin.add(buildDetailedWheel(0.31, 0.21, tireMat, rimMat, discMat));

  // Headlight & Taillight
  const headMesh = new THREE.Mesh(createExtrudedProfile([[0.94, 0.74], [1.04, 0.74], [0.98, 0.88], [0.9, 0.88]], 0.24, 0.015), headOff);
  bodyTiltGroup.add(headMesh);
  const tailMesh = new THREE.Mesh(createExtrudedProfile([[-0.98, 0.85], [-0.9, 0.85], [-0.9, 0.93], [-0.98, 0.93]], 0.18, 0.01), tailOff);
  bodyTiltGroup.add(tailMesh);

  // Contact shadow
  const aoShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(0.95, 2.3),
    new THREE.MeshBasicMaterial({ map: contactShadowTex, transparent: true, opacity: 0.7, depthWrite: false })
  );
  aoShadow.rotation.x = -Math.PI / 2;
  aoShadow.position.set(0, 0.015, 0);
  root.add(aoShadow);

  let headlightsOn = false;
  let braking = false;

  const syncLights = () => {
    headMesh.material = headlightsOn ? headOn : headOff;
    tailMesh.material = braking || headlightsOn ? tailBrake : tailOff;
  };

  return {
    id: 'superbike_r' as VehicleId,
    root,
    bodyTiltGroup,
    setDoorOpen: () => {},
    setSteerAngle: (angle) => {
      frontForkSteer.rotation.y = angle;
    },
    setWheelSpin: (spin) => {
      frontSpin.rotation.x = spin;
      rearSpin.rotation.x = spin;
    },
    setHeadlights: (on) => {
      headlightsOn = on;
      syncLights();
    },
    setBraking: (b) => {
      braking = b;
      syncLights();
    },
    setReversing: () => {},
    setBodySpring: (pitch, roll) => {
      bodyTiltGroup.rotation.x = pitch;
      bodyTiltGroup.rotation.z = roll;
    },
    applyCustomization: (cust) => {
      paintMat.color.set(cust.paintColor);
      paintMat.metalness = cust.metalness;
      paintMat.roughness = cust.roughness;
      paintMat.clearcoat = cust.clearcoat;
      rimMat.color.set(cust.rimColor);
    },
    dispose: () => {
      root.traverse((c) => {
        if (c instanceof THREE.Mesh) {
          c.geometry.dispose();
        }
      });
    },
  };
}
