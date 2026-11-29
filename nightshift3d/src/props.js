/* Мебель и оборудование. Каждая функция собирает предмет из примитивов
   и склеивает их по материалам: вместо десяти мешей на кровать остаётся
   два, а сцена перестаёт превращаться в тысячу объектов. */

import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';

export function box(scene, name, parent, size, pos, mat, collide = true) {
  const m = MeshBuilder.CreateBox(name, { width: size[0], height: size[1], depth: size[2] }, scene);
  m.position.set(pos[0], pos[1], pos[2]);
  m.material = mat;
  m.checkCollisions = collide;
  if (parent) m.parent = parent;
  return m;
}

export function cyl(scene, name, parent, dTop, dBottom, height, pos, mat, collide = true) {
  const m = MeshBuilder.CreateCylinder(name, { diameterTop: dTop, diameterBottom: dBottom, height, tessellation: 12 }, scene);
  m.position.set(pos[0], pos[1], pos[2]);
  m.material = mat;
  m.checkCollisions = collide;
  if (parent) m.parent = parent;
  return m;
}

export function node(scene, name, pos, rotY = 0) {
  const n = new TransformNode(name, scene);
  n.position.set(pos[0], pos[1], pos[2]);
  n.rotation.y = rotY;
  return n;
}

/* Склейка частей предмета по материалам. Возвращает готовые меши
   в мировых координатах — дальше с ними можно работать как с обычными. */
export function mergeProp(scene, root, name) {
  const parts = root.getChildMeshes(false).filter((m) => m.getTotalVertices() > 0);
  const groups = new Map();
  for (const m of parts) {
    const key = m.material ? m.material.name : 'none';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(m);
  }
  const out = [];
  for (const [key, list] of groups) {
    if (list.length === 1) {
      list[0].name = `${name}_${key}`;
      out.push(list[0]);
      continue;
    }
    const merged = Mesh.MergeMeshes(list, true, true, undefined, false, false);
    if (merged) {
      merged.name = `${name}_${key}`;
      merged.material = list[0].material;
      merged.checkCollisions = list.some((m) => m.checkCollisions);
      out.push(merged);
    }
  }
  root.dispose();
  return out;
}

/* Невидимая зона попадания. Мелкие предметы (записка, ключ, батарейка)
   невозможно навести точно, поэтому рядом с ними стоит щедрый бокс. */
export function hitbox(scene, name, size, pos, meta) {
  const m = MeshBuilder.CreateBox(name, { width: size[0], height: size[1], depth: size[2] }, scene);
  m.position.set(pos[0], pos[1], pos[2]);
  m.visibility = 0;
  m.checkCollisions = false;
  m.metadata = { interact: meta };
  return m;
}

/* Койка: сетка, матрас, подушка, одеяло, спинки. */
export function bed(scene, m, pos, rotY = 0, opts = {}) {
  const root = node(scene, 'bed', pos, rotY);
  const len = opts.length ?? 2.0;
  const wid = 0.86;
  box(scene, 'bedFrame', root, [wid, 0.12, len], [0, 0.36, 0], m.metal);
  box(scene, 'bedHead', root, [wid, 0.62, 0.08], [0, 0.66, len / 2], m.metal);
  box(scene, 'bedFoot', root, [wid, 0.44, 0.08], [0, 0.58, -len / 2], m.metal);
  box(scene, 'mattress', root, [wid - 0.06, 0.16, len - 0.08], [0, 0.5, 0], m.fabric);
  box(scene, 'pillow', root, [0.5, 0.13, 0.32], [0, 0.62, len / 2 - 0.28], m.fabric);
  box(scene, 'blanket', root, [wid - 0.04, 0.1, len * 0.62], [0, 0.6, -len * 0.14], m.fabric);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    box(scene, 'bedLeg', root, [0.06, 0.3, 0.06], [sx * (wid / 2 - 0.07), 0.15, sz * (len / 2 - 0.1)], m.metal);
  }
  return mergeProp(scene, root, 'bed');
}

