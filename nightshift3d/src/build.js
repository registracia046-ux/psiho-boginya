/* Сборка мира: коридоры, палаты, двери, свет.
   Стены строятся сегментами вокруг проёмов — булевы операции с
   геометрией в Babylon дорогие и ломают коллизии. Статика потом
   склеивается по материалам: сцена держится на сотне мешей, а не на
   тысяче. */

import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { PointLight } from '@babylonjs/core/Lights/pointLight';
import { SpotLight } from '@babylonjs/core/Lights/spotLight';
import { H, WALL, CORRIDORS, WARDS, GAPS, SECTORS, wardBounds } from './layout.js';
import { signTexture } from './textures.js';
import { lampMaterial, toColor3 } from './materials.js';
import * as P from './props.js';

/* Отрезки стены без проёмов. */
function segments(from, to, gaps) {
  const list = [...gaps].sort((a, b) => a[0] - b[0]);
  const out = [];
  let cursor = from;
  for (const [a, b] of list) {
    if (a > cursor) out.push([cursor, Math.min(a, to)]);
    cursor = Math.max(cursor, b);
  }
  if (cursor < to) out.push([cursor, to]);
  return out.filter(([a, b]) => b - a > 0.01);
}

/* Мировые UV: раскладка по координатам мира, а не по граням коробки.
   Иначе стыки сегментов стены видно, а потолок растягивается в полосы. */
function worldUV(mesh, tile) {
  const pos = mesh.getVerticesData('position');
  const nor = mesh.getVerticesData('normal');
  if (!pos || !nor) return;
  const uv = new Float32Array((pos.length / 3) * 2);
  for (let i = 0, j = 0; i < pos.length; i += 3, j += 2) {
    const x = pos[i];
    const y = pos[i + 1];
    const z = pos[i + 2];
    const nx = Math.abs(nor[i]);
    const ny = Math.abs(nor[i + 1]);
    const nz = Math.abs(nor[i + 2]);
    let u;
    let v;
    if (ny >= nx && ny >= nz) { u = x / tile; v = z / tile; }
    else if (nx >= nz) { u = z / tile; v = y / tile; }
    else { u = x / tile; v = y / tile; }
    uv[j] = u;
    uv[j + 1] = v;
  }
  mesh.setVerticesData('uv', uv, true);
}

const TILE = { plaster: 2.0, floor: 1.6, ceiling: 1.2, door: 1.0 };

/* Сборщик статики: копим меши по сектору и материалу, потом склеиваем. */
class Statics {
  constructor(scene, mats) {
    this.scene = scene;
    this.mats = mats;
    this.groups = new Map();
  }

  add(mesh, sector, matKey) {
    const key = `${sector}|${matKey}`;
    if (!this.groups.has(key)) this.groups.set(key, []);
    this.groups.get(key).push(mesh);
    return mesh;
  }

  flush() {
    const out = [];
    for (const [key, list] of this.groups) {
      const [sector, matKey] = key.split('|');
      const mat = this.mats[sector][matKey];
      let mesh;
      if (list.length === 1) {
        mesh = list[0];
      } else {
        mesh = Mesh.MergeMeshes(list, true, true, undefined, false, false);
        if (!mesh) continue;
      }
      mesh.material = mat;
      mesh.name = `static_${sector}_${matKey}`;
      mesh.checkCollisions = true;
      mesh.isPickable = false;
      worldUV(mesh, TILE[matKey] ?? 2);
      mesh.freezeWorldMatrix();
      out.push(mesh);
    }
    this.groups.clear();
    return out;
  }
}

/* Стена с проёмами. axis: 'x' — стена идёт вдоль X, иначе вдоль Z. */
function wall(scene, statics, sector, axis, fixed, from, to, gaps = [], matKey = 'plaster') {
  const m = { plaster: null };
  for (const [a, b] of segments(from, to, gaps)) {
    const len = b - a;
    const mesh = axis === 'x'
      ? P.box(scene, 'wall', null, [len, H, WALL], [(a + b) / 2, H / 2, fixed], null)
      : P.box(scene, 'wall', null, [WALL, H, len], [fixed, H / 2, (a + b) / 2], null);
    statics.add(mesh, sector, matKey);
  }
}

/* Проём двери прорезан на всю высоту стены. Над дверной рамой нужна
   перемычка — иначе в проёме зияет чёрный провал в палату. */
