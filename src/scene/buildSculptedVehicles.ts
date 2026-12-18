import * as THREE from 'three';
import type { VehicleCustomization, VehicleId } from '../types/game';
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
  createSideExtrudeGeo,
  createTintedGlassMaterial,
  createTireMaterial,
} from './automotiveDetail';
import type { VehicleRig } from './vehicleLoader';

/**
 * Builds Titan Trail 4x4 Double-Cab Offroad Pickup Truck:
 * - Sculpted widebody lower tub with clean wheel-well arch liners (zero tire clipping)
 * - Full A/B/C pillars + recessed tinted glass over complete cabin interior
 * - Heavy honeycomb/chrome grille, steel winch bullbar, red tow hooks & aluminum skid plate
 * - Open cargo bed with ribs, sports rollbar + 4 LED offroad lamps, dual exhausts
 * - 35" knobby beadlock offroad wheels with ventilated brake rotors & stationary calipers
 */
export function buildPickup4x4Rig(
  contactShadowTex: THREE.Texture,
  anisotropy: number,
  isSoftwareGl: boolean,
  customization: VehicleCustomization
): VehicleRig {
  const root = new THREE.Group();
  root.name = 'vehicle-pickup-4x4';

  const bodyTiltGroup = new THREE.Group();
  root.add(bodyTiltGroup);

  const paintMat = createCarPaintMaterial(customization, isSoftwareGl);
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x171a1f, roughness: 0.68, metalness: 0.24 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xdce3ec, roughness: 0.15, metalness: 0.92, envMapIntensity: 1.4 });
  const rimMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(customization.rimColor), roughness: 0.26, metalness: 0.85, envMapIntensity: 1.3 });
  const tireMat = createTireMaterial(anisotropy);
  const rotorMat = createRotorMaterial(anisotropy);
  const carbonMat = createCarbonMaterial(anisotropy);
  const bedMat = new THREE.MeshStandardMaterial({ color: 0x131519, roughness: 0.92, metalness: 0.08 });
  const redHookMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.35, metalness: 0.45 });
  const glassMat = createTintedGlassMaterial();

  const headOff = new THREE.MeshStandardMaterial({ color: 0xf4f8fc, emissive: 0xffe4b8, emissiveIntensity: 0.2, roughness: 0.12 });
  const headOn = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff3d4, emissiveIntensity: 2.8, roughness: 0.06 });
  const tailOff = new THREE.MeshStandardMaterial({ color: 0x991212, emissive: 0x440000, emissiveIntensity: 0.35, roughness: 0.18 });
  const tailBrake = new THREE.MeshStandardMaterial({ color: 0xff2020, emissive: 0xff2222, emissiveIntensity: 2.6, roughness: 0.1 });
  const revOff = new THREE.MeshStandardMaterial({ color: 0xd8dee6, roughness: 0.25 });
  const revOn = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 2.3, roughness: 0.1 });

  const hw = 1.02;
  const wfZ = 1.54;
  const wrZ = -1.52;
  const wheelR = 0.405;
  const trackHalfW = 0.91;

  // 1. Narrow Structural Underframe Chassis (cleanly inside wheels)
  const frame = new THREE.Mesh(
    createSideExtrudeGeo(
      [
        [-2.48, 0.46],
        [2.48, 0.46],
        [2.52, 0.78],
        [-2.5, 0.78],
      ],
      (trackHalfW - 0.18) * 2,
      0.04,
      2
    ),
    trimMat
  );
  frame.castShadow = true;
  bodyTiltGroup.add(frame);

  // 2. Sculpted Doors + Mid Body + Front Fender Overhang + Rear Bed Sides
  // Cab side doors between front & rear wheel wells
  const cabBody = new THREE.Mesh(
    createSideExtrudeGeo(
      [
        [wrZ + 0.52, 0.48],
        [wfZ - 0.52, 0.48],
        [wfZ - 0.48, 1.28],
        [wrZ + 0.48, 1.28],
      ],
      hw * 1.94,
      0.055,
      3
    ),
    paintMat
  );
  cabBody.castShadow = true;
  cabBody.receiveShadow = true;
  bodyTiltGroup.add(cabBody);

  // Front nose & fenders
  const frontNose = new THREE.Mesh(
    createSideExtrudeGeo(
      [
        [wfZ + 0.46, 0.52],
        [2.52, 0.58],
        [2.55, 1.18],
        [wfZ + 0.44, 1.26],
      ],
      hw * 1.94,
      0.055,
      3
    ),
    paintMat
  );
  frontNose.castShadow = true;
  bodyTiltGroup.add(frontNose);

  // Front fender brow arching cleanly over front wheel well (rear wheels have bed sidewalls)
  const frontBrow = new THREE.Mesh(
    createSideExtrudeGeo(
      [
        [wfZ - 0.56, 0.92],
        [wfZ + 0.56, 0.92],
        [wfZ + 0.5, 1.27],
        [wfZ - 0.5, 1.27],
      ],
      hw * 1.94,
      0.045,
      3
    ),
    paintMat
  );
  frontBrow.castShadow = true;
  bodyTiltGroup.add(frontBrow);

  // Rear Bed Quarter Sides + Tailgate (leaving open cargo bed hollow!)
  for (const side of [-1, 1]) {
    const bedWall = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.62, 1.92), paintMat);
    bedWall.position.set(side * (hw - 0.12), 0.99, -1.55);
    bedWall.castShadow = true;
    bedWall.receiveShadow = true;
    bodyTiltGroup.add(bedWall);
  }
  const tailgate = new THREE.Mesh(new THREE.BoxGeometry(hw * 1.9, 0.58, 0.14), paintMat);
  tailgate.position.set(0, 0.98, -2.47);
  tailgate.castShadow = true;
  bodyTiltGroup.add(tailgate);

  const tailgateHandle = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.08, 0.05), trimMat);
  tailgateHandle.position.set(0, 1.14, -2.54);
  bodyTiltGroup.add(tailgateHandle);

  // Open Bed Floor & Protective Ribs
  const bedFloor = new THREE.Mesh(new THREE.BoxGeometry(hw * 1.62, 0.08, 1.88), bedMat);
  bedFloor.position.set(0, 0.78, -1.5);
  bodyTiltGroup.add(bedFloor);
  for (let rx = -0.65; rx <= 0.66; rx += 0.18) {
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.025, 1.8), trimMat);
    rib.position.set(rx, 0.825, -1.5);
    bodyTiltGroup.add(rib);
  }

  // Bolted Widebody Offroad Fender Flares + Inner Wheel Liners
  for (const side of [-1, 1]) {
    for (const wz of [wfZ, wrZ]) {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 14; i++) {
        const a = (i / 14) * Math.PI;
        pts.push(new THREE.Vector3(side * (hw * 0.99), wheelR + 0.04 + Math.sin(a) * 0.49, wz + Math.cos(a) * 0.53));
      }
      const arch = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.068, 8, false), trimMat);
      arch.castShadow = true;
      bodyTiltGroup.add(arch);

      const linerGeo = new THREE.CylinderGeometry(0.48, 0.48, 0.36, 16, 1, true, 0, Math.PI);
      linerGeo.rotateZ(Math.PI / 2);
      const linerMat = trimMat.clone();
      linerMat.side = THREE.DoubleSide;
      const liner = new THREE.Mesh(linerGeo, linerMat);
      liner.position.set(side * (hw * 0.82), wheelR + 0.04, wz);
      bodyTiltGroup.add(liner);
    }

    // Aluminum Rock Sliders / Side Step Bars + Door Handles
    const step = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.05, 1.92), trimMat);
    step.position.set(side * (hw * 1.02), 0.45, 0.25);
    const stepPlate = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.015, 1.75), chromeMat);
    stepPlate.position.set(side * (hw * 1.02), 0.48, 0.25);
    bodyTiltGroup.add(step, stepPlate);

    for (const hz of [0.58, -0.18]) {
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.035, 0.16), trimMat);
      handle.position.set(side * (hw * 0.98), 1.15, hz);
      bodyTiltGroup.add(handle);
    }
  }

  // 3. Sculpted Lofted Hood with Power Dome
  const hoodRows: THREE.Vector3[][] = [];
  for (let r = 0; r <= 6; r++) {
    const t = r / 6;
    const z = THREE.MathUtils.lerp(1.22, 2.5, t);
    const yEdge = THREE.MathUtils.lerp(1.28, 1.17, t);
    const bulge = Math.sin(t * Math.PI) * 0.065;
    const w = hw * (0.94 - t * 0.06);
    hoodRows.push([
      new THREE.Vector3(-w, yEdge - 0.02, z),
      new THREE.Vector3(-w * 0.5, yEdge + 0.03 + bulge * 0.5, z),
      new THREE.Vector3(0, yEdge + 0.055 + bulge, z),
      new THREE.Vector3(w * 0.5, yEdge + 0.03 + bulge * 0.5, z),
      new THREE.Vector3(w, yEdge - 0.02, z),
    ]);
  }
  bodyTiltGroup.add(createLoftedMesh(hoodRows, paintMat));

  // 4. Full Truck Cabin Interior + Double-Cab Greenhouse (A/B/C Pillars + Tinted Glass)
  const cabin = buildFullCabinInterior(bodyTiltGroup, {
    cabinWidth: hw * 1.56,
    floorY: 0.72,
    dashZ: 1.12,
    frontSeatZ: 0.22,
    rearSeatZ: -0.35,
    driverX: 0.4,
    wheelScale: 1.05,
    style: 'suv',
  });

  const roofW = hw * 1.56;
  const roofRows: THREE.Vector3[][] = [];
  for (let r = 0; r <= 4; r++) {
    const t = r / 4;
    const z = THREE.MathUtils.lerp(-0.52, 0.76, t);
    roofRows.push([
      new THREE.Vector3(-roofW * 0.5, 1.84, z),
      new THREE.Vector3(-roofW * 0.25, 1.87, z),
      new THREE.Vector3(0, 1.88, z),
      new THREE.Vector3(roofW * 0.25, 1.87, z),
      new THREE.Vector3(roofW * 0.5, 1.84, z),
    ]);
  }
  bodyTiltGroup.add(createLoftedMesh(roofRows, paintMat));

  // Rear cab bulkhead behind rear seats
  const rearBulkhead = new THREE.Mesh(new THREE.BoxGeometry(roofW * 0.96, 0.58, 0.08), paintMat);
  rearBulkhead.position.set(0, 1.54, -0.54);
  bodyTiltGroup.add(rearBulkhead);
  const rearCabWindow = new THREE.Mesh(new THREE.BoxGeometry(roofW * 0.72, 0.4, 0.09), glassMat);
  rearCabWindow.position.set(0, 1.58, -0.54);
  bodyTiltGroup.add(rearCabWindow);

  // Windshield
  const wsRows: THREE.Vector3[][] = [
    [
      new THREE.Vector3(-hw * 0.86, 1.28, 1.24),
      new THREE.Vector3(0, 1.31, 1.28),
      new THREE.Vector3(hw * 0.86, 1.28, 1.24),
    ],
    [
      new THREE.Vector3(-roofW * 0.49, 1.84, 0.76),
      new THREE.Vector3(0, 1.87, 0.8),
      new THREE.Vector3(roofW * 0.49, 1.84, 0.76),
    ],
  ];
  bodyTiltGroup.add(createLoftedMesh(wsRows, glassMat, true));

  // A, B, C Pillars + Side Windows + Mirrors
  for (const side of [-1, 1] as const) {
    const aPts = [
      new THREE.Vector3(side * hw * 0.86, 1.26, 1.22),
      new THREE.Vector3(side * roofW * 0.49, 1.84, 0.76),
    ];
    bodyTiltGroup.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(aPts), 6, 0.04, 8, false), trimMat));

    const bPts = [
      new THREE.Vector3(side * hw * 0.84, 1.26, 0.04),
      new THREE.Vector3(side * roofW * 0.5, 1.84, 0.04),
    ];
    bodyTiltGroup.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(bPts), 4, 0.038, 8, false), trimMat));

    const cPts = [
      new THREE.Vector3(side * hw * 0.86, 1.26, -0.54),
      new THREE.Vector3(side * roofW * 0.5, 1.84, -0.52),
    ];
    bodyTiltGroup.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(cPts), 4, 0.052, 8, false), paintMat));

    const sWinRows: THREE.Vector3[][] = [
      [
        new THREE.Vector3(side * hw * 0.86, 1.28, 1.18),
        new THREE.Vector3(side * hw * 0.86, 1.28, -0.5),
      ],
      [
        new THREE.Vector3(side * roofW * 0.49, 1.83, 0.72),
        new THREE.Vector3(side * roofW * 0.49, 1.83, -0.48),
      ],
    ];
    bodyTiltGroup.add(createLoftedMesh(sWinRows, glassMat, true));

    bodyTiltGroup.add(buildWingMirror(side, side * (hw * 1.02), 1.32, 1.02, trimMat, trimMat, chromeMat));
  }

  // 5. Heavy Front Grille, Steel Winch Bumper, Red Tow Hooks & Bullbar
  const grilleHousing = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.42, 0.08), trimMat);
  grilleHousing.position.set(0, 0.96, 2.56);
  bodyTiltGroup.add(grilleHousing);
  for (const gy of [0.84, 0.96, 1.08]) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.038, 0.045), chromeMat);
    bar.position.set(0, gy, 2.595);
    bodyTiltGroup.add(bar);
  }

  const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(hw * 1.98, 0.22, 0.18), trimMat);
  frontBumper.position.set(0, 0.62, 2.58);
  const skidPlate = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.22, 0.26), chromeMat);
  skidPlate.position.set(0, 0.46, 2.48);
  skidPlate.rotation.x = 0.55;
  bodyTiltGroup.add(frontBumper, skidPlate);

  for (const hx of [-0.46, 0.46]) {
    const hook = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.018, 8, 14), redHookMat);
    hook.rotation.y = Math.PI / 2;
    hook.position.set(hx, 0.5, 2.66);
    bodyTiltGroup.add(hook);
  }

  const bullPts = [
    new THREE.Vector3(-0.62, 0.68, 2.66),
    new THREE.Vector3(-0.56, 1.08, 2.7),
    new THREE.Vector3(0.56, 1.08, 2.7),
    new THREE.Vector3(0.62, 0.68, 2.66),
  ];
  bodyTiltGroup.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(bullPts), 14, 0.038, 8, false), trimMat));

  // Cargo Bed Sports Rollbar + 4 Roof Offroad LED Floodlights
  const rollPts = [
    new THREE.Vector3(-0.84, 1.28, -0.7),
    new THREE.Vector3(-0.76, 1.96, -0.74),
    new THREE.Vector3(0.76, 1.96, -0.74),
    new THREE.Vector3(0.84, 1.28, -0.7),
  ];
  const rollBar = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rollPts), 16, 0.048, 8, false), trimMat);
  rollBar.castShadow = true;
  bodyTiltGroup.add(rollBar);

  const headMeshes: THREE.Mesh[] = [];
  const tailMeshes: THREE.Mesh[] = [];
  const revMeshes: THREE.Mesh[] = [];

  for (const lx of [-0.48, -0.16, 0.16, 0.48]) {
    const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.08, 12), trimMat);
    pod.rotation.x = Math.PI / 2;
    pod.position.set(lx, 2.04, -0.72);
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.02, 12), headOff);
    lens.rotation.x = Math.PI / 2;
    lens.position.set(lx, 2.04, -0.67);
    bodyTiltGroup.add(pod, lens);
    headMeshes.push(lens);
  }

  // Projector Headlights & LED Taillights
  for (const side of [-1, 1] as const) {
    const hl = buildProjectorHeadlight(side, 0.34, 0.2, 0.1, trimMat, chromeMat, glassMat, headOff);
    hl.group.position.set(side * 0.78, 0.96, 2.555);
    hl.group.rotation.y = side * -0.1;
    bodyTiltGroup.add(hl.group);
    headMeshes.push(...hl.drlMeshes, ...hl.projectorMeshes);

    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.28, 0.06), tailOff);
    tl.position.set(side * 0.9, 1.0, -2.52);
    const rl = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.09, 0.06), revOff);
    rl.position.set(side * 0.9, 0.8, -2.52);
    bodyTiltGroup.add(tl, rl);
    tailMeshes.push(tl);
    revMeshes.push(rl);
  }

  // Rear Bumper & Dual Exhausts
  const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(hw * 1.98, 0.2, 0.16), trimMat);
  rearBumper.position.set(0, 0.56, -2.54);
  bodyTiltGroup.add(rearBumper);
  buildExhaustTips(bodyTiltGroup, [-0.66, 0.66], 0.44, -2.52, 0.052, chromeMat, bedMat);

  // 6. 4 Heavy 35" Off-Road Wheels + Rotors + Red Calipers
  const wheelCoords = [
    { x: trackHalfW, z: wfZ, front: true, left: true },
    { x: -trackHalfW, z: wfZ, front: true, left: false },
    { x: trackHalfW, z: wrZ, front: false, left: true },
    { x: -trackHalfW, z: wrZ, front: false, left: false },
  ];
  const steerPivots: THREE.Group[] = [];
  const spinPivots: THREE.Group[] = [];
  for (const wc of wheelCoords) {
    const wAsm = buildProWheelAssembly({
      radius: wheelR,
      width: 0.32,
      rimStyle: 'offroad_beadlock',
      isLeft: wc.left,
      caliperColor: 0xd91c1c,
      tireMat,
      rimMat,
      rotorMat,
      darkTrimMat: trimMat,
      chromeMat,
    });
    wAsm.steerGroup.position.set(wc.x, wheelR, wc.z);
    root.add(wAsm.steerGroup);
    if (wc.front) steerPivots.push(wAsm.steerGroup);
    spinPivots.push(wAsm.spinGroup);
  }

  const aoShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(2.7, 5.5),
    new THREE.MeshBasicMaterial({ map: contactShadowTex, transparent: true, opacity: 0.78, depthWrite: false })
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
        if (c instanceof THREE.Mesh) c.geometry.dispose();
      });
      headOn.dispose();
      tailBrake.dispose();
      revOn.dispose();
    },
  };
}