export function nightstand(scene, m, pos, rotY = 0) {
  const root = node(scene, 'nightstand', pos, rotY);
  box(scene, 'nsBody', root, [0.52, 0.66, 0.42], [0, 0.33, 0], m.wood);
  box(scene, 'nsDrawer', root, [0.46, 0.16, 0.03], [0, 0.5, 0.22], m.wood);
  box(scene, 'nsHandle', root, [0.16, 0.02, 0.03], [0, 0.5, 0.25], m.brass, false);
  return mergeProp(scene, root, 'nightstand');
}

export function chair(scene, m, pos, rotY = 0) {
  const root = node(scene, 'chair', pos, rotY);
  box(scene, 'chSeat', root, [0.42, 0.05, 0.42], [0, 0.44, 0], m.wood);
  box(scene, 'chBack', root, [0.42, 0.5, 0.05], [0, 0.7, -0.19], m.wood);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    box(scene, 'chLeg', root, [0.05, 0.44, 0.05], [sx * 0.18, 0.22, sz * 0.18], m.wood);
  }
  return mergeProp(scene, root, 'chair');
}

export function cabinet(scene, m, pos, rotY = 0, h = 2.0) {
  const root = node(scene, 'cabinet', pos, rotY);
  box(scene, 'cabBody', root, [0.9, h, 0.44], [0, h / 2, 0], m.metal);
  for (const sx of [-1, 1]) {
    box(scene, 'cabDoor', root, [0.42, h - 0.12, 0.03], [sx * 0.22, h / 2, 0.23], m.metal);
    box(scene, 'cabHandle', root, [0.03, 0.22, 0.03], [sx * 0.06, h * 0.5, 0.26], m.brass, false);
  }
  const out = mergeProp(scene, root, 'cabinet');
  for (const mesh of out) mesh.metadata = { interact: { type: 'cabinet' } };
  return out;
}

export function desk(scene, m, pos, rotY = 0, w = 4.6, d = 1.2) {
  const root = node(scene, 'desk', pos, rotY);
  box(scene, 'deskTop', root, [w, 0.08, d], [0, 0.76, 0], m.wood);
  box(scene, 'deskBody', root, [w - 0.1, 0.72, d - 0.12], [0, 0.36, 0], m.wood);
  for (let i = 0; i < 3; i++) {
    box(scene, 'deskDrawer', root, [w * 0.3, 0.18, 0.03], [(i - 1) * w * 0.32, 0.58, d / 2 - 0.04], m.wood);
    box(scene, 'deskHandle', root, [w * 0.18, 0.02, 0.03], [(i - 1) * w * 0.32, 0.58, d / 2 - 0.02], m.brass, false);
  }
  return mergeProp(scene, root, 'desk');
}

export function bench(scene, m, pos, rotY = 0) {
  const root = node(scene, 'bench', pos, rotY);
  box(scene, 'benchSeat', root, [1.8, 0.07, 0.42], [0, 0.46, 0], m.wood);
  box(scene, 'benchBack', root, [1.8, 0.42, 0.05], [0, 0.7, -0.19], m.wood);
  for (const sx of [-1, 1]) box(scene, 'benchLeg', root, [0.06, 0.46, 0.36], [sx * 0.78, 0.23, 0], m.metal);
  return mergeProp(scene, root, 'bench');
}

export function sink(scene, m, pos, rotY = 0) {
  const root = node(scene, 'sink', pos, rotY);
  box(scene, 'sinkCab', root, [0.56, 0.7, 0.44], [0, 0.35, 0], m.white);
  box(scene, 'sinkBowl', root, [0.46, 0.12, 0.36], [0, 0.74, 0], m.white);
  cyl(scene, 'sinkTap', root, 0.04, 0.04, 0.26, [0, 0.9, -0.14], m.brass, false);
  box(scene, 'sinkMirror', root, [0.44, 0.56, 0.02], [0, 1.6, -0.22], m.glass, false);
  return mergeProp(scene, root, 'sink');
}

