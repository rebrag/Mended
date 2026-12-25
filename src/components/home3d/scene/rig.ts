import { type Mesh, type PerspectiveCamera, Raycaster, Vector2, Vector3 } from "three";
import { ROOM, SPOTS } from "./courtyard";
import type { StationId } from "./types";

type Pose = { eye: Vector3; yaw: number; pitch: number };

type Station = {
  eye: [number, number, number];
  target: [number, number, number];
  /** How far the head may turn either way from straight ahead, in radians. */
  turn: number;
  up: number;
  down: number;
};

/** How much of the photo wall to take in when standing at it. */
const GALLERY_WIDTH = 1.92;

function wrap(angle: number): number {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

function ease(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export type RigEvents = {
  onStation(station: StationId): void;
  onPhoto(photoId: string): void;
  onOpen(station: StationId): void;
  onLook(): void;
};

/**
 * Holds the camera. You stand in one spot and drag to look around; tapping something walks you
 * over to it, and tapping empty space walks you back.
 */
export class Rig {
  station: StationId = "overview";
  private stations: Record<StationId, Station>;
  private from: Pose;
  private to: Pose;
  private progress = 1;
  private duration = 1;
  private look = { yaw: 0, pitch: 0 };
  private drift = { yaw: 0, pitch: 0 };
  private pointer: {
    id: number;
    x: number;
    y: number;
    startX: number;
    startY: number;
    at: number;
    moved: boolean;
  } | null = null;
  private raycaster = new Raycaster();
  private ndc = new Vector2();
  private cleanup: (() => void)[] = [];
  private eye = new Vector3();

  constructor(
    private camera: PerspectiveCamera,
    private dom: HTMLElement,
    private hits: Mesh[],
    private events: RigEvents,
    private opts: { reduced: boolean; treeTop: number; wake(): void },
  ) {
    const [px, py, pz] = SPOTS.plinth;
    const [tx, , tz] = SPOTS.tree;
    const [sx, sy, sz] = SPOTS.shelf;
    const [gx, gy, gz] = SPOTS.gallery;
    const treeMid = opts.treeTop * 0.55;
    this.stations = {
      overview: { eye: [0.25, 1.55, 3.3], target: [0.25, 1.36, ROOM.back], turn: 1.08, up: 0.66, down: 0.42 },
      vessel: { eye: [px, py + 0.52, pz + 1.62], target: [px, py + 0.3, pz], turn: 0.7, up: 0.4, down: 0.4 },
      tree: {
        eye: [tx - 0.95, 1.2, tz + 1.5 + opts.treeTop * 0.35],
        target: [tx, treeMid, tz],
        turn: 0.55,
        up: 0.45,
        down: 0.4,
      },
      shelf: { eye: [sx - 0.3, sy - 0.32, sz + 1.95], target: [sx, sy + 0.12, sz], turn: 0.5, up: 0.4, down: 0.45 },
      photos: { eye: [gx + 2.72, 1.62, gz], target: [gx, gy + 0.08, gz], turn: 0.55, up: 0.4, down: 0.5 },
    };
    this.to = this.pose("overview");
    // Arrive looking a little to one side, then settle on the courtyard.
    this.from = {
      eye: this.to.eye.clone().add(new Vector3(-0.35, 0.06, 0.1)),
      yaw: this.to.yaw + 0.34,
      pitch: this.to.pitch + 0.1,
    };
    if (opts.reduced) this.progress = 1;
    else {
      this.progress = 0;
      this.duration = 2.4;
    }
    this.listen();
    this.apply(0);
  }

  private pose(id: StationId): Pose {
    const station = this.stations[id];
    const eye = new Vector3(...station.eye);
    if (id === "overview") {
      // Stand with your back almost to the front wall: the whole courtyard, whatever shape the screen is.
      eye.z = ROOM.front - 0.28;
    } else if (id === "photos") {
      // Far enough from the wall that every frame fits across a narrow screen.
      const half = Math.tan((this.camera.fov * Math.PI) / 360) * this.camera.aspect;
      eye.x = SPOTS.gallery[0] + Math.max(2.3, Math.min(3.7, GALLERY_WIDTH / (2 * half)));
    }
    const dx = station.target[0] - eye.x;
    const dy = station.target[1] - eye.y;
    const dz = station.target[2] - eye.z;
    return { eye, yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(dy, Math.hypot(dx, dz)) };
  }

  /** True while the camera is travelling, coasting or being dragged. */
  get moving(): boolean {
    return (
      this.progress < 1 ||
      this.pointer !== null ||
      Math.abs(this.drift.yaw) + Math.abs(this.drift.pitch) > 0.002 ||
      this.overshoot() > 0.0005
    );
  }

  private overshoot(): number {
    const s = this.stations[this.station];
    return (
      Math.max(0, Math.abs(this.look.yaw) - s.turn) +
      Math.max(0, this.look.pitch - s.up) +
      Math.max(0, -this.look.pitch - s.down)
    );
  }

  /** The screen changed shape: stand where the overview fits again. */
  reframe() {
    const pose = this.pose(this.station);
    if (this.progress >= 1) this.from = pose;
    this.to = pose;
  }

  goTo(id: StationId, announce = true) {
    if (id === this.station) return;
    const now = this.current();
    this.from = { eye: now.eye.clone(), yaw: now.yaw, pitch: now.pitch };
    this.to = this.pose(id);
    this.station = id;
    this.look.yaw = this.look.pitch = 0;
    this.drift.yaw = this.drift.pitch = 0;
    const distance = this.from.eye.distanceTo(this.to.eye);
    this.duration = Math.max(0.75, Math.min(1.5, 0.7 + distance * 0.2));
    this.progress = this.opts.reduced ? 1 : 0;
    this.opts.wake();
    if (announce) this.events.onStation(id);
  }

  private current(): Pose {
    const e = ease(Math.min(1, this.progress));
    return {
      eye: this.eye.lerpVectors(this.from.eye, this.to.eye, e),
      yaw: this.from.yaw + wrap(this.to.yaw - this.from.yaw) * e + this.look.yaw,
      pitch: this.from.pitch + (this.to.pitch - this.from.pitch) * e + this.look.pitch,
    };
  }

  update(dt: number, now: number) {
    if (this.progress < 1) this.progress = Math.min(1, this.progress + dt / this.duration);
    if (!this.pointer) {
      // Coast to a stop after a flick, and ease back inside the limits.
      this.look.yaw += this.drift.yaw * dt;
      this.look.pitch += this.drift.pitch * dt;
      const slow = Math.exp(-dt * 5.5);
      this.drift.yaw *= slow;
      this.drift.pitch *= slow;
      const s = this.stations[this.station];
      const pull = 1 - Math.exp(-dt * 11);
      const yaw = Math.max(-s.turn, Math.min(s.turn, this.look.yaw));
      const pitch = Math.max(-s.down, Math.min(s.up, this.look.pitch));
      this.look.yaw += (yaw - this.look.yaw) * pull;
      this.look.pitch += (pitch - this.look.pitch) * pull;
    }
    this.apply(now);
  }

  private apply(now: number) {
    const pose = this.current();
    // The faintest sway, as if you were standing there breathing.
    const sway = this.opts.reduced ? 0 : 1;
    this.camera.position.set(
      pose.eye.x + Math.sin(now * 0.31) * 0.012 * sway,
      pose.eye.y + Math.sin(now * 0.47 + 1) * 0.008 * sway,
      pose.eye.z,
    );
    this.camera.rotation.set(
      pose.pitch + Math.sin(now * 0.39 + 2) * 0.003 * sway,
      pose.yaw + Math.sin(now * 0.27) * 0.004 * sway,
      0,
      "YXZ",
    );
  }

  private pick(clientX: number, clientY: number) {
    const rect = this.dom.getBoundingClientRect();
    this.ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.camera.updateMatrixWorld();
    this.raycaster.setFromCamera(this.ndc, this.camera);
    const found = this.raycaster.intersectObjects(this.hits, false);
    if (found.length === 0) return null;
    const first = found[0].object.userData as { station: StationId; photoId?: string };
    if (first.station !== "photos") return first;
    // A frame sits inside the tap area for the whole wall; prefer the frame.
    const frame = found.find((f) => f.object.userData.photoId);
    return (frame?.object.userData as { station: StationId; photoId?: string } | undefined) ?? first;
  }

  private tap(clientX: number, clientY: number) {
    const hit = this.pick(clientX, clientY);
    if (!hit) {
      if (this.station !== "overview") this.goTo("overview");
      return;
    }
    if (hit.station !== this.station) this.goTo(hit.station);
    else if (hit.photoId) this.events.onPhoto(hit.photoId);
    else this.events.onOpen(hit.station);
  }

  private listen() {
    const dom = this.dom;
    const on = <K extends keyof HTMLElementEventMap>(type: K, handler: (e: HTMLElementEventMap[K]) => void) => {
      dom.addEventListener(type, handler);
      this.cleanup.push(() => dom.removeEventListener(type, handler));
    };

    on("pointerdown", (e) => {
      if (this.pointer || (e.pointerType === "mouse" && e.button !== 0)) return;
      dom.setPointerCapture(e.pointerId);
      this.pointer = {
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        startX: e.clientX,
        startY: e.clientY,
        at: e.timeStamp,
        moved: false,
      };
      this.drift.yaw = this.drift.pitch = 0;
      this.opts.wake();
    });

    on("pointermove", (e) => {
      const p = this.pointer;
      if (!p) {
        if (e.pointerType === "mouse") dom.style.cursor = this.pick(e.clientX, e.clientY) ? "pointer" : "grab";
        return;
      }
      if (p.id !== e.pointerId) return;
      const dx = e.clientX - p.x;
      const dy = e.clientY - p.y;
      p.x = e.clientX;
      p.y = e.clientY;
      if (!p.moved && Math.hypot(e.clientX - p.startX, e.clientY - p.startY) > 8) {
        p.moved = true;
        this.events.onLook();
      }
      if (!p.moved) return;
      // The world follows the finger: one screen-height of drag turns the head by one field of view.
      const perPixel = (this.camera.fov * Math.PI) / 180 / dom.clientHeight;
      const s = this.stations[this.station];
      // Past the limits the view resists, like a neck at the end of its turn.
      const stiff = (value: number, low: number, high: number) => (value < low || value > high ? 0.3 : 1);
      const yaw = dx * perPixel * stiff(this.look.yaw, -s.turn, s.turn);
      const pitch = dy * perPixel * stiff(this.look.pitch, -s.down, s.up);
      this.look.yaw += yaw;
      this.look.pitch += pitch;
      const frame = 1 / 60;
      this.drift.yaw = this.drift.yaw * 0.6 + (yaw / frame) * 0.4;
      this.drift.pitch = this.drift.pitch * 0.6 + (pitch / frame) * 0.4;
      this.opts.wake();
    });

    const release = (e: PointerEvent) => {
      const p = this.pointer;
      if (!p || p.id !== e.pointerId) return;
      this.pointer = null;
      if (dom.hasPointerCapture(e.pointerId)) dom.releasePointerCapture(e.pointerId);
      if (e.type === "pointerup" && !p.moved && e.timeStamp - p.at < 500) {
        this.drift.yaw = this.drift.pitch = 0;
        this.tap(e.clientX, e.clientY);
      } else if (e.timeStamp - p.at > 60 && Math.hypot(this.drift.yaw, this.drift.pitch) < 0.25) {
        // A slow, deliberate drag should stop where it is left.
        this.drift.yaw = this.drift.pitch = 0;
      }
      this.opts.wake();
    };
    on("pointerup", release);
    on("pointercancel", release);
  }

  dispose() {
    for (const off of this.cleanup) off();
    this.cleanup = [];
  }
}
