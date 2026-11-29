/* Материалы. Поверхности — процедурные текстуры из textures.js.
   StandardMaterial вместо PBR: ночная смена держится на грязном бетоне
   и эмали, а на телефоне PBR-шейдеры съедают кадры. */

import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { concreteTextures, plasterTextures, linoTextures, paintTextures, woodTextures, ceilingTextures } from './textures.js';
import { SECTORS } from './layout.js';

function surface(scene, name, opts = {}) {
  const m = new StandardMaterial(name, scene);
  const u = opts.uScale ?? 1;
  const v = opts.vScale ?? 1;
  if (opts.albedo) {
    m.diffuseTexture = opts.albedo;
    m.diffuseTexture.uScale = u;
    m.diffuseTexture.vScale = v;
  }
  if (opts.normal) {
    m.bumpTexture = opts.normal;
    m.bumpTexture.uScale = u;
    m.bumpTexture.vScale = v;
    m.invertNormalMapX = true;
    m.invertNormalMapY = true;
  }
  if (opts.color) m.diffuseColor = Color3.FromHexString(opts.color);
  else m.diffuseColor = new Color3(1, 1, 1);
  /* dim — секторная приглушенность: ночью стены не светлые. */
  if (opts.dim) m.diffuseColor = m.diffuseColor.scale(opts.dim);
  m.specularColor = new Color3(0.06, 0.07, 0.06);
  m.specularPower = 24;
  m.emissiveColor = new Color3(0.02, 0.02, 0.02);
  m.ambientColor = new Color3(1, 1, 1);
  m.maxSimultaneousLights = 3;
  m.freeze();
  return m;
}

/* Комплект материалов сектора: стены, пол, потолок, двери. */
export function buildMaterials(scene) {
  const wood = woodTextures(scene);
  const ceiling = ceilingTextures(scene);
  const sets = {};

  for (const key of Object.keys(SECTORS)) {
    const s = SECTORS[key];
    const plaster = plasterTextures(scene, 23 + key.length * 7, s.plaster);
    const lino = linoTextures(scene, 41 + key.length * 3);
    const paint = paintTextures(scene, 57, s.door);

    sets[key] = {
      /* Раскладка по миру делается в build.js (worldUV), поэтому
         масштаб здесь единичный. */
      plaster: surface(scene, `plaster_${key}`, {
        albedo: plaster.albedo, normal: plaster.normal, dim: s.dim
      }),
      floor: surface(scene, `floor_${key}`, {
        albedo: lino.albedo, normal: lino.normal, dim: s.dim
      }),
      ceiling: surface(scene, `ceil_${key}`, {
        albedo: ceiling.albedo, normal: ceiling.normal, dim: s.dim
      }),
      door: surface(scene, `door_${key}`, {
        albedo: paint.albedo, normal: paint.normal, uScale: 1, vScale: 2
      }),
      metal: surface(scene, `metal_${key}`, { color: '#2a312e' }),
      wood: surface(scene, `wood_${key}`, {
        albedo: wood.albedo, normal: wood.normal, uScale: 1, vScale: 1
      }),
      brass: surface(scene, `brass_${key}`, { color: '#6b5a38' }),
      fabric: surface(scene, `fabric_${key}`, { color: '#b9bdb2' }),
      glass: surface(scene, `glass_${key}`, { color: '#9fb0a6' })
    };
    sets[key].glass.alpha = 0.3;
    sets[key].glass.backFaceCulling = false;
    sets[key].glass.unfreeze();
    sets[key].dark = surface(scene, `dark_${key}`, { color: '#232a27' });
    sets[key].white = surface(scene, `white_${key}`, { color: '#d9dfd8' });
  }

  sets.main.concrete = surface(scene, 'concretePlain', {
    albedo: concreteTextures(scene).albedo, normal: concreteTextures(scene).normal, uScale: 3, vScale: 3
  });

  return sets;
}

/* Лампа: матовый плафон, который сам светится.
   Цвет принимается и как hex-строка, и как массив [r,g,b]. */
export function lampMaterial(scene, color) {
  const c = Array.isArray(color) ? new Color3(color[0], color[1], color[2]) : Color3.FromHexString(color);
  const m = new StandardMaterial('lampMat', scene);
  m.diffuseColor = new Color3(0.9, 0.9, 0.85);
  m.emissiveColor = c;
  m.specularColor = new Color3(0.1, 0.1, 0.1);
  return m;
}

export function toColor3(v) {
  return Array.isArray(v) ? new Color3(v[0], v[1], v[2]) : Color3.FromHexString(v);
}