export function radiator(scene, m, pos, rotY = 0) {
  const root = node(scene, 'radiator', pos, rotY);
  for (let i = 0; i < 7; i++) {
    box(scene, 'radFin', root, [0.07, 0.5, 0.11], [-0.3 + i * 0.1, 0.42, 0], m.white);
  }
  return mergeProp(scene, root, 'radiator');
}

export function ivStand(scene, m, pos) {
  const root = node(scene, 'ivStand', pos);
  cyl(scene, 'ivPole', root, 0.045, 0.045, 1.85, [0, 0.92, 0], m.metal);
  cyl(scene, 'ivBase', root, 0.42, 0.42, 0.04, [0, 0.02, 0], m.metal);
  const bag = box(scene, 'ivBag', root, [0.18, 0.3, 0.06], [0.16, 1.6, 0], m.glass, false);
  const tube = cyl(scene, 'ivTube', root, 0.015, 0.015, 0.7, [0.09, 1.15, 0], m.glass, false);
  tube.rotation.z = 0.22;
  const out = mergeProp(scene, root, 'ivStand');
  for (const mesh of out) mesh.metadata = { interact: { type: 'iv' } };
  return out;
}

export function board(scene, m, pos, rotY = 0) {
  const root = node(scene, 'board', pos, rotY);
  box(scene, 'boardPanel', root, [1.5, 0.9, 0.04], [0, 0, 0], m.wood);
  for (let i = 0; i < 6; i++) {
    box(scene, 'paper', root, [0.18, 0.24, 0.006],
      [-0.5 + (i % 4) * 0.34, 0.24 - ((i / 4) | 0) * 0.28, 0.03], m.white, false);
  }
  return mergeProp(scene, root, 'board');
}

export function wallClock(scene, m, pos, rotY = 0) {
  const root = node(scene, 'clock', pos, rotY);
  const face = cyl(scene, 'clockFace', root, 0.34, 0.34, 0.05, [0, 0, 0], m.white, false);
  face.rotation.x = Math.PI / 2;
  const rim = cyl(scene, 'clockRim', root, 0.38, 0.38, 0.04, [0, 0, -0.01], m.metal, false);
  rim.rotation.x = Math.PI / 2;
  const hand = box(scene, 'clockHand', root, [0.03, 0.14, 0.01], [0, 0.05, 0.03], m.dark, false);
  hand.rotation.z = 0.5;
  return mergeProp(scene, root, 'clock');
}

export function wallPhone(scene, m, pos, rotY = 0) {
  const root = node(scene, 'phone', pos, rotY);
  box(scene, 'phoneBody', root, [0.2, 0.3, 0.12], [0, 0, 0], m.dark);
  box(scene, 'phoneHandset', root, [0.22, 0.06, 0.07], [0, 0.12, 0.07], m.dark, false);
  const cord = cyl(scene, 'phoneCord', root, 0.02, 0.02, 0.5, [0.12, -0.24, 0.05], m.dark, false);
  cord.rotation.z = 0.2;
  return mergeProp(scene, root, 'phone');
}

export function wheel(scene, m, pos, rotY = 0) {
  const root = node(scene, 'wheel', pos, rotY);
  const rim = MeshBuilder.CreateTorus('wheelRim', { diameter: 0.9, thickness: 0.07, tessellation: 20 }, scene);
  rim.rotation.x = Math.PI / 2;
  rim.material = m.wood;
  rim.parent = root;
  for (let i = 0; i < 6; i++) {
    const spoke = box(scene, 'spoke', root, [0.05, 0.05, 0.44], [0, 0, 0], m.wood, false);
    spoke.rotation.y = (i / 6) * Math.PI * 2;
  }
  const hub = cyl(scene, 'hub', root, 0.12, 0.12, 0.1, [0, 0, 0], m.brass, false);
  hub.rotation.x = Math.PI / 2;
  const out = mergeProp(scene, root, 'wheel');
  for (const mesh of out) mesh.metadata = { interact: { type: 'wheel' } };
  return out;
}

