import * as THREE from 'three';
import {
  attachArchitecturalCornerAO,
  createCornerGradientAOMaterial,
} from './ambientOcclusion';
import {
  createCourtyardTileTextures,
  createFoamSheetTexture,
  createHouseWallTextures,
  createSatelliteDishTexture,
  createStuccoWallTextures,
} from './proceduralTextures';

export interface CourtyardEnvironmentRig {
  root: THREE.Group;
  wallCollidersForCamera: THREE.Object3D[];
  setGateOpen: (amount: number) => void;
  updateFoliage: (elapsed: number, camX?: number, camZ?: number) => void;
}

export function buildCourtyard(anisotropy: number): CourtyardEnvironmentRig {
  const root = new THREE.Group();
  root.name = 'courtyard-environment';
  const wallCollidersForCamera: THREE.Object3D[] = [];

  // --- Textures & Materials ---
  const tileTextures = createCourtyardTileTextures(anisotropy);
  const courtyardFloorMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: tileTextures.map,
    normalMap: tileTextures.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: tileTextures.roughnessMap,
    roughness: 0.9,
    metalness: 0.02,
  });

  const houseTextures = createHouseWallTextures(anisotropy);
  const houseWallMat = attachArchitecturalCornerAO(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: houseTextures.map,
      normalMap: houseTextures.normalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughness: 0.85,
      metalness: 0.02,
    }),
    { minAo: 0.56, baseFadeUv: 0.24, topCreaseStrength: 0.12, edgeCreaseStrength: 0.08, variantId: 'cy-house' }
  );

  const stuccoTextures = createStuccoWallTextures(anisotropy);
  const stuccoWallMat = attachArchitecturalCornerAO(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: stuccoTextures.map,
      normalMap: stuccoTextures.normalMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughness: 0.92,
      metalness: 0.0,
    }),
    { minAo: 0.58, baseFadeUv: 0.28, edgeCreaseStrength: 0.08, variantId: 'cy-stucco' }
  );

  const whiteMetalMat = new THREE.MeshStandardMaterial({
    color: 0xdcdfe3,
    roughness: 0.38,
    metalness: 0.42,
  });

  const darkStoneMat = new THREE.MeshStandardMaterial({
    color: 0x1e2125,
    roughness: 0.45,
    metalness: 0.14,
  });

  const rustyWoodMat = new THREE.MeshStandardMaterial({
    color: 0x613e29,
    roughness: 0.86,
    metalness: 0.08,
  });

  const darkIronMat = new THREE.MeshStandardMaterial({
    color: 0x2f3339,
    roughness: 0.45,
    metalness: 0.72,
  });

  const windowGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x708799,
    roughness: 0.06,
    metalness: 0.18,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.62,
  });

  const roomInteriorMat = new THREE.MeshStandardMaterial({
    color: 0x1b2126,
    roughness: 0.95,
  });

  const curtainMat = new THREE.MeshStandardMaterial({
    color: 0xc2bcb0,
    roughness: 0.9,
  });

  const aoStripMat = createCornerGradientAOMaterial(0.58, anisotropy);
  const cornerVertAoMat = createCornerGradientAOMaterial(0.46, anisotropy);

  const addBox = (
    parent: THREE.Object3D,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    mat: THREE.Material,
    castShadow = true,
    receiveShadow = true,
    cameraBlock = false
  ) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    parent.add(mesh);
    if (cameraBlock) wallCollidersForCamera.push(mesh);
    return mesh;
  };

  // =========================================================================
  // 1. COURTYARD PAVED FLOOR, DRAIN GRATE & ALLEY GROUND
  // =========================================================================
  const courtyardFloor = new THREE.Mesh(new THREE.PlaneGeometry(11.4, 15.2), courtyardFloorMat);
  courtyardFloor.rotation.x = -Math.PI / 2;
  courtyardFloor.position.y = 0.016;
  courtyardFloor.receiveShadow = true;
  root.add(courtyardFloor);

  // Immediate courtyard entrance apron & alley transition (connects seamlessly to city roads)
  const alleyMat = new THREE.MeshStandardMaterial({
    color: 0x3b3f45,
    roughness: 0.90,
    metalness: 0.03,
  });
  const alleyGround = new THREE.Mesh(new THREE.PlaneGeometry(34, 24), alleyMat);
  alleyGround.rotation.x = -Math.PI / 2;
  alleyGround.position.set(0, -0.025, 2.0); // Below open-world terrain y=0 so outer road blends seamlessly
  alleyGround.receiveShadow = true;
  root.add(alleyGround);

  // Concrete sidewalk curb along alley outside the gate
  addBox(root, 12.0, 0.09, 0.85, 0, 0.02, -7.95, stuccoWallMat, false, true);
  // Driveway ramp bridge over curb at gate entrance
  const ramp = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.08, 0.9), courtyardFloorMat);
  ramp.position.set(0, 0.005, -7.92);
  ramp.rotation.x = -0.05;
  ramp.receiveShadow = true;
  root.add(ramp);

  // Red rusty metal floor drain grate (Photos 2 & 3)
  const drainMat = new THREE.MeshStandardMaterial({
    color: 0x6f3932,
    roughness: 0.72,
    metalness: 0.45,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const drainSlotMat = new THREE.MeshStandardMaterial({
    color: 0x16181b,
    roughness: 0.95,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const drainGroup = new THREE.Group();
  drainGroup.position.set(-2.35, 0.022, 1.85);
  root.add(drainGroup);
  addBox(drainGroup, 0.34, 0.01, 0.21, 0, 0, 0, drainMat, false, true);
  for (let i = -4; i <= 4; i++) {
    addBox(drainGroup, 0.016, 0.012, 0.16, i * 0.034, 0.003, 0, drainSlotMat, false, false);
  }

  // =========================================================================
  // 2. HOUSE FACADE (+Z = +7.5, PHOTOS 1 & 3) + IRANIAN BRICK/TRAVERTINE RELIEF
  // =========================================================================
  const travertineTrimMat = new THREE.MeshStandardMaterial({
    color: 0xdccbb4,
    roughness: 0.72,
    metalness: 0.04,
  });
  const woodDoorMat = new THREE.MeshStandardMaterial({
    color: 0x5c3a24,
    roughness: 0.65,
    metalness: 0.08,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xd4a94f,
    roughness: 0.28,
    metalness: 0.84,
  });
  const lanternGlowMat = new THREE.MeshStandardMaterial({
    color: 0xfff3d4,
    emissive: 0xffb84d,
    emissiveIntensity: 1.45,
    roughness: 0.22,
  });

  // Main 2-story house facade wall
  addBox(root, 12.2, 6.2, 0.5, 0, 3.1, 7.75, houseWallMat, true, true, true);
  // Black polished stone baseboard plinth + horizontal travertine mid-cornice
  addBox(root, 11.4, 0.38, 0.06, 0, 0.19, 7.49, darkStoneMat, false, true);
  addBox(root, 11.8, 0.14, 0.12, 0, 3.08, 7.46, travertineTrimMat, true, true);
  // Architectural vertical pilasters framing house facade bays
  for (const px of [-5.25, -0.65, 2.05, 5.25]) {
    addBox(root, 0.26, 6.1, 0.1, px, 3.05, 7.47, travertineTrimMat, true, true);
  }
  // Roof parapet coping
  addBox(root, 12.4, 0.22, 0.68, 0, 6.25, 7.75, travertineTrimMat, true, true);

  // Framed House Entrance Door (right-side porch under stairs landing) + stone threshold
  addBox(root, 1.32, 0.12, 0.55, 4.3, 0.06, 7.22, darkStoneMat, false, true);
  addBox(root, 1.12, 2.28, 0.1, 4.3, 1.2, 7.46, darkIronMat, true, true);
  addBox(root, 0.96, 2.12, 0.08, 4.3, 1.16, 7.43, woodDoorMat, true, true);
  addBox(root, 0.62, 0.52, 0.09, 4.3, 1.62, 7.42, windowGlassMat, false, false);
  addBox(root, 0.04, 0.18, 0.06, 3.92, 1.12, 7.36, brassMat, false, false);

  // Warm courtyard outdoor wall lanterns
  const addWallLantern = (lx: number, ly: number, lz: number, zDir: number) => {
    const lg = new THREE.Group();
    lg.position.set(lx, ly, lz);
    addBox(lg, 0.06, 0.08, 0.14, 0, 0.06, zDir * 0.06, darkIronMat, false, false);
    addBox(lg, 0.18, 0.04, 0.18, 0, 0.13, zDir * 0.12, darkIronMat, false, false);
    addBox(lg, 0.13, 0.2, 0.13, 0, 0.01, zDir * 0.12, lanternGlowMat, false, false);
    addBox(lg, 0.16, 0.04, 0.16, 0, -0.1, zDir * 0.12, darkIronMat, false, false);
    root.add(lg);
  };
  addWallLantern(-4.2, 2.45, 7.46, -1);
  addWallLantern(4.95, 2.45, 7.46, -1);
  addWallLantern(-2.35, 2.38, -7.28, 1);
  addWallLantern(2.35, 2.38, -7.28, 1);

  // Soft feathered floor-wall & vertical 90-degree corner ambient occlusion strips
  const addAoEdge = (len: number, depth: number, x: number, z: number, rotZ: number) => {
    const ao = new THREE.Mesh(new THREE.PlaneGeometry(len, depth), aoStripMat);
    ao.rotation.x = -Math.PI / 2;
    ao.rotation.z = rotZ;
    // Offset plane so v=0 (darkest edge) sits flush against the wall base and v=1 feathers inward
    ao.position.set(x, 0.021, z);
    ao.renderOrder = 2;
    root.add(ao);
  };
  addAoEdge(11.2, 0.62, 0, 7.16, 0); // House plinth base (dark at +Z)
  addAoEdge(15.0, 0.62, 5.19, 0, Math.PI / 2); // +X wall base (dark at +X)
  addAoEdge(15.0, 0.62, -5.19, 0, -Math.PI / 2); // -X wall base (dark at -X)
  addAoEdge(11.2, 0.56, 0, -7.02, Math.PI); // -Z gate wall base (dark at -Z)
  addAoEdge(3.4, 0.45, 3.9, -4.02, Math.PI); // Planter curb front edge (dark at -Z)
  addAoEdge(3.4, 0.45, 2.15, -5.85, Math.PI / 2); // Planter curb side edge (dark at +X)

  // Vertical concave 90-degree room-corner AO creases along all 4 interior courtyard corners
  const addVertCornerAo = (x: number, z: number, h: number, rotY: number) => {
    const g = new THREE.PlaneGeometry(h, 0.48);
    g.rotateZ(-Math.PI / 2); // Maps v=0 (dark) at +X -> v=1 feathering toward -X
    const m = new THREE.Mesh(g, cornerVertAoMat);
    m.rotation.y = rotY;
    m.position.set(x, h * 0.5 + 0.02, z);
    m.renderOrder = 2;
    root.add(m);
  };
  for (const sx of [-1, 1]) {
    // Along +Z house wall (dark at sx * 5.5)
    addVertCornerAo(sx * 5.26, 7.42, 6.1, sx > 0 ? 0 : Math.PI);
    // Along ±X side walls meeting +Z house wall (dark at +Z)
    addVertCornerAo(sx * 5.45, 7.21, 6.1, -Math.PI / 2);
    // Along -Z gate wall (dark at sx * 5.5)
    addVertCornerAo(sx * 5.26, -7.24, 3.2, sx > 0 ? 0 : Math.PI);
    // Along ±X side walls meeting -Z gate wall (dark at -Z)
    addVertCornerAo(sx * 5.45, -7.02, 3.2, Math.PI / 2);
  }

  // House Barred Windows (Photos 1 & 3)
  const indoorPotMat = new THREE.MeshStandardMaterial({ color: 0x7c462e, roughness: 0.85 });
  const indoorLeafMat = new THREE.MeshStandardMaterial({ color: 0x2d5427, roughness: 0.78 });

  const buildBarredWindow = (wx: number, wy: number, w: number, h: number, withPlant = false) => {
    const winGroup = new THREE.Group();
    winGroup.position.set(wx, wy, 7.46);
    root.add(winGroup);

    // Outer metal frame + travertine sill ledge
    addBox(winGroup, w + 0.1, 0.08, 0.09, 0, h / 2, 0, whiteMetalMat);
    addBox(winGroup, w + 0.2, 0.09, 0.16, 0, -h / 2 - 0.02, -0.02, travertineTrimMat);
    addBox(winGroup, 0.08, h, 0.09, -w / 2, 0, 0, whiteMetalMat);
    addBox(winGroup, 0.08, h, 0.09, w / 2, 0, 0, whiteMetalMat);

    // Dark interior backing + pleated curtains behind glass for genuine room depth
    const backing = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.06, h - 0.06), roomInteriorMat);
    backing.position.z = 0.038;
    backing.rotation.y = Math.PI;
    winGroup.add(backing);

    for (const side of [-1, 1]) {
      const curtain = new THREE.Mesh(new THREE.BoxGeometry(w * 0.24, h - 0.12, 0.02), curtainMat);
      curtain.position.set(side * (w * 0.34), 0, 0.032);
      winGroup.add(curtain);
    }

    if (withPlant) {
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.08, 0.18, 12), indoorPotMat);
      pot.position.set(0.18, -h / 2 + 0.13, 0.032);
      winGroup.add(pot);
      const foliage = new THREE.Mesh(new THREE.DodecahedronGeometry(0.22, 1), indoorLeafMat);
      foliage.position.set(0.18, -h / 2 + 0.38, 0.032);
      winGroup.add(foliage);
    }

    // Reflective semi-transparent glass pane
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.04, h - 0.04), windowGlassMat);
    glass.position.z = 0.015;
    glass.rotation.y = Math.PI;
    winGroup.add(glass);

    // Vertical white security bars (نرده پنجره) facing courtyard (-Z)
    const barCount = Math.floor(w / 0.18);
    for (let i = 1; i < barCount; i++) {
      const bx = -w / 2 + (i * w) / barCount;
      addBox(winGroup, 0.024, h - 0.06, 0.024, bx, 0, -0.045, whiteMetalMat);
    }
    // Horizontal cross bar
    addBox(winGroup, w - 0.06, 0.026, 0.026, 0, 0, -0.045, whiteMetalMat);
  };

  buildBarredWindow(-2.2, 1.85, 2.2, 1.8, true);
  buildBarredWindow(0.8, 1.85, 1.9, 1.8, false);
  // Upper floor windows
  buildBarredWindow(-2.2, 4.45, 2.2, 1.7, false);
  buildBarredWindow(0.8, 4.45, 1.9, 1.7, true);

  // Exterior Metal & Wood Staircase (x = +2.1 to +5.1, z = +5.9 to +7.45, Photos 1 & 3)
  const stairsGroup = new THREE.Group();
  root.add(stairsGroup);
  // Side stringer beams
  const stringerGeo = new THREE.BoxGeometry(0.06, 0.14, 3.6);
  for (const sx of [2.2, 3.4]) {
    const beam = new THREE.Mesh(stringerGeo, rustyWoodMat);
    beam.position.set(sx, 1.6, 6.65);
    beam.rotation.x = -0.78;
    beam.castShadow = true;
    stairsGroup.add(beam);
  }
  // 10 wooden/rusty stair treads
  for (let i = 0; i < 10; i++) {
    const t = i / 9;
    const sy = 0.25 + t * 2.55;
    const sz = 5.45 + t * 1.85;
    addBox(stairsGroup, 1.25, 0.05, 0.28, 2.8, sy, sz, rustyWoodMat, true, true);
  }
  // White handrail posts & angled railing
  for (let i = 0; i < 4; i++) {
    const t = i / 3;
    addBox(stairsGroup, 0.04, 0.95, 0.04, 2.18, 0.72 + t * 2.45, 5.48 + t * 1.82, whiteMetalMat);
  }
  const rail = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.045, 3.2), whiteMetalMat);
  rail.position.set(2.18, 2.38, 6.42);
  rail.rotation.x = -0.78;
  stairsGroup.add(rail);
  // Upper landing balcony
  addBox(stairsGroup, 3.4, 0.12, 1.35, 3.7, 2.85, 6.82, whiteMetalMat, true, true);

  // Wall-Mounted White "PREMIUM 4K" Satellite Dish (Photo 1 & 3)
  const dishGroup = new THREE.Group();
  dishGroup.position.set(-0.35, 3.55, 7.28);
  root.add(dishGroup);
  // Wall bracket pipe
  addBox(dishGroup, 0.06, 0.06, 0.35, 0, -0.1, 0.08, darkIronMat);
  const dishPivot = new THREE.Group();
  dishPivot.rotation.x = -0.55; // Tilted upward toward sky
  dishPivot.rotation.y = Math.PI + 0.28;
  dishGroup.add(dishPivot);

  const dishProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.22, 0.03),
    new THREE.Vector2(0.42, 0.09),
    new THREE.Vector2(0.50, 0.14),
  ];
  const dishGeo = new THREE.LatheGeometry(dishProfile, 28);
  dishGeo.rotateX(Math.PI / 2);
  const dishTex = createSatelliteDishTexture(anisotropy);
  const dishMat = new THREE.MeshStandardMaterial({
    map: dishTex,
    roughness: 0.38,
    metalness: 0.15,
    side: THREE.DoubleSide,
  });
  const dishMesh = new THREE.Mesh(dishGeo, dishMat);
  dishMesh.castShadow = true;
  dishPivot.add(dishMesh);
  // LNB arm + receiver head
  const lnbArm = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.018, 0.55, 8), darkIronMat);
  lnbArm.rotation.x = Math.PI / 2 - 0.35;
  lnbArm.position.set(0, -0.16, 0.24);
  dishPivot.add(lnbArm);
  const lnbHead = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.025, 0.10, 10), whiteMetalMat);
  lnbHead.rotation.x = Math.PI / 2 - 0.35;
  lnbHead.position.set(0, -0.08, 0.48);
  dishPivot.add(lnbHead);

  // Pink Plastic Wash Basin, Coiled Green Hose & Red Brick (Photos 1, 3, 4)
  const hoseGroup = new THREE.Group();
  hoseGroup.position.set(-3.7, 0, 6.75);
  root.add(hoseGroup);

  // Wall faucet spigot
  addBox(hoseGroup, 0.04, 0.04, 0.18, -0.3, 0.72, 0.68, darkIronMat);

  // Pink plastic basin (LatheGeometry tub)
  const basinPts = [
    new THREE.Vector2(0.0, 0.01),
    new THREE.Vector2(0.24, 0.01),
    new THREE.Vector2(0.32, 0.26),
    new THREE.Vector2(0.34, 0.28),
    new THREE.Vector2(0.31, 0.28),
    new THREE.Vector2(0.23, 0.03),
    new THREE.Vector2(0.0, 0.03),
  ];
  const basinMat = new THREE.MeshStandardMaterial({
    color: 0xe6a6a1,
    roughness: 0.45,
    metalness: 0.05,
  });
  const basin = new THREE.Mesh(new THREE.LatheGeometry(basinPts, 24), basinMat);
  basin.position.set(0.55, 0, 0.12);
  basin.castShadow = true;
  basin.receiveShadow = true;
  hoseGroup.add(basin);

  // Coiled green garden hose (TubeGeometry)
  const greenHoseMat = new THREE.MeshStandardMaterial({
    color: 0x2f8a5b,
    roughness: 0.42,
    metalness: 0.08,
  });
  const hosePoints: THREE.Vector3[] = [];
  for (let i = 0; i <= 48; i++) {
    const t = (i / 48) * Math.PI * 6;
    const rad = 0.22 + (i / 48) * 0.14;
    hosePoints.push(
      new THREE.Vector3(-0.35 + Math.cos(t) * rad, 0.028 + (i % 3) * 0.008, -0.15 + Math.sin(t) * rad)
    );
  }
  const hoseCurve = new THREE.CatmullRomCurve3(hosePoints);
  const hoseMesh = new THREE.Mesh(new THREE.TubeGeometry(hoseCurve, 64, 0.018, 8, false), greenHoseMat);
  hoseMesh.castShadow = true;
  hoseGroup.add(hoseMesh);

  // Red clay brick beside the hose (Photos 1 & 3)
  addBox(
    hoseGroup,
    0.22,
    0.075,
    0.11,
    0.12,
    0.038,
    -0.25,
    new THREE.MeshStandardMaterial({ color: 0xb2543a, roughness: 0.9 })
  );

  // =========================================================================
  // 3. GATE WALL & OPENABLE WHITE DOUBLE METAL GARAGE GATE (-Z = -7.5, PHOTOS 2 & 4)
  // =========================================================================
  // Left & Right stucco walls flanking the 3.85m garage gate
  addBox(root, 3.85, 2.85, 0.36, 3.85, 1.425, -7.5, stuccoWallMat, true, true, true);
  addBox(root, 3.85, 2.85, 0.36, -3.85, 1.425, -7.5, stuccoWallMat, true, true, true);
  // Concrete lintel beam above the double gate
  addBox(root, 4.0, 0.35, 0.40, 0, 2.68, -7.5, stuccoWallMat, true, true, true);

  // Pedestrian white metal side door (Photo 4)
  addBox(root, 1.02, 2.25, 0.08, -3.45, 1.125, -7.35, whiteMetalMat, true, true);
  addBox(root, 0.72, 0.36, 0.09, -3.45, 2.02, -7.35, windowGlassMat, false, false);

  // Openable Double White Metal Garage Gate Leaves
  const leftGatePivot = new THREE.Group();
  leftGatePivot.position.set(1.92, 0, -7.5);
  root.add(leftGatePivot);

  const rightGatePivot = new THREE.Group();
  rightGatePivot.position.set(-1.92, 0, -7.5);
  root.add(rightGatePivot);

  const buildGateLeaf = (pivot: THREE.Group, dir: number) => {
    const leafW = 1.91;
    // Main white metal sheet
    addBox(pivot, leafW, 2.48, 0.07, dir * (leafW / 2), 1.24, 0, whiteMetalMat, true, true, true);
    // Decorative framing border & lock latch (Photo 2)
    addBox(pivot, leafW - 0.16, 0.06, 0.09, dir * (leafW / 2), 0.18, 0, whiteMetalMat);
    addBox(pivot, leafW - 0.16, 0.06, 0.09, dir * (leafW / 2), 1.95, 0, whiteMetalMat);
    // Top transom glass window
    addBox(pivot, leafW - 0.28, 0.34, 0.09, dir * (leafW / 2), 2.22, 0, windowGlassMat, false, false);
    // Rust-tinted latch slide bolt at center
    addBox(pivot, 0.22, 0.05, 0.11, dir * (leafW - 0.14), 1.12, 0.02, rustyWoodMat);
  };

  buildGateLeaf(leftGatePivot, -1); // Extends from +1.92 toward 0
  buildGateLeaf(rightGatePivot, 1); // Extends from -1.92 toward 0

  // =========================================================================
  // 4. RAISED GARDEN PLANTER BED, COURTYARD TREE, BUSH & BALL (PHOTO 2)
  // =========================================================================
  // Curb planter bed at (+2.35..+5.5, -7.5..-4.2)
  addBox(root, 3.15, 0.22, 3.3, 3.92, 0.11, -5.85, stuccoWallMat, true, true);
  // Dark soil inside planter
  addBox(
    root,
    2.9,
    0.23,
    3.05,
    3.96,
    0.115,
    -5.85,
    new THREE.MeshStandardMaterial({ color: 0x3b2f24, roughness: 0.96 }),
    false,
    true
  );

  // Courtyard Deciduous Tree (composite multi-branch trunk + twigs, Photo 2)
  const treeBarkMat = new THREE.MeshStandardMaterial({
    color: 0x5c4f43,
    roughness: 0.92,
  });
  const treeGroup = new THREE.Group();
  treeGroup.position.set(4.5, 0.22, -6.4);
  root.add(treeGroup);

  const mainTrunkCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(-0.12, 1.2, 0.08),
    new THREE.Vector3(-0.22, 2.3, -0.05),
    new THREE.Vector3(-0.35, 3.4, 0.15),
  ]);
  const trunkMesh = new THREE.Mesh(
    new THREE.TubeGeometry(mainTrunkCurve, 16, 0.085, 8, false),
    treeBarkMat
  );
  trunkMesh.castShadow = true;
  treeGroup.add(trunkMesh);

  const branchCurves = [
    [new THREE.Vector3(-0.15, 1.8, 0.02), new THREE.Vector3(-0.85, 2.8, 0.65), new THREE.Vector3(-1.3, 3.4, 1.1)],
    [new THREE.Vector3(-0.20, 2.2, -0.04), new THREE.Vector3(0.45, 3.1, 0.55), new THREE.Vector3(0.75, 3.8, 0.8)],
    [new THREE.Vector3(-0.28, 2.7, 0.06), new THREE.Vector3(-0.6, 3.6, -0.65), new THREE.Vector3(-0.9, 4.1, -1.0)],
    [new THREE.Vector3(-0.65, 2.55, 0.45), new THREE.Vector3(-1.05, 3.05, 0.25), new THREE.Vector3(-1.35, 3.35, 0.05)],
    [new THREE.Vector3(0.25, 2.85, 0.35), new THREE.Vector3(0.55, 3.45, -0.25), new THREE.Vector3(0.72, 3.85, -0.55)],
  ];
  for (const pts of branchCurves) {
    const bMesh = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 10, 0.032, 6, false),
      treeBarkMat
    );
    bMesh.castShadow = true;
    treeGroup.add(bMesh);
  }

  // Lush Deciduous Leaf Canopy on Courtyard Tree (110 instanced clusters across branches)
  const canopyLeafGeo = new THREE.DodecahedronGeometry(0.24, 0);
  const canopyLeafMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.82,
    metalness: 0.02,
  });
  const canopyCount = 110;
  const treeCanopy = new THREE.InstancedMesh(canopyLeafGeo, canopyLeafMat, canopyCount);
  const treeLeafDummy = new THREE.Object3D();
  const treeLeafColor = new THREE.Color();
  const canopyCenters = [
    new THREE.Vector3(-0.35, 3.65, 0.15),
    new THREE.Vector3(-1.2, 3.45, 0.95),
    new THREE.Vector3(0.68, 3.85, 0.72),
    new THREE.Vector3(-0.85, 4.15, -0.9),
    new THREE.Vector3(-1.25, 3.4, 0.08),
    new THREE.Vector3(0.65, 3.82, -0.48),
  ];
  for (let i = 0; i < canopyCount; i++) {
    const hub = canopyCenters[i % canopyCenters.length];
    const theta = (i * 2.39996) % (Math.PI * 2);
    const rad = 0.25 + ((i * 17) % 100) * 0.0085;
    const hOff = (((i * 29) % 100) / 100 - 0.35) * 0.85;
    treeLeafDummy.position.set(
      hub.x + Math.cos(theta) * rad,
      hub.y + hOff,
      hub.z + Math.sin(theta) * rad
    );
    treeLeafDummy.rotation.set(i * 0.41, i * 0.73, i * 0.29);
    const s = 0.72 + ((i * 13) % 10) * 0.075;
    treeLeafDummy.scale.set(s * 1.15, s * 0.82, s * 1.15);
    treeLeafDummy.updateMatrix();
    treeCanopy.setMatrixAt(i, treeLeafDummy.matrix);
    // Natural pistachio/olive green + subtle warm amber leaf highlights
    if (i % 7 === 0) {
      treeLeafColor.setHSL(0.14 + (i % 4) * 0.015, 0.46, 0.36);
    } else {
      treeLeafColor.setHSL(0.24 + (i % 5) * 0.015, 0.40, 0.26 + (i % 6) * 0.03);
    }
    treeCanopy.setColorAt(i, treeLeafColor);
  }
  treeCanopy.instanceMatrix.needsUpdate = true;
  if (treeCanopy.instanceColor) treeCanopy.instanceColor.needsUpdate = true;
  treeCanopy.computeBoundingSphere();
  treeCanopy.castShadow = true;
  treeCanopy.receiveShadow = true;
  treeGroup.add(treeCanopy);

  // Green leafy shrub in planter bed + volleyball resting on soil (Photo 2)
  const shrubLeafMat = new THREE.MeshStandardMaterial({
    color: 0x556f38,
    roughness: 0.8,
    side: THREE.DoubleSide,
  });
  const leafGeo = new THREE.DodecahedronGeometry(0.14, 0);
  const shrubLeaves = new THREE.InstancedMesh(leafGeo, shrubLeafMat, 36);
  const dummy = new THREE.Object3D();
  const c = new THREE.Color();
  for (let i = 0; i < 36; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = Math.random() * 0.45;
    dummy.position.set(
      3.15 + Math.cos(a) * r,
      0.38 + Math.random() * 0.95,
      -5.4 + Math.sin(a) * r
    );
    dummy.rotation.set(Math.random() * 3, Math.random() * 3, 0);
    dummy.scale.setScalar(0.75 + Math.random() * 0.65);
    dummy.updateMatrix();
    shrubLeaves.setMatrixAt(i, dummy.matrix);
    c.setHSL(0.24 + Math.random() * 0.06, 0.35, 0.28 + Math.random() * 0.14);
    shrubLeaves.setColorAt(i, c);
  }
  shrubLeaves.instanceMatrix.needsUpdate = true;
  if (shrubLeaves.instanceColor) shrubLeaves.instanceColor.needsUpdate = true;
  shrubLeaves.computeBoundingSphere();
  shrubLeaves.castShadow = true;
  root.add(shrubLeaves);

  // Resting ball in planter bed (Photo 2)
  const ball = new THREE.Mesh(
    new THREE.SphereGeometry(0.12, 16, 16),
    new THREE.MeshStandardMaterial({ color: 0xb99d79, roughness: 0.7 })
  );
  ball.position.set(3.55, 0.34, -4.65);
  ball.castShadow = true;
  root.add(ball);

  // Coiled black hose in corner near planter (Photo 2)
  const blackHosePts: THREE.Vector3[] = [];
  for (let i = 0; i <= 36; i++) {
    const t = (i / 36) * Math.PI * 5;
    const rad = 0.24 + (i / 36) * 0.1;
    blackHosePts.push(
      new THREE.Vector3(2.85 + Math.cos(t) * rad, 0.25 + (i % 2) * 0.015, -6.95 + Math.sin(t) * rad)
    );
  }
  const blackHose = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(blackHosePts), 48, 0.018, 8, false),
    darkIronMat
  );
  root.add(blackHose);

  // =========================================================================
  // 5. SIDE STUCCO WALLS, CLIMBING GRAPEVINE & WHITE FOAM SHEET (PHOTOS 3, 4, 7)
  // =========================================================================
  // Left (+X = +5.65) and Right (-X = -5.65) perimeter stucco walls + travertine coping & plinth
  addBox(root, 0.36, 2.85, 15.2, 5.65, 1.425, 0, stuccoWallMat, true, true, true);
  addBox(root, 0.36, 2.85, 15.2, -5.65, 1.425, 0, stuccoWallMat, true, true, true);
  addBox(root, 0.44, 0.12, 15.3, 5.65, 2.88, 0, travertineTrimMat);
  addBox(root, 0.44, 0.12, 15.3, -5.65, 2.88, 0, travertineTrimMat);
  addBox(root, 0.05, 0.30, 15.0, 5.45, 0.15, 0, darkStoneMat, false, true);
  addBox(root, 0.05, 0.30, 15.0, -5.45, 0.15, 0, darkStoneMat, false, true);

  // Gate flanking piers
  addBox(root, 0.48, 2.98, 0.52, -2.05, 1.49, -7.48, travertineTrimMat, true, true, true);
  addBox(root, 0.48, 2.98, 0.52, 2.05, 1.49, -7.48, travertineTrimMat, true, true, true);

  // =========================================================================
  // 5B. HOME GARAGE WORKSHOP CORNER ON -X WALL (X = -5.45..-4.65, CLEAR OF CAR LANE)
  // =========================================================================
  const workshopGroup = new THREE.Group();
  root.add(workshopGroup);

  // Sheltered corrugated roof canopy overhanging the workbench area
  const awningMat = new THREE.MeshStandardMaterial({
    color: 0x3b4856,
    roughness: 0.55,
    metalness: 0.48,
  });
  const awningMesh = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.05, 4.4), awningMat);
  awningMesh.position.set(-4.85, 2.68, -2.0);
  awningMesh.rotation.z = -0.14;
  awningMesh.castShadow = true;
  awningMesh.receiveShadow = true;
  workshopGroup.add(awningMesh);
  for (const sz of [-3.9, -2.0, -0.1]) {
    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 1.35), darkIronMat);
    strut.position.set(-5.05, 2.45, sz);
    strut.rotation.y = Math.PI / 2;
    strut.rotation.x = 0.38;
    workshopGroup.add(strut);
  }

  // Steel & oak garage workbench + vise + red toolbox + pegboard tools
  const benchGroup = new THREE.Group();
  benchGroup.position.set(-5.05, 0, -1.65);
  workshopGroup.add(benchGroup);
  addBox(benchGroup, 0.68, 0.06, 1.75, 0, 0.86, 0, rustyWoodMat, true, true);
  addBox(benchGroup, 0.60, 0.04, 1.65, 0, 0.24, 0, darkIronMat, false, true);
  for (const lx of [-0.28, 0.28]) {
    for (const lz of [-0.78, 0.78]) {
      addBox(benchGroup, 0.05, 0.84, 0.05, lx, 0.42, lz, darkIronMat, true, true);
    }
  }
  const redBoxMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.38, metalness: 0.45 });
  const blueJugMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.42, metalness: 0.12 });
  const silverToolMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.25, metalness: 0.85 });
  addBox(benchGroup, 0.32, 0.22, 0.52, -0.06, 0.99, -0.45, redBoxMat, true, true);
  addBox(benchGroup, 0.22, 0.26, 0.16, 0.02, 1.01, 0.52, blueJugMat, true, true);
  // Wall tool pegboard
  addBox(benchGroup, 0.04, 0.75, 1.45, -0.36, 1.52, 0, darkStoneMat, false, true);
  for (let t = 0; t < 6; t++) {
    addBox(benchGroup, 0.02, 0.26 - (t % 3) * 0.04, 0.04, -0.33, 1.55, -0.5 + t * 0.2, silverToolMat, false, false);
  }

  // Stacked spare wheels/tires + hydraulic floor jack tucked cleanly by -X wall
  const spareTireMat = new THREE.MeshStandardMaterial({ color: 0x191b1f, roughness: 0.88, metalness: 0.04 });
  const spareTireGeo = new THREE.TorusGeometry(0.24, 0.095, 10, 22);
  for (let ti = 0; ti < 2; ti++) {
    const tire = new THREE.Mesh(spareTireGeo, spareTireMat);
    tire.rotation.x = Math.PI / 2;
    tire.position.set(-5.12, 0.11 + ti * 0.19, -3.35);
    tire.castShadow = true;
    workshopGroup.add(tire);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.12, 14), silverToolMat);
    hub.position.set(-5.12, 0.11 + ti * 0.19, -3.35);
    workshopGroup.add(hub);
  }

  // White folded foam/insulation sheet leaning against +X wall with Persian print (Photos 3, 4, 7)
  const foamTex = createFoamSheetTexture(anisotropy);
  const foamMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: foamTex,
    roughness: 0.72,
    metalness: 0.02,
  });
  const foamSheet = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.45, 2.45), foamMat);
  foamSheet.position.set(5.26, 0.72, -0.9);
  foamSheet.rotation.z = 0.16;
  foamSheet.castShadow = true;
  foamSheet.receiveShadow = true;
  root.add(foamSheet);

  // Climbing Grapevine (درخت مو) along +X wall & top edge (Photos 3, 4, 7)
  const vineCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(5.38, 0.0, 2.3),
    new THREE.Vector3(5.35, 1.1, 1.8),
    new THREE.Vector3(5.36, 2.2, 1.2),
    new THREE.Vector3(5.32, 2.75, 0.2),
    new THREE.Vector3(5.30, 2.88, -1.6),
  ]);
  const vineTrunk = new THREE.Mesh(new THREE.TubeGeometry(vineCurve, 28, 0.045, 7, false), treeBarkMat);
  vineTrunk.castShadow = true;
  root.add(vineTrunk);

  // Grapevine autumn/green leaves + scattered dry courtyard leaves (InstancedMesh)
  const vineLeafGeo = new THREE.PlaneGeometry(0.18, 0.16);
  const vineLeafMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.78,
    side: THREE.DoubleSide,
  });
  const totalLeaves = 140;
  const leafInstanced = new THREE.InstancedMesh(vineLeafGeo, vineLeafMat, totalLeaves);

  const leafBaseTransforms: { x: number; y: number; z: number; rx: number; ry: number; rz: number; s: number }[] = [];
  for (let i = 0; i < totalLeaves; i++) {
    if (i < 95) {
      // Climbing vine leaves on +X wall
      const t = (i / 95);
      const pos = vineCurve.getPoint(t);
      const px = pos.x - 0.08 - Math.random() * 0.22;
      const py = pos.y + (Math.random() - 0.5) * 0.55;
      const pz = pos.z + (Math.random() - 0.5) * 0.85;
      leafBaseTransforms.push({
        x: px,
        y: py,
        z: pz,
        rx: (Math.random() - 0.5) * 1.4,
        ry: Math.random() * Math.PI * 2,
        rz: (Math.random() - 0.5) * 1.2,
        s: 0.75 + Math.random() * 0.6,
      });
      // Mix of olive-green and warm autumn bronze/gold (Photos 3 & 7)
      if (Math.random() > 0.45) {
        c.setHSL(0.11 + Math.random() * 0.05, 0.52, 0.34 + Math.random() * 0.12);
      } else {
        c.setHSL(0.24 + Math.random() * 0.05, 0.34, 0.32 + Math.random() * 0.1);
      }
    } else {
      // Dry autumn leaves scattered on courtyard tiles (Photos 2 & 3)
      const px = (Math.random() - 0.5) * 9.5;
      const pz = (Math.random() - 0.5) * 13.0;
      leafBaseTransforms.push({
        x: px,
        y: 0.012,
        z: pz,
        rx: Math.PI / 2,
        ry: 0,
        rz: Math.random() * Math.PI * 2,
        s: 0.45 + Math.random() * 0.35,
      });
      c.setHSL(0.08 + Math.random() * 0.04, 0.48, 0.28 + Math.random() * 0.12);
    }

    const lt = leafBaseTransforms[i];
    dummy.position.set(lt.x, lt.y, lt.z);
    dummy.rotation.set(lt.rx, lt.ry, lt.rz);
    dummy.scale.setScalar(lt.s);
    dummy.updateMatrix();
    leafInstanced.setMatrixAt(i, dummy.matrix);
    leafInstanced.setColorAt(i, c);
  }
  leafInstanced.instanceMatrix.needsUpdate = true;
  if (leafInstanced.instanceColor) leafInstanced.instanceColor.needsUpdate = true;
  leafInstanced.computeBoundingSphere();
  leafInstanced.castShadow = true;
  root.add(leafInstanced);

  // =========================================================================
  // 6. NEIGHBORHOOD HORIZON SILHOUETTES (IRANIAN BRICK/TRAVERTINE NEIGHBOR HOUSES)
  // =========================================================================
  const neighborRoofMat = new THREE.MeshStandardMaterial({
    color: 0x8f887d,
    roughness: 0.88,
  });

  // Neighboring courtyard walls & side houses flanking the courtyard (open road ahead at -Z!)
  addBox(root, 12, 3.0, 0.5, -12, 1.5, -7.5, stuccoWallMat);
  addBox(root, 12, 3.0, 0.5, 12, 1.5, -7.5, stuccoWallMat);
  addBox(root, 12, 0.12, 0.56, -12, 3.02, -7.5, travertineTrimMat);
  addBox(root, 12, 0.12, 0.56, 12, 3.02, -7.5, travertineTrimMat);
  addBox(root, 10, 6.4, 14, -11.5, 3.2, 1.5, houseWallMat);
  addBox(root, 10.2, 0.22, 14.2, -11.5, 6.45, 1.5, travertineTrimMat);
  addBox(root, 10, 6.8, 14, 11.5, 3.4, 1.5, travertineTrimMat);
  addBox(root, 10.2, 0.22, 14.2, 11.5, 6.85, 1.5, neighborRoofMat);
  addBox(root, 34, 5.2, 7, 0, 2.6, 11.8, houseWallMat);

  // Alley utility pole (placed along street side with crossbar)
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.15, 7.5, 10), neighborRoofMat);
  pole.position.set(-7.6, 3.75, -10.5);
  pole.castShadow = true;
  root.add(pole);
  addBox(root, 1.2, 0.08, 0.08, -7.6, 7.1, -10.5, darkIronMat, false, false);

  return {
    root,
    wallCollidersForCamera,
    setGateOpen(amount: number) {
      // Swing gate leaves outward into the alley (-Z)
      leftGatePivot.rotation.y = amount * 1.48;
      rightGatePivot.rotation.y = -amount * 1.48;
    },
    updateFoliage(elapsed: number, camX = 0, camZ = 0) {
      if (camX * camX + camZ * camZ > 45 * 45) return;
      // Gentle breeze sway on hanging vine leaves (first 40 instances)
      for (let i = 0; i < 40; i++) {
        const lt = leafBaseTransforms[i];
        dummy.position.set(lt.x, lt.y, lt.z);
        dummy.rotation.set(
          lt.rx + Math.sin(elapsed * 1.8 + i) * 0.08,
          lt.ry + Math.cos(elapsed * 1.4 + i) * 0.08,
          lt.rz
        );
        dummy.scale.setScalar(lt.s);
        dummy.updateMatrix();
        leafInstanced.setMatrixAt(i, dummy.matrix);
      }
      leafInstanced.instanceMatrix.needsUpdate = true;
    },
  };
}
