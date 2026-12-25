import { connection } from "next/server";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BottomNav } from "@/components/bottom-nav";
import { HomeExperience } from "@/components/home3d/home-experience";
import { MAX_PHOTOS, type ScenePhoto, type StationId } from "@/components/home3d/scene/types";
import { ButtonLink, Eyebrow } from "@/components/ui";
import { isTestMode } from "@/lib/clock";
import { VESSEL_NAMES, VESSEL_SHAPES, type VesselShape } from "@/lib/game/vessel-shapes";
import type { DayPeriod } from "@/lib/time";

const PERIODS: DayPeriod[] = ["dawn", "day", "dusk", "night"];
const STATIONS: StationId[] = ["overview", "vessel", "tree", "shelf", "photos"];

/** Stand-in pictures, so the photo wall can be tuned without an album. */
function samplePhotos(count: number): ScenePhoto[] {
  const looks: [number, number, string, string][] = [
    [640, 480, "#d98f5f", "#f6d9a8"],
    [480, 640, "#5f86b0", "#cfe0ee"],
    [600, 600, "#7d8f4e", "#e6e2b8"],
    [640, 420, "#a3465a", "#f2c9c0"],
    [450, 640, "#8a6a4a", "#ecd9bd"],
    [640, 500, "#4f6f8f", "#f0d7a0"],
  ];
  return looks.slice(0, Math.max(0, Math.min(MAX_PHOTOS, count))).map(([w, h, a, b], i) => {
    const svg =
      `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">` +
      `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${b}"/><stop offset="1" stop-color="${a}"/></linearGradient></defs>` +
      `<rect width="${w}" height="${h}" fill="url(#g)"/>` +
      `<circle cx="${w * 0.36}" cy="${h * 0.44}" r="${h * 0.15}" fill="#f7e6cf"/>` +
      `<circle cx="${w * 0.62}" cy="${h * 0.4}" r="${h * 0.17}" fill="#e9cfae"/>` +
      `<rect x="${w * 0.16}" y="${h * 0.6}" width="${w * 0.7}" height="${h * 0.5}" rx="${h * 0.14}" fill="${a}"/>` +
      `</svg>`;
    const src = `data:image/svg+xml,${encodeURIComponent(svg)}`;
    return {
      id: `sample-${i}`,
      width: w,
      height: h,
      caption: i % 2 ? null : `Sample photo ${i + 1}`,
      thumb: src,
      full: src,
    };
  });
}

/** Test-only preview of the 3D home, steered by the address: ?period=dusk&mended=7&photos=4 and so on. */
export default function HomePreview({ searchParams }: PageProps<"/dev/home">) {
  return (
    <Suspense>
      <Preview searchParams={searchParams} />
    </Suspense>
  );
}

async function Preview({ searchParams }: Pick<PageProps<"/dev/home">, "searchParams">) {
  await connection();
  if (!isTestMode()) notFound();
  const query = await searchParams;
  const text = (name: string) => (typeof query[name] === "string" ? (query[name] as string) : undefined);
  const number = (name: string, fallback: number) => {
    const value = Number(text(name));
    return text(name) !== undefined && Number.isFinite(value) ? value : fallback;
  };

  const period = PERIODS.find((p) => p === text("period")) ?? "dusk";
  const shape: VesselShape = VESSEL_SHAPES.find((s) => s === text("shape")) ?? VESSEL_SHAPES[0];
  const mended = Math.max(0, Math.min(18, Math.round(number("mended", 7))));
  const shelfCount = Math.max(0, Math.min(3, Math.round(number("shelf", 2))));
  const photos = samplePhotos(Math.round(number("photos", 5)));
  const shelf = VESSEL_SHAPES.slice(0, shelfCount).map((s, i) => ({ id: `shelf-${i}`, shape: s }));
  const tree = {
    growth: number("growth", 0.55),
    fruit: Math.round(number("fruit", 6)),
    seed: text("seed") ?? "preview",
  };
  const candlesLit = text("candles") === "1";
  const attention = text("attention") !== "0";
  const landing = text("land") === "1";
  // Read during the request on purpose: a new id each time makes the piece land again on every load.
  // eslint-disable-next-line react-hooks/purity
  const roundId = landing ? `preview-${Date.now()}` : null;

  return (
    <>
      <HomeExperience
        scene={{
          period,
          vessel: text("vessel") === "0" ? null : { id: `preview-${shape}`, shape, mended },
          shelf,
          tree,
          candlesLit,
          attention,
          photos,
          child: text("child") !== "0",
        }}
        mendedRoundId={roundId}
        start={STATIONS.find((s) => s === text("station"))}
        homeName="The preview home"
        greeting="Good evening, Maya"
        summary={{ label: "Today’s moment", href: "/moment", action: "Answer" }}
        gold={landing}
        progress={`${VESSEL_NAMES[shape]} 1 · ${mended} of 18 pieces mended`}
        spots={{
          vessel: {
            eyebrow: "On the plinth",
            title: `${VESSEL_NAMES[shape]} 1`,
            detail: `${mended} of 18 pieces mended`,
            href: "/moment",
            action: "Today’s moment",
          },
          tree: {
            eyebrow: "Her tree",
            title: "The pomegranate",
            detail: "Two years and three months",
            href: "/tree",
            action: "Visit",
          },
          shelf: {
            eyebrow: "The shelf",
            title: shelfCount === 1 ? "1 mended vessel" : `${shelfCount} mended vessels`,
            detail: "Each one holds what you both said",
            href: "/shelf",
            action: "Open",
          },
          photos: {
            eyebrow: "Your album",
            title: "On the wall",
            detail: photos.length ? "Tap a photo to see it closer" : "The frames are waiting for your first photos",
            href: "/album",
            action: "Album",
          },
        }}
        flat={{
          period,
          vessel: { id: `preview-${shape}`, shape, mended },
          shelf,
          shelfCount,
          tree: { ...tree, label: "Her tree" },
          candlesLit,
          attention,
        }}
      >
        <Eyebrow>Today&apos;s moment</Eyebrow>
        <p className="mt-2 font-serif text-[22px] leading-snug text-balance text-ink">
          What is one small thing Josh did this week that you noticed?
        </p>
        <ButtonLink href="/moment" className="mt-4 w-full">
          Answer
        </ButtonLink>
      </HomeExperience>
      <Suspense>
        <BottomNav />
      </Suspense>
    </>
  );
}
