import * as THREE from 'three';

export interface MafiLandmarkOptions {
  demY: (x: number, z: number) => number;
  anisotropy: number;
  registerTex: (t: THREE.Texture) => THREE.Texture;
  registerMat: <T extends THREE.Material>(m: T) => T;
  addGeo: (g: THREE.BufferGeometry) => THREE.BufferGeometry;
  trunkGeo: THREE.BufferGeometry;
  broadGeo: THREE.BufferGeometry;
  trunkMat: THREE.Material;
  leafBroadMat: THREE.Material;
}

/** Center of real OSM Chaharrah Mafi (Resalat Blvd × Dastgheib Blvd). */
export const MAFI_CENTER = { x: 223.5, z: 305.5 };
export const MAFI_INFILL_EXCLUSION_RADIUS = 62;

function makeSignTexture(
  w: number,
  h: number,
  anisotropy: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  draw(ctx, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = anisotropy;
  t.needsUpdate = true;
  return t;
}

function makeCurbStripeTexture(anisotropy: number): THREE.CanvasTexture {
  return makeSignTexture(256, 32, anisotropy, (ctx, w, h) => {
    for (let x = 0; x < w; x += 64) {
      ctx.fillStyle = (x / 64) % 2 === 0 ? '#1e6b3f' : '#ebe9e1';
      ctx.fillRect(x, 0, 64, h);
    }
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.fillRect(0, h - 6, w, 6);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(0, 0, w, 3);
  });
}

function makeSportsBannerTexture(anisotropy: number): THREE.CanvasTexture {
  return makeSignTexture(1024, 384, anisotropy, (ctx, w, h) => {
    // Upper 2 stories: crisp off-white aluminum composite cladding (above red awnings at y <= 3.3m -> v <= 0.32 -> bottom 32%!)
    ctx.fillStyle = '#e5e7eb';
    ctx.fillRect(0, 0, w, h);

    // Subtle vertical composite panel joints
    ctx.strokeStyle = 'rgba(30,41,59,0.22)';
    ctx.lineWidth = 2;
    for (let x = 0; x < w; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h * 0.69);
      ctx.stroke();
    }

    // Crimson parapet border & horizontal accent divider strips
    ctx.fillStyle = '#b91c1c';
    ctx.fillRect(0, 0, w, 24);
    ctx.fillRect(0, 146, w, 12);
    ctx.fillRect(0, 250, w, 14);

    // Top banner text: تجهیزات مدرن ورزشی · پایتخت ورزش (3rd floor header)
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#991b1b';
    ctx.font = 'bold 42px Tahoma, "Vazirmatn", sans-serif';
    ctx.fillText('تجهیزات مدرن ورزشی · پایتخت ورزش', w * 0.5, 58);

    // 3rd-floor recessed windows
    for (let i = 0; i < 8; i++) {
      const wx = 44 + i * 120;
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(wx - 4, 86, 68, 52);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(wx, 90, 60, 44);
      ctx.fillStyle = 'rgba(186,230,253,0.28)';
      ctx.fillRect(wx + 4, 94, 24, 36);
    }

    // 2nd-floor windows & lower blue signboard cleanly ABOVE the red sloped awnings
    ctx.fillStyle = '#1e3a8a';
    ctx.font = 'bold 30px Tahoma, "Vazirmatn", sans-serif';
    ctx.fillText('مدیریت شمالغرب کشور', w * 0.5, 180);

    for (let i = 0; i < 8; i++) {
      const wx = 44 + i * 120;
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(wx - 3, 202, 66, 42);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(wx, 205, 60, 36);
      ctx.fillStyle = 'rgba(186,230,253,0.22)';
      ctx.fillRect(wx + 4, 209, 26, 28);
    }

    // Ground-floor shadowed shopfront arcade (sits strictly underneath the 3D red sloped awnings!)
    const sg = ctx.createLinearGradient(0, 264, 0, h);
    sg.addColorStop(0, '#18181b');
    sg.addColorStop(0.25, '#27272a');
    sg.addColorStop(1, '#18181b');
    ctx.fillStyle = sg;
    ctx.fillRect(0, 264, w, h - 264);

    for (let i = 0; i < 7; i++) {
      const bx = 24 + i * 140;
      ctx.fillStyle = i % 2 === 0 ? '#7f1d1d' : '#334155';
      ctx.fillRect(bx, 274, 118, 22);
      const wg = ctx.createLinearGradient(bx, 300, bx, h - 10);
      wg.addColorStop(0, '#0f172a');
      wg.addColorStop(0.6, '#4b5563');
      wg.addColorStop(1, '#1f2937');
      ctx.fillStyle = wg;
      ctx.fillRect(bx + 4, 300, 110, 74);
      ctx.fillStyle = 'rgba(254,240,138,0.28)';
      ctx.fillRect(bx + 12, 314, 94, 40);
      ctx.strokeStyle = '#9ca3af';
      ctx.lineWidth = 3;
      ctx.strokeRect(bx + 4, 300, 110, 74);
    }
  });
}

