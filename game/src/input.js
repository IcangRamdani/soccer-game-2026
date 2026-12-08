// Keyboard input manager: movement, sprint, pass/tackle, through-ball (L/C/E), charged shoot, pause, mute.

const PREVENT = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space']);

export class InputManager {
  constructor(callbacks = {}) {
    this.keys = new Set();
    this.passQueued = false;
    this.throughQueued = false;
    this.shotCharging = false;
    this.shotCharge = 0;
    this.shotReleasePower = null;
    this.callbacks = callbacks;

    this._onKeyDown = (e) => this._handleKeyDown(e);
    this._onKeyUp = (e) => this._handleKeyUp(e);
    this._onBlur = () => this._clearAll();
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlur);
  }

  _handleKeyDown(e) {
    const code = e.code;
    if (PREVENT.has(code)) e.preventDefault();
    if (this.callbacks.onAnyGesture?.(code)) return;
    if (!e.repeat) {
      if (code === 'KeyP' && this.callbacks.onTogglePause) { this.callbacks.onTogglePause(); return; }
      if (code === 'KeyM' && this.callbacks.onToggleMute) { this.callbacks.onToggleMute(); return; }
      if (code === 'KeyR' && this.callbacks.onRestart) { this.callbacks.onRestart(); return; }
      if (code === 'Space' || code === 'KeyX') this.passQueued = true;
      if (code === 'KeyC' || code === 'KeyE' || code === 'KeyL') this.throughQueued = true;
      if (code === 'KeyZ') { this.shotCharging = true; this.shotCharge = 0.28; }
    }
    this.keys.add(code);
  }

  _handleKeyUp(e) {
    this.keys.delete(e.code);
    if (e.code === 'KeyZ' && this.shotCharging) {
      this.shotReleasePower = Math.max(0.32, Math.min(1, this.shotCharge));
      this.shotCharging = false;
      this.shotCharge = 0;
    }
  }

  _clearAll() {
    this.keys.clear();
    this.resetActionQueues();
  }

  update(dt) {
    if (this.shotCharging) this.shotCharge = Math.min(1, this.shotCharge + dt * 1.65);
  }

  getMoveVector() {
    let x = (this.keys.has('ArrowRight') || this.keys.has('KeyD') ? 1 : 0) - (this.keys.has('ArrowLeft') || this.keys.has('KeyA') ? 1 : 0);
    let y = (this.keys.has('ArrowDown') || this.keys.has('KeyS') ? 1 : 0) - (this.keys.has('ArrowUp') || this.keys.has('KeyW') ? 1 : 0);
    const len = Math.hypot(x, y);
    return len > 0 ? { x: x / len, y: y / len } : { x: 0, y: 0 };
  }

  isSprinting() { return this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'); }

  consumePass() {
    if (!this.passQueued) return false;
    this.passQueued = false;
    return true;
  }

  consumeThroughBall() {
    if (!this.throughQueued) return false;
    this.throughQueued = false;
    return true;
  }

  consumeShotRelease() {
    if (this.shotReleasePower === null) return null;
    const p = this.shotReleasePower;
    this.shotReleasePower = null;
    return p;
  }

  resetActionQueues() {
    this.passQueued = false;
    this.throughQueued = false;
    this.shotCharging = false;
    this.shotCharge = 0;
    this.shotReleasePower = null;
  }
}
