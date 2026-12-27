// Small procedural canvas textures: signs, banners, name tags, glow and mist sprites.
import * as THREE from 'three';
import { PAL } from './config.js';

export const FONT = '"Trebuchet MS", "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
export const FONT_HEAVY = '"Arial Black", "Arial Bold", Impact, "Trebuchet MS", sans-serif';

function canvasTexture(w, h, draw, opts = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  draw(g, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = opts.aniso || 4;
  if (opts.repeat) { tex.wrapS = tex.wrapT = THREE.RepeatWrapping; }
  tex.needsUpdate = true;
  return tex;
}

function rr(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

export function makeSignTexture(text, { w = 768, h = 180, bg = PAL.ink, accent = PAL.gold, color = PAL.cream, font = FONT_HEAVY, size = 82 } = {}) {
  return canvasTexture(w, h, (g) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    // subtle wood grain / vignette
    const grad = g.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, 'rgba(255,255,255,0.07)'); grad.addColorStop(1, 'rgba(0,0,0,0.22)');
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
    g.strokeStyle = accent; g.lineWidth = Math.max(6, h * 0.055);
    g.lineJoin = 'round';
    rr(g, 10, 10, w - 20, h - 20, 22); g.stroke();
    g.fillStyle = accent;
    g.beginPath(); g.arc(h * 0.36, h * 0.36, h * 0.045, 0, 6.3); g.fill();
    g.beginPath(); g.arc(w - h * 0.36, h - h * 0.36, h * 0.045, 0, 6.3); g.fill();
    let fs = size;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `900 ${fs}px ${font}`;
    while (g.measureText(text).width > w - h * 0.95 && fs > 24) { fs -= 3; g.font = `900 ${fs}px ${font}`; }
    g.fillStyle = color;
    g.fillText(text, w / 2, h / 2 + 4);
  });
}

export function makeBannerTexture(title, sub, { w = 1280, h = 200, bg = PAL.ink, accent = PAL.gold, titleColor = PAL.cream, subColor = PAL.lime } = {}) {
  return canvasTexture(w, h, (g) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    // checker flags on both ends
    const cs = h / 5;
    for (let side = 0; side < 2; side++) {
      for (let r = 0; r < 5; r++) for (let c = 0; c < 3; c++) {
        g.fillStyle = (r + c) % 2 === 0 ? PAL.cream : '#16211d';
        const x = side === 0 ? c * cs : w - (c + 1) * cs;
        g.fillRect(x, r * cs, cs, cs);
      }
    }
    g.strokeStyle = accent; g.lineWidth = 8; g.lineJoin = 'round';
    rr(g, cs * 3 + 8, 12, w - cs * 6 - 16, h - 24, 22); g.stroke();
    g.textAlign = 'center'; g.textBaseline = 'middle';
    if (sub) {
      g.font = `900 ${h * 0.46}px ${FONT_HEAVY}`;
      g.fillStyle = titleColor;
      g.fillText(title, w / 2, h * 0.40);
      g.font = `800 ${h * 0.23}px ${FONT}`;
      g.fillStyle = subColor;
      g.fillText(sub, w / 2, h * 0.76);
    } else {
      let fs = h * 0.56;
      g.font = `900 ${fs}px ${FONT_HEAVY}`;
      while (g.measureText(title).width > w - cs * 6 - 70) { fs -= 4; g.font = `900 ${fs}px ${FONT_HEAVY}`; }
      g.fillStyle = titleColor;
      g.fillText(title, w / 2, h * 0.54);
    }
  }, { aniso: 8 });
}

export function makeNumberTexture(num, color) {
  return canvasTexture(256, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#0b1714';
    rr(g, 22, 22, w - 44, h - 44, 58); g.fill();
    g.strokeStyle = color; g.lineWidth = 12; rr(g, 22, 22, w - 44, h - 44, 58); g.stroke();
    g.fillStyle = PAL.cream; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `900 150px ${FONT_HEAVY}`;
    g.fillText(String(num), w / 2, h / 2 + 8);
  });
}

export function makeNameTexture(name, color, isHuman) {
  return canvasTexture(512, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `900 62px ${FONT_HEAVY}`;
    const tw = Math.min(w - 120, g.measureText(name).width + 96);
    const x0 = (w - tw) / 2;
    g.fillStyle = isHuman ? 'rgba(6,21,15,0.86)' : 'rgba(6,21,15,0.72)';
    rr(g, x0, 20, tw, 88, 44); g.fill();
    g.strokeStyle = color; g.lineWidth = 8; rr(g, x0, 20, tw, 88, 44); g.stroke();
    g.fillStyle = isHuman ? PAL.lime : PAL.cream;
    g.fillText(name, w / 2, h / 2 + 4);
  });
}

