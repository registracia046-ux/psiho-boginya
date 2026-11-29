/* Управление: ПК — мышь с захватом указателя и WASD, телефон — джойстик
   слева и свайп справа. Один и тот же контроллер отдаёт вектор движения
   и углы обзора, камера их только применяет. */

export class Controls {
  constructor(canvas, opts = {}) {
    this.canvas = canvas;
    this.yaw = opts.yaw ?? 0;
    this.pitch = 0;
    this.move = { x: 0, y: 0 };
    this.run = false;
    this.locked = false;
    this.onInteract = opts.onInteract ?? (() => {});
    this.onPause = opts.onPause ?? (() => {});
    this.onSettings = opts.onSettings ?? (() => {});
    this.sensitivity = 0.0026;
    this.keys = new Set();
    this._stickId = null;
    this._lookId = null;
    this._lx = 0;
    this._ly = 0;
    this.touch = false;
    this.dragging = false;
  }

  attach() {
    this.canvas.addEventListener('click', () => {
      if (!this.touch && !this.locked) this.canvas.requestPointerLock?.();
    });
    document.addEventListener('pointerlockchange', () => {
      /* Пауза — только если захват действительно был и его отпустили.
         Иначе браузер, который отказал в захвате, ставил бы игру на паузу
         сразу после старта. */
      const wasLocked = this.locked;
      this.locked = document.pointerLockElement === this.canvas;
      if (wasLocked && !this.locked && this.onPause) this.onPause(true);
    });
    /* Запасной обзор: тянуть мышью с зажатой кнопкой. Нужен там, где
       захват указателя недоступен — iOS, iframe, отказ браузера. */
    this.canvas.addEventListener('mousedown', (e) => { if (e.button === 0) this.dragging = true; });
    window.addEventListener('mouseup', () => { this.dragging = false; });
    document.addEventListener('mousemove', (e) => {
      if (!this.locked && !this.dragging) return;
      this.yaw += e.movementX * this.sensitivity;
      this.pitch = Math.max(-1.25, Math.min(1.25, this.pitch + e.movementY * this.sensitivity));
    });

    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      this.keys.add(e.code);
      if (e.code === 'KeyE') this.onInteract();
      if (e.code === 'Escape') this.onPause();
      if (e.code === 'KeyP' || e.code === 'Tab') {
        e.preventDefault();
        this.onSettings();
      }
      if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());

    this._setupTouch();
  }

  _setupTouch() {
    const stick = document.getElementById('stick');
    const nub = document.getElementById('nub');
    const look = document.getElementById('look');
    const act = document.getElementById('act');
    if (!stick || !look) return;
    /* Сенсорный режим включаем по устройству, а не по наличию кнопок:
       на ПК джойстик лежит в разметке, но не трогают. */
    this.touch = this.touch || matchMedia('(pointer: coarse)').matches || (navigator.maxTouchPoints || 0) > 0;

    let rect = null;
    const R = 38;
    const move = (e) => {
      let dx = e.clientX - (rect.left + rect.width / 2);
      let dy = e.clientY - (rect.top + rect.height / 2);
      const len = Math.hypot(dx, dy) || 1;
      if (len > R) { dx = (dx / len) * R; dy = (dy / len) * R; }
      this.move.x = dx / R;
      this.move.y = -dy / R;
      if (nub) nub.style.transform = `translate(${dx}px, ${dy}px)`;
    };
    const reset = () => {
      this._stickId = null;
      this.move.x = 0;
      this.move.y = 0;
      if (nub) nub.style.transform = '';
    };
    stick.addEventListener('pointerdown', (e) => {
      this._stickId = e.pointerId;
      rect = stick.getBoundingClientRect();
      stick.setPointerCapture(e.pointerId);
      move(e);
      e.preventDefault();
    });
    stick.addEventListener('pointermove', (e) => {
      if (e.pointerId === this._stickId) move(e);
    });
    stick.addEventListener('pointerup', reset);
    stick.addEventListener('pointercancel', reset);

    look.addEventListener('pointerdown', (e) => {
      this._lookId = e.pointerId;
      this._lx = e.clientX;
      this._ly = e.clientY;
      look.setPointerCapture(e.pointerId);
      e.preventDefault();
    });
    look.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this._lookId) return;
      this.yaw += (e.clientX - this._lx) * 0.006;
      this.pitch = Math.max(-1.25, Math.min(1.25, this.pitch + (e.clientY - this._ly) * 0.005));
      this._lx = e.clientX;
      this._ly = e.clientY;
    });
    look.addEventListener('pointerup', () => { this._lookId = null; });
    look.addEventListener('pointercancel', () => { this._lookId = null; });

    if (act) act.addEventListener('click', (e) => { e.preventDefault(); this.onInteract(); });
  }

  /* Вектор движения в мировых координатах: forward — куда смотрим.
     Клавиатура работает всегда, джойстик перекрывает её, только если его
     реально тронули: на ПК кнопка джойстика есть в разметке, но лежит
     без дела, и из-за неё игра не должна уходить в сенсорный режим. */
  sample() {
    const stick = Math.hypot(this.move.x, this.move.y);
    if (this.touch && stick > 0.08) {
      this.run = this.move.y < -0.75;
      return { x: this.move.x, y: this.move.y, run: this.run };
    }
    let f = 0;
    let s = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) f += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) f -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) s += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) s -= 1;
    this.run = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const len = Math.hypot(f, s);
    if (len > 1) { f /= len; s /= len; }
    return { x: s, y: f, run: this.run };
  }
}
