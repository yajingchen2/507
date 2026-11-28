import * as THREE from 'three';
import type { RoleConfig } from './roles';

export interface ControlCallbacks {
  onPause: () => void;
  onResume: () => void;
  onLockError: () => void;
  onInteract: () => void;
  onEscape: () => void;
  onPrimaryAction: (pressed: boolean) => void;
}

export interface CameraPose {
  position: THREE.Vector3Tuple;
  yaw: number;
  pitch: number;
  fov: number;
}

type MouseMode = 'pointer-lock' | 'free';

export class FirstPersonControls {
  readonly camera: THREE.PerspectiveCamera;
  private readonly element: HTMLElement;
  private readonly colliders: THREE.Box3[];
  private readonly callbacks: ControlCallbacks;
  private readonly keys = new Set<string>();
  private readonly playerRadius = 0.34;
  private yaw = 0;
  private pitch = 0;
  private active = false;
  private enabled = false;
  private paused = true;
  private sitting = false;
  private interactionLocked = false;
  private rightMouseHeld = false;
  private ignorePointerLockExit = false;
  private mouseMode: MouseMode = 'pointer-lock';
  private lastFrame = 0;
  private cameraMotion?: {
    from: CameraPose;
    to: CameraPose;
    start: number;
    duration: number;
    onComplete?: () => void;
  };

  constructor(
    camera: THREE.PerspectiveCamera,
    element: HTMLElement,
    colliders: THREE.Box3[],
    callbacks: ControlCallbacks,
  ) {
    this.camera = camera;
    this.element = element;
    this.colliders = colliders;
    this.callbacks = callbacks;
    this.camera.rotation.order = 'YXZ';
    this.element.addEventListener('click', this.onClick);
    document.addEventListener('mousedown', this.onMouseDown);
    document.addEventListener('mouseup', this.onMouseUp);
    document.addEventListener('contextmenu', this.onContextMenu);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
    document.addEventListener('mousemove', this.onMouseMove);
    document.addEventListener('keydown', this.onKeyDown);
    document.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
  }

  reset(role: RoleConfig): void {
    this.enabled = true;
    this.keys.clear();
    this.sitting = false;
    this.interactionLocked = false;
    this.cameraMotion = undefined;
    this.rightMouseHeld = false;
    this.callbacks.onPrimaryAction(false);
    this.yaw = role.yaw;
    this.pitch = 0;
    this.camera.position.set(...role.position);
    this.updateCameraRotation();
    this.paused = true;
    this.lastFrame = 0;
  }

  setMouseMode(mode: MouseMode): void {
    if (this.mouseMode === mode) return;
    this.mouseMode = mode;
    this.element.style.cursor = mode === 'free' ? 'none' : '';
    if (mode === 'free' && document.pointerLockElement === this.element) {
      this.ignorePointerLockExit = true;
      document.exitPointerLock();
    }
  }

  setInteractionLocked(locked: boolean): void {
    this.interactionLocked = locked;
    if (locked) {
      this.keys.clear();
      this.rightMouseHeld = false;
      this.callbacks.onPrimaryAction(false);
    }
  }

  getPose(): CameraPose {
    return {
      position: [this.camera.position.x, this.camera.position.y, this.camera.position.z],
      yaw: this.yaw,
      pitch: this.pitch,
      fov: this.camera.fov,
    };
  }

  moveCameraTo(pose: CameraPose, duration: number, onComplete?: () => void): void {
    this.setInteractionLocked(true);
    this.cameraMotion = {
      from: this.getPose(),
      to: pose,
      start: performance.now(),
      duration,
      onComplete,
    };
  }

  disable(): void {
    this.enabled = false;
    this.paused = true;
    this.keys.clear();
    this.cameraMotion = undefined;
    this.interactionLocked = false;
    this.rightMouseHeld = false;
    this.element.style.cursor = '';
    this.callbacks.onPrimaryAction(false);
    if (document.pointerLockElement === this.element) document.exitPointerLock();
  }

  resume(): void {
    if (!this.enabled) return;
    this.paused = false;
    this.lastFrame = performance.now();
    this.callbacks.onResume();
  }

  requestPointerLock(): void {
    if (!this.enabled) return;
    try {
      void this.element.requestPointerLock().catch(() => this.callbacks.onLockError());
    } catch {
      this.callbacks.onLockError();
    }
  }

  sit(position: THREE.Vector3Tuple, yaw: number): void {
    this.sitting = true;
    this.keys.clear();
    this.callbacks.onPrimaryAction(false);
    this.camera.position.set(...position);
    this.yaw = yaw;
    this.pitch = 0;
    this.updateCameraRotation();
  }

  stand(position: THREE.Vector3Tuple): void {
    this.sitting = false;
    this.keys.clear();
    this.callbacks.onPrimaryAction(false);
    this.camera.position.set(...position);
  }

  pause(): void {
    if (!this.enabled) return;
    this.paused = true;
    this.keys.clear();
    this.callbacks.onPrimaryAction(false);
    if (document.pointerLockElement === this.element) document.exitPointerLock();
    this.callbacks.onPause();
  }

  dispose(): void {
    this.element.removeEventListener('click', this.onClick);
    document.removeEventListener('mousedown', this.onMouseDown);
    document.removeEventListener('mouseup', this.onMouseUp);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    document.removeEventListener('mousemove', this.onMouseMove);
    document.removeEventListener('keydown', this.onKeyDown);
    document.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
  }