export function radio(scene, m, pos) {
  const root = node(scene, 'radio', pos);
  box(scene, 'radioBody', root, [0.42, 0.26, 0.2], [0, 0.13, 0], m.dark);
  const dial = cyl(scene, 'radioDial', root, 0.1, 0.1, 0.03, [0.12, 0.15, 0.11], m.brass, false);
  dial.rotation.x = Math.PI / 2;
  box(scene, 'radioGrille', root, [0.2, 0.16, 0.02], [-0.08, 0.13, 0.11], m.metal, false);
  const out = mergeProp(scene, root, 'radio');
  for (const mesh of out) mesh.metadata = { interact: { type: 'radio' } };
  return out;
}

export function gurney(scene, m, pos, rotY = 0) {
  const root = node(scene, 'gurney', pos, rotY);
  box(scene, 'gTop', root, [0.7, 0.08, 1.9], [0, 0.72, 0], m.fabric);
  box(scene, 'gFrame', root, [0.6, 0.08, 1.8], [0, 0.62, 0], m.metal);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    cyl(scene, 'gWheel', root, 0.14, 0.14, 0.05, [sx * 0.25, 0.08, sz * 0.78], m.dark);
    box(scene, 'gLeg', root, [0.05, 0.5, 0.05], [sx * 0.25, 0.4, sz * 0.78], m.metal);
  }
  return mergeProp(scene, root, 'gurney');
}

export function wheelchair(scene, m, pos, rotY = 0) {
  const root = node(scene, 'wheelchair', pos, rotY);
  box(scene, 'wcSeat', root, [0.46, 0.06, 0.44], [0, 0.48, 0], m.fabric);
  box(scene, 'wcBack', root, [0.46, 0.5, 0.05], [0, 0.74, -0.2], m.fabric);
  for (const sx of [-1, 1]) {
    const w = MeshBuilder.CreateTorus('wcWheel', { diameter: 0.62, thickness: 0.05, tessellation: 16 }, scene);
    w.rotation.x = Math.PI / 2;
    w.position.set(sx * 0.28, 0.31, -0.04);
    w.material = m.metal;
    w.parent = root;
  }
  return mergeProp(scene, root, 'wheelchair');
}

export function window_(scene, m, pos, rotY = 0, w = 1.2, h = 1.1) {
  const root = node(scene, 'window', pos, rotY);
  box(scene, 'winFrame', root, [w, 0.08, 0.1], [0, h / 2, 0], m.white);
  box(scene, 'winFrame', root, [w, 0.08, 0.1], [0, -h / 2, 0], m.white);
  for (const sx of [-1, 1]) box(scene, 'winSide', root, [0.08, h, 0.1], [sx * w / 2, 0, 0], m.white);
  box(scene, 'winPane', root, [w - 0.08, h - 0.08, 0.02], [0, 0, 0.01], m.glass, false);
  for (let i = 0; i < 4; i++) {
    box(scene, 'winBar', root, [0.03, h - 0.08, 0.04], [-w / 2 + (i + 1) * (w / 5), 0, 0.03], m.metal, false);
  }
  return mergeProp(scene, root, 'window');
}

export function frame(scene, m, pos, rotY = 0, w = 0.42, h = 0.56) {
  const root = node(scene, 'frame', pos, rotY);
  box(scene, 'frBack', root, [w, h, 0.03], [0, 0, 0], m.wood, false);
  box(scene, 'frPhoto', root, [w - 0.07, h - 0.07, 0.01], [0, 0, 0.02], m.white, false);
  return mergeProp(scene, root, 'frame');
}

export function bin(scene, m, pos) {
  const root = node(scene, 'bin', pos);
  cyl(scene, 'binBody', root, 0.3, 0.26, 0.5, [0, 0.25, 0], m.metal);
  return mergeProp(scene, root, 'bin');
}

export function cooler(scene, m, pos) {
  const root = node(scene, 'cooler', pos);
  box(scene, 'coolBody', root, [0.34, 0.9, 0.34], [0, 0.45, 0], m.white);
  cyl(scene, 'coolBottle', root, 0.26, 0.3, 0.42, [0, 1.11, 0], m.glass, false);
  return mergeProp(scene, root, 'cooler');
}
