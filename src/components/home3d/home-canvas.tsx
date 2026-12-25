"use client";

import { useEffect, useRef } from "react";
import { markSeen, readSeen } from "@/lib/seen";
import { createHomeScene } from "./scene/engine";
import type { SceneEvents, SceneHandle, SceneInput, StationId } from "./scene/types";

export type HomeCanvasProps = {
  scene: Omit<SceneInput, "landing">;
  /** A round completed today; its piece lands on the vessel the first time this device sees it. */
  mendedRoundId: string | null;
  /** Where the person is standing, so a scene that is picked up again stands there too. */
  station: StationId;
  events: SceneEvents;
  /** Hands over the running scene, or null while there is none. */
  onHandle(handle: SceneHandle | null): void;
  /** This device cannot draw the scene at all. */
  onFail(): void;
};

/**
 * The scene outlives the screen that shows it. Moving to another tab only hides this screen, and
 * coming back should not mean building the whole courtyard again, so it is kept for a little while.
 */
type Kept = {
  key: string;
  canvas: HTMLCanvasElement;
  handle: SceneHandle;
  /** Whoever is showing the scene right now. */
  listener: { current: SceneEvents | null };
  ready: boolean;
  timer: ReturnType<typeof setTimeout> | null;
};

const KEEP_MS = 45_000;
let kept: Kept | null = null;

function release() {
  if (!kept) return;
  if (kept.timer) clearTimeout(kept.timer);
  kept.handle.dispose();
  kept.canvas.remove();
  kept = null;
}

export default function HomeCanvas({ scene, mendedRoundId, station, events, onHandle, onFail }: HomeCanvasProps) {
  const host = useRef<HTMLDivElement>(null);
  const latest = useRef({ scene, mendedRoundId, station, events, onHandle, onFail });
  useEffect(() => {
    latest.current = { scene, mendedRoundId, station, events, onHandle, onFail };
  });

  const key = JSON.stringify(scene);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const now = latest.current;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const wanted = `${reduced ? "still" : "moving"}:${key}`;

    if (kept && kept.key !== wanted) release();

    if (!kept) {
      const seenKey = now.mendedRoundId ? `home:${now.mendedRoundId}` : null;
      const mended = now.scene.vessel?.mended ?? 0;
      const landing = seenKey && mended > 0 && !readSeen(seenKey) ? mended - 1 : null;
      if (seenKey) markSeen(seenKey);

      const canvas = document.createElement("canvas");
      canvas.className = "block h-full w-full touch-none select-none outline-none";
      canvas.style.setProperty("-webkit-touch-callout", "none");
      canvas.style.setProperty("-webkit-user-select", "none");
      el.appendChild(canvas);

      const listener: Kept["listener"] = { current: null };
      const forward: SceneEvents = {
        onStation: (id) => listener.current?.onStation(id),
        onPhoto: (id) => listener.current?.onPhoto(id),
        onOpen: (id) => listener.current?.onOpen(id),
        onLook: () => listener.current?.onLook(),
        onLanded: () => listener.current?.onLanded(),
        onReady: () => {
          if (kept?.canvas === canvas) kept.ready = true;
          listener.current?.onReady();
        },
        onLost: () => {
          if (kept?.canvas === canvas) release();
          listener.current?.onLost();
        },
      };
      try {
        const handle = createHomeScene(canvas, { ...now.scene, landing }, forward, { reducedMotion: reduced });
        kept = { key: wanted, canvas, handle, listener, ready: false, timer: null };
      } catch {
        canvas.remove();
        now.onFail();
        return;
      }
    } else {
      if (kept.timer) clearTimeout(kept.timer);
      kept.timer = null;
      if (kept.canvas.parentElement !== el) el.appendChild(kept.canvas);
      kept.handle.resume();
    }

    const mine = kept;
    // Events go to whatever this screen's handlers are at the time, not the ones it started with.
    mine.listener.current = {
      onStation: (id) => latest.current.events.onStation(id),
      onPhoto: (id) => latest.current.events.onPhoto(id),
      onOpen: (id) => latest.current.events.onOpen(id),
      onLook: () => latest.current.events.onLook(),
      onLanded: () => latest.current.events.onLanded(),
      onReady: () => latest.current.events.onReady(),
      onLost: () => latest.current.events.onLost(),
    };
    mine.handle.goTo(now.station);
    now.onHandle(mine.handle);
    if (mine.ready) now.events.onReady();

    return () => {
      latest.current.onHandle(null);
      if (kept !== mine) return;
      mine.listener.current = null;
      mine.handle.pause();
      mine.timer = setTimeout(() => {
        if (kept === mine) release();
      }, KEEP_MS);
    };
  }, [key]);

  useEffect(() => {
    kept?.handle.goTo(station);
  }, [station]);

  return <div ref={host} className="absolute inset-0" aria-hidden="true" />;
}