  update(now: number): void {
    if (this.cameraMotion) {
      this.updateCameraMotion(now);
      return;
    }
    if (!this.canControl() || this.sitting) return;
    const delta = Math.min((now - (this.lastFrame || now)) / 1000, 0.05);
    this.lastFrame = now;
    const forward = Number(this.keys.has('KeyW')) - Number(this.keys.has('KeyS'));
    const strafe = Number(this.keys.has('KeyD')) - Number(this.keys.has('KeyA'));
    if (!forward && !strafe) return;
    const speed = 5.2 * delta / Math.hypot(forward, strafe);
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    const dx = (strafe * cos - forward * sin) * speed;
    const dz = (-strafe * sin - forward * cos) * speed;
    this.moveWithCollision(dx, dz);
  }

  private moveWithCollision(dx: number, dz: number): void {
    const nextX = this.camera.position.x + dx;
    if (!this.collides(nextX, this.camera.position.z)) this.camera.position.x = nextX;
    const nextZ = this.camera.position.z + dz;
    if (!this.collides(this.camera.position.x, nextZ)) this.camera.position.z = nextZ;
  }

  private collides(x: number, z: number): boolean {
    const point = new THREE.Vector3(x, this.camera.position.y, z);
    return this.colliders.some((collider) => {
      const closest = collider.clampPoint(point, new THREE.Vector3());
      const dx = point.x - closest.x;
      const dz = point.z - closest.z;
      return dx * dx + dz * dz < this.playerRadius * this.playerRadius;
    });
  }

  private updateCameraRotation(): void {
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
  }

  private canControl(): boolean {
    return this.enabled && !this.paused && !this.interactionLocked
      && (this.mouseMode === 'free' || this.active);
  }

  private updateCameraMotion(now: number): void {
    const motion = this.cameraMotion!;
    const progress = THREE.MathUtils.clamp((now - motion.start) / motion.duration, 0, 1);
    const eased = progress * progress * (3 - 2 * progress);
    this.camera.position.set(
      THREE.MathUtils.lerp(motion.from.position[0], motion.to.position[0], eased),
      THREE.MathUtils.lerp(motion.from.position[1], motion.to.position[1], eased),
      THREE.MathUtils.lerp(motion.from.position[2], motion.to.position[2], eased),
    );
    const yawDelta = Math.atan2(
      Math.sin(motion.to.yaw - motion.from.yaw),
      Math.cos(motion.to.yaw - motion.from.yaw),
    );
    this.yaw = motion.from.yaw + yawDelta * eased;
    this.pitch = THREE.MathUtils.lerp(motion.from.pitch, motion.to.pitch, eased);
    this.camera.fov = THREE.MathUtils.lerp(motion.from.fov, motion.to.fov, eased);
    this.camera.updateProjectionMatrix();
    this.updateCameraRotation();

    if (progress === 1) {
      this.cameraMotion = undefined;
      motion.onComplete?.();
    }
  }

  private onClick = (): void => {
    if (!this.enabled || this.interactionLocked) return;
    if (this.mouseMode === 'free') {
      if (this.paused) this.resume();
      return;
    }
    if (document.pointerLockElement !== this.element) this.requestPointerLock();
  };

  private onPointerLockChange = (): void => {
    this.active = document.pointerLockElement === this.element;
    if (this.active) {
      this.paused = false;
      this.lastFrame = performance.now();
      this.callbacks.onResume();
    } else if (!this.paused && !this.ignorePointerLockExit) {
      this.pause();
    }
    this.ignorePointerLockExit = false;
  };

  private onMouseMove = (event: MouseEvent): void => {
    if (this.interactionLocked || this.paused) return;
    if (this.mouseMode === 'pointer-lock' ? !this.active : !this.rightMouseHeld) return;
    this.yaw -= event.movementX * 0.0022;
    this.pitch = THREE.MathUtils.clamp(this.pitch - event.movementY * 0.0022, -1.42, 1.42);
    this.updateCameraRotation();
  };

  private onKeyDown = (event: KeyboardEvent): void => {
    if (event.code === 'Escape' && this.enabled) {
      event.preventDefault();
      this.callbacks.onEscape();
      return;
    }
    if (event.code === 'KeyE' && this.canControl() && !event.repeat) {
      event.preventDefault();
      this.callbacks.onInteract();
      return;
    }
    if (['KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(event.code) && this.canControl()) {
      event.preventDefault();
      this.keys.add(event.code);
    }
  };

  private onKeyUp = (event: KeyboardEvent): void => {
    this.keys.delete(event.code);
  };

  private onMouseDown = (event: MouseEvent): void => {
    if (!this.canControl()) return;
    if (event.button === 2 && this.mouseMode === 'free') {
      this.rightMouseHeld = true;
      event.preventDefault();
    }
    if (event.button === 0) this.callbacks.onPrimaryAction(true);
  };

  private onMouseUp = (event: MouseEvent): void => {
    if (event.button === 0) this.callbacks.onPrimaryAction(false);
    if (event.button === 2) this.rightMouseHeld = false;
  };

  private onContextMenu = (event: MouseEvent): void => {
    if (this.mouseMode === 'free') event.preventDefault();
  };

  private onBlur = (): void => {
    this.keys.clear();
    this.rightMouseHeld = false;
    this.callbacks.onPrimaryAction(false);
  };
}
