// input.js — keyboard and mouse, unified into one frame of intent.
// Arrow keys / WASD drive; Space is the handbrake; R respawns the car;
// Enter confirms on menus. The mouse drives too: hold the left button to
// accelerate and steer toward the pointer, and click menu buttons.

export class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.mouse = { x: 0, y: 0, down: false, clicked: false, clickX: 0, clickY: 0 };
    this.canvas = canvas;
    this.onKey = null; // (code) => void, for menu shortcuts
    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
      if (!e.repeat) {
        this.keys.add(e.code);
        if (this.onKey) this.onKey(e.code);
      }
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
    canvas.addEventListener('mousemove', (e) => {
      const r = canvas.getBoundingClientRect();
      this.mouse.x = (e.clientX - r.left) * (canvas.width / r.width);
      this.mouse.y = (e.clientY - r.top) * (canvas.height / r.height);
    });
    canvas.addEventListener('mousedown', (e) => {
      this.mouse.down = true;
      this.mouse.clicked = true;
      const r = canvas.getBoundingClientRect();
      this.mouse.clickX = (e.clientX - r.left) * (canvas.width / r.width);
      this.mouse.clickY = (e.clientY - r.top) * (canvas.height / r.height);
    });
    window.addEventListener('mouseup', () => { this.mouse.down = false; });
  }

  get up() { return this.keys.has('ArrowUp') || this.keys.has('KeyW'); }
  get down() { return this.keys.has('ArrowDown') || this.keys.has('KeyS'); }
  get left() { return this.keys.has('ArrowLeft') || this.keys.has('KeyA'); }
  get right() { return this.keys.has('ArrowRight') || this.keys.has('KeyD'); }
  get handbrake() { return this.keys.has('Space'); }
  get respawn() { return this.keys.has('KeyR'); }
  get confirm() { return this.keys.has('Enter'); }

  // Driving intent for one tick. `mouseSteer` lets the pointer steer when
  // the mouse is held down; the keyboard always wins when it is used.
  driveIntent(playerCar, canvas) {
    let steer = 0;
    let throttle = 0;
    let brake = 0;
    if (this.up) throttle = 1;
    if (this.down) brake = 1;
    if (this.left) steer -= 1;
    if (this.right) steer += 1;
    if (steer === 0 && this.mouse.down && playerCar) {
      throttle = 1;
      const dx = this.mouse.x - canvas.width / 2;
      steer = Math.max(-1, Math.min(1, dx / 160));
    }
    return { throttle, brake, steer, handbrake: this.handbrake };
  }

  // Consume one click (true once per press) and report canvas coords.
  takeClick() {
    if (!this.mouse.clicked) return null;
    this.mouse.clicked = false;
    return { x: this.mouse.clickX, y: this.mouse.clickY };
  }
}
