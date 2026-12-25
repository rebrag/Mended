"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  type ReactNode,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { CourtyardProps } from "@/components/courtyard";
import { SettingsLink } from "@/components/page-header";
import { PieceTracker } from "@/components/piece-tracker";
import { ButtonLink, cx, Eyebrow } from "@/components/ui";
import { markSeen, readSeen } from "@/lib/seen";
import { darkSky, SKY_CSS } from "./scene/palette";
import type { SceneEvents, SceneHandle, SceneInput, ScenePhoto, StationId } from "./scene/types";

const HomeCanvas = dynamic(() => import("./home-canvas"), { ssr: false });
/** The drawn courtyard, for a device that cannot show the real one. */
const FlatCourtyard = dynamic(() => import("@/components/courtyard").then((m) => m.Courtyard));

export type Spot = {
  eyebrow: string;
  title: string;
  detail: string | null;
  href: string;
  action: string;
};

export type HomeExperienceProps = {
  scene: Omit<SceneInput, "landing">;
  mendedRoundId: string | null;
  homeName: string;
  greeting: string;
  /** Stands in for today's card while it is tucked away. */
  summary: { label: string; href: string; action: string };
  /** Today's piece is mended: the card wears a little gold. */
  gold: boolean;
  /** How far along the vessel on the plinth is, in words; null when there is no vessel yet. */
  progress: string | null;
  /** What is said about each place you can step up to. */
  spots: Record<Exclude<StationId, "overview">, Spot>;
  /** The same home as a flat drawing, for devices without 3D. */
  flat: CourtyardProps;
  /** Where to stand when the home opens; the whole courtyard unless told otherwise. */
  start?: StationId;
  /** Today's card. */
  children: ReactNode;
};

const HINT_KEY = "home3d:hint";

/** A phone on its side leaves no room for the card and the courtyard both, so the card starts tucked away. */
const SHORT_SCREEN = "(max-height: 520px)";
function watchShortScreen(notify: () => void) {
  const query = window.matchMedia(SHORT_SCREEN);
  query.addEventListener("change", notify);
  return () => query.removeEventListener("change", notify);
}

const STEPS: { id: Exclude<StationId, "overview">; label: string }[] = [
  { id: "vessel", label: "Step up to the vessel" },
  { id: "tree", label: "Step over to her tree" },
  { id: "shelf", label: "Step up to the shelf" },
  { id: "photos", label: "Step over to the photos" },
];

const PERIOD_WORDS = { dawn: "at dawn", day: "in daylight", dusk: "at dusk", night: "at night" } as const;

