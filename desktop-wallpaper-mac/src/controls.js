/**
 * Luna Display Controls
 * Note: Touch screen interface has been removed in favor of a physical single-click button.
 * Optional desktop mouse drag is retained for development inspection.
 */

export class LunarControls {
  constructor(renderer, domElement) {
    this.lunarRenderer = renderer;
    this.domElement = domElement;

    this.isDragging = false;
    this.pointerStartPos = { x: 0, y: 0 };
    this.previousPointerPos = { x: 0, y: 0 };
    this.pointerStartTime = 0;

    this.velocity = 0;
    this.damping = 0.94; // smooth spin decay

    // 10-Second Idle Return to Realtime State
    this.userHasRotated = false;
    this.idleReturnTimer = 0;
    this.idleReturnDuration = 10.0; // exactly 10 seconds
    this.isReturning = false;

    this.setupEvents();
  }

  setupEvents() {
    const el = this.domElement;

    // Listen only to desktop mouse pointers (ignore touch devices completely)
    el.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') return;
      this.onPointerDown(e);
    }, { passive: false });

    window.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') return;
      this.onPointerMove(e);
    }, { passive: false });

    window.addEventListener('pointerup', (e) => {
      if (e.pointerType === 'touch') return;
      this.onPointerUp(e);
    }, { passive: false });

    window.addEventListener('pointercancel', (e) => {
      if (e.pointerType === 'touch') return;
      this.onPointerUp(e);
    }, { passive: false });
  }

  onPointerDown(e) {
    this.isDragging = true;
    this.isReturning = false;
    this.idleReturnTimer = 0;
    this.pointerStartTime = Date.now();
    this.pointerStartPos = { x: e.clientX, y: e.clientY };
    this.previousPointerPos = { x: e.clientX, y: e.clientY };
    this.velocity = 0;
  }

  onPointerMove(e) {
    if (!this.isDragging) return;

    // Strictly track horizontal deltaX (ignore vertical deltaY completely)
    const deltaX = e.clientX - this.previousPointerPos.x;
    this.previousPointerPos = { x: e.clientX, y: e.clientY };

    if (Math.abs(deltaX) > 0.1) {
      this.userHasRotated = true;
      this.isReturning = false;
      this.idleReturnTimer = 0;
    }

    // Spin moon strictly left / right
    const spinFactor = 0.0055;
    this.velocity = deltaX * spinFactor;
    this.lunarRenderer.spinMoonHorizontal(this.velocity);
  }

  onPointerUp(e) {
    if (!this.isDragging) return;
    this.isDragging = false;

    const dx = e.clientX - this.pointerStartPos.x;
    const dy = e.clientY - this.pointerStartPos.y;
    const dist = Math.hypot(dx, dy);
    const duration = Date.now() - this.pointerStartTime;

    if (dist < 6 && duration < 350) {
      if (window.lunaUI) {
        window.lunaUI.toggleInfo();
      }
    }

    if (this.userHasRotated) {
      this.idleReturnTimer = 0;
    }
  }

  update(deltaTime = 0.016) {
    // 1. Apply inertia damping on horizontal spin
    if (!this.isDragging && Math.abs(this.velocity) > 0.00004) {
      this.lunarRenderer.spinMoonHorizontal(this.velocity);
      this.velocity *= this.damping;
      this.idleReturnTimer = 0; // reset 10s counter while coasting
    }
    // 2. Sit as is for 10 seconds before returning to realtime state
    else if (!this.isDragging && this.userHasRotated) {
      this.idleReturnTimer += deltaTime;

      if (this.idleReturnTimer >= this.idleReturnDuration) {
        this.isReturning = true;
        // Smoothly slerp back to realtime astronomical orientation over ~1.8 seconds
        const arrived = this.lunarRenderer.returnToRealtime(deltaTime * 2.2);
        if (arrived) {
          this.userHasRotated = false;
          this.isReturning = false;
          this.idleReturnTimer = 0;
        }
      }
    }
  }
}
