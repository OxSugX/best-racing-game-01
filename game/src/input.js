// Velocity Rush — keyboard and mouse input.
//
// Keyboard drives the car (arrows or WASD, Space is the handbrake, P pauses,
// R restarts, M mutes, Enter starts). The mouse drives the menus: track and
// car cards, buttons. Both feed one plain state object the game loop reads.

export class Input {
  constructor() {
    this.keys = new Set();
    this.pressed = new Set();
    this.onFirstGesture = null;
    this._gestured = false;
    this._onKeyDown = (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) {
        e.preventDefault();
      }
      if (!e.repeat) this.pressed.add(e.key.toLowerCase());
      this.keys.add(e.key.toLowerCase());
      this._gesture();
    };
    this._onKeyUp = (e) => {
      this.keys.delete(e.key.toLowerCase());
    };
    this._onBlur = () => {
      this.keys.clear();
    };
    this._onPointer = () => this._gesture();
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlur);
    window.addEventListener('pointerdown', this._onPointer);
  }

  _gesture() {
    if (!this._gestured) {
      this._gestured = true;
      if (this.onFirstGesture) this.onFirstGesture();
    }
  }

  down(...names) {
    return names.some((n) => this.keys.has(n));
  }

  /** True once for a key pressed since the last frame; call after reading. */
  wasPressed(name) {
    return this.pressed.has(name);
  }

  endFrame() {
    this.pressed.clear();
  }

  /** Driving state for one frame: throttle, brake, steer, handbrake. */
  drive() {
    const up = this.down('arrowup', 'w');
    const downKey = this.down('arrowdown', 's');
    const left = this.down('arrowleft', 'a');
    const right = this.down('arrowright', 'd');
    return {
      throttle: up ? 1 : 0,
      brake: downKey ? 1 : 0,
      steer: (left ? -1 : 0) + (right ? 1 : 0),
      handbrake: this.down(' '),
    };
  }

  destroy() {
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('blur', this._onBlur);
    window.removeEventListener('pointerdown', this._onPointer);
  }
}

/** Wire a DOM button by id to a handler; returns the element (or null). */
export function bindButton(id, handler) {
  const el = document.getElementById(id);
  if (el) el.addEventListener('click', handler);
  return el;
}