function lintel(scene, statics, sector, axis, fixed, a, b, y0 = 2.52) {
  const h = H - y0;
  if (h <= 0.01 || b - a <= 0.01) return;
  const len = b - a;
  const mesh = axis === 'x'
    ? P.box(scene, 'lintel', null, [len, h, WALL], [(a + b) / 2, y0 + h / 2, fixed], null)
    : P.box(scene, 'lintel', null, [WALL, h, len], [fixed, y0 + h / 2, (a + b) / 2], null);
  statics.add(mesh, sector, 'plaster');
}

/* Проём двери: рама, полотно, табличка с номером.
   Полотно вращается вокруг кромки (pivot), а не вокруг центра —
   иначе дверь открывается в стену. */
function buildDoor(scene, mats, ward) {
  const c = CORRIDORS[ward.corridor];
  const isWest = ward.side < 0;
  const x = isWest ? c.x0 : c.x1;
  /* Стена идёт вдоль Z, значит полотно тонкое по X и широкое по Z:
     поворот корня не нужен. */
  const root = new TransformNode(`door_${ward.id}`, scene);
  root.position.set(x, 0, ward.z);
  const width = 1.35;

  /* Рама — три бруска по периметру проёма. Сплошной коробкой она бы
     закрыла полотно целиком. */
  for (const sz of [-1, 1]) {
    const jamb = P.box(scene, 'frame', root, [0.17, 2.52, 0.13], [0, 1.26, sz * (width / 2 + 0.065)], mats[ward.sector].brass);
    jamb.checkCollisions = false;
  }
  const lintel = P.box(scene, 'frame', root, [0.17, 0.13, width + 0.26], [0, 2.45, 0], mats[ward.sector].brass);
  lintel.checkCollisions = false;

  const pivot = new TransformNode('pivot', scene);
  pivot.parent = root;
  pivot.position.z = -width / 2;
  const leaf = P.box(scene, 'leaf', pivot, [0.09, 2.42, width], [0, 1.21, width / 2], mats[ward.sector].door);
  leaf.checkCollisions = true;
  leaf.metadata = { interact: { type: 'door', ward: ward.id, sector: ward.sector, code: String(300 - Number(ward.id)).padStart(3, '0') } };
  const handle = P.cyl(scene, 'handle', pivot, 0.05, 0.05, 0.28, [0.07, 1.05, width - 0.16], mats[ward.sector].brass, false);
  handle.rotation.z = Math.PI / 2;

  const plate = MeshBuilder.CreatePlane('plate', { width: 0.46, height: 0.24 }, scene);
  plate.parent = leaf;
  /* Табличка висит на стороне, обращённой к коридору.
     Высота задаётся относительно полотна, а оно стоит центром на 1,21 м:
     0,44 даёт табличку на уровне глаз — 1,65 м от пола. */
  plate.position.set(isWest ? 0.07 : -0.07, 0.44, 0);
  plate.rotation.y = isWest ? -Math.PI / 2 : Math.PI / 2;
  const tex = signTexture(scene, `№ ${ward.id}`, {
    name: `plate_${ward.id}`, width: 512, height: 256, fontSize: 96,
    bg: '#1c241f', color: '#e6dcc0', borderColor: '#b69b68'
  });
  const pm = mats[ward.sector].metal.clone(`plateMat_${ward.id}`);
  pm.diffuseTexture = tex;
  pm.emissiveTexture = tex;
  pm.emissiveColor = new Color3(0.22, 0.2, 0.15);
  pm.unfreeze();
  plate.material = pm;

  const code = String(300 - Number(ward.id)).padStart(3, '0');
  /* Открывается в палату: в западную сторону для западных дверей и
     в восточную для восточных. */
  const swing = isWest ? -Math.PI / 2 : Math.PI / 2;
  return { root, pivot, leaf, ward, code, open: false, target: 0, swing };
}

