// マウス・タッチ入力：左ボタン = ブラシ、右ドラッグ = 回転、中ドラッグ = 移動、ホイール = ズーム
// タッチ：1 本指 = ブラシ（または回転）、2 本指 = ピンチズーム・移動・回転。UI パネル上の操作はキャンバスに届かない。
import type { CameraController } from '../rendering/CameraController';
import type { TouchMode } from '../app/Settings';

export interface PointerTarget {
  /** キャンバス内の CSS 座標 */
  brushStart(x: number, y: number): void;
  brushMove(x: number, y: number): void;
  brushEnd(): void;
  hover(x: number, y: number | null): void;
}

interface TouchPoint {
  x: number;
  y: number;
}

export class InputController {
  private readonly el: HTMLElement;
  private readonly camera: CameraController;
  private readonly brush: PointerTarget;
  private mode: 'none' | 'brush' | 'rotate' | 'pan' = 'none';
  private last = { x: 0, y: 0 };
  private touches = new Map<number, TouchPoint>();
  private pinch: { dist: number; angle: number; cx: number; cy: number } | null = null;
  touchMode: TouchMode = 'brush';
  private readonly listeners: [string, EventListenerOrEventListenerObject, AddEventListenerOptions?][] = [];

  constructor(el: HTMLElement, camera: CameraController, brush: PointerTarget) {
    this.el = el;
    this.camera = camera;
    this.brush = brush;
    this.on('pointerdown', (e) => this.onDown(e as PointerEvent));
    this.on('pointermove', (e) => this.onMove(e as PointerEvent));
    this.on('pointerup', (e) => this.onUp(e as PointerEvent));
    this.on('pointercancel', (e) => this.onUp(e as PointerEvent));
    this.on('pointerleave', () => this.brush.hover(0, null));
    this.on('wheel', (e) => this.onWheel(e as WheelEvent), { passive: false });
    this.on('contextmenu', (e) => e.preventDefault());
  }

  private on(type: string, fn: EventListener, opts?: AddEventListenerOptions): void {
    this.el.addEventListener(type, fn, opts);
    this.listeners.push([type, fn, opts]);
  }

  private local(e: PointerEvent | WheelEvent): { x: number; y: number } {
    const r = this.el.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  private onDown(e: PointerEvent): void {
    this.el.setPointerCapture(e.pointerId);
    const p = this.local(e);
    if (e.pointerType === 'touch') {
      this.touches.set(e.pointerId, p);
      if (this.touches.size === 1) {
        this.mode = this.touchMode === 'brush' ? 'brush' : 'rotate';
        if (this.mode === 'brush') this.brush.brushStart(p.x, p.y);
      } else if (this.touches.size === 2) {
        // 2 本目の指：ブラシを止めてピンチ操作へ
        if (this.mode === 'brush') this.brush.brushEnd();
        this.mode = 'none';
        this.pinch = this.pinchState();
      }
      this.last = p;
      e.preventDefault();
      return;
    }
    if (e.button === 0) {
      this.mode = 'brush';
      this.brush.brushStart(p.x, p.y);
    } else if (e.button === 2) {
      this.mode = 'rotate';
    } else if (e.button === 1) {
      this.mode = 'pan';
      e.preventDefault();
    }
    this.last = p;
  }

  private pinchState(): { dist: number; angle: number; cx: number; cy: number } {
    const [a, b] = [...this.touches.values()];
    return {
      dist: Math.hypot(b.x - a.x, b.y - a.y),
      angle: Math.atan2(b.y - a.y, b.x - a.x),
      cx: (a.x + b.x) / 2,
      cy: (a.y + b.y) / 2,
    };
  }

  private onMove(e: PointerEvent): void {
    const p = this.local(e);
    if (e.pointerType === 'touch') {
      if (!this.touches.has(e.pointerId)) return;
      this.touches.set(e.pointerId, p);
      if (this.touches.size === 2 && this.pinch) {
        const s = this.pinchState();
        if (s.dist > 0 && this.pinch.dist > 0) this.camera.zoom(this.pinch.dist / s.dist);
        this.camera.pan(s.cx - this.pinch.cx, s.cy - this.pinch.cy, this.el.clientHeight);
        this.camera.rotate((s.angle - this.pinch.angle) * -160, 0);
        this.pinch = s;
      } else if (this.mode === 'brush') {
        this.brush.brushMove(p.x, p.y);
      } else if (this.mode === 'rotate') {
        this.camera.rotate(p.x - this.last.x, p.y - this.last.y);
      }
      this.last = p;
      e.preventDefault();
      return;
    }
    this.brush.hover(p.x, p.y);
    if (this.mode === 'brush') this.brush.brushMove(p.x, p.y);
    else if (this.mode === 'rotate') this.camera.rotate(p.x - this.last.x, p.y - this.last.y);
    else if (this.mode === 'pan') this.camera.pan(p.x - this.last.x, p.y - this.last.y, this.el.clientHeight);
    this.last = p;
  }

  private onUp(e: PointerEvent): void {
    if (this.el.hasPointerCapture(e.pointerId)) this.el.releasePointerCapture(e.pointerId);
    if (e.pointerType === 'touch') {
      this.touches.delete(e.pointerId);
      if (this.touches.size < 2) this.pinch = null;
      if (this.touches.size === 0) {
        if (this.mode === 'brush') this.brush.brushEnd();
        this.mode = 'none';
        this.brush.hover(0, null);
      }
      return;
    }
    if (this.mode === 'brush') this.brush.brushEnd();
    this.mode = 'none';
  }

  private onWheel(e: WheelEvent): void {
    e.preventDefault();
    this.camera.zoom(Math.exp(e.deltaY * 0.0012));
  }

  dispose(): void {
    for (const [type, fn, opts] of this.listeners) this.el.removeEventListener(type, fn, opts);
    this.listeners.length = 0;
  }
}
