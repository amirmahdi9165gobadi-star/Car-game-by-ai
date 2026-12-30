import * as THREE from 'three';
import { synthesizeVehicleContactAOBuffer } from './ambientOcclusion';
import { tileableFbm } from './realisticTextures';

function makeCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function finalizeColorTexture(
  canvas: HTMLCanvasElement,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

function finalizeDataTexture(
  canvas: HTMLCanvasElement,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

function normalTextureFromHeightCanvas(
  heightCanvas: HTMLCanvasElement,
  anisotropy: number,
  repeatX: number,
  repeatY: number,
  strength = 2.4
): THREE.DataTexture {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const ctx = heightCanvas.getContext('2d')!;
  const pixels = ctx.getImageData(0, 0, w, h).data;
  const out = new Uint8Array(w * h * 4);

  for (let y = 0; y < h; y++) {
    const ym = (y - 1 + h) % h;
    const yp = (y + 1) % h;
    for (let x = 0; x < w; x++) {
      const xm = (x - 1 + w) % w;
      const xp = (x + 1) % w;

      const hL = pixels[(y * w + xm) * 4] / 255;
      const hR = pixels[(y * w + xp) * 4] / 255;
      const hD = pixels[(ym * w + x) * 4] / 255;
      const hU = pixels[(yp * w + x) * 4] / 255;

      const nx = (hL - hR) * strength;
      const ny = (hD - hU) * strength;
      const nz = 1.0;
      const inv = 1 / Math.hypot(nx, ny, nz);

      const idx = (y * w + x) * 4;
      out[idx] = Math.round((nx * inv * 0.5 + 0.5) * 255);
      out[idx + 1] = Math.round((ny * inv * 0.5 + 0.5) * 255);
      out[idx + 2] = Math.round((nz * inv * 0.5 + 0.5) * 255);
      out[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(out, w, h, THREE.RGBAFormat);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Rich, grounded hexagonal/octagonal Iranian courtyard concrete paving tiles
 * with FBM stone grain, bevel shadows, tangent-space normalMap, and roughnessMap.
 */
export function createCourtyardTileTextures(anisotropy: number) {
  const size = 512;
  const [colorCanvas, ctx] = makeCanvas(size, size);
  const [bumpCanvas, bCtx] = makeCanvas(size, size);
  const [roughCanvas, rCtx] = makeCanvas(size, size);

  const img = ctx.createImageData(size, size);
  const bImg = bCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const stone = tileableFbm(u, v, 8, 3, 19);
      const grain = tileableFbm(u, v, 28, 2, 71);
      const idx = (y * size + x) * 4;

      const base = 152 + stone * 28 + grain * 14;
      img.data[idx] = Math.min(235, Math.round(base + 8));
      img.data[idx + 1] = Math.min(225, Math.round(base));
      img.data[idx + 2] = Math.min(210, Math.round(base - 11));
      img.data[idx + 3] = 255;

      const bv = Math.min(250, Math.round(175 + stone * 45 + grain * 24));
      bImg.data[idx] = bImg.data[idx + 1] = bImg.data[idx + 2] = bv;
      bImg.data[idx + 3] = 255;

      const rv = Math.min(250, Math.round(200 + (1 - stone) * 32));
      rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = rv;
      rImg.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  bCtx.putImageData(bImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  const cells = 2;
  const step = size / cells;
  for (let gy = 0; gy < cells; gy++) {
    for (let gx = 0; gx < cells; gx++) {
      const shade = (gx + gy) % 2 === 0 ? 'rgba(85,76,66,0.08)' : 'rgba(255,248,236,0.08)';
      ctx.fillStyle = shade;
      ctx.fillRect(gx * step, gy * step, step, step);
    }
  }

  const drawPattern = (
    c: CanvasRenderingContext2D,
    groutWidth: number,
    grooveColor: string,
    innerColor: string
  ) => {
    for (let gy = 0; gy < cells; gy++) {
      for (let gx = 0; gx < cells; gx++) {
        const cx = (gx + 0.5) * step;
        const cy = (gy + 0.5) * step;
        const r = step * 0.44;

        c.strokeStyle = grooveColor;
        c.lineWidth = groutWidth;
        c.strokeRect(gx * step, gy * step, step, step);

        c.strokeStyle = innerColor;
        c.lineWidth = groutWidth * 0.78;
        c.beginPath();
        for (let k = 0; k < 8; k++) {
          const a = (k * Math.PI) / 4 + Math.PI / 8;
          const px = cx + Math.cos(a) * r;
          const py = cy + Math.sin(a) * r;
          if (k === 0) c.moveTo(px, py);
          else c.lineTo(px, py);
        }
        c.closePath();
        c.stroke();

        const r2 = r * 0.54;
        c.beginPath();
        for (let k = 0; k < 8; k++) {
          const a = (k * Math.PI) / 4 + Math.PI / 8;
          const px = cx + Math.cos(a) * r2;
          const py = cy + Math.sin(a) * r2;
          if (k === 0) c.moveTo(px, py);
          else c.lineTo(px, py);
        }
        c.closePath();
        c.stroke();

        for (let k = 0; k < 4; k++) {
          const a = (k * Math.PI) / 2 + Math.PI / 4;
          c.beginPath();
          c.moveTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
          c.lineTo(cx + Math.cos(a) * (step * 0.7), cy + Math.sin(a) * (step * 0.7));
          c.stroke();
        }
      }
    }
  };

  drawPattern(ctx, 5, '#5b5349', '#776d61');
  drawPattern(bCtx, 7, '#1c1c1c', '#4f4f4f');
  drawPattern(rCtx, 7, '#f2f2f2', '#e4e4e4');

  return {
    map: finalizeColorTexture(colorCanvas, anisotropy, 12, 16),
    normalMap: normalTextureFromHeightCanvas(bumpCanvas, anisotropy, 12, 16, 2.2),
    roughnessMap: finalizeDataTexture(roughCanvas, anisotropy, 12, 16),
  };
}

/**
 * Cream horizontally grooved building facade siding with plaster grain and normalMap.
 */
export function createHouseWallTextures(anisotropy: number) {
  const size = 512;
  const [colorCanvas, ctx] = makeCanvas(size, size);
  const [bumpCanvas, bCtx] = makeCanvas(size, size);

  const img = ctx.createImageData(size, size);
  const bImg = bCtx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const n = tileableFbm(u, v, 10, 3, 43);
      const idx = (y * size + x) * 4;
      const base = 208 + n * 22;
      img.data[idx] = Math.min(245, Math.round(base + 4));
      img.data[idx + 1] = Math.min(238, Math.round(base - 2));
      img.data[idx + 2] = Math.min(225, Math.round(base - 14));
      img.data[idx + 3] = 255;

      const bv = Math.round(180 + n * 55);
      bImg.data[idx] = bImg.data[idx + 1] = bImg.data[idx + 2] = bv;
      bImg.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  bCtx.putImageData(bImg, 0, 0);

  const bands = 10;
  const bandH = size / bands;
  for (let i = 0; i < bands; i++) {
    const y = i * bandH;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(195,184,168,0.22)' : 'rgba(248,242,232,0.2)';
    ctx.fillRect(0, y, size, bandH);

    ctx.fillStyle = '#8b8072';
    ctx.fillRect(0, y + bandH - 4, size, 4);

    bCtx.fillStyle = '#282828';
    bCtx.fillRect(0, y + bandH - 5, size, 5);
  }

  return {
    map: finalizeColorTexture(colorCanvas, anisotropy, 3, 2),
    normalMap: normalTextureFromHeightCanvas(bumpCanvas, anisotropy, 3, 2, 2.0),
  };
}

/**
 * Weathered cement/plaster stucco courtyard perimeter walls with FBM plaster & normalMap.
 */
export function createStuccoWallTextures(anisotropy: number) {
  const size = 512;
  const [colorCanvas, ctx] = makeCanvas(size, size);
  const [bumpCanvas, bCtx] = makeCanvas(size, size);

  const img = ctx.createImageData(size, size);
  const bImg = bCtx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    const dampY = Math.max(0, (v - 0.65) / 0.35);
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const macro = tileableFbm(u, v, 6, 3, 97);
      const plaster = tileableFbm(u, v, 24, 3, 211);
      const streak = tileableFbm(u * 2.5, v * 0.25, 8, 2, 313);
      const idx = (y * size + x) * 4;

      const base = 165 + macro * 28 + plaster * 16 - dampY * 26 - Math.max(0, streak - 0.55) * 30;
      img.data[idx] = Math.max(110, Math.min(220, Math.round(base + 4)));
      img.data[idx + 1] = Math.max(106, Math.min(215, Math.round(base)));
      img.data[idx + 2] = Math.max(98, Math.min(204, Math.round(base - 8)));
      img.data[idx + 3] = 255;

      const bv = Math.max(40, Math.min(245, Math.round(115 + macro * 55 + plaster * 70)));
      bImg.data[idx] = bImg.data[idx + 1] = bImg.data[idx + 2] = bv;
      bImg.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  bCtx.putImageData(bImg, 0, 0);

  // Expansion joint seam
  ctx.strokeStyle = 'rgba(72,66,58,0.32)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(size * 0.5, 0);
  ctx.lineTo(size * 0.5, size);
  ctx.stroke();

  bCtx.strokeStyle = '#383838';
  bCtx.lineWidth = 3;
  bCtx.beginPath();
  bCtx.moveTo(size * 0.5, 0);
  bCtx.lineTo(size * 0.5, size);
  bCtx.stroke();

  return {
    map: finalizeColorTexture(colorCanvas, anisotropy, 2, 1),
    normalMap: normalTextureFromHeightCanvas(bumpCanvas, anisotropy, 2, 1, 2.5),
  };
}

/**
 * Fluted halogen headlight glass texture (Photos 2 & 4).
 */
export function createHeadlightLensTexture(anisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 128);
  const bg = ctx.createRadialGradient(128, 64, 10, 128, 64, 130);
  bg.addColorStop(0, '#eef4f8');
  bg.addColorStop(0.55, '#c2ccd4');
  bg.addColorStop(1, '#7c858e');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 256, 128);

  // Vertical glass prism flutes
  for (let x = 0; x < 256; x += 8) {
    ctx.fillStyle = x % 16 === 0 ? 'rgba(255,255,255,0.28)' : 'rgba(60,70,80,0.22)';
    ctx.fillRect(x, 0, 4, 128);
  }
  // Center horizontal beam line
  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.lineWidth = 2;
  ctx.strokeRect(8, 8, 240, 112);

  const tex = finalizeColorTexture(canvas, anisotropy, 1, 1);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/**
 * Horizontal ribbed taillight lens texture (Photo 3).
 */
export function createTaillightLensTexture(anisotropy: number, isRed: boolean): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 96);
  ctx.fillStyle = isRed ? '#9c1414' : '#26292e';
  ctx.fillRect(0, 0, 256, 96);

  for (let y = 0; y < 96; y += 6) {
    ctx.fillStyle = isRed
      ? y % 12 === 0
        ? 'rgba(255,95,80,0.35)'
        : 'rgba(60,4,4,0.4)'
      : y % 12 === 0
        ? 'rgba(130,140,150,0.22)'
        : 'rgba(12,14,16,0.45)';
    ctx.fillRect(0, y, 256, 3);
  }
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, 252, 92);

  const tex = finalizeColorTexture(canvas, anisotropy, 1, 1);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/**
 * Exact Iranian license plate from Photos 3 & 4: ۵۵ ق ۵۶۳ | ایران ۱۷
 */
export function createLicensePlateTexture(anisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 112);

  ctx.fillStyle = '#eceef0';
  ctx.fillRect(0, 0, 512, 112);

  ctx.strokeStyle = '#1b1f24';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, 506, 106);

  ctx.fillStyle = '#0c4ca3';
  ctx.fillRect(6, 6, 48, 100);

  ctx.fillStyle = '#239f40';
  ctx.fillRect(14, 14, 32, 9);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(14, 23, 32, 9);
  ctx.fillStyle = '#da0000';
  ctx.fillRect(14, 32, 32, 9);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 13px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('I.R.', 30, 74);
  ctx.fillText('IRAN', 30, 92);

  ctx.fillStyle = '#1b1f24';
  ctx.fillRect(408, 6, 4, 100);

  ctx.font = 'bold 20px Tahoma, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('ایـران', 459, 30);

  ctx.font = 'bold 56px Tahoma, sans-serif';
  ctx.fillText('۱۷', 459, 92);

  ctx.font = 'bold 64px Tahoma, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('۵۵  ق  ۵۶۳', 231, 82);

  const tex = finalizeColorTexture(canvas, anisotropy, 1, 1);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/**
 * Peugeot 405 8-hole silver wheel cover (Photos 2 & 7).
 */
export function createHubcapTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const [canvas, ctx] = makeCanvas(size, size);
  const cx = size / 2;
  const cy = size / 2;

  const grad = ctx.createRadialGradient(cx - 40, cy - 40, 20, cx, cy, 250);
  grad.addColorStop(0, '#c8cdd3');
  grad.addColorStop(0.7, '#9ea4ac');
  grad.addColorStop(1, '#6f757d');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = '#52575e';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.arc(cx, cy, 224, 0, Math.PI * 2);
  ctx.stroke();

  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI * 2) / 8;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(a);

    ctx.fillStyle = '#17191d';
    ctx.beginPath();
    ctx.moveTo(-22, -134);
    ctx.lineTo(22, -134);
    ctx.lineTo(31, -188);
    ctx.lineTo(-31, -188);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#d7dce2';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();
  }

  ctx.fillStyle = '#abb1b9';
  ctx.beginPath();
  ctx.arc(cx, cy, 62, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#686e76';
  ctx.lineWidth = 4;
  ctx.stroke();

  drawLionSilhouette(ctx, cx, cy + 4, 24, '#7a8088', '#dde2e8');

  const tex = finalizeColorTexture(canvas, anisotropy, 1, 1);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function drawLionSilhouette(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  scale: number,
  fill: string,
  stroke: string
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale / 24, scale / 24);
  ctx.fillStyle = fill;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-8, 16);
  ctx.lineTo(-4, 4);
  ctx.lineTo(-10, -4);
  ctx.lineTo(-6, -12);
  ctx.lineTo(1, -18);
  ctx.lineTo(8, -14);
  ctx.lineTo(5, -6);
  ctx.lineTo(12, -2);
  ctx.lineTo(9, 4);
  ctx.lineTo(4, 2);
  ctx.lineTo(8, 15);
  ctx.lineTo(3, 16);
  ctx.lineTo(0, 8);
  ctx.lineTo(-3, 16);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

export function createPeugeotBadgeTexture(anisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#181b1f';
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = '#cfd5dc';
  ctx.lineWidth = 14;
  ctx.strokeRect(18, 18, 220, 220);

  drawLionSilhouette(ctx, 128, 132, 68, '#dce2e8', '#ffffff');

  const tex = finalizeColorTexture(canvas, anisotropy, 1, 1);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/**
 * Two-tone olive-grey & charcoal-brown striped seat fabric (Photos 5, 6, 8).
 */
export function createSeatFabricTexture(anisotropy: number, withTrident = false): THREE.CanvasTexture {
  const size = 512;
  const [canvas, ctx] = makeCanvas(size, size);

  ctx.fillStyle = '#6c6a5f';
  ctx.fillRect(0, 0, size, size);

  const centerX = 110;
  const centerW = 292;
  ctx.fillStyle = '#312b29';
  ctx.fillRect(centerX, 0, centerW, size);

  for (let i = 0; i < 5500; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.09)';
    ctx.fillRect(x, y, 2, 2);
  }

  ctx.fillStyle = '#a5a198';
  ctx.fillRect(centerX - 6, 0, 6, size);
  ctx.fillRect(centerX + centerW, 0, 6, size);

  ctx.strokeStyle = 'rgba(235, 232, 226, 0.85)';
  ctx.lineWidth = 2.5;
  ctx.setLineDash([8, 4]);
  const stripeOffsets = [155, 175, 245, 265, 335, 355];
  for (const sx of stripeOffsets) {
    ctx.beginPath();
    ctx.moveTo(sx, 0);
    ctx.lineTo(sx, size);
    ctx.stroke();
  }
  ctx.setLineDash([]);

  if (withTrident) {
    ctx.save();
    ctx.translate(256, 256);
    ctx.strokeStyle = '#d7dce2';
    ctx.fillStyle = '#d7dce2';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(0, 56);
    ctx.lineTo(0, -56);
    ctx.moveTo(-26, -34);
    ctx.quadraticCurveTo(-28, 8, 0, 12);
    ctx.quadraticCurveTo(28, 8, 26, -34);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-26, -38);
    ctx.lineTo(-32, -24);
    ctx.lineTo(-18, -26);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(26, -38);
    ctx.lineTo(32, -24);
    ctx.lineTo(18, -26);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(0, -64);
    ctx.lineTo(-8, -46);
    ctx.lineTo(8, -46);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  const tex = finalizeColorTexture(canvas, anisotropy, 1, 1);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/**
 * Rear parcel shelf with 4 Pioneer / twin-spiral speakers (Photos 1 & 3).
 */
export function createRearShelfTexture(anisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(1024, 320);

  ctx.fillStyle = '#202225';
  ctx.fillRect(0, 0, 1024, 320);

  const drawOvalPioneer = (cx: number, cy: number) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = '#c8cdd2';
    ctx.beginPath();
    ctx.ellipse(0, 0, 118, 78, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#15171a';
    ctx.beginPath();
    ctx.ellipse(0, 0, 102, 65, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#5f6670';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(0, 0, 62, 40, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#dce1e6';
    ctx.font = 'bold 16px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Pioneer', 0, 56);
    ctx.restore();
  };

  const drawSpiralSpeaker = (cx: number, cy: number) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = '#181a1e';
    ctx.strokeStyle = '#7c828a';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(0, 0, 74, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = '#d4d9df';
    ctx.lineWidth = 5;
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(dir * 16, 0, 22, 0, Math.PI * 1.65);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(dir * 16, 0, 10, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  };

  drawOvalPioneer(165, 160);
  drawSpiralSpeaker(395, 160);
  drawSpiralSpeaker(629, 160);
  drawOvalPioneer(859, 160);

  const tex = finalizeColorTexture(canvas, anisotropy, 1, 1);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/**
 * Peugeot 405 instrument cluster.
 */
export function createDashboardClusterTexture(anisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 192);
  ctx.fillStyle = '#101215';
  ctx.fillRect(0, 0, 512, 192);

  const drawDial = (cx: number, cy: number, r: number, maxLabel: string, needleAngle: number) => {
    ctx.strokeStyle = '#cfd6de';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, r, Math.PI * 0.78, Math.PI * 2.22);
    ctx.stroke();

    for (let i = 0; i <= 10; i++) {
      const a = Math.PI * 0.78 + (i / 10) * Math.PI * 1.44;
      ctx.strokeStyle = i >= 8 ? '#e05538' : '#e5ebf0';
      ctx.lineWidth = i % 2 === 0 ? 3 : 1.5;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * (r - 12), cy + Math.sin(a) * (r - 12));
      ctx.lineTo(cx + Math.cos(a) * (r - 2), cy + Math.sin(a) * (r - 2));
      ctx.stroke();
    }

    ctx.strokeStyle = '#ff6a33';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(needleAngle) * (r - 14), cy + Math.sin(needleAngle) * (r - 14));
    ctx.stroke();

    ctx.fillStyle = '#b4bcc4';
    ctx.font = 'bold 12px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(maxLabel, cx, cy + 28);
  };

  drawDial(135, 102, 68, 'x1000 RPM', Math.PI * 0.92);
  drawDial(355, 102, 68, 'km/h', Math.PI * 0.79);

  ctx.fillStyle = '#38d36c';
  ctx.fillRect(236, 48, 12, 8);
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(256, 48, 12, 8);

  const tex = finalizeColorTexture(canvas, anisotropy, 1, 1);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/**
 * White "PREMIUM 4K" satellite dish face (Photo 1).
 */
export function createSatelliteDishTexture(anisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#e6e8eb';
  ctx.fillRect(0, 0, 512, 512);

  ctx.strokeStyle = '#cfd4d9';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(256, 256, 220, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#2d3b4e';
  ctx.font = 'bold 46px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('PREMIUM', 240, 185);
  ctx.fillStyle = '#3c6b8e';
  ctx.font = 'bold 30px sans-serif';
  ctx.fillText('4K', 368, 185);

  const tex = finalizeColorTexture(canvas, anisotropy, 1, 1);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/**
 * White quilted foam insulation sheet with blue Persian print (Photos 3, 4, 7).
 */
export function createFoamSheetTexture(anisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 256);
  ctx.fillStyle = '#e8ecf0';
  ctx.fillRect(0, 0, 512, 256);

  // Subtle quilted ridges
  ctx.strokeStyle = '#cfd6dc';
  ctx.lineWidth = 2;
  for (let x = 0; x < 512; x += 24) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 12, 256);
    ctx.stroke();
  }

  ctx.fillStyle = '#3a6f9e';
  ctx.font = 'bold 28px Tahoma, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('تک عایق', 256, 128);

  const tex = finalizeColorTexture(canvas, anisotropy, 1, 1);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/**
 * Blue oval windshield technical inspection sticker (Photos 3, 4, 5, 8).
 */
export function createWindshieldStickerTexture(anisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(128, 96);
  ctx.clearRect(0, 0, 128, 96);

  ctx.fillStyle = '#22a6d8';
  ctx.beginPath();
  ctx.ellipse(64, 48, 56, 38, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 18px Tahoma, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('معاینه فنی', 64, 54);

  const tex = finalizeColorTexture(canvas, anisotropy, 1, 1);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/**
 * High-detail rounded underbody chassis cavity + 4-tire contact AO texture.
 */
export function createContactShadowTexture(): THREE.DataTexture {
  const buf = synthesizeVehicleContactAOBuffer(256, 'car');
  const tex = new THREE.DataTexture(buf.rgba, buf.size, buf.size, THREE.RGBAFormat);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}