/* Свет: плафон в потолке + точечный источник. */
function ceilingLamp(scene, mats, sector, pos, opts = {}) {
  const root = new TransformNode('lamp', scene);
  root.position.set(pos[0], H - 0.14, pos[2]);
  const housing = P.box(scene, 'lampHousing', root, [1.4, 0.08, 0.24], [0, 0.04, 0], mats[sector].metal, false);
  const tube = P.box(scene, 'lampTube', root, [1.26, 0.06, 0.16], [0, -0.02, 0], lampMaterial(scene, opts.color ?? SECTORS[sector].lamp), false);
  const light = new PointLight(`pl_${opts.id ?? pos[2]}`, new Vector3(pos[0], H - 0.25, pos[2]), scene);
  light.diffuse = toColor3(opts.color ?? SECTORS[sector].lamp);
  light.intensity = opts.intensity ?? SECTORS[sector].lampIntensity;
  light.range = opts.range ?? 9;
  light.falloffType = PointLight.FALLOFF_GLTF;
  light.setEnabled(false);
  return { light, tube, housing, flicker: opts.flicker ?? 0, base: light.intensity, seed: (pos[0] + pos[2]) % 7 };
}

/* Силуэт пациента: не анатомия, а тёмная фигура на койке. */
function figure(scene, mats, pos, rotY = 0, opts = {}) {
  const root = new TransformNode('patient', scene);
  root.position.set(pos[0], pos[1], pos[2]);
  root.rotation.y = rotY;
  const body = MeshBuilder.CreateCylinder('pBody', { diameterTop: 0.36, diameterBottom: 0.48, height: 0.7, tessellation: 10 }, scene);
  body.position.y = 0.58;
  body.material = mats.dark;
  body.parent = root;
  const head = MeshBuilder.CreateSphere('pHead', { diameter: 0.24, segments: 8 }, scene);
  head.position.y = 1.08;
  head.material = mats.dark;
  head.parent = root;
  const legs = MeshBuilder.CreateCylinder('pLegs', { diameter: 0.42, height: 0.52, tessellation: 8 }, scene);
  legs.position.set(0, 0.1, 0.34);
  legs.rotation.x = 1.35;
  legs.material = mats.dark;
  legs.parent = root;
  const out = P.mergeProp(scene, root, 'patient');
  for (const mesh of out) mesh.metadata = { interact: { type: 'patient', id: opts.id } };
  return out;
}

/* Мебель палаты. Описание берём из лора: у палаты №2 — капельница,
   у №3 — кукла, у №5 — радио и шкаф, у №6 — колесо. */