function makeLcdWingTexture(anisotropy: number): THREE.CanvasTexture {
  return makeSignTexture(256, 256, anisotropy, (ctx, w, h) => {
    ctx.fillStyle = '#c81e1e';
    ctx.fillRect(0, 0, w, h);
    // Yellow glowing LCD signboard
    ctx.fillStyle = '#facc15';
    ctx.fillRect(28, 72, w - 56, 76);
    ctx.strokeStyle = '#7f1d1d';
    ctx.lineWidth = 5;
    ctx.strokeRect(28, 72, w - 56, 76);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#111827';
    ctx.font = 'bold 50px Arial, sans-serif';
    ctx.fillText('LCD', w * 0.5, 112);
    ctx.fillStyle = '#fef08a';
    ctx.font = 'bold 22px Tahoma, "Vazirmatn", sans-serif';
    ctx.fillText('صوتی و تصویری · تعمیرات', w * 0.5, 190);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 20px Tahoma, "Vazirmatn", sans-serif';
    ctx.fillText('موبایل و لوازم جانبی', w * 0.5, 42);
  });
}

function makeWhiteArchedTexture(anisotropy: number): THREE.CanvasTexture {
  return makeSignTexture(512, 256, anisotropy, (ctx, w, h) => {
    // Classic cream-white stucco upper wall
    ctx.fillStyle = '#e9e4da';
    ctx.fillRect(0, 0, w, h);
    // Vertical classical stone pilasters
    ctx.fillStyle = '#f4f0e7';
    for (let x = 0; x <= w; x += 64) {
      ctx.fillRect(x - 6, 0, 12, 152);
    }
    // 7 distinctive arched second-floor windows (matches Neshan photos 4, 8, 11)
    const count = 7;
    const step = w / count;
    for (let i = 0; i < count; i++) {
      const cx = (i + 0.5) * step;
      // Arch molding
      ctx.fillStyle = '#d1c8b9';
      ctx.beginPath();
      ctx.arc(cx, 62, 22, Math.PI, 0);
      ctx.lineTo(cx + 22, 126);
      ctx.lineTo(cx - 22, 126);
      ctx.closePath();
      ctx.fill();
      // Dark arched window recess
      ctx.fillStyle = '#253341';
      ctx.beginPath();
      ctx.arc(cx, 64, 17, Math.PI, 0);
      ctx.lineTo(cx + 17, 122);
      ctx.lineTo(cx - 17, 122);
      ctx.closePath();
      ctx.fill();
      // Window mullions
      ctx.fillStyle = '#ded8cc';
      ctx.fillRect(cx - 1, 48, 2, 74);
      ctx.fillRect(cx - 17, 82, 34, 2);
      // Warm stone sill
      ctx.fillStyle = '#bdb4a4';
      ctx.fillRect(cx - 24, 124, 48, 6);
    }
    // Cornice line
    ctx.fillStyle = '#b4ab9d';
    ctx.fillRect(0, 146, w, 6);

    // Signature glossy cyan-blue ground-floor composite fascia band
    const bg = ctx.createLinearGradient(0, 152, 0, 186);
    bg.addColorStop(0, '#0284c7');
    bg.addColorStop(0.5, '#0ea5e9');
    bg.addColorStop(1, '#0369a1');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 152, w, 36);
    ctx.fillStyle = '#e0f2fe';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 20px Tahoma, "Vazirmatn", sans-serif';
    ctx.fillText('فروشگاه و نمایشگاه لوازم خانگی و تجهیزات مافی', w * 0.5, 170);

    // Recessed showroom glazing underneath
    ctx.fillStyle = '#1b2833';
    ctx.fillRect(0, 188, w, 68);
    for (let i = 0; i < 6; i++) {
      const bx = 14 + i * 82;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(239,68,68,0.65)' : 'rgba(241,245,249,0.28)';
      ctx.fillRect(bx + 8, 198, 44, 16);
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 3;
      ctx.strokeRect(bx, 190, 68, 62);
    }
  });
}

function makeBuffTowerTexture(anisotropy: number): THREE.CanvasTexture {
  return makeSignTexture(256, 512, anisotropy, (ctx, w, h) => {
    ctx.fillStyle = '#d4ad75';
    ctx.fillRect(0, 0, w, h);
    // Warm sandstone/brick horizontal coursing matching sunlit blank gable in photos 3, 6, 9, 12
    let rng = 42019;
    const rand = () => {
      rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
      return (rng & 0xffff) / 0xffff;
    };
    for (let y = 0; y < h; y += 10) {
      ctx.fillStyle = 'rgba(110,72,28,0.18)';
      ctx.fillRect(0, y, w, 1);
      for (let x = ((y / 10) % 2) * 16; x < w; x += 32) {
        ctx.fillStyle = rand() > 0.5 ? 'rgba(255,232,190,0.08)' : 'rgba(105,68,26,0.09)';
        ctx.fillRect(x, y + 1, 30, 8);
      }
    }
    // Subtle vertical travertine trim ribs
    ctx.fillStyle = '#e7d6b5';
    ctx.fillRect(0, 0, 14, h);
    ctx.fillRect(w - 14, 0, 14, h);
  });
}