export function HomeExperience({
  scene,
  mendedRoundId,
  homeName,
  greeting,
  summary,
  gold,
  progress,
  spots,
  flat,
  start = "overview",
  children,
}: HomeExperienceProps) {
  const router = useRouter();
  const bodyId = useId();
  const root = useRef<HTMLDivElement>(null);
  const header = useRef<HTMLElement>(null);
  const panel = useRef<HTMLElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const handle = useRef<SceneHandle | null>(null);

  const [flatMode, setFlatMode] = useState(false);
  const [ready, setReady] = useState(false);
  const [station, setStation] = useState<StationId>(start);
  const shortScreen = useSyncExternalStore(
    watchShortScreen,
    () => window.matchMedia(SHORT_SCREEN).matches,
    () => false,
  );
  // Until the person opens or tucks the card themselves, it is open wherever there is room for it.
  const [chosen, setOpen] = useState<boolean | null>(null);
  const open = chosen ?? !shortScreen;
  const [hint, setHint] = useState(false);
  const [photo, setPhoto] = useState<ScenePhoto | null>(null);

  const dark = darkSky(scene.period);
  const sky = SKY_CSS[scene.period];

  /** Tells the scene how much of the screen the header and the card cover, so it can centre what is left. */
  const measure = () => {
    const box = root.current?.getBoundingClientRect();
    const top = header.current?.getBoundingClientRect();
    const bottom = panel.current?.getBoundingClientRect();
    if (!box || !top || !bottom || box.height === 0) return;
    handle.current?.setInsets(Math.max(0, top.bottom - box.top), Math.max(0, box.bottom - bottom.top));
  };
  const measureRef = useRef(measure);
  useLayoutEffect(() => {
    measureRef.current = measure;
  });

  useLayoutEffect(() => {
    const observer = new ResizeObserver(() => measureRef.current());
    for (const el of [root.current, header.current, panel.current]) if (el) observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!hint) return;
    const timer = setTimeout(() => setHint(false), 8000);
    return () => clearTimeout(timer);
  }, [hint]);

  const learned = () => {
    setHint(false);
    markSeen(HINT_KEY);
  };

  const events: SceneEvents = {
    onStation: (id) => {
      setStation(id);
      learned();
    },
    onPhoto: (id) => {
      const found = scene.photos.find((p) => p.id === id);
      if (!found) return;
      setPhoto(found);
      dialog.current?.showModal();
    },
    onOpen: (id) => {
      if (id !== "overview") router.push(spots[id].href);
    },
    onLook: () => {
      // Looking around means wanting to see the place, so the card steps out of the way.
      setOpen(false);
      learned();
    },
    onLanded: () => {},
    onReady: () => {
      setReady(true);
      if (!readSeen(HINT_KEY)) setHint(true);
    },
    onLost: () => setFlatMode(true),
  };

  const spot = station === "overview" ? null : spots[station];
  const candles = scene.candlesLit ? "Two lit candles" : "Two candles, waiting";
  const description = useMemo(
    () =>
      `Your courtyard ${PERIOD_WORDS[scene.period]}: the vessel on its plinth, her pomegranate tree, ` +
      `the shelf of mended vessels and photos from your album on the wall.`,
    [scene.period],
  );

  return (
    <div ref={root} className="fixed inset-0 overflow-hidden bg-bg" data-testid="home" data-ready={ready || flatMode}>
      {flatMode ? (
        <div className="absolute inset-0 overflow-y-auto pt-[calc(max(0.75rem,env(safe-area-inset-top))+5rem)] pb-[30rem]">
          <div className="mx-auto max-w-lg px-4">
            <FlatCourtyard {...flat} />
          </div>
        </div>
      ) : (
        <>
          <div
            aria-hidden="true"
            className="absolute inset-0"
            style={{ background: `linear-gradient(${sky[0]}, ${sky[1]} 62%, ${sky[1]})` }}
          />
          <div className={cx("absolute inset-0 transition-opacity duration-700", ready ? "opacity-100" : "opacity-0")}>
            <HomeCanvas
              scene={scene}
              mendedRoundId={mendedRoundId}
              station={station}
              events={events}
              onHandle={(h) => {
                handle.current = h;
                if (h) measureRef.current();
              }}
              onFail={() => setFlatMode(true)}
            />
          </div>
          <p className="sr-only">{description}</p>
          <span role="img" aria-label={candles} className="sr-only" />
        </>
      )}

      <header ref={header} className="pointer-events-none absolute inset-x-0 top-0 z-10">
        {flatMode ? null : (
          <div
            aria-hidden="true"
            className="absolute inset-x-0 top-0 -bottom-8"
            style={{
              background: dark
                ? "linear-gradient(rgb(10 12 26 / 0.62), rgb(10 12 26 / 0.3) 58%, transparent)"
                : "linear-gradient(rgb(46 32 20 / 0.58), rgb(46 32 20 / 0.26) 58%, transparent)",
            }}
          />
        )}
        <div className="relative mx-auto flex max-w-lg items-center justify-between gap-3 px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2">
          <div className="min-w-0">
            <p
              className={cx(
                "truncate text-[14px] font-semibold",
                flatMode ? "text-ink-faint" : "text-[#f1e4cf]/90 [text-shadow:0_1px_3px_rgb(0_0_0/0.45)]",
              )}
            >
              {homeName}
            </p>
            <h1
              className={cx(
                "truncate font-serif text-[28px] leading-tight font-medium",
                flatMode ? "text-ink" : "text-[#fff8ea] [text-shadow:0_1px_4px_rgb(0_0_0/0.5)]",
              )}
            >
              {greeting}
            </h1>
            {progress ? (
              <p
                className={cx(
                  "mt-0.5 truncate text-[14px] font-semibold",
                  flatMode ? "text-ink-faint" : "text-[#f1e4cf]/90 [text-shadow:0_1px_3px_rgb(0_0_0/0.45)]",
                )}
              >
                {progress}
              </p>
            ) : null}
          </div>
          <div className="pointer-events-auto shrink-0 rounded-full bg-surface/90 shadow-card">
            <SettingsLink />
          </div>
        </div>
        {hint && station === "overview" && !flatMode ? (
          <p className="rise-in absolute inset-x-0 top-full mx-auto mt-2 w-fit max-w-[calc(100%-2rem)] rounded-full bg-[rgb(28_22_16/0.78)] px-4 py-2 text-center text-[14px] font-semibold text-[#fdf5e6]">
            Drag to look around. Tap something to step closer.
          </p>
        ) : null}
        {flatMode ? null : (
          <ul className="pointer-events-auto mx-auto flex max-w-lg flex-wrap gap-2 px-4">
            {STEPS.map((step) => (
              <li key={step.id} className="contents">
                <button
                  type="button"
                  onClick={() => setStation(step.id)}
                  className="sr-only rounded-full bg-surface px-4 py-2 text-[15px] font-semibold text-ink shadow-card focus-visible:not-sr-only"
                >
                  {step.label}
                </button>
              </li>
            ))}
          </ul>
        )}
      </header>

      <div className="pointer-events-none absolute inset-x-0 bottom-[calc(4rem+1px+env(safe-area-inset-bottom))] z-10 px-3 pb-3">
        <section
          ref={panel}
          aria-label={spot ? spot.title : "Today"}
          className={cx(
            "pointer-events-auto mx-auto max-w-lg overflow-hidden rounded-[28px] border bg-surface/95 shadow-lift",
            gold && !spot ? "border-gold/45" : "border-line",
          )}
        >
          {spot ? (
            <div key={station} className="rise-in p-4">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setStation("overview")}
                  aria-label="Step back"
                  className="grid size-11 shrink-0 place-items-center rounded-full border border-line-strong bg-surface text-ink-soft transition-colors hover:bg-surface-raised hover:text-ink active:scale-95"
                >
                  <svg
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    aria-hidden="true"
                  >
                    <path d="M15 5l-7 7 7 7" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
                <div className="min-w-0 flex-1">
                  <Eyebrow className="truncate text-[12px]">{spot.eyebrow}</Eyebrow>
                  <p className="truncate font-serif text-[21px] leading-tight text-ink">{spot.title}</p>
                  {spot.detail ? <p className="truncate text-[14px] text-ink-soft">{spot.detail}</p> : null}
                </div>
                <ButtonLink href={spot.href} className="min-h-11 shrink-0 px-5 text-[15px]">
                  {spot.action}
                </ButtonLink>
              </div>
              {station === "vessel" && scene.vessel ? (
                <PieceTracker mended={scene.vessel.mended} className="mt-3.5 mb-0.5" />
              ) : null}
            </div>
          ) : (
            <>
              <div className="flex items-center">
                <button
                  type="button"
                  onClick={() => setOpen(!open)}
                  aria-expanded={open}
                  aria-controls={bodyId}
                  className={cx(
                    "flex flex-1 items-center gap-2 text-left transition-[min-height] duration-300",
                    open ? "min-h-7 justify-center" : "min-h-14 pr-2 pl-5",
                  )}
                >
                  {open ? (
                    <span aria-hidden="true" className="h-1 w-9 rounded-full bg-line-strong" />
                  ) : (
                    <>
                      <Eyebrow className="min-w-0 flex-1 truncate">{summary.label}</Eyebrow>
                      <svg
                        width="20"
                        height="20"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        aria-hidden="true"
                        className="shrink-0 text-ink-faint"
                      >
                        <path d="M6 15l6-6 6 6" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    </>
                  )}
                  <span className="sr-only">{open ? "Tuck today’s card away" : "Show today’s card"}</span>
                </button>
                {open ? null : (
                  <ButtonLink href={summary.href} className="mr-2 min-h-10 shrink-0 px-5 text-[15px]">
                    {summary.action}
                  </ButtonLink>
                )}
              </div>
              <div
                id={bodyId}
                className={cx(
                  "grid transition-[grid-template-rows] duration-300 ease-out",
                  open ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
                )}
              >
                <div className="min-h-0 overflow-hidden" inert={!open}>
                  <div className="max-h-[min(46dvh,25rem)] overflow-y-auto overscroll-contain px-5 pb-5">
                    {children}
                  </div>
                </div>
              </div>
            </>
          )}
        </section>
      </div>

      <dialog
        ref={dialog}
        onClose={() => setPhoto(null)}
        onClick={(e) => e.target === dialog.current && dialog.current?.close()}
        className="m-auto max-h-[92dvh] w-[min(92vw,34rem)] overflow-hidden rounded-3xl bg-surface p-0 text-ink shadow-lift backdrop:bg-black/70 backdrop:backdrop-blur-sm"
      >
        {photo ? (
          <div>
            {/* eslint-disable-next-line @next/next/no-img-element -- a private photo from the signed-in photo route */}
            <img
              src={photo.full}
              width={photo.width}
              height={photo.height}
              alt={photo.caption ?? "A shared photo"}
              className="max-h-[70dvh] w-full bg-bg-deep object-contain"
            />
            <div className="flex items-center gap-3 p-4">
              <p className="min-w-0 flex-1 text-[15px] text-ink-soft">{photo.caption ?? "From your album"}</p>
              <Link href="/album" className="shrink-0 px-2 py-2 text-[15px] font-semibold text-primary">
                Open the album
              </Link>
              <button
                type="button"
                onClick={() => dialog.current?.close()}
                className="min-h-11 shrink-0 rounded-full border border-line-strong px-5 text-[15px] font-semibold text-ink"
              >
                Close
              </button>
            </div>
          </div>
        ) : null}
      </dialog>
    </div>
  );
}
