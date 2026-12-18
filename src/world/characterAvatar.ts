import * as THREE from 'three';

export interface CharacterAvatarRig {
  root: THREE.Group;
  update: (
    x: number,
    y: number,
    z: number,
    yaw: number,
    walkDistance: number,
    isMoving: boolean,
    isSprinting: boolean,
    grounded: boolean,
    visible: boolean
  ) => void;
  dispose: () => void;
}

/**
 * Composite multi-part articulated 3rd-person player character avatar
 * (jacket torso, neck/head/hair, articulated arms + hands, articulated legs + sneakers, contact shadow).
 */
export function createCharacterAvatar(contactShadowTex: THREE.Texture, isSoftwareGl: boolean): CharacterAvatarRig {
  const root = new THREE.Group();
  root.name = 'player-character-avatar';

  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const skinMat = new THREE.MeshStandardMaterial({ color: 0xd9a882, roughness: 0.72 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x1e1917, roughness: 0.88 });
  const jacketMat = new THREE.MeshStandardMaterial({ color: 0x1e3a5f, roughness: 0.75, metalness: 0.08 });
  const teeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.85 });
  const jeansMat = new THREE.MeshStandardMaterial({ color: 0x263244, roughness: 0.84 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.65 });

  const beltMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.45, metalness: 0.25 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.35 });

  const collarMat = new THREE.MeshStandardMaterial({ color: 0x162b47, roughness: 0.72, metalness: 0.1 });
  const watchMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.65 });

  // Torso (Capsule + chest collar + lapels + belt)
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.34, 6, 12), jacketMat);
  torso.scale.set(1.12, 1.0, 0.72);
  torso.position.set(0, 1.12, 0);
  torso.castShadow = !isSoftwareGl;
  bodyGroup.add(torso);

  const teeInsert = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 0.36, 10), teeMat);
  teeInsert.position.set(0, 1.15, 0.08);
  bodyGroup.add(teeInsert);

  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.028, 6, 12, Math.PI * 1.45), collarMat);
  collar.rotation.x = Math.PI / 2;
  collar.rotation.z = -Math.PI * 0.22;
  collar.position.set(0, 1.35, 0.01);
  bodyGroup.add(collar);

  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.165, 0.055, 12), beltMat);
  belt.scale.set(1.08, 1.0, 0.74);
  belt.position.set(0, 0.88, 0);
  bodyGroup.add(belt);

  // Neck + Head + Hair + Facial features
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.068, 0.09, 10), skinMat);
  neck.position.set(0, 1.42, 0);
  bodyGroup.add(neck);

  const headPivot = new THREE.Group();
  headPivot.position.set(0, 1.54, 0);
  bodyGroup.add(headPivot);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.125, 14, 12), skinMat);
  head.castShadow = !isSoftwareGl;
  headPivot.add(head);

  const hair = new THREE.Mesh(
    new THREE.SphereGeometry(0.132, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62),
    hairMat
  );
  hair.position.set(0, 0.02, -0.015);
  hair.rotation.x = -0.2;
  headPivot.add(hair);

  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.032, 0.026), skinMat);
  nose.position.set(0, -0.004, 0.122);
  headPivot.add(nose);

  for (const ex of [-0.042, 0.042]) {
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.016, 0.02), eyeMat);
    eye.position.set(ex, 0.016, 0.112);
    headPivot.add(eye);
  }

  // Articulated Arms + Wristwatch
  const makeArm = (side: -1 | 1) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.24, 1.32, 0);
    const sleeve = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.34, 5, 8), jacketMat);
    sleeve.position.y = -0.2;
    sleeve.castShadow = !isSoftwareGl;
    pivot.add(sleeve);

    if (side === 1) {
      const watch = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.028, 10), watchMat);
      watch.position.y = -0.37;
      pivot.add(watch);
    }

    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), skinMat);
    hand.position.y = -0.43;
    pivot.add(hand);
    bodyGroup.add(pivot);
    return pivot;
  };
  const armL = makeArm(1);
  const armR = makeArm(-1);

  // Articulated Legs
  const makeLeg = (side: -1 | 1) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.1, 0.82, 0);
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.072, 0.52, 5, 8), jeansMat);
    leg.position.y = -0.35;
    leg.castShadow = !isSoftwareGl;
    pivot.add(leg);

    const shoe = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.12, 4, 8), shoeMat);
    shoe.rotation.x = Math.PI / 2;
    shoe.position.set(0, -0.76, 0.05);
    pivot.add(shoe);
    bodyGroup.add(pivot);
    return pivot;
  };
  const legL = makeLeg(1);
  const legR = makeLeg(-1);

  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(0.75, 0.75),
    new THREE.MeshBasicMaterial({ map: contactShadowTex, transparent: true, opacity: 0.55, depthWrite: false })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.02;
  root.add(shadow);

  return {
    root,
    update(x, y, z, yaw, walkDistance, isMoving, isSprinting, grounded, visible) {
      root.visible = visible;
      if (!visible) return;

      root.position.set(x, y, z);
      root.rotation.y = yaw;

      const stridePhase = walkDistance * 3.2;
      const amp = !grounded ? 0.58 : isMoving ? (isSprinting ? 0.85 : 0.55) : 0.03;
      const swing = Math.sin(stridePhase) * amp;

      legL.rotation.x = !grounded ? -0.35 : swing;
      legR.rotation.x = !grounded ? 0.25 : -swing;
      armL.rotation.x = !grounded ? -0.95 : -swing * 0.8;
      armR.rotation.x = !grounded ? -0.85 : swing * 0.8;

      const idleBreath = !isMoving && grounded ? Math.sin(performance.now() * 0.0024) * 0.008 : 0;
      bodyGroup.position.y = grounded
        ? Math.abs(Math.sin(stridePhase)) * (isMoving ? 0.045 : 0.0) + idleBreath
        : 0;
      bodyGroup.rotation.x = isSprinting && isMoving ? 0.14 : 0;
    },
    dispose() {
      root.traverse((c) => {
        if (c instanceof THREE.Mesh) {
          c.geometry.dispose();
          const mats = Array.isArray(c.material) ? c.material : [c.material];
          mats.forEach((m) => m?.dispose());
        }
      });
    },
  };
}