export function makeGlowTexture() {
  return canvasTexture(256, 256, (g, w, h) => {
    const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.25, 'rgba(255,255,255,0.72)');
    gr.addColorStop(0.55, 'rgba(255,255,255,0.22)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  });
}

export function makeFlameTexture() {
  return canvasTexture(128, 128, (g, w, h) => {
    const gr = g.createRadialGradient(w / 2, h * 0.56, 2, w / 2, h * 0.5, w * 0.48);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.28, 'rgba(255,236,150,0.95)');
    gr.addColorStop(0.6, 'rgba(255,150,40,0.55)');
    gr.addColorStop(1, 'rgba(255,90,20,0)');
    g.fillStyle = gr;
    g.beginPath();
    g.moveTo(w * 0.5, h * 0.04);
    g.bezierCurveTo(w * 0.86, h * 0.42, w * 0.88, h * 0.8, w * 0.5, h * 0.96);
    g.bezierCurveTo(w * 0.12, h * 0.8, w * 0.14, h * 0.42, w * 0.5, h * 0.04);
    g.fill();
  });
}

export function makeMistTexture() {
  return canvasTexture(256, 256, (g, w, h) => {
    const blobs = [[128, 128, 100], [86, 142, 62], [172, 138, 66], [128, 98, 64]];
    for (const [x, y, r] of blobs) {
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, 'rgba(255,255,255,0.55)');
      gr.addColorStop(0.6, 'rgba(255,255,255,0.18)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 6.3); g.fill();
    }
  });
}

export function makeCloudTexture() {
  return canvasTexture(512, 256, (g, w, h) => {
    const blobs = [[150, 150, 80], [230, 120, 96], [320, 140, 90], [390, 160, 62], [270, 160, 84], [190, 165, 64]];
    for (const [x, y, r] of blobs) {
      const gr = g.createRadialGradient(x, y - 10, 4, x, y, r);
      gr.addColorStop(0, 'rgba(255,255,255,0.95)');
      gr.addColorStop(0.65, 'rgba(240,250,250,0.6)');
      gr.addColorStop(1, 'rgba(230,245,245,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 6.3); g.fill();
    }
  });
}

export function makeCheckerTexture(n = 8) {
  return canvasTexture(256, 256, (g, w, h) => {
    const c = w / n;
    for (let r = 0; r < n; r++) for (let q = 0; q < n; q++) {
      g.fillStyle = (r + q) % 2 === 0 ? PAL.cream : '#16211d';
      g.fillRect(q * c, r * c, c, c);
    }
  }, { aniso: 8 });
}

export function makeDeckTexture() {
  return canvasTexture(512, 512, (g, w, h) => {
    g.fillStyle = PAL.wood; g.fillRect(0, 0, w, h);
    const planks = 8;
    const ph = h / planks;
    for (let i = 0; i < planks; i++) {
      const base = ['#9a6a43', '#916140', '#a27048', '#8d5d3b', '#9e6d46'][i % 5];
      g.fillStyle = base; g.fillRect(0, i * ph, w, ph);
      g.fillStyle = 'rgba(40,22,10,0.5)'; g.fillRect(0, i * ph, w, 5);
      for (let k = 0; k < 7; k++) {
        g.fillStyle = 'rgba(60,35,18,0.16)';
        g.fillRect(0, i * ph + 14 + k * 13, w, 2);
      }
      // plank end joints
      const jx = ((i * 173 + 97) % w);
      g.fillStyle = 'rgba(35,20,10,0.45)'; g.fillRect(jx, i * ph, 5, ph);
    }
    g.strokeStyle = 'rgba(30,18,8,0.55)'; g.lineWidth = 10; g.strokeRect(0, 0, w, h);
  }, { repeat: true, aniso: 8 });
}

export function makeStripedTexture(a = PAL.coral, b = PAL.cream, stripes = 6) {
  return canvasTexture(256, 256, (g, w, h) => {
    const sw = w / stripes;
    for (let i = 0; i < stripes; i++) { g.fillStyle = i % 2 === 0 ? a : b; g.fillRect(i * sw, 0, sw + 1, h); }
    g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(0, h - 22, w, 22);
    g.fillStyle = 'rgba(255,255,255,0.14)'; g.fillRect(0, 0, w, 14);
  }, { aniso: 4 });
}
