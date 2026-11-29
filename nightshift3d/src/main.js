/* Точка входа: сцена, камера, свет, звук, взаимодействие. */

import { Engine } from '@babylonjs/core/Engines/engine';
import { Scene } from '@babylonjs/core/scene';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import '@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent';
import '@babylonjs/core/Culling/ray';
/* Без этого модуля координатор коллизий не поднимается: moveWithCollisions
   молча ничего не делает, и игрок не может сдвинуться с места. */
import '@babylonjs/core/Collisions/collisionCoordinator';

import lore from '../data/lore.json';
import { buildMaterials } from './materials.js';
import { buildWorld, createFlashlight } from './build.js';
import { CORRIDORS, SECTORS, SPAWN, wardBounds } from './layout.js';
import { Controls } from './controls.js';
import { Interaction } from './interact.js';
import { UI } from './ui.js';
import { Sound } from './audio.js';

function showNoWebGL() {
  const card = document.querySelector('#start .card');
  if (card) {
    card.innerHTML = '<h1>Ночная смена</h1><h2>НЕТ WEBGL</h2>' +
      '<p>Браузер не смог запустить трёхмерную сцену. Обнови браузер или открой игру на другом устройстве.</p>';
  }
}

/* Всё внутри boot(): без поддержки WebGL страница обязана остаться
   живой и объяснить, что случилось, а не падать с ошибкой. */