function furnishWard(scene, mats, ward, lore) {
  const b = wardBounds(ward);
  const isWest = ward.side < 0;
  const farX = isWest ? b.x0 : b.x1;
  const facing = isWest ? -Math.PI / 2 : Math.PI / 2;
  const m = mats[ward.sector];

  const beds = lore?.kind === 'double' ? 2 : 1;
  for (let i = 0; i < beds; i++) {
    const off = beds === 1 ? 0 : (i === 0 ? -1.05 : 1.05);
    const bx = farX + (isWest ? 1.0 : -1.0);
    P.bed(scene, m, [bx, 0, ward.z + off], facing);
  }

  P.nightstand(scene, m, [farX + (isWest ? 0.95 : -0.95), 0, ward.z + (beds === 1 ? 1.2 : 2.0)], facing);
  P.chair(scene, m, [farX + (isWest ? 1.9 : -1.9), 0, ward.z + 1.7], facing + Math.PI);
  P.window_(scene, m, [farX, 1.55, ward.z], isWest ? -Math.PI / 2 : Math.PI / 2);
  P.radiator(scene, m, [farX + (isWest ? 0.25 : -0.25), 0, ward.z], isWest ? -Math.PI / 2 : Math.PI / 2);

  const actors = lore?.actors ?? [];
  if (actors.length) {
    const patient = actors[0];
    const bx = farX + (isWest ? 1.0 : -1.0);
    figure(scene, m, [bx, 0.62, ward.z - 0.15], isWest ? Math.PI / 2 : -Math.PI / 2, { id: patient.id });
    if (patient.id === 'peredozoloh') {
      P.ivStand(scene, m, [bx + (isWest ? 0.6 : -0.6), 0, ward.z + 0.9]);
    }
    if (patient.id === 'kuklotryapka') {
      const doll = MeshBuilder.CreateSphere('doll', { diameter: 0.2, segments: 8 }, scene);
      doll.position.set(bx + (isWest ? 0.25 : -0.25), 0.78, ward.z - 0.2);
      doll.scaling.set(1, 1.25, 0.8);
      doll.material = m.fabric;
      doll.metadata = { interact: { type: 'patient', id: 'doll' } };
    }
  }

  if (ward.id === '5') {
    const bedX = farX + (isWest ? 1.0 : -1.0);
    const sheet = P.box(scene, 'questSheet', null, [0.8, 0.02, 1.1], [bedX, 0.67, ward.z - 0.15], m.fabric, false);
    sheet.metadata = { interact: { type: 'sheet' } };
    P.hitbox(scene, 'sheetHit', [0.9, 0.5, 1.2], [bedX, 0.78, ward.z - 0.15], { type: 'sheet' });
    const key = P.box(scene, 'questKey', null, [0.03, 0.012, 0.14],
      [farX + (isWest ? 0.95 : -0.95), 0.68, ward.z + 1.32], m.brass, false);
    key.metadata = { interact: { type: 'key' } };
    key.setEnabled(false);
    P.hitbox(scene, 'keyHit', [0.3, 0.2, 0.3], [farX + (isWest ? 0.95 : -0.95), 0.78, ward.z + 1.32], { type: 'key' });
    const battery = P.box(scene, 'questBattery', null, [0.07, 0.07, 0.13],
      [farX + (isWest ? 0.4 : -0.4), 1.02, ward.z - 1.5], m.dark, false);
    battery.metadata = { interact: { type: 'battery' } };
    battery.setEnabled(false);
    P.hitbox(scene, 'batteryHit', [0.25, 0.25, 0.25], [farX + (isWest ? 0.4 : -0.4), 1.05, ward.z - 1.5], { type: 'battery' });
    P.radio(scene, m, [farX + (isWest ? 0.95 : -0.95), 0.66, ward.z + 1.2]);
    P.hitbox(scene, 'radioHit', [0.5, 0.45, 0.45], [farX + (isWest ? 0.95 : -0.95), 0.8, ward.z + 1.2], { type: 'radio' });
    P.cabinet(scene, m, [farX + (isWest ? 0.4 : -0.4), 0, ward.z - 1.5], facing, 1.8);
    P.frame(scene, m, [farX, 1.6, ward.z - 1.6], facing);
  }
  if (ward.id === '6') {
    P.wheel(scene, m, [farX + (isWest ? 0.08 : -0.08), 1.6, ward.z], facing);
  }
  if (ward.id === '2' || ward.id === '1') {
    P.bin(scene, m, [farX + (isWest ? 0.6 : -0.6), 0, ward.z - 1.7]);
  }
  if (ward.id === '4') {
    P.gurney(scene, m, [farX + (isWest ? 2.2 : -2.2), 0, ward.z], facing);
  }
  if (ward.id === '103' || ward.id === '202') {
    P.cooler(scene, m, [farX + (isWest ? 0.8 : -0.8), 0, ward.z + 1.4]);
  }
  if (ward.id === '106' || ward.id === '206') {
    P.bin(scene, m, [farX + (isWest ? 0.8 : -0.8), 0, ward.z - 1.4]);
  }
  if (ward.id === '205') {
    P.ivStand(scene, m, [farX + (isWest ? 1.4 : -1.4), 0, ward.z - 1.0]);
  }
}

