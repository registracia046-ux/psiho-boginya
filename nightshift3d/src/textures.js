/* Процедурные текстуры: рисуются на canvas, поэтому игра тянется без
   единого внешнего файла и без CDN. Каждая поверхность получает
   albedo + карту нормалей из общего поля высот. */

import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';

const SIZE = 512;

/* Детерминированный шум: без него текстуры менялись бы при каждой
   пересборке, и материалы перестали бы совпадать между собой. */
function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a += 0x6d2b79f5;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function valueNoise(size, cells, seed) {
  const rnd = mulberry(seed);
  const grid = new Float32Array((cells + 1) * (cells + 1));
  for (let i = 0; i < grid.length; i++) grid[i] = rnd();
  const out = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const fy = (y / size) * cells;
    const y0 = Math.floor(fy);
    const ty = fy - y0;
    const sy = ty * ty * (3 - 2 * ty);
    for (let x = 0; x < size; x++) {
      const fx = (x / size) * cells;
      const x0 = Math.floor(fx);
      const tx = fx - x0;
      const sx = tx * tx * (3 - 2 * tx);
      const i00 = grid[y0 * (cells + 1) + x0];
      const i10 = grid[y0 * (cells + 1) + x0 + 1];
      const i01 = grid[(y0 + 1) * (cells + 1) + x0];
      const i11 = grid[(y0 + 1) * (cells + 1) + x0 + 1];
      const top = i00 + (i10 - i00) * sx;
      const bottom = i01 + (i11 - i01) * sx;
      out[y * size + x] = top + (bottom - top) * sy;
    }
  }
  return out;
}

function fbm(size, seed, octaves = 4, base = 4) {
  const out = new Float32Array(size * size);
  let amp = 1;
  let total = 0;
  for (let o = 0; o < octaves; o++) {
    const layer = valueNoise(size, base * Math.pow(2, o), seed + o * 101);
    for (let i = 0; i < out.length; i++) out[i] += layer[i] * amp;
    total += amp;
    amp *= 0.5;
  }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}

/* Карта нормалей по полю высот: разница соседей даёт наклон поверхности. */
function normalMapFromHeight(height, size, strength) {
  const data = new Uint8ClampedArray(size * size * 4);
  const at = (x, y) => height[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
      const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
      const len = Math.sqrt(dx * dx + dy * dy + 1);
      const i = (y * size + x) * 4;
      data[i] = ((-dx / len) * 0.5 + 0.5) * 255;
      data[i + 1] = ((-dy / len) * 0.5 + 0.5) * 255;
      data[i + 2] = (1 / len) * 0.5 * 255 + 127;
      data[i + 3] = 255;
    }
  }
  return data;
}

function texFromImageData(scene, name, data, size) {
  const tex = new DynamicTexture(name, { width: size, height: size }, scene, true);
  const ctx = tex.getContext();
  ctx.putImageData(new ImageData(data, size, size), 0, 0);
  tex.update(false);
  tex.wrapU = Texture.WRAP_ADDRESSMODE;
  tex.wrapV = Texture.WRAP_ADDRESSMODE;
  tex.anisotropicFilteringLevel = 4;
  return tex;
}

