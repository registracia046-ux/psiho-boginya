/* Взаимодействие: дверь с кодом, реплики пациентов, квесты палат №5 и №6.
   Подсказка внизу экрана показывает, что игрок видит и может сделать. */

import { Vector3 } from '@babylonjs/core/Maths/math.vector';

/* Дотянуться можно на вытянутую руку. */
const REACH = 3.4;

const WHEEL_LINES = [
  'Колесо остановилось на «пропуск». Пропуск выдают тем, кто не спросил.',
  'Колесо остановилось на «дежурство». Дежурство — это когда не спишь.',
  'Колесо остановилось на «смена». Смена кончится, когда придёт утро.',
  'Колесо остановилось на «тишина». Тишина в палате — это тоже диагноз.',
  'Колесо остановилось на «возврат». Возвращаться сюда не нужно.',
  'Колесо остановилось на «забыть». Забыть номер палаты — это тоже выход.'
];

export class Interaction {
  constructor(scene, doors, lore, sound, ui) {
    this.scene = scene;
    this.doors = doors;
    this.sound = sound;
    this.ui = ui;
    this.hit = null;
    /* Реплики пациентов берём из лора — те же строки, что в 2D-игре. */
    this.loreLines = {};
    for (const room of Object.values(lore?.rooms ?? {})) {
      for (const actor of room.actors ?? []) {
        if (!this.loreLines[actor.id]) this.loreLines[actor.id] = actor.lines ?? [];
      }
    }
    this.patientLines = new Map();
    this.sayQueue = [];
    this.quest = { active: false, key: false, battery: false, done: false, wheelSpins: 0 };
    this._pickPredicate = (m) => !!(m.metadata && m.metadata.interact) && m.isEnabled();
  }

  /* Подсказка под прицелом.
     Луч из глаза идёт горизонтально на высоте 1,7 м, а пациент сидит
     на койке — головой ниже. Поэтому проверяем не только центр кадра,
     но и точки под ним: так до тянущегося предмета можно дотянуться
     взглядом, не нагибаясь. */
  update(camera) {
    const engine = this.scene.getEngine();
    const w = engine.getRenderWidth();
    const h = engine.getRenderHeight();
    const cx = w / 2;
    const cy = h / 2;
    let hit = null;
    for (const drop of [0, 0.07, 0.14]) {
      const pick = this.scene.pick(cx, cy + h * drop, this._pickPredicate);
      if (pick && pick.hit && pick.distance < REACH) {
        hit = pick.pickedMesh;
        break;
      }
    }
    this.hit = hit;
    if (!hit) {
      this.ui.setHint('');
      return;
    }
    const d = hit.metadata.interact;
    switch (d.type) {
      case 'door': {
        const door = this.doors.find((x) => x.ward.id === d.ward);
        this.ui.setHint(door && door.open ? `Закрыть палату № ${d.ward}` : `Палата № ${d.ward} — ввести код  ·  E`);
        break;
      }
      case 'patient':
        this.ui.setHint(`Поговорить  ·  E`);
        break;
      case 'wheel':
        this.ui.setHint('Крутить колесо  ·  E');
        break;
      case 'radio':
        this.ui.setHint('Включить радио  ·  E');
        break;
      case 'cabinet':
        this.ui.setHint('Шкаф  ·  E');
        break;
      case 'sheet':
        this.ui.setHint('Заглянуть под простыню  ·  E');
        break;
      case 'exit':
        this.ui.setHint('Выход заперт');
        break;
      default:
        this.ui.setHint('');
    }
  }

  activate() {
    if (!this.hit) return;
    const d = this.hit.metadata.interact;
    switch (d.type) {
      case 'door': return this._door(d);
      case 'patient': return this._patient(d.id);
      case 'wheel': return this._wheel();
      case 'radio': return this._radio();
      case 'cabinet': return this._cabinet();
      case 'sheet': return this._sheet();
      case 'exit':
        this.ui.say('Выход', 'Дверь заперта с той стороны. Ночная смена идёт до утра.');
        return;
      default:
    }
  }

  _door(d) {
    const door = this.doors.find((x) => x.ward.id === d.ward);
    if (!door) return;
    if (door.open) {
      door.open = false;
      door.target = 0;
      this.sound.creak(0.7);
      return;
    }
    this.ui.openKeypad(d.ward, (code) => {
      if (code === door.code) {
        door.open = true;
        door.target = door.swing;
        this.sound.creak(1.3);
        this.ui.say('Замок', `Замок щёлкнул. Палата № ${d.ward} открыта.`);
      } else {
        this.sound.thud();
        this.ui.say('Замок', 'Не подходит. Код выдаёт заведующий палатой. Попробуй ещё раз.');
      }
    });
  }

  _patient(id) {
    const lines = this._linesFor(id);
    if (!lines || !lines.length) return;
    const idx = this.patientLines.get(id) ?? 0;
    this.patientLines.set(id, (idx + 1) % lines.length);
    this.sound.paper();
    this.ui.say(this._nameFor(id), lines[idx]);
  }

  _nameFor(id) {
    const map = { peredozoloh: 'Передозолох', kuklotryapka: 'Куклотряпка', doll: 'Потрёпанная кукла' };
    return map[id] ?? 'Пациент';
  }

  _linesFor(id) {
    const map = { peredozoloh: 0, kuklotryapka: 0, doll: 0 };
    return this.loreLines?.[id] ?? null;
  }

  _wheel() {
    this.quest.wheelSpins++;
    const line = WHEEL_LINES[(this.quest.wheelSpins - 1) % WHEEL_LINES.length];
    this.sound.creak(0.5);
    this.ui.say('Колесо Судьбы', line);
  }

  _radio() {
    if (this.quest.battery) {
      this.sound.static_(2.2);
      this.ui.say('Радио', '…шорох, а потом голос: «Пятая палата. Пациент четыреста четыре. Он ушёл с ключом от своего шкафа и оставил его под простынёй.»');
      if (!this.quest.done) {
        this.quest.done = true;
        this.ui.questDone('Тайна пациента 504 раскрыта');
      }
    } else {
      this.sound.static_(1.4);
      this.ui.say('Радио', 'Только шорох и шипение. Батарейка села. Где-то рядом должен быть ключ.');
    }
  }

  _cabinet() {
    if (this.quest.key) {
      this.quest.key = false;
      this.quest.battery = true;
      this.sound.creak(0.8);
      this.ui.say('Шкаф', 'Внутри — батарейка от радио. Старая, но живая.');
    } else {
      this.sound.thud();
      this.ui.say('Шкаф', 'Заперто. Ключ должен быть рядом — под простынёй, на соседней койке.');
    }
  }

  _sheet() {
    if (!this.quest.key) {
      this.quest.key = true;
      this.sound.paper();
      this.ui.say('Под простынёй', 'Ключ от шкафа. Латунный, с биркой «504».');
    } else {
      this.ui.say('Под простынёй', 'Простыня сбита. Ключа уже нет — он у тебя.');
    }
  }
}