function makeApartmentFacadeTex(
  anisotropy: number,
  wallColor: string,
  trimColor: string,
  mortarColor: string,
  floors: number,
  cols: number,
  brickCourses = false
): THREE.CanvasTexture {
  return makeSignTexture(256, 384, anisotropy, (ctx, w, h) => {
    ctx.fillStyle = wallColor;
    ctx.fillRect(0, 0, w, h);
    if (brickCourses) {
      let rng = 918273;
      const rand = () => {
        rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
        return (rng & 0xffff) / 0xffff;
      };
      for (let y = 0; y < h; y += 8) {
        ctx.fillStyle = mortarColor;
        ctx.fillRect(0, y, w, 1);
        for (let x = ((y / 8) % 2) * 12; x < w; x += 24) {
          ctx.fillStyle = rand() > 0.5 ? 'rgba(255,240,210,0.08)' : 'rgba(30,20,10,0.09)';
          ctx.fillRect(x, y + 1, 22, 6);
        }
      }
    }
    // Roof parapet cap
    ctx.fillStyle = trimColor;
    ctx.fillRect(0, 0, w, 14);
    ctx.fillStyle = 'rgba(0,0,0,0.16)';
    ctx.fillRect(0, 14, w, 4);

    const usableTop = 26;
    const usableH = h - usableTop - 16;
    const rowH = usableH / floors;
    const colW = w / cols;
    for (let fl = 0; fl < floors; fl++) {
      const fy = usableTop + fl * rowH;
      // Subtle floor slab band
      ctx.fillStyle = trimColor;
      ctx.fillRect(0, fy + rowH - 5, w, 4);
      for (let c = 0; c < cols; c++) {
        const wx = c * colW + colW * 0.22;
        const ww = colW * 0.56;
        const wy = fy + rowH * 0.18;
        const wh = rowH * 0.58;
        // Stone window surround & sill
        ctx.fillStyle = trimColor;
        ctx.fillRect(wx - 3, wy - 2, ww + 6, wh + 6);
        ctx.fillStyle = '#243240';
        ctx.fillRect(wx, wy, ww, wh);
        // Subtle sky reflection + central mullion
        ctx.fillStyle = 'rgba(186,230,253,0.22)';
        ctx.fillRect(wx + 2, wy + 2, ww * 0.44, wh - 4);
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(wx + ww * 0.48, wy, 2, wh);
        ctx.fillRect(wx, wy + wh * 0.55, ww, 2);
      }
    }
  });
}

function makeVerticalBannerTex(
  anisotropy: number,
  bgTop: string,
  bgBot: string,
  title: string,
  sub: string,
  textColor: string
): THREE.CanvasTexture {
  return makeSignTexture(128, 384, anisotropy, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, bgTop);
    g.addColorStop(1, bgBot);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    ctx.fillRect(8, 12, w - 16, 6);
    ctx.fillRect(8, h - 18, w - 16, 6);
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 3;
    ctx.strokeRect(8, 22, w - 16, h - 44);
    ctx.save();
    ctx.translate(w * 0.5, h * 0.5);
    ctx.rotate(Math.PI / 2);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = textColor;
    ctx.font = 'bold 34px Tahoma, "Vazirmatn", sans-serif';
    ctx.fillText(title, 0, -16);
    ctx.font = 'bold 21px Tahoma, "Vazirmatn", sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(sub, 0, 22);
    ctx.restore();
  });
}

function makeBakeryGalleryTex(anisotropy: number): THREE.CanvasTexture {
  return makeSignTexture(512, 160, anisotropy, (ctx, w, h) => {
    ctx.fillStyle = '#e7dac2';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#473624';
    ctx.fillRect(10, 10, w - 20, 44);
    ctx.strokeStyle = '#d4a359';
    ctx.lineWidth = 3;
    ctx.strokeRect(10, 10, w - 20, 44);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fde68a';
    ctx.font = 'bold 26px Tahoma, "Vazirmatn", sans-serif';
    ctx.fillText('گالری نان و شیرینی چهارراه مافی', w * 0.5, 33);
    // Warm lit pastry display windows
    for (let i = 0; i < 4; i++) {
      const x = 18 + i * 122;
      const g = ctx.createLinearGradient(x, 64, x, 148);
      g.addColorStop(0, '#5a3d24');
      g.addColorStop(0.5, '#8a6234');
      g.addColorStop(1, '#2f1f12');
      ctx.fillStyle = g;
      ctx.fillRect(x, 64, 108, 86);
      ctx.strokeStyle = '#d6c6ae';
      ctx.lineWidth = 3;
      ctx.strokeRect(x, 64, 108, 86);
      ctx.fillStyle = 'rgba(255,244,204,0.45)';
      ctx.fillRect(x + 8, 118, 92, 18);
    }
  });
}

/**
 * Builds the real-world photographed Chaharrah Mafi (چهارراه مافی) intersection landmarks
 * aligned accurately to real OSM coordinates & Saheli->Mafi approach along Dastgheib Blvd:
 * - WEST corner (172, 292 — ahead-LEFT when arriving from Saheli!): پایتخت ورزش (Paytakht-e Varzesh) curved red/white Sports Complex + LCD wing + tall telecom mast
 * - NORTH corner (210, 246 — ahead-RIGHT when arriving from Saheli!): Classic 2-story white arched-window building with cyan-blue storefront band + tall yellow/slate-grey 6-story tower behind it
 * - EAST corner (268, 308 — near-RIGHT when arriving from Saheli!): Tall sunlit yellow-buff 6-story tower w/ curved cream nose + 3-story brown brick pastry gallery
 * - SOUTH corner (206, 366 — near-LEFT when arriving from Saheli!): Low-rise warm terracotta brick corner + red roadside billboard
 * - Green-and-white painted boulevard medians centered accurately between real OSM one-way carriageways
 */