/* Бетон: крупное зерно + редкие сколы и тёмные потёки. */
export function concreteTextures(scene, seed = 11) {
  const size = SIZE;
  const base = fbm(size, seed, 5, 3);
  const fine = fbm(size, seed + 7, 3, 24);
  const height = new Float32Array(size * size);
  const albedo = new Uint8ClampedArray(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const h = base[i] * 0.72 + fine[i] * 0.28;
    height[i] = h;
    const v = 96 + h * 74;
    const j = i * 4;
    albedo[j] = v * 0.97;
    albedo[j + 1] = v * 1.0;
    albedo[j + 2] = v * 0.94;
    albedo[j + 3] = 255;
  }
  /* Потёки и пятна — поверх шума, отдельным слоем. */
  const ctx = texFromImageData(scene, 'concreteA', albedo, size);
  const c = ctx.getContext();
  const rnd = mulberry(seed + 31);
  c.globalCompositeOperation = 'multiply';
  for (let k = 0; k < 70; k++) {
    const x = rnd() * size;
    const y = rnd() * size;
    const r = 8 + rnd() * 34;
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    const dark = 0.72 + rnd() * 0.22;
    g.addColorStop(0, `rgba(${dark * 255 | 0},${dark * 252 | 0},${dark * 246 | 0},0.3)`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g;
    c.fillRect(x - r, y - r, r * 2, r * 2);
  }
  c.globalCompositeOperation = 'source-over';
  ctx.update(false);
  return { albedo: ctx, normal: texFromImageData(scene, 'concreteN', normalMapFromHeight(height, size, 2.4), size) };
}

/* Штукатурка: мягче бетона, с трещинами по краям плит. */
export function plasterTextures(scene, seed = 23, tint = [1, 1, 0.97]) {
  const size = SIZE;
  const base = fbm(size, seed, 3, 16);
  const fine = fbm(size, seed + 3, 2, 42);
  const height = new Float32Array(size * size);
  const albedo = new Uint8ClampedArray(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const h = base[i] * 0.6 + fine[i] * 0.4;
    height[i] = h;
    const v = 138 + h * 58;
    const j = i * 4;
    albedo[j] = v * tint[0];
    albedo[j + 1] = v * tint[1];
    albedo[j + 2] = v * tint[2];
    albedo[j + 3] = 255;
  }
  const ctx = texFromImageData(scene, 'plasterA', albedo, size);
  const c = ctx.getContext();
  const rnd = mulberry(seed + 91);
  c.strokeStyle = 'rgba(74,76,70,0.14)';
  for (let k = 0; k < 9; k++) {
    c.lineWidth = 0.5 + rnd() * 0.8;
    let x = rnd() * size;
    let y = rnd() * size;
    c.beginPath();
    c.moveTo(x, y);
    const steps = 5 + (rnd() * 7 | 0);
    for (let s = 0; s < steps; s++) {
      x += (rnd() - 0.5) * 55;
      y += rnd() * 34;
      c.lineTo(x, y);
    }
    c.stroke();
  }
  ctx.update(false);
  return { albedo: ctx, normal: texFromImageData(scene, 'plasterN', normalMapFromHeight(height, size, 1.7), size) };
}

/* Линолеум: плиточная сетка, затёртые следы, жёлтые разводы. */
export function linoTextures(scene, seed = 41) {
  const size = SIZE;
  const base = fbm(size, seed, 4, 8);
  const albedo = new Uint8ClampedArray(size * size * 4);
  const height = new Float32Array(size * size);
  for (let i = 0; i < size * size; i++) {
    height[i] = base[i];
    const v = 92 + base[i] * 22;
    const j = i * 4;
    albedo[j] = v * 0.92;
    albedo[j + 1] = v * 0.98;
    albedo[j + 2] = v * 0.9;
    albedo[j + 3] = 255;
  }
  const ctx = texFromImageData(scene, 'linoA', albedo, size);
  const c = ctx.getContext();
  c.strokeStyle = 'rgba(40,46,42,0.55)';
  c.lineWidth = 2;
  const cell = size / 4;
  for (let k = 0; k <= 4; k++) {
    c.beginPath(); c.moveTo(k * cell, 0); c.lineTo(k * cell, size); c.stroke();
    c.beginPath(); c.moveTo(0, k * cell); c.lineTo(size, k * cell); c.stroke();
  }
  const rnd = mulberry(seed + 5);
  c.globalCompositeOperation = 'multiply';
  for (let k = 0; k < 40; k++) {
    const x = rnd() * size;
    const y = rnd() * size;
    const r = 12 + rnd() * 42;
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(150,152,140,0.28)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g;
    c.fillRect(x - r, y - r, r * 2, r * 2);
  }
  c.globalCompositeOperation = 'source-over';
  ctx.update(false);
  return { albedo: ctx, normal: texFromImageData(scene, 'linoN', normalMapFromHeight(height, size, 1.2), size) };
}

/* Окрашенная металлическая дверь: вертикальные потёки, царапины. */
export function paintTextures(scene, seed = 57, tint = [0.29, 0.34, 0.31]) {
  const size = SIZE;
  const base = fbm(size, seed, 4, 6);
  const height = new Float32Array(size * size);
  const albedo = new Uint8ClampedArray(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    height[i] = base[i];
    const j = i * 4;
    albedo[j] = (78 + base[i] * 40) * tint[0] * 1.5;
    albedo[j + 1] = (78 + base[i] * 40) * tint[1] * 1.5;
    albedo[j + 2] = (78 + base[i] * 40) * tint[2] * 1.5;
    albedo[j + 3] = 255;
  }
  const ctx = texFromImageData(scene, 'paintA', albedo, size);
  const c = ctx.getContext();
  const rnd = mulberry(seed + 13);
  c.strokeStyle = 'rgba(38,42,38,0.16)';
  for (let k = 0; k < 14; k++) {
    c.lineWidth = 0.5 + rnd() * 1.1;
    const x = rnd() * size;
    c.beginPath();
    c.moveTo(x, 0);
    c.lineTo(x + (rnd() - 0.5) * 14, size);
    c.stroke();
  }
  ctx.update(false);
  return { albedo: ctx, normal: texFromImageData(scene, 'paintN', normalMapFromHeight(height, size, 1.4), size) };
}

/* Дерево: продольные волокна. */
export function woodTextures(scene, seed = 73) {
  const size = SIZE;
  const grain = fbm(size, seed, 4, 4);
  const height = new Float32Array(size * size);
  const albedo = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      /* Волокна почти прямые: сильный изгиб читался как мультяшная волна. */
      const rings = Math.sin((x / size) * 260 + grain[i] * 2.2) * 0.5 + 0.5;
      const v = 0.78 + rings * 0.1 + grain[i] * 0.12;
      height[i] = v;
      const j = i * 4;
      albedo[j] = 96 * v;
      albedo[j + 1] = 82 * v;
      albedo[j + 2] = 62 * v;
      albedo[j + 3] = 255;
    }
  }
  const ctx = texFromImageData(scene, 'woodA', albedo, size);
  return { albedo: ctx, normal: texFromImageData(scene, 'woodN', normalMapFromHeight(height, size, 1.1), size) };
}