function boot() {
  document.body.classList.add('js');
  const canvas = document.getElementById('c');

  /* Без WebGL игру не запустить. Ловим ошибку и объясняем человеку,
     вместо того чтобы оставлять пустой чёрный экран. */
  let engine = null;
  try {
    engine = new Engine(canvas, true, { stencil: true, powerPreference: 'high-performance' }, true);
  } catch (err) {
    const card = document.querySelector('#start .card');
    if (card) {
      card.innerHTML = '<h1>Ночная смена</h1><h2>Нет WEBGL</h2>' +
        '<p>Браузер не смог запустить трёхмерную сцену. Обнови браузер или открой игру на другом устройстве.</p>' +
        '<p style="font-size:12px;color:var(--paper-faint)">Нужна поддержка WebGL 2 или WebGL 1.</p>';
    }
    throw err;
  }

  const scene = new Scene(engine);
  scene.clearColor = new Color4(0.02, 0.03, 0.028, 1);
  scene.collisionsEnabled = true;
  scene.fogMode = Scene.FOGMODE_EXP2;
  scene.fogDensity = 0.012;
  scene.fogColor = new Color3(0.05, 0.07, 0.06);
  scene.ambientColor = new Color3(1, 1, 1);

  const mats = buildMaterials(scene);
  const world = buildWorld(scene, mats, lore);

  /* --- Камера и тело --- */
  const camera = new FreeCamera('player', new Vector3(SPAWN.x, 1.7, SPAWN.z), scene);
  camera.inputs.clear();
  camera.minZ = 0.08;
  camera.maxZ = 120;
  camera.fov = 1.05;
  scene.activeCamera = camera;

  const body = new Mesh('body', scene);
  body.ellipsoid = new Vector3(0.34, 0.88, 0.34);
  body.position.set(SPAWN.x, 0.88, SPAWN.z);
  body.isVisible = false;
  body.applyGravity = false;

  /* --- Свет --- */
  const hemi = new HemisphericLight('ambient', new Vector3(0, 1, 0), scene);
  hemi.intensity = 0.16;
  hemi.diffuse = new Color3(0.32, 0.36, 0.33);
  hemi.groundColor = new Color3(0.08, 0.1, 0.09);

  const torch = createFlashlight(scene);
  const fast = new URLSearchParams(location.search).has('fast');
  const shadows = new ShadowGenerator(512, torch);
  shadows.useExponentialShadowMap = true;
  shadows.darkness = 0.6;
  shadows.getShadowMap().refreshRate = 2;
  if (fast) {
    shadows.getShadowMap().renderList = [];
    torch.shadowEnabled = false;
  }

  /* В тени отбрасывают только мебель: стены и пол — нечего тенировать. */
  const CASTERS = /^(bed|cab|desk|chair|night|bench|wheel|iv|gur|wc|leaf|radio|pBody|pHead|frame|board|clock|phone|bin|cool|sink|rad|spoke|hub|sp|tub|paper|monitor|deskTop|deskBody|ns|ch|lab)/;
  for (const m of scene.meshes) {
    if (CASTERS.test(m.name) && !m.name.includes('lamp')) shadows.addShadowCaster(m, false);
  }

  /* --- Звук, интерфейс, управление --- */
  const sound = new Sound();
  const ui = new UI();
  const interaction = new Interaction(scene, world.doors, lore, sound, ui);

  const controls = new Controls(canvas, {
    yaw: SPAWN.yaw,
    onInteract: () => {
      if (!started) return;
      if (!ui.keypad.hidden) return;
      interaction.activate();
    },
    onPause: () => {
      if (!started) return;
      setPaused(!paused);
    }
  });
  controls.attach();

  /* --- Состояние --- */
  let started = false;
  let paused = false;
  let torchOn = true;
  const fogTarget = { color: new Color3(0.05, 0.07, 0.06), density: 0.012, ambient: new Color3(0.32, 0.36, 0.33), intensity: 0.3 };
  let currentSector = 'post';
  let stepDistance = 0;

  const overlay = document.getElementById('start');
  const startBtn = document.getElementById('go');
  const pauseEl = document.getElementById('pause');

  function setPaused(on) {
    paused = on;
    ui.setPause(on);
    if (on) document.exitPointerLock?.();
  }

  startBtn?.addEventListener('click', () => {
    started = true;
    overlay.hidden = true;
    sound.init();
    sound.resume();
    if (!controls.touch) canvas.requestPointerLock?.();
  });

  document.getElementById('resume')?.addEventListener('click', () => {
    setPaused(false);
    if (!controls.touch) canvas.requestPointerLock?.();
  });
  document.getElementById('to-menu')?.addEventListener('click', () => {
    window.location.href = '../index.html';
  });
  document.getElementById('volume')?.addEventListener('input', (e) => sound.setVolume(Number(e.target.value)));
  document.getElementById('torch-toggle')?.addEventListener('change', (e) => {
    torchOn = e.target.checked;
    torch.setEnabled(torchOn);
  });

  /* --- Сектор: определяем, где стоит игрок --- */
  function sectorAt(x, z) {
    for (const ward of world.wardRooms) {
      const b = ward.bounds;
      if (x >= b.x0 - 0.4 && x <= b.x1 + 0.4 && z >= b.z0 - 0.4 && z <= b.z1 + 0.4) return ward.ward.sector;
    }
    for (const key of Object.keys(CORRIDORS)) {
      const c = CORRIDORS[key];
      if (x >= c.x0 - 0.3 && x <= c.x1 + 0.3 && z >= c.z0 - 0.3 && z <= c.z1 + 0.3) return c.sector;
    }
    return currentSector;
  }

  /* --- Двери: плавное открывание --- */
  for (const door of world.doors) {
    door.pivot.rotation.y = 0;
  }

  /* --- Ближний свет: включаем только те лампы, что рядом --- */
  const ACTIVE_LIGHTS = 4;

  /* Ближний свет включаем сразу: иначе в первый кадр в сцене все лампы. */
  updateLights(SPAWN.x, SPAWN.z);

  function updateLights(px, pz) {
    const list = world.lamps;
    const sorted = list
      .map((l) => ({ l, d: (l.light.position.x - px) ** 2 + (l.light.position.z - pz) ** 2 }))
      .sort((a, b) => a.d - b.d);
    for (let i = 0; i < sorted.length; i++) {
      const on = i < ACTIVE_LIGHTS;
      if (sorted[i].l.light.isEnabled() !== on) sorted[i].l.light.setEnabled(on);
    }
  }

  /* --- Мигание ламп --- */
  let frame = 0;
  function updateFlicker(dt) {
    for (const l of world.lamps) {
      if (!l.light.isEnabled()) continue;
      if (!l.flicker) {
        l.light.intensity = l.base;
        continue;
      }
      const t = performance.now() / 1000 + l.seed;
      const n = Math.sin(t * 7.3) * Math.sin(t * 3.1) * Math.sin(t * 11.7);
      const dip = n > 0.72 ? (Math.random() < 0.5 ? 0.25 : 0.8) : 1;
      l.light.intensity = l.base * dip;
    }
  }

  scene.registerBeforeRender(() => {
    /* Кадр на слабом устройстве может длиться треть секунды. Без
       ограничения игрок за кадр пролетал 2,4 м — то есть проходил
       сквозь стены толщиной 22 см. Держим шаг в разумных рамках. */
    const dt = Math.min(engine.getDeltaTime() / 1000, 0.1);
    frame++;

    if (!started || paused) return;

    /* Движение. */
    const s = controls.sample();
    const yaw = controls.yaw;
    const speed = s.run ? 4.3 : 2.5;
    if (s.x || s.y) {
      const fx = Math.sin(yaw);
      const fz = Math.cos(yaw);
      const rx = Math.cos(yaw);
      const rz = -Math.sin(yaw);
      const dx = (fx * s.y + rx * s.x) * speed * dt;
      const dz = (fz * s.y + rz * s.x) * speed * dt;
      /* Шаг дробим: на слабом устройстве кадр может длиться треть
         секунды, и одно движение на 80 см выбрасывает игрока из проёма. */
      const dist = Math.hypot(dx, dz);
      const parts = Math.min(16, Math.max(1, Math.ceil(dist / 0.04)));
      for (let i = 0; i < parts; i++) {
        body.moveWithCollisions(new Vector3(dx / parts, 0, dz / parts));
      }
      stepDistance += Math.hypot(dx, dz);
      const stride = s.run ? 2.6 : 1.9;
      if (stepDistance > stride) {
        stepDistance = 0;
        sound.step();
      }
    } else {
      stepDistance = 0;
    }

    camera.position.set(body.position.x, body.position.y + 0.82, body.position.z);
    camera.rotation.y = yaw;
    camera.rotation.x = controls.pitch;

    /* Фонарик смотрит туда же, куда игрок. */
    const pitch = controls.pitch;
    const cp = Math.cos(pitch);
    torch.position.copyFrom(camera.position);
    torch.direction.set(Math.sin(yaw) * cp, -Math.sin(pitch), Math.cos(yaw) * cp);

    /* Секторная гамма: цвет тумана и общий свет подъезжают к новому сектору. */
    const sec = sectorAt(body.position.x, body.position.z);
    if (sec !== currentSector) {
      currentSector = sec;
      const s2 = SECTORS[sec];
      fogTarget.color = Color3.FromHexString(`#${rgbOf(s2.fog)}`);
      fogTarget.density = s2.fogDensity;
      fogTarget.ambient = new Color3(s2.ambient[0], s2.ambient[1], s2.ambient[2]);
      fogTarget.intensity = 0.17;
    }
    const k = Math.min(1, dt * 1.6);
    scene.fogColor = Color3.Lerp(scene.fogColor, fogTarget.color, k);
    scene.clearColor.r = scene.fogColor.r;
    scene.clearColor.g = scene.fogColor.g;
    scene.clearColor.b = scene.fogColor.b;
    scene.fogDensity += (fogTarget.density - scene.fogDensity) * k;
    hemi.diffuse = Color3.Lerp(hemi.diffuse, fogTarget.ambient, k);
    hemi.intensity += (fogTarget.intensity - hemi.intensity) * k;

    /* Двери. */
    for (const door of world.doors) {
      const target = door.open ? door.swing : 0;
      if (Math.abs(door.pivot.rotation.y - target) > 0.002) {
        door.pivot.rotation.y += (target - door.pivot.rotation.y) * Math.min(1, dt * 3.2);
        door.leaf.checkCollisions = Math.abs(door.pivot.rotation.y) < 0.25;
      }
    }

    updateFlicker(dt);
    if (frame % 12 === 0) updateLights(body.position.x, body.position.z);
    interaction.update(camera);
  });

  function rgbOf(arr) {
    return arr.map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('');
  }

  engine.runRenderLoop(() => scene.render());
  window.addEventListener('resize', () => engine.resize());

  /* Точка входа для проверки из headless-браузера. */
  window.__game = { scene, camera, body, controls, interaction, world, engine, lore, sound, Vector3, mats, state: () => ({ started, paused }) };
}

try {
  boot();
} catch (err) {
  console.error('[Ночная смена] запуск не удался:', err);
  showNoWebGL();
}