export function buildChaharrahMafiLandmarks(opts: MafiLandmarkOptions): THREE.Group {
  const { demY, anisotropy, registerTex, registerMat, addGeo, trunkGeo, broadGeo, trunkMat, leafBroadMat } = opts;
  const root = new THREE.Group();
  root.name = 'chaharrah_mafi_photoreal';

  const curbStripeTex = registerTex(makeCurbStripeTexture(anisotropy));
  curbStripeTex.wrapS = THREE.RepeatWrapping;
  curbStripeTex.wrapT = THREE.ClampToEdgeWrapping;
  curbStripeTex.repeat.set(8, 1);

  const sportsBannerTex = registerTex(makeSportsBannerTexture(anisotropy));
  const lcdWingTex = registerTex(makeLcdWingTexture(anisotropy));
  const whiteArchedTex = registerTex(makeWhiteArchedTexture(anisotropy));
  const buffTowerTex = registerTex(makeBuffTowerTexture(anisotropy));
  const bakeryTex = registerTex(makeBakeryGalleryTex(anisotropy));
  const bannerYellowTex = registerTex(makeVerticalBannerTex(anisotropy, '#fde047', '#dc2626', 'پایتخت ورزش', 'چهارراه مافی · ارومیه', '#450a0a'));
  const bannerTealTex = registerTex(makeVerticalBannerTex(anisotropy, '#0d9488', '#db2777', 'مجموعه ورزشی', 'بلوار شهید دستغیب', '#fef08a'));
  const rearYellowAptTex = registerTex(makeApartmentFacadeTex(anisotropy, '#dfc378', '#ede4ce', 'rgba(120,88,34,0.18)', 6, 4, true));
  const rearSlateAptTex = registerTex(makeApartmentFacadeTex(anisotropy, '#464d57', '#8b94a1', 'rgba(20,24,30,0.25)', 5, 3, false));
  const brownBrickAptTex = registerTex(makeApartmentFacadeTex(anisotropy, '#8f6544', '#dfd2bc', 'rgba(60,35,18,0.26)', 3, 4, true));
  const terracottaAptTex = registerTex(makeApartmentFacadeTex(anisotropy, '#a66b43', '#e5d9c3', 'rgba(72,38,18,0.24)', 2, 5, true));
  const billboardTex = registerTex(
    makeSignTexture(256, 160, anisotropy, (ctx, w, h) => {
      ctx.fillStyle = '#fef2f2';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#b91c1c';
      ctx.fillRect(0, 0, w, 92);
      ctx.strokeStyle = '#7f1d1d';
      ctx.lineWidth = 6;
      ctx.strokeRect(3, 3, w - 6, h - 6);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 28px Tahoma, "Vazirmatn", sans-serif';
      ctx.fillText('بلوار رسالت', w * 0.5, 48);
      ctx.fillStyle = '#7f1d1d';
      ctx.font = 'bold 22px Tahoma, "Vazirmatn", sans-serif';
      ctx.fillText('چهارراه مافی · ارومیه', w * 0.5, 126);
    })
  );

  const redMat = registerMat(new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.45, metalness: 0.15 }));
  const redAwningMat = registerMat(new THREE.MeshStandardMaterial({ color: 0xc22727, roughness: 0.85 }));
  const whiteCompMat = registerMat(new THREE.MeshStandardMaterial({ color: 0xe6e5e0, roughness: 0.42, metalness: 0.12 }));
  const steelMat = registerMat(new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.42, metalness: 0.65 }));
  const darkGlassMat = registerMat(new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.18, metalness: 0.55 }));
  const darkPlinthMat = registerMat(new THREE.MeshStandardMaterial({ color: 0x3b3733, roughness: 0.88 }));
  const brownBrickMat = registerMat(new THREE.MeshStandardMaterial({ map: brownBrickAptTex, roughness: 0.88 }));
  const terracottaMat = registerMat(new THREE.MeshStandardMaterial({ map: terracottaAptTex, roughness: 0.88 }));
  const slateGreyMat = registerMat(new THREE.MeshStandardMaterial({ map: rearSlateAptTex, roughness: 0.76 }));
  const warmYellowMat = registerMat(new THREE.MeshStandardMaterial({ map: rearYellowAptTex, roughness: 0.76 }));
  const creamTrimMat = registerMat(new THREE.MeshStandardMaterial({ color: 0xebe4d4, roughness: 0.78 }));
  const shrubMat = registerMat(new THREE.MeshStandardMaterial({ color: 0x486e33, roughness: 0.92 }));
  const flowerMat = registerMat(new THREE.MeshStandardMaterial({ color: 0xc97b2b, roughness: 0.9 }));
  const curbStripeMat = registerMat(new THREE.MeshStandardMaterial({ map: curbStripeTex, roughness: 0.85 }));
  const medianTopMat = registerMat(new THREE.MeshStandardMaterial({ color: 0x6b6a5e, roughness: 0.94 }));
  const medianBoxMats = [curbStripeMat, curbStripeMat, medianTopMat, medianTopMat, curbStripeMat, curbStripeMat];
  const sportsFacadeMat = registerMat(new THREE.MeshStandardMaterial({ map: sportsBannerTex, roughness: 0.46, metalness: 0.14 }));
  const lcdWingMat = registerMat(new THREE.MeshStandardMaterial({ map: lcdWingTex, roughness: 0.42, emissive: 0x451a03, emissiveIntensity: 0.18 }));
  const whiteArchedMat = registerMat(new THREE.MeshStandardMaterial({ map: whiteArchedTex, roughness: 0.62 }));
  const buffTowerMat = registerMat(new THREE.MeshStandardMaterial({ map: buffTowerTex, roughness: 0.84 }));
  const bakeryMat = registerMat(new THREE.MeshStandardMaterial({ map: bakeryTex, roughness: 0.72 }));
  const billboardMat = registerMat(new THREE.MeshStandardMaterial({ map: billboardTex, roughness: 0.65 }));
  const bannerYellowMat = registerMat(new THREE.MeshStandardMaterial({ map: bannerYellowTex, side: THREE.DoubleSide, roughness: 0.7 }));
  const bannerTealMat = registerMat(new THREE.MeshStandardMaterial({ map: bannerTealTex, side: THREE.DoubleSide, roughness: 0.7 }));
  const sigPoleWhiteMat = registerMat(new THREE.MeshStandardMaterial({ color: 0xd4d6d9, roughness: 0.45, metalness: 0.5 }));
  const sigBoxMat = registerMat(new THREE.MeshStandardMaterial({ color: 0x181c22, roughness: 0.7 }));
  const sigRedMat = registerMat(new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 1.5 }));
  const sigGreenMat = registerMat(new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x22c55e, emissiveIntensity: 1.1 }));

  const faceToward = (g: THREE.Object3D, x: number, z: number) => {
    g.rotation.y = Math.atan2(MAFI_CENTER.x - x, MAFI_CENTER.z - z);
  };

  // =========================================================================
  // 1. WEST CORNER (172, 292): پایتخت ورزش (Paytakht-e Varzesh)
  //    Ahead-LEFT corner when arriving from Saheli along Dastgheib Blvd!
  //    Matches Neshan photos 03-30-13, 03-30-17, 03-30-35, 03-31-05, 03-31-08!
  // =========================================================================
  {
    const g = new THREE.Group();
    const x = 172;
    const z = 292;
    const y = demY(x, z);
    g.position.set(x, y, z);
    faceToward(g, x, z);

    // Foundation plinth skirt
    const plinth = new THREE.Mesh(addGeo(new THREE.BoxGeometry(20.5, 2.2, 13.5)), darkPlinthMat);
    plinth.position.set(0.6, -0.75, 0);
    g.add(plinth);

    // Curved front composite drum (3 floors: 10.4m tall)
    const drum = new THREE.Mesh(addGeo(new THREE.CylinderGeometry(8.8, 8.8, 10.4, 24, 1, false, -Math.PI * 0.46, Math.PI * 0.92)), sportsFacadeMat);
    drum.position.set(-0.9, 5.2, -1.6);
    drum.castShadow = true;
    drum.receiveShadow = true;
    g.add(drum);

    // Solid white rear backing box
    const back = new THREE.Mesh(addGeo(new THREE.BoxGeometry(17.5, 10.4, 8.4)), whiteCompMat);
    back.position.set(-0.9, 5.2, -3.0);
    back.castShadow = true;
    back.receiveShadow = true;
    g.add(back);

    // Continuous red sloped ground-floor awnings wrapping around the curved frontage
    for (let i = -3; i <= 3; i++) {
      const a = i * 0.21;
      const aw = new THREE.Mesh(addGeo(new THREE.BoxGeometry(2.6, 0.14, 1.85)), redAwningMat);
      aw.position.set(-0.9 + Math.sin(a) * 9.35, 3.15, -1.6 + Math.cos(a) * 9.35);
      aw.rotation.y = a;
      aw.rotation.x = 0.28;
      g.add(aw);
    }

    // Bold crimson-red rooftop frame ribs & exposed vertical steel rods
    const topRedBand = new THREE.Mesh(addGeo(new THREE.CylinderGeometry(9.05, 9.05, 0.65, 24, 1, true, -Math.PI * 0.46, Math.PI * 0.92)), redMat);
    topRedBand.position.set(-0.9, 10.4, -1.6);
    g.add(topRedBand);
    for (let i = -2; i <= 2; i++) {
      const rod = new THREE.Mesh(addGeo(new THREE.CylinderGeometry(0.11, 0.14, 3.2, 6)), redMat);
      const a = i * 0.34;
      rod.position.set(-0.9 + Math.sin(a) * 8.6, 11.9, -1.6 + Math.cos(a) * 8.6);
      g.add(rod);
    }

    // Red vertical accent wing with glowing yellow "LCD" sign on RIGHT edge (local +X -> right side from intersection!)
    const lcdWing = new THREE.Mesh(addGeo(new THREE.BoxGeometry(5.6, 10.8, 5.2)), redMat);
    lcdWing.position.set(8.6, 5.4, 1.5);
    lcdWing.castShadow = true;
    g.add(lcdWing);

    const lcdFace = new THREE.Mesh(addGeo(new THREE.PlaneGeometry(5.0, 7.6)), lcdWingMat);
    lcdFace.position.set(8.6, 5.6, 4.14);
    g.add(lcdFace);

    const lcdDarkWin = new THREE.Mesh(addGeo(new THREE.BoxGeometry(4.2, 2.2, 0.2)), darkGlassMat);
    lcdDarkWin.position.set(8.6, 1.5, 4.1);
    g.add(lcdDarkWin);

    // Subtle red left-flank accent pilaster (matching Neshan photo 03-31-05)
    const leftTrim = new THREE.Mesh(addGeo(new THREE.BoxGeometry(1.3, 10.5, 3.6)), redMat);
    leftTrim.position.set(-9.1, 5.25, -0.3);
    g.add(leftTrim);

    // Tall white telecom/cellular mast rising directly behind Paytakht-e Varzesh
    const mastPole = new THREE.Mesh(addGeo(new THREE.CylinderGeometry(0.18, 0.42, 24, 8)), steelMat);
    mastPole.position.set(-1.8, 22, -4.5);
    g.add(mastPole);
    for (const hOff of [28, 31.5, 33.4]) {
      const antRing = new THREE.Mesh(addGeo(new THREE.BoxGeometry(1.5, 0.75, 1.5)), whiteCompMat);
      antRing.position.set(-1.8, hOff, -4.5);
      g.add(antRing);
    }

    root.add(g);
  }

  // =========================================================================
  // 2. NORTH CORNER (210, 246): Classic White 2-Story Arched-Window Building
  //    with Cyan-Blue Storefront Band + Tall Yellow & Slate-Grey 6-Story Tower Behind
  //    Ahead-RIGHT corner when arriving from Saheli along Dastgheib Blvd!
  //    Matches Neshan photos 03-30-17, 03-30-50, 03-31-01, 03-31-05!
  // =========================================================================
  {
    const g = new THREE.Group();
    const x = 210;
    const z = 246;
    const y = demY(x, z);
    g.position.set(x, y, z);
    faceToward(g, x, z);

    const plinth = new THREE.Mesh(addGeo(new THREE.BoxGeometry(18.5, 2.2, 11.5)), darkPlinthMat);
    plinth.position.set(0, -0.75, 0);
    g.add(plinth);

    const mainBody = new THREE.Mesh(addGeo(new THREE.BoxGeometry(17.8, 8.4, 9.6)), creamTrimMat);
    mainBody.position.set(0, 4.2, 0);
    mainBody.castShadow = true;
    mainBody.receiveShadow = true;
    g.add(mainBody);

    const frontFace = new THREE.Mesh(addGeo(new THREE.PlaneGeometry(17.8, 8.4)), whiteArchedMat);
    frontFace.position.set(0, 4.2, 4.83);
    g.add(frontFace);

    // Tall warm sunlit yellow 6-story block (left/NW side from intersection) + dark slate-grey block (right/NE side)
    // Matches Neshan photos 03-30-17, 03-31-01 & 03-31-05!
    const rearYellow = new THREE.Mesh(addGeo(new THREE.BoxGeometry(9.6, 18.8, 9.4)), warmYellowMat);
    rearYellow.position.set(-3.4, 9.4, -7.8);
    rearYellow.castShadow = true;
    g.add(rearYellow);
    const rearSlate = new THREE.Mesh(addGeo(new THREE.BoxGeometry(7.2, 17.6, 8.8)), slateGreyMat);
    rearSlate.position.set(5.0, 8.8, -7.2);
    rearSlate.castShadow = true;
    g.add(rearSlate);

    root.add(g);
  }

  // =========================================================================
  // 3. EAST CORNER (268, 308): Tall 6-Story Sunlit Buff/Sandstone Tower
  //    with Curved Cream Nose + 3-Story Brown Brick Pastry Gallery
  //    Near-RIGHT corner when arriving from Saheli along Dastgheib Blvd!
  //    Matches Neshan photos 03-30-40, 03-30-47, 03-31-01, 03-31-19!
  // =========================================================================
  {
    const g = new THREE.Group();
    const x = 268;
    const z = 308;
    const y = demY(x, z);
    g.position.set(x, y, z);
    faceToward(g, x, z);

    const plinth = new THREE.Mesh(addGeo(new THREE.BoxGeometry(20, 2.4, 14)), darkPlinthMat);
    plinth.position.set(0, -0.8, 0);
    g.add(plinth);

    // Iconic tall buff/sand 6-story tower (19.5m) with sunlit blank gable wall
    const tower = new THREE.Mesh(addGeo(new THREE.BoxGeometry(9.6, 19.5, 11.8)), buffTowerMat);
    tower.position.set(-4.6, 9.75, -0.5);
    tower.castShadow = true;
    tower.receiveShadow = true;
    g.add(tower);

    // Narrow curved cream corner nose (LEFT side when viewed from intersection -> local -X!)
    const nose = new THREE.Mesh(addGeo(new THREE.CylinderGeometry(2.6, 2.6, 19.5, 16)), creamTrimMat);
    nose.position.set(-9.1, 9.75, 4.1);
    g.add(nose);
    const noseCap = new THREE.Mesh(addGeo(new THREE.CylinderGeometry(2.8, 2.8, 0.55, 16)), buffTowerMat);
    noseCap.position.set(-9.1, 19.65, 4.1);
    g.add(noseCap);
    for (let fl = 0; fl < 5; fl++) {
      for (const ang of [-0.25, 0.45]) {
        const slot = new THREE.Mesh(addGeo(new THREE.BoxGeometry(1.15, 1.55, 0.25)), darkGlassMat);
        slot.position.set(-9.1 + Math.sin(ang) * 2.58, 4.6 + fl * 3.15, 4.1 + Math.cos(ang) * 2.58);
        slot.rotation.y = ang;
        g.add(slot);
      }
    }

    // Adjacent lower 3-story brown brick commercial block with cream/gold pastry gallery (RIGHT side -> local +X!)
    const brickBlock = new THREE.Mesh(addGeo(new THREE.BoxGeometry(9.8, 10.2, 9.2)), brownBrickMat);
    brickBlock.position.set(5.2, 5.1, 1.4);
    brickBlock.castShadow = true;
    brickBlock.receiveShadow = true;
    g.add(brickBlock);

    const galleryCap = new THREE.Mesh(addGeo(new THREE.BoxGeometry(10.2, 0.45, 9.6)), creamTrimMat);
    galleryCap.position.set(5.2, 10.35, 1.4);
    g.add(galleryCap);

    const galleryFace = new THREE.Mesh(addGeo(new THREE.PlaneGeometry(9.6, 3.6)), bakeryMat);
    galleryFace.position.set(5.2, 2.0, 6.04);
    g.add(galleryFace);

    root.add(g);
  }

  // =========================================================================
  // 4. SOUTH CORNER (206, 366): Low-Rise Warm Terracotta Brick Corner + Red Billboard
  //    Near-LEFT corner when arriving from Saheli along Dastgheib Blvd!
  //    Matches Neshan photos 03-30-40 & 03-31-08!
  // =========================================================================
  {
    const g = new THREE.Group();
    const x = 206;
    const z = 366;
    const y = demY(x, z);
    g.position.set(x, y, z);
    faceToward(g, x, z);

    const plinth = new THREE.Mesh(addGeo(new THREE.BoxGeometry(16, 2.2, 11)), darkPlinthMat);
    plinth.position.set(0, -0.75, 0);
    g.add(plinth);

    const bld = new THREE.Mesh(addGeo(new THREE.BoxGeometry(15.2, 7.6, 10.2)), terracottaMat);
    bld.position.set(0, 3.8, 0);
    bld.castShadow = true;
    bld.receiveShadow = true;
    g.add(bld);

    // Ground-floor dark shutters & upper cream brick cornice
    const trim = new THREE.Mesh(addGeo(new THREE.BoxGeometry(15.6, 0.45, 10.6)), creamTrimMat);
    trim.position.set(0, 7.7, 0);
    g.add(trim);
    const awningStrip = new THREE.Mesh(addGeo(new THREE.BoxGeometry(15.2, 0.25, 0.9)), darkPlinthMat);
    awningStrip.position.set(0, 3.1, 5.45);
    g.add(awningStrip);
    for (let i = -2; i <= 2; i++) {
      const shutter = new THREE.Mesh(addGeo(new THREE.BoxGeometry(2.1, 2.75, 0.16)), darkPlinthMat);
      shutter.position.set(i * 2.8, 1.45, 5.14);
      g.add(shutter);
    }

    // Iconic red/white corner billboard beside low terracotta corner (Neshan photos 03-30-40 & 03-31-08)
    const bbPole = new THREE.Mesh(addGeo(new THREE.CylinderGeometry(0.14, 0.18, 4.8, 8)), steelMat);
    bbPole.position.set(6.4, 2.4, 6.2);
    const bbFrame = new THREE.Mesh(addGeo(new THREE.BoxGeometry(4.8, 3.0, 0.22)), billboardMat);
    bbFrame.position.set(6.4, 5.4, 6.2);
    g.add(bbPole, bbFrame);

    root.add(g);
  }

  // =========================================================================
  // 5. GREEN-AND-WHITE BOULEVARD MEDIANS, SHRUB PLANTERS &
  //    TWIN VERTICAL BANNER POLES — strictly centered between real OSM carriageways!
  // =========================================================================
  const medians: Array<{ ax: number; az: number; bx: number; bz: number; width: number; bannerPoleAt?: number }> = [
    // Resalat NE median (dead-center between outbound & inbound Resalat!)
    { ax: 237.0, az: 289.0, bx: 260.0, bz: 262.0, width: 2.0, bannerPoleAt: 0.24 },
    // Resalat SW median (dead-center between outbound & inbound Resalat!)
    { ax: 198.5, az: 328.7, bx: 162.2, bz: 365.0, width: 2.0, bannerPoleAt: 0.22 },
    // Dastgheib SE median (dead-center between Saheli->Mafi & Mafi->Saheli carriageways!)
    { ax: 238.0, az: 334.0, bx: 274.0, bz: 378.0, width: 1.9, bannerPoleAt: 0.24 },
  ];

  for (const m of medians) {
    const dx = m.bx - m.ax;
    const dz = m.bz - m.az;
    const len = Math.hypot(dx, dz);
    const yaw = Math.atan2(dx, dz);
    const mx = (m.ax + m.bx) * 0.5;
    const mz = (m.az + m.bz) * 0.5;
    const my = demY(mx, mz);

    const mg = new THREE.Group();
    mg.position.set(mx, my + 0.08, mz);
    mg.rotation.y = yaw;

    // Raised green-and-white striped curb island (concrete/soil top, striped vertical curbs)
    const island = new THREE.Mesh(addGeo(new THREE.BoxGeometry(m.width, 0.36, len)), medianBoxMats);
    island.position.y = 0.18;
    island.receiveShadow = true;
    mg.add(island);

    // Low rounded nose shrub planter at intersection-facing tip
    const nose = new THREE.Mesh(addGeo(new THREE.CylinderGeometry(m.width * 0.52, m.width * 0.55, 0.38, 12)), [curbStripeMat, medianTopMat, medianTopMat]);
    nose.position.set(0, 0.19, -len * 0.5);
    mg.add(nose);

    const shrub = new THREE.Mesh(addGeo(new THREE.DodecahedronGeometry(m.width * 0.42, 1)), shrubMat);
    shrub.scale.set(1.0, 0.52, 1.3);
    shrub.position.set(0, 0.42, -len * 0.5 + 1.2);
    mg.add(shrub);

    for (let f = -1; f <= 1; f++) {
      const fl = new THREE.Mesh(addGeo(new THREE.SphereGeometry(0.22, 6, 6)), flowerMat);
      fl.position.set(f * 0.42, 0.44, -len * 0.5 + 0.3);
      mg.add(fl);
    }

    // Twin tall vertical advertising banner poles (exact signature of photos 1, 3, 4, 5, 6, 7, 10!)
    if (m.bannerPoleAt !== undefined) {
      const pz = -len * 0.5 + len * m.bannerPoleAt;
      const pole = new THREE.Mesh(addGeo(new THREE.CylinderGeometry(0.11, 0.14, 9.8, 8)), sigPoleWhiteMat);
      pole.position.set(0, 4.9, pz);
      mg.add(pole);

      const crossbar = new THREE.Mesh(addGeo(new THREE.BoxGeometry(2.6, 0.1, 0.1)), steelMat);
      crossbar.position.set(0, 9.4, pz);
      mg.add(crossbar);
      const crossbarLow = new THREE.Mesh(addGeo(new THREE.BoxGeometry(2.6, 0.1, 0.1)), steelMat);
      crossbarLow.position.set(0, 4.4, pz);
      mg.add(crossbarLow);

      const leftBan = new THREE.Mesh(addGeo(new THREE.PlaneGeometry(1.12, 4.85)), bannerYellowMat);
      leftBan.position.set(-0.68, 6.9, pz);
      mg.add(leftBan);

      const rightBan = new THREE.Mesh(addGeo(new THREE.PlaneGeometry(1.12, 4.85)), bannerTealMat);
      rightBan.position.set(0.68, 6.9, pz);
      mg.add(rightBan);
    }

    root.add(mg);
  }

  // Tall white cantilever traffic signal masts on the wide intersection corners (photos 2, 3, 6, 12)
  const mastSpots: Array<{ x: number; z: number; yaw: number }> = [
    { x: 245, z: 318, yaw: Math.PI * 0.72 },
    { x: 204, z: 274, yaw: -Math.PI * 0.28 },
    { x: 193, z: 312, yaw: Math.PI * 0.22 },
    { x: 232, z: 342, yaw: -Math.PI * 0.75 },
  ];
  for (const ms of mastSpots) {
    const sg = new THREE.Group();
    sg.position.set(ms.x, demY(ms.x, ms.z) + 0.05, ms.z);
    sg.rotation.y = ms.yaw;

    const pole = new THREE.Mesh(addGeo(new THREE.CylinderGeometry(0.11, 0.16, 6.2, 8)), sigPoleWhiteMat);
    pole.position.y = 3.1;
    const arm = new THREE.Mesh(addGeo(new THREE.BoxGeometry(4.4, 0.16, 0.16)), sigPoleWhiteMat);
    arm.position.set(-2.0, 5.95, 0);
    for (const bx of [-1.8, -3.5]) {
      const box = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.54, 1.48, 0.36)), sigBoxMat);
      box.position.set(bx, 5.65, 0);
      const r = new THREE.Mesh(addGeo(new THREE.SphereGeometry(0.13, 8, 8)), sigRedMat);
      r.position.set(bx, 6.08, 0.18);
      const gr = new THREE.Mesh(addGeo(new THREE.SphereGeometry(0.13, 8, 8)), sigGreenMat);
      gr.position.set(bx, 5.22, 0.18);
      sg.add(box, r, gr);
    }
    sg.add(pole, arm);
    root.add(sg);
  }

  // Lush mature Oriental plane trees framing the 4 Chaharrah Mafi corners behind sidewalks
  const cornerTrees: Array<{ x: number; z: number; scale: number; rot: number }> = [
    { x: 253, z: 292, scale: 1.25, rot: 0.4 },
    { x: 252, z: 326, scale: 1.15, rot: 1.7 },
    { x: 196, z: 263, scale: 1.32, rot: 2.3 },
    { x: 226, z: 261, scale: 1.18, rot: 0.9 },
    { x: 189, z: 286, scale: 1.12, rot: 3.1 },
    { x: 182, z: 317, scale: 1.24, rot: 1.1 },
    { x: 196, z: 350, scale: 1.28, rot: 2.8 },
    { x: 224, z: 355, scale: 1.16, rot: 0.5 },
  ];
  for (const t of cornerTrees) {
    const ty = demY(t.x, t.z) + 0.04;
    const tr = new THREE.Mesh(trunkGeo, trunkMat);
    tr.position.set(t.x, ty, t.z);
    tr.rotation.y = t.rot;
    tr.scale.setScalar(t.scale);
    const cr = new THREE.Mesh(broadGeo, leafBroadMat);
    cr.position.set(t.x, ty, t.z);
    cr.rotation.y = t.rot;
    cr.scale.setScalar(t.scale);
    root.add(tr, cr);
  }

  return root;
}