/* Подшивной потолок: плиты 60×60 с крестиками и пятнами. */
export function ceilingTextures(scene, seed = 89) {
  const size = SIZE;
  const base = fbm(size, seed, 3, 10);
  const height = new Float32Array(size * size);
  const albedo = new Uint8ClampedArray(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    height[i] = base[i];
    const v = 158 + base[i] * 16;
    const j = i * 4;
    albedo[j] = v;
    albedo[j + 1] = v * 0.99;
    albedo[j + 2] = v * 0.94;
    albedo[j + 3] = 255;
  }
  const ctx = texFromImageData(scene, 'ceilA', albedo, size);
  const c = ctx.getContext();
  c.strokeStyle = 'rgba(90,92,86,0.7)';
  c.lineWidth = 3;
  const cell = size / 2;
  for (let k = 0; k <= 2; k++) {
    c.beginPath(); c.moveTo(k * cell, 0); c.lineTo(k * cell, size); c.stroke();
    c.beginPath(); c.moveTo(0, k * cell); c.lineTo(size, k * cell); c.stroke();
  }
  ctx.update(false);
  return { albedo: ctx, normal: texFromImageData(scene, 'ceilN', normalMapFromHeight(height, size, 1.6), size) };
}

/* Текст на табличке: рисуем в canvas, чтобы кириллица не зависела
   от шрифтов системы. */
export function signTexture(scene, lines, opts = {}) {
  const w = opts.width || 512;
  const h = opts.height || 256;
  const tex = new DynamicTexture(opts.name || 'sign', { width: w, height: h }, scene, true);
  const c = tex.getContext();
  c.fillStyle = opts.bg || '#1a231f';
  c.fillRect(0, 0, w, h);
  if (opts.border !== false) {
    c.strokeStyle = opts.borderColor || '#b69b68';
    c.lineWidth = 6;
    c.strokeRect(8, 8, w - 16, h - 16);
  }
  const arr = Array.isArray(lines) ? lines : [lines];
  const fs = opts.fontSize || 74;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillStyle = opts.color || '#e4d9bd';
  const step = fs * 1.15;
  const start = h / 2 - ((arr.length - 1) * step) / 2;
  arr.forEach((line, i) => {
    c.font = `${opts.bold === false ? '' : 'bold'} ${fs}px ${opts.font || 'Georgia, serif'}`;
    c.fillText(line, w / 2, start + i * step);
  });
  tex.update(false);
  return tex;
}