export function buildWorld(scene, mats, lore) {
  const doors = [];
  const lamps = [];
  const wardRooms = [];
  const statics = new Statics(scene, mats);

  for (const key of Object.keys(CORRIDORS)) {
    const c = CORRIDORS[key];
    const s = c.sector;

    statics.add(P.box(scene, 'floor', null, [c.x1 - c.x0, 0.2, c.z1 - c.z0],
      [(c.x0 + c.x1) / 2, -0.1, (c.z0 + c.z1) / 2], null), s, 'floor');
    statics.add(P.box(scene, 'ceiling', null, [c.x1 - c.x0, 0.16, c.z1 - c.z0],
      [(c.x0 + c.x1) / 2, H + 0.08, (c.z0 + c.z1) / 2], null), s, 'ceiling');

    const gapsFor = (side) => GAPS.filter((g) => g[0] === key && g[1] === side).map((g) => [g[2], g[3]]);
    const doorGapsFor = (side) => WARDS.filter((w) => w.corridor === key && ((w.side < 0 && side === 'west') || (w.side > 0 && side === 'east')))
      .map((w) => [w.z - 0.68, w.z + 0.68]);

    wall(scene, statics, s, 'z', c.x0, c.z0, c.z1, gapsFor('west').concat(doorGapsFor('west')));
    wall(scene, statics, s, 'z', c.x1, c.z0, c.z1, gapsFor('east').concat(doorGapsFor('east')));
    wall(scene, statics, s, 'x', c.z0, c.x0, c.x1, gapsFor('south'));
    wall(scene, statics, s, 'x', c.z1, c.x0, c.x1, gapsFor('north'));

    /* Перемычки над каждым дверным проёмом. */
    for (const w of WARDS.filter((x) => x.corridor === key)) {
      lintel(scene, statics, s, 'z', w.side < 0 ? c.x0 : c.x1, w.z - 0.68, w.z + 0.68);
    }
    if (key === 'post') lintel(scene, statics, s, 'x', c.z0, -1.2, 1.2);
  }

  for (const ward of WARDS) {
    const b = wardBounds(ward);
    const s = ward.sector;
    const isWest = ward.side < 0;
    const loreRoom = lore?.rooms?.[ward.id];

    statics.add(P.box(scene, 'roomFloor', null, [b.x1 - b.x0, 0.2, b.z1 - b.z0],
      [(b.x0 + b.x1) / 2, -0.1, (b.z0 + b.z1) / 2], null), s, 'floor');
    statics.add(P.box(scene, 'roomCeiling', null, [b.x1 - b.x0, 0.16, b.z1 - b.z0],
      [(b.x0 + b.x1) / 2, H + 0.08, (b.z0 + b.z1) / 2], null), s, 'ceiling');

    const farX = isWest ? b.x0 : b.x1;
    wall(scene, statics, s, 'z', farX, b.z0, b.z1, []);
    wall(scene, statics, s, 'x', b.z0, b.x0, b.x1, []);
    wall(scene, statics, s, 'x', b.z1, b.x0, b.x1, []);

    furnishWard(scene, mats, ward, loreRoom);
    const door = buildDoor(scene, mats, ward);
    doors.push(door);
    wardRooms.push({ ward, bounds: b, lore: loreRoom });

    lamps.push(ceilingLamp(scene, mats, s, [isWest ? b.x0 + 1.6 : b.x1 - 1.6, 0, ward.z], {
      id: ward.id, flicker: (Number(ward.id) % 4 === 0) ? 0.5 : 0.08
    }));
  }

  const lampPlan = [
    ['post', [-3.4, 0, -12.5], 0], ['post', [3.4, 0, -6.5], 0],
    ['main', [0, 0, -1], 0], ['main', [0, 0, 6], 0.2], ['main', [0, 0, 13], 0.5], ['main', [0, 0, 20], 0.2],
    ['cross', [-10, 0, 23.5], 0], ['cross', [-3, 0, 23.5], 0], ['cross', [4, 0, 23.5], 0.4], ['cross', [11, 0, 23.5], 0.7],
    ['wing', [-12, 0, 27], 0.7], ['wing', [-12, 0, 33], 0], ['wing', [-12, 0, 39], 0.4], ['wing', [-12, 0, 44], 0.8],
    ['block', [12, 0, 27], 0.3], ['block', [12, 0, 33], 0.6], ['block', [12, 0, 39], 0], ['block', [12, 0, 44], 0.5]
  ];
  for (const [key, pos, fl] of lampPlan) {
    const s = CORRIDORS[key].sector;
    lamps.push(ceilingLamp(scene, mats, s, pos, { flicker: fl, id: `${key}${pos[2]}` }));
  }

  /* --- Пост дежурного ---
     Стол стоит у западной стены: иначе он встаёт прямо на пути от спавна
     к проёму в коридор, и игрок упирается в него на первом же шаге. */
  P.desk(scene, mats.main, [-3.2, 0, -6.2], 0, 4.4, 1.2);
  P.box(scene, 'deskCounter', null, [4.7, 0.1, 1.45], [-3.2, 0.82, -6.2], mats.main.metal);
  P.box(scene, 'monitor', null, [0.62, 0.42, 0.08], [-4.1, 1.15, -6.5], mats.main.glass, false);
  P.box(scene, 'monitorStand', null, [0.1, 0.22, 0.1], [-4.1, 0.93, -6.5], mats.main.dark, false);
  P.cabinet(scene, mats.main, [-5.4, 0, -7.4], Math.PI / 2, 2.1);
  P.cabinet(scene, mats.main, [5.4, 0, -7.4], -Math.PI / 2, 2.1);
  P.board(scene, mats.main, [5.85, 1.6, -10], -Math.PI / 2);
  P.wallClock(scene, mats.main, [-5.85, 2.2, -5.2], Math.PI / 2);
  P.wallPhone(scene, mats.main, [5.85, 1.5, -6.4], -Math.PI / 2);
  P.bench(scene, mats.main, [-4.6, 0, -12], Math.PI / 2);
  P.bench(scene, mats.main, [4.6, 0, -12], -Math.PI / 2);
  P.ivStand(scene, mats.main, [4.9, 0, -13.6]);
  P.wheelchair(scene, mats.main, [-5.2, 0, -13.4], 0.7);
  P.cooler(scene, mats.main, [-2.6, 0, -14.6]);
  P.frame(scene, mats.main, [-5.85, 1.55, -9], Math.PI / 2);
  P.frame(scene, mats.main, [-5.85, 1.55, -11], Math.PI / 2);

  const postSign = MeshBuilder.CreatePlane('postSign', { width: 2.6, height: 0.5 }, scene);
  postSign.position.set(-3.2, 2.45, -6.95);
  const psMat = mats.main.metal.clone('postSignMat');
  const psTex = signTexture(scene, ['ПОСТ ДЕЖУРНОГО'], {
    width: 1024, height: 200, fontSize: 76, bg: '#1a231f', color: '#e4d9bd', borderColor: '#b69b68'
  });
  psMat.diffuseTexture = psTex;
  psMat.emissiveTexture = psTex;
  psMat.emissiveColor = new Color3(0.26, 0.24, 0.18);
  psMat.unfreeze();
  postSign.material = psMat;

  /* Указатели повёрнуты лицевой стороной к тому, кто их читает:
     «Палаты 1—6» — игроку, вошедшему в основной корпус с поста,
     «Заброшенное крыло» и «Старый блок» — идущему по поперечному коридору,
     «Выход» — тому, кто повернулся к дальней стене поста. */
  const sectorSigns = [
    { text: 'ЗАБРОШЕННОЕ КРЫЛО', pos: [-12, 2.5, 25.1], rotY: 0 },
    { text: 'СТАРЫЙ БЛОК', pos: [12, 2.5, 25.1], rotY: 0 },
    { text: 'ПАЛАТЫ 1—6', pos: [0, 2.5, -3.9], rotY: 0 },
    { text: 'ВЫХОД — ЗАКРЫТО', pos: [0, 2.35, -15.85], rotY: Math.PI }
  ];
  for (const s of sectorSigns) {
    const plane = MeshBuilder.CreatePlane('sectorSign', { width: 2.1, height: 0.42 }, scene);
    plane.position.set(s.pos[0], s.pos[1], s.pos[2]);
    plane.rotation.y = s.rotY;
    const mat = mats.main.metal.clone('sectorSignMat');
    const tex = signTexture(scene, [s.text], {
      width: 1024, height: 200, fontSize: 62, bg: '#141b18', color: '#d9cfb2', borderColor: '#8e8064'
    });
    mat.diffuseTexture = tex;
    mat.emissiveTexture = tex;
    mat.emissiveColor = new Color3(0.2, 0.19, 0.14);
    mat.unfreeze();
    plane.material = mat;
  }

  const exitDoor = P.box(scene, 'exitDoor', null, [2.3, 2.5, 0.12], [0, 1.25, -15.95], mats.main.door);
  exitDoor.metadata = { interact: { type: 'exit' } };

  statics.flush();
  return { doors, lamps, wardRooms };
}

/* Фонарик игрока: один источник с тенями, иначе в темноте не видно. */
export function createFlashlight(scene) {
  const spot = new SpotLight('torch', new Vector3(0, 1.6, 0), new Vector3(0, 0, 1), 1.0, 8, scene);
  spot.diffuse = new Color3(1, 0.94, 0.84);
  /* Свет фонаря мягкий: на близкой стене он не должен выжигать кадр. */
  spot.intensity = 0.85;
  spot.range = 15;
  spot.shadowMinZ = 0.4;
  spot.shadowMaxZ = 26;
  return spot;
}
