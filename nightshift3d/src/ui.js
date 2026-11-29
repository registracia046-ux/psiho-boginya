/* Весь интерфейс — обычный DOM поверх канваса: подсказка, реплики,
   кодовый замок, пауза. Так текст остаётся читаемым на любом экране
   и не зависит от шрифтов 3D-движка. */

export class UI {
  constructor() {
    this.hint = document.getElementById('hint');
    this.sayBox = document.getElementById('say');
    this.sayWho = document.getElementById('say-who');
    this.sayText = document.getElementById('say-text');
    this.keypad = document.getElementById('keypad');
    this.kpRoom = document.getElementById('kp-room');
    this.kpDisplay = document.getElementById('kp-display');
    this.kpHint = document.getElementById('kp-hint');
    this.quest = document.getElementById('quest');
    this.pause = document.getElementById('pause');
    this.code = '';
    this.onSubmit = null;
    this._sayTimer = null;
    this._bindKeypad();
  }

  setHint(text) {
    if (!this.hint) return;
    this.hint.textContent = text || '';
    this.hint.classList.toggle('shown', !!text);
  }

  say(who, text) {
    if (!this.sayBox) return;
    this.sayWho.textContent = who;
    this.sayText.textContent = text;
    this.sayBox.hidden = false;
    this.sayBox.classList.add('in');
    clearTimeout(this._sayTimer);
    this._sayTimer = setTimeout(() => {
      this.sayBox.classList.remove('in');
      setTimeout(() => { this.sayBox.hidden = true; }, 500);
    }, 7000);
  }

  questDone(text) {
    if (!this.quest) return;
    this.quest.textContent = text;
    this.quest.hidden = false;
    this.quest.classList.add('in');
    setTimeout(() => {
      this.quest.classList.remove('in');
      setTimeout(() => { this.quest.hidden = true; }, 600);
    }, 6000);
  }

  openKeypad(roomId, onSubmit) {
    this.code = '';
    this.onSubmit = onSubmit;
    this.kpRoom.textContent = roomId;
    this._renderCode();
    this.keypad.hidden = false;
    this.keypad.classList.add('in');
  }

  closeKeypad() {
    this.keypad.hidden = true;
    this.keypad.classList.remove('in');
  }

  _renderCode() {
    const digits = [];
    for (let i = 0; i < 3; i++) digits.push(this.code[i] ?? '_');
    this.kpDisplay.textContent = digits.join(' ');
  }

  _press(d) {
    if (d === 'del') {
      this.code = this.code.slice(0, -1);
    } else if (this.code.length < 3) {
      this.code += d;
    }
    this._renderCode();
  }

  _bindKeypad() {
    const grid = document.getElementById('kp-grid');
    if (!grid) return;
    grid.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      const d = b.dataset.d;
      if (d === 'ok') {
        if (this.code.length < 3) return;
        const cb = this.onSubmit;
        this.closeKeypad();
        cb?.(this.code);
      } else if (d === 'del') {
        this._press('del');
      } else {
        this._press(d);
      }
    });
    document.getElementById('kp-cancel')?.addEventListener('click', () => this.closeKeypad());
  }

  setPause(on) {
    if (!this.pause) return;
    this.pause.hidden = !on;
  }
}
