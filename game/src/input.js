// Keyboard input manager: movement, sprint, pass/tackle, through-ball, charged shoot, pause, and mute.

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
    if (
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'Space'
    ) {
      e.preventDefault();
    }

    if (this.callbacks.onAnyGesture) {
      this.callbacks.onAnyGesture();
    }

    if (!e.repeat) {
      if (code === 'KeyP' && this.callbacks.onTogglePause) {
        this.callbacks.onTogglePause();
        return;
      }
      if (code === 'KeyM' && this.callbacks.onToggleMute) {
        this.callbacks.onToggleMute();
        return;
      }
      if (code === 'Space' || code === 'KeyX') {
        this.passQueued = true;
      }
      if (code === 'KeyC' || code === 'KeyE') {
        this.throughQueued = true;
      }
      if (code === 'KeyZ') {
        this.shotCharging = true;
        this.shotCharge = 0.28;
      }
    }

    this.keys.add(code);
  }

  _handleKeyUp(e) {
    const code = e.code;
    this.keys.delete(code);

    if (code === 'KeyZ' && this.shotCharging) {
      this.shotReleasePower = Math.max(0.32, Math.min(1, this.shotCharge));
      this.shotCharging = false;
      this.shotCharge = 0;
    }
  }

  _clearAll() {
    this.keys.clear();
    this.passQueued = false;
    this.throughQueued = false;
    this.shotCharging = false;
    this.shotCharge = 0;
    this.shotReleasePower = null;
  }

  update(dt) {
    if (this.shotCharging) {
      this.shotCharge = Math.min(1, this.shotCharge + dt * 1.65);
    }
  }

  getMoveVector() {
    let x = 0;
    let y = 0;
    if (this.keys.has('ArrowLeft') || this.keys.has('KeyA')) x -= 1;
    if (this.keys.has('ArrowRight') || this.keys.has('KeyD')) x += 1;
    if (this.keys.has('ArrowUp') || this.keys.has('KeyW')) y -= 1;
    if (this.keys.has('ArrowDown') || this.keys.has('KeyS')) y += 1;
    const len = Math.hypot(x, y);
    if (len > 0) {
      x /= len;
      y /= len;
    }
    return { x, y };
  }

  isSprinting() {
    return this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
  }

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
    const power = this.shotReleasePower;
    this.shotReleasePower = null;
    return power;
  }

  resetActionQueues() {
    this.passQueued = false;
    this.throughQueued = false;
    this.shotCharging = false;
    this.shotCharge = 0;
    this.shotReleasePower = null;
  }
}