/**
 * Builds Vortex RR-1000 Superbike with multi-layered aero fairings, downforce winglets,
 * sculpted fuel tank, exposed crankcase & radiator, USD gold forks, clip-on bars,
 * rear swingarm + chain/sprocket, twin titanium exhausts, and grooved sport wheels.
 */
export function buildSuperbikeRig(
  contactShadowTex: THREE.Texture,
  anisotropy: number,
  isSoftwareGl: boolean,
  customization: VehicleCustomization
): VehicleRig {
  const root = new THREE.Group();
  root.name = 'vehicle-superbike-r';

  const bodyTiltGroup = new THREE.Group();
  root.add(bodyTiltGroup);

  const paintMat = createCarPaintMaterial(customization, isSoftwareGl);
  const carbonMat = createCarbonMaterial(anisotropy);
  const rimMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(customization.rimColor), roughness: 0.22, metalness: 0.88, envMapIntensity: 1.4 });
  const tireMat = createTireMaterial(anisotropy);
  const rotorMat = createRotorMaterial(anisotropy);
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xdce3ec, roughness: 0.14, metalness: 0.94, envMapIntensity: 1.4 });
  const goldForkMat = new THREE.MeshStandardMaterial({ color: 0xd4a438, roughness: 0.2, metalness: 0.88, envMapIntensity: 1.4 });
  const engineMat = new THREE.MeshStandardMaterial({ color: 0x20242b, roughness: 0.55, metalness: 0.65 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x15181d, roughness: 0.72, metalness: 0.2 });
  const visorMat = createTintedGlassMaterial();

  const headOff = new THREE.MeshStandardMaterial({ color: 0xf4f8fc, emissive: 0xffe4b8, emissiveIntensity: 0.22 });
  const headOn = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff3d4, emissiveIntensity: 2.9 });
  const tailOff = new THREE.MeshStandardMaterial({ color: 0x991212, emissive: 0x440000, emissiveIntensity: 0.4 });
  const tailBrake = new THREE.MeshStandardMaterial({ color: 0xff1e1e, emissive: 0xff2020, emissiveIntensity: 2.9 });

  // 1. Exposed Twin-Spar Aluminum Frame + V4 Engine Block + Radiator
  const engineBlock = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.3, 0.44), engineMat);
  engineBlock.position.set(0, 0.45, 0.08);
  const bellyPan = new THREE.Mesh(
    createSideExtrudeGeo([[-0.18, 0.24], [0.54, 0.27], [0.64, 0.43], [-0.14, 0.38]], 0.22, 0.03, 2),
    carbonMat
  );
  for (const sx of [-0.145, 0.145]) {
    const sparPts = [
      new THREE.Vector3(sx * 0.85, 0.56, -0.2),
      new THREE.Vector3(sx, 0.68, 0.22),
      new THREE.Vector3(sx * 0.9, 0.78, 0.55),
    ];
    bodyTiltGroup.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(sparPts), 8, 0.022, 8, false), chromeMat));
  }
  const radiator = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.22, 0.05), chromeMat);
  radiator.position.set(0, 0.53, 0.44);
  radiator.rotation.x = 0.28;
  bodyTiltGroup.add(engineBlock, bellyPan, radiator);

  // 2. Sculpted Multi-Panel 3D Lofted Aero Nose Cone, Swept Side Cowls & Downforce Winglets
  const noseRows: THREE.Vector3[][] = [];
  for (let r = 0; r <= 7; r++) {
    const t = r / 7; // 0 = rear behind forks (z=0.42), 1 = pointed ram-air nose tip (z=1.12)
    const z = THREE.MathUtils.lerp(0.42, 1.12, t);
    const halfW = (0.21 - t * 0.155) * (1 - 0.15 * Math.pow(t, 2));
    const yBot = THREE.MathUtils.lerp(0.58, 0.74, Math.pow(t, 0.7));
    const yMid = THREE.MathUtils.lerp(0.84, 0.79, t * 0.85);
    const yTop = THREE.MathUtils.lerp(0.96, 0.83, Math.pow(t, 1.1));
    noseRows.push([
      new THREE.Vector3(0, yBot, z),
      new THREE.Vector3(-halfW * 0.78, yBot + 0.04, z),
      new THREE.Vector3(-halfW, yMid, z),
      new THREE.Vector3(-halfW * 0.65, yTop - 0.02, z),
      new THREE.Vector3(0, yTop, z),
      new THREE.Vector3(halfW * 0.65, yTop - 0.02, z),
      new THREE.Vector3(halfW, yMid, z),
      new THREE.Vector3(halfW * 0.78, yBot + 0.04, z),
      new THREE.Vector3(0, yBot, z),
    ]);
  }
  const noseCowl = createLoftedMesh(noseRows, paintMat, true);
  noseCowl.castShadow = true;
  noseCowl.receiveShadow = true;
  bodyTiltGroup.add(noseCowl);

  // Ram-air intake duct in the nose cone tip
  const ramIntake = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.05, 0.06), carbonMat);
  ramIntake.position.set(0, 0.77, 1.09);
  bodyTiltGroup.add(ramIntake);

  for (const side of [-1, 1]) {
    // Sleek swept shark-gill upper side fairing (exposing lower engine & frame)
    const sideRows: THREE.Vector3[][] = [];
    for (let r = 0; r <= 4; r++) {
      const t = r / 4;
      const z = THREE.MathUtils.lerp(0.18, 0.74, t);
      const yLow = THREE.MathUtils.lerp(0.64, 0.44, Math.pow(t, 0.8));
      const yTop = THREE.MathUtils.lerp(0.84, 0.78, t);
      const bulge = Math.sin(t * Math.PI) * 0.025;
      const xBase = side * (0.165 + bulge);
      sideRows.push(
        side > 0
          ? [
              new THREE.Vector3(xBase * 0.9, yTop, z),
              new THREE.Vector3(xBase, (yLow + yTop) * 0.52, z),
              new THREE.Vector3(xBase * 0.84, yLow, z),
            ]
          : [
              new THREE.Vector3(xBase * 0.84, yLow, z),
              new THREE.Vector3(xBase, (yLow + yTop) * 0.52, z),
              new THREE.Vector3(xBase * 0.9, yTop, z),
            ]
      );
    }
    const sideFairing = createLoftedMesh(sideRows, paintMat, true);
    sideFairing.castShadow = true;

    // MotoGP Aero Downforce Winglet
    const winglet = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.022, 0.15), carbonMat);
    winglet.position.set(side * 0.2, 0.75, 0.76);
    winglet.rotation.z = side * -0.18;
    winglet.rotation.y = side * -0.22;
    bodyTiltGroup.add(sideFairing, winglet);
  }

  // Sculpted Lofted Fuel Tank (wide at shoulders, narrow knee grip recess at rear) + Billet Cap
  const tankRows: THREE.Vector3[][] = [];
  for (let r = 0; r <= 6; r++) {
    const t = r / 6; // -0.22 -> 0.5
    const z = THREE.MathUtils.lerp(-0.22, 0.5, t);
    const widthProfile = Math.sin(Math.pow(t, 0.75) * Math.PI * 0.88 + 0.18);
    const hw = 0.095 + widthProfile * 0.115;
    const yBot = THREE.MathUtils.lerp(0.75, 0.78, t);
    const yPeak = THREE.MathUtils.lerp(0.84, 1.01, Math.sin(t * Math.PI * 0.75));
    tankRows.push([
      new THREE.Vector3(0, yBot, z),
      new THREE.Vector3(-hw * 0.85, yBot + 0.04, z),
      new THREE.Vector3(-hw, (yBot + yPeak) * 0.52, z),
      new THREE.Vector3(-hw * 0.55, yPeak - 0.015, z),
      new THREE.Vector3(0, yPeak, z),
      new THREE.Vector3(hw * 0.55, yPeak - 0.015, z),
      new THREE.Vector3(hw, (yBot + yPeak) * 0.52, z),
      new THREE.Vector3(hw * 0.85, yBot + 0.04, z),
      new THREE.Vector3(0, yBot, z),
    ]);
  }
  const fuelTank = createLoftedMesh(tankRows, paintMat, true);
  fuelTank.castShadow = true;
  const fuelCap = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.045, 0.02, 12), chromeMat);
  fuelCap.position.set(0, 1.0, 0.22);
  bodyTiltGroup.add(fuelTank, fuelCap);

  // Curved Double-Bubble Tinted Aero Windscreen
  const screenRows: THREE.Vector3[][] = [];
  for (let r = 0; r <= 4; r++) {
    const t = r / 4; // 0 = top trailing edge (z=0.52), 1 = nose cone seam (z=0.98)
    const z = THREE.MathUtils.lerp(0.52, 0.98, t);
    const sw = THREE.MathUtils.lerp(0.16, 0.11, t);
    const ySide = THREE.MathUtils.lerp(1.13, 0.84, Math.pow(t, 0.9));
    const yCrown = ySide + THREE.MathUtils.lerp(0.08, 0.03, t);
    screenRows.push([
      new THREE.Vector3(-sw, ySide, z),
      new THREE.Vector3(-sw * 0.48, yCrown - 0.01, z),
      new THREE.Vector3(0, yCrown, z),
      new THREE.Vector3(sw * 0.48, yCrown - 0.01, z),
      new THREE.Vector3(sw, ySide, z),
    ]);
  }
  bodyTiltGroup.add(createLoftedMesh(screenRows, visorMat, true));

  // Stepped Alcantara Rider Saddle + Tapered Lofted MotoGP Tail Section
  const riderSeat = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.07, 0.38), trimMat);
  riderSeat.position.set(0, 0.79, -0.26);
  const tailRows: THREE.Vector3[][] = [];
  for (let r = 0; r <= 5; r++) {
    const t = r / 5; // 0 = sharp rear tail tip (z=-1.04), 1 = seat join (z=-0.4)
    const z = THREE.MathUtils.lerp(-1.04, -0.4, t);
    const tw = THREE.MathUtils.lerp(0.055, 0.155, Math.pow(t, 0.65));
    const yBot = THREE.MathUtils.lerp(0.91, 0.77, t);
    const yTop = THREE.MathUtils.lerp(0.98, 0.88, t);
    tailRows.push([
      new THREE.Vector3(0, yBot, z),
      new THREE.Vector3(-tw * 0.8, yBot + 0.02, z),
      new THREE.Vector3(-tw, (yBot + yTop) * 0.5, z),
      new THREE.Vector3(-tw * 0.6, yTop - 0.01, z),
      new THREE.Vector3(0, yTop, z),
      new THREE.Vector3(tw * 0.6, yTop - 0.01, z),
      new THREE.Vector3(tw, (yBot + yTop) * 0.5, z),
      new THREE.Vector3(tw * 0.8, yBot + 0.02, z),
      new THREE.Vector3(0, yBot, z),
    ]);
  }
  const tailCowl = createLoftedMesh(tailRows, paintMat, true);
  tailCowl.castShadow = true;
  bodyTiltGroup.add(riderSeat, tailCowl);

  // Cast Aluminum Rear Swingarm + Sprocket + Gold Chain
  for (const sx of [-0.14, 0.14]) {
    const swingArm = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.085, 0.68), chromeMat);
    swingArm.position.set(sx, 0.34, -0.44);
    bodyTiltGroup.add(swingArm);
  }
  const sprocket = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.02, 16), goldForkMat);
  sprocket.rotation.z = Math.PI / 2;
  sprocket.position.set(-0.13, 0.31, -0.74);
  bodyTiltGroup.add(sprocket);

  // Twin Titanium Megaphone Exhausts
  for (const sx of [-0.17, 0.17]) {
    const exPts = [
      new THREE.Vector3(sx * 0.72, 0.34, 0.2),
      new THREE.Vector3(sx, 0.32, -0.25),
      new THREE.Vector3(sx * 1.04, 0.52, -0.82),
    ];
    const pipe = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(exPts), 14, 0.034, 10, false), chromeMat);
    pipe.castShadow = true;
    const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.036, 0.22, 12), carbonMat);
    tip.rotation.x = Math.PI / 2 - 0.32;
    tip.position.set(sx * 1.04, 0.54, -0.84);
    bodyTiltGroup.add(pipe, tip);
  }

  // 3. Inverted Gold USD Front Forks + Triple Clamp + Clip-On Bars + TFT Dash + Front Wheel
  const frontForkSteer = new THREE.Group();
  frontForkSteer.position.set(0, 0.31, 0.74);
  bodyTiltGroup.add(frontForkSteer);

  for (const fx of [-0.125, 0.125]) {
    const upperFork = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.44, 10), goldForkMat);
    upperFork.position.set(fx, 0.44, -0.14);
    upperFork.rotation.x = -0.35;
    const lowerStanchion = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.021, 0.38, 10), chromeMat);
    lowerStanchion.position.set(fx, 0.18, -0.04);
    lowerStanchion.rotation.x = -0.35;
    frontForkSteer.add(upperFork, lowerStanchion);
  }

  const tripleClamp = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.03, 0.1), trimMat);
  tripleClamp.position.set(0, 0.62, -0.21);
  const tftDash = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, 0.08, 0.025),
    new THREE.MeshStandardMaterial({ color: 0x0f2738, emissive: 0x1fb8c9, emissiveIntensity: 0.75 })
  );
  tftDash.position.set(0, 0.68, -0.13);
  tftDash.rotation.x = -0.55;
  frontForkSteer.add(tripleClamp, tftDash);

  // Clip-on handlebars + levers
  const barPts = [
    new THREE.Vector3(-0.34, 0.59, -0.25),
    new THREE.Vector3(-0.14, 0.63, -0.21),
    new THREE.Vector3(0.14, 0.63, -0.21),
    new THREE.Vector3(0.34, 0.59, -0.25),
  ];
  frontForkSteer.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(barPts), 12, 0.016, 8, false), trimMat));

  // Front Wheel (Twin Front Rotors + Gold Radial Calipers)
  const frontW = buildProWheelAssembly({
    radius: 0.31,
    width: 0.15,
    rimStyle: 'moto_3spoke',
    isLeft: true,
    caliperColor: 0xd49b2a,
    hasTwinCalipers: true,
    tireMat,
    rimMat,
    rotorMat,
    darkTrimMat: trimMat,
    chromeMat,
  });
  frontForkSteer.add(frontW.steerGroup);

  // Carbon Front Mudguard Fender mounted to steering forks
  const frontFenderGeo = new THREE.CylinderGeometry(0.335, 0.335, 0.17, 14, 1, true, -0.55, 1.25);
  frontFenderGeo.rotateZ(Math.PI / 2);
  const carbonDouble = carbonMat.clone();
  carbonDouble.side = THREE.DoubleSide;
  const frontFender = new THREE.Mesh(frontFenderGeo, carbonDouble);
  frontForkSteer.add(frontFender);

  // Rear Wheel (Wide 190-section slick + rotor + caliper)
  const rearW = buildProWheelAssembly({
    radius: 0.31,
    width: 0.22,
    rimStyle: 'moto_3spoke',
    isLeft: false,
    caliperColor: 0xd49b2a,
    tireMat,
    rimMat,
    rotorMat,
    darkTrimMat: trimMat,
    chromeMat,
  });
  rearW.steerGroup.position.set(0, 0.31, -0.74);
  bodyTiltGroup.add(rearW.steerGroup);

  // Twin Angular Projector Headlights & Tail Blade
  const headMeshes: THREE.Mesh[] = [];
  for (const sx of [-0.068, 0.068]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.045, 0.045), headOff);
    hl.position.set(sx, 0.79, 1.045);
    hl.rotation.z = sx > 0 ? 0.18 : -0.18;
    hl.rotation.y = sx > 0 ? 0.25 : -0.25;
    bodyTiltGroup.add(hl);
    headMeshes.push(hl);
  }
  const tailMesh = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.04, 0.045), tailOff);
  tailMesh.position.set(0, 0.945, -1.03);
  bodyTiltGroup.add(tailMesh);

  const aoShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.05, 2.35),
    new THREE.MeshBasicMaterial({ map: contactShadowTex, transparent: true, opacity: 0.72, depthWrite: false })
  );
  aoShadow.rotation.x = -Math.PI / 2;
  aoShadow.position.set(0, 0.015, 0);
  root.add(aoShadow);

  let headlightsOn = false;
  let braking = false;

  const syncLights = () => {
    for (const m of headMeshes) m.material = headlightsOn ? headOn : headOff;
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
      frontW.spinGroup.rotation.x = spin;
      rearW.spinGroup.rotation.x = spin;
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
        if (c instanceof THREE.Mesh) c.geometry.dispose();
      });
      headOn.dispose();
      tailBrake.dispose();
    },
  };
}
