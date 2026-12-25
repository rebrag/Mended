import { desc, eq } from "drizzle-orm";
import Link from "next/link";
import { Suspense } from "react";
import { HomeExperience, type HomeExperienceProps } from "@/components/home3d/home-experience";
import { MAX_PHOTOS } from "@/components/home3d/scene/types";
import { ButtonLink, Eyebrow } from "@/components/ui";
import { db, schema } from "@/db";
import { getNow } from "@/lib/clock";
import { isPaired, memberIds, requireHome, type HomeViewer } from "@/lib/dal";
import { getLastMendedMoment, type LastMended } from "@/lib/game/history";
import { loadHomeState, type HomeState } from "@/lib/game/home-state";
import { renderPromptText } from "@/lib/game/prompts";
import { SHARDS_PER_VESSEL, VESSEL_NAMES } from "@/lib/game/vessel-shapes";
import { localParts } from "@/lib/time";

export default function CourtyardPage() {
  return (
    <Suspense fallback={<CourtyardSkeleton />}>
      <CourtyardContent />
    </Suspense>
  );
}

/** The home fills the screen, so its placeholder does too: a greeting up top, today's card below. */
function CourtyardSkeleton() {
  return (
    <div aria-busy="true" className="fixed inset-0 bg-bg-deep">
      <div className="mx-auto max-w-lg px-4 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <div className="skeleton mt-6 h-9 w-56" />
      </div>
      <div className="absolute inset-x-0 bottom-[calc(4rem+1px+env(safe-area-inset-bottom))] px-3 pb-3">
        <div className="skeleton mx-auto h-[212px] max-w-lg rounded-[28px]" />
      </div>
    </div>
  );
}

function greeting(viewer: HomeViewer, now: Date, restWindow: boolean): string {
  const name = viewer.user.displayName ?? "";
  if (restWindow) return `Shalom, ${name}`;
  const { hour } = localParts(now, viewer.home.timezone);
  const part = hour < 5 ? "Good night" : hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  return `${part}, ${name}`;
}

async function CourtyardContent() {
  const viewer = await requireHome("/");
  const now = await getNow();
  const paired = isPaired(viewer);
  const state = await loadHomeState(db, {
    home: viewer.home,
    viewerId: viewer.user.id,
    memberIds: paired ? memberIds(viewer) : null,
    now,
  });
  const [lastMended, photos] = await Promise.all([
    paired ? getLastMendedMoment(db, viewer.home.id, state.round?.roundId ?? null) : null,
    // The newest few photos from the album hang on the courtyard wall.
    db
      .select({
        id: schema.photos.id,
        width: schema.photos.width,
        height: schema.photos.height,
        caption: schema.photos.caption,
      })
      .from(schema.photos)
      .where(eq(schema.photos.homeId, viewer.home.id))
      .orderBy(desc(schema.photos.createdAt))
      .limit(MAX_PHOTOS),
  ]);

  const attention = state.status === "your-turn" || state.status === "partner-answered";
  const mendedRoundId = state.status === "mended" && state.round ? state.round.roundId : null;
  const daughter = viewer.home.daughterName;
  const shelfTitle =
    state.shelfCount === 0
      ? "Nothing here yet"
      : state.shelfCount === 1
        ? "1 mended vessel"
        : `${state.shelfCount} mended vessels`;

  return (
    <HomeExperience
      scene={{
        period: state.period,
        vessel: state.vessel ? { id: state.vessel.id, shape: state.vessel.shape, mended: state.vessel.mended } : null,
        shelf: state.shelf,
        tree: { growth: state.tree.growth, fruit: state.tree.fruit, seed: state.tree.seed },
        candlesLit: state.candlesLit,
        attention,
        photos: photos.map((p) => ({ ...p, thumb: `/api/photos/${p.id}?size=thumb`, full: `/api/photos/${p.id}` })),
        child: Boolean(daughter || viewer.home.daughterBirthdate),
      }}
      mendedRoundId={mendedRoundId}
      homeName={viewer.home.name}
      greeting={greeting(viewer, now, state.restWindow)}
      summary={momentSummary(viewer, state)}
      gold={state.status === "mended"}
      progress={
        state.vessel
          ? `${VESSEL_NAMES[state.vessel.shape]} ${state.vessel.position + 1} · ${state.vessel.mended} of ${SHARDS_PER_VESSEL} pieces mended`
          : null
      }
      spots={{
        vessel: {
          eyebrow: "On the plinth",
          title: state.vessel
            ? `${VESSEL_NAMES[state.vessel.shape]} ${state.vessel.position + 1}`
            : "Waiting for a vessel",
          detail: state.vessel
            ? `${state.vessel.mended} of ${SHARDS_PER_VESSEL} pieces mended`
            : "It arrives with your first moment",
          href: paired ? "/moment" : "/invite",
          action: paired ? "Today’s moment" : "Invite",
        },
        tree: {
          eyebrow: "The pomegranate tree",
          title: daughter ? `${daughter}’s tree` : "A young tree",
          detail: state.tree.ageLabel ? `${state.tree.ageLabel}, and growing` : "Growing alongside you",
          href: "/tree",
          action: "Visit",
        },
        shelf: {
          eyebrow: "The shelf",
          title: shelfTitle,
          detail: state.shelfCount === 0 ? "Finished vessels come to rest here" : "Each one holds what you both said",
          href: "/shelf",
          action: "Open",
        },
        photos: {
          eyebrow: "Your album",
          title: "On the wall",
          detail: photos.length > 0 ? "Tap a photo to see it closer" : "The frames are waiting for your first photos",
          href: "/album",
          action: "Album",
        },
      }}
      flat={{
        period: state.period,
        vessel: state.vessel,
        shelf: state.shelf,
        shelfCount: state.shelfCount,
        tree: state.tree,
        candlesLit: state.candlesLit,
        attention,
        mendedRoundId,
      }}
    >
      <MomentCard viewer={viewer} state={state} journalLink={!lastMended} />

      {lastMended && isPaired(viewer) ? (
        <LastMendedStrip
          moment={lastMended}
          names={{ partner: viewer.partner.displayName, daughter: viewer.home.daughterName }}
        />
      ) : null}
    </HomeExperience>
  );
}

/** One line and one button that stand in for today's card while it is tucked away. */
function momentSummary(viewer: HomeViewer, state: HomeState): HomeExperienceProps["summary"] {
  if (!isPaired(viewer) || !state.round || !state.status) {
    return { label: "The second seat is waiting", href: "/invite", action: "Invite" };
  }
  switch (state.status) {
    case "your-turn":
      return { label: "Today’s moment", href: "/moment", action: "Answer" };
    case "partner-answered":
      return { label: `${viewer.partner.displayName} left something for you`, href: "/moment", action: "Answer" };
    case "waiting":
      return { label: "Your answer is in", href: "/moment", action: "View" };
    case "mended":
      return { label: "Mended today", href: "/moment", action: "See it" };
  }
}

/** Today's card. It sits inside the sheet that floats over the courtyard, so it brings no frame of its own. */
function MomentCard({
  viewer,
  state,
  journalLink,
}: {
  viewer: HomeViewer;
  state: HomeState;
  /** Offer the way to the journal here; not needed when the last-mended row below already leads there. */
  journalLink: boolean;
}) {
  if (!isPaired(viewer) || !state.round || !state.status) {
    return (
      <div>
        <Eyebrow>Almost ready</Eyebrow>
        <p className="mt-2 font-serif text-[22px] leading-snug text-ink">The second seat is waiting</p>
        <p className="mt-1.5 text-ink-soft">Moments begin once your person joins you here.</p>
        <ButtonLink href="/invite" className="mt-4 w-full">
          Share the invite
        </ButtonLink>
      </div>
    );
  }

  const partner = viewer.partner.displayName;
  const prompt = renderPromptText(state.round.prompt.text, {
    partner,
    daughter: viewer.home.daughterName,
  });

  switch (state.status) {
    case "your-turn":
      return (
        <div>
          <Eyebrow>Today&apos;s moment</Eyebrow>
          <p className="mt-2 font-serif text-[22px] leading-snug text-balance text-ink">{prompt}</p>
          <ButtonLink href="/moment" className="mt-4 w-full">
            Answer
          </ButtonLink>
        </div>
      );
    case "partner-answered":
      return (
        <div>
          <Eyebrow>{partner} left something for you</Eyebrow>
          <p className="mt-2 font-serif text-[22px] leading-snug text-balance text-ink">{prompt}</p>
          <p className="mt-1.5 text-ink-soft">Their answer stays tucked away until you&apos;ve shared yours.</p>
          <ButtonLink href="/moment" className="mt-4 w-full">
            Answer
          </ButtonLink>
        </div>
      );
    case "waiting":
      return (
        <div>
          <Eyebrow>Your answer is in</Eyebrow>
          <p className="mt-2 font-serif text-[22px] leading-snug text-balance text-ink">{prompt}</p>
          <p className="mt-1.5 text-ink-soft">
            When {partner} answers too, you&apos;ll see each other&apos;s, and a piece is mended.
          </p>
          <Link
            href="/moment"
            className="mt-3 inline-block font-semibold text-primary underline-offset-4 hover:underline"
          >
            View or change your answer
          </Link>
        </div>
      );
    case "mended":
      return (
        <div>
          <Eyebrow>Mended today</Eyebrow>
          <p className="mt-2 font-serif text-[22px] leading-snug text-balance text-ink">{prompt}</p>
          <p className="mt-1.5 text-ink-soft">Tomorrow brings a new moment.</p>
          <ButtonLink href="/moment" variant="secondary" className="mt-4 w-full">
            See what you both said
          </ButtonLink>
          {journalLink ? (
            <Link
              href="/moments"
              className="mt-3 inline-block font-semibold text-primary underline-offset-4 hover:underline"
            >
              Look back at every moment
            </Link>
          ) : null}
        </div>
      );
  }
}

/** A quiet pointer to the last thing you both said, so yesterday is never more than a tap away. */
function LastMendedStrip({
  moment,
  names,
}: {
  moment: LastMended;
  names: { partner: string; daughter: string | null };
}) {
  const date = new Date(`${moment.localDate}T12:00:00Z`).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
  return (
    <Link
      href={`/moments#round-${moment.roundId}`}
      className="-mx-2 mt-3 flex min-h-12 items-center gap-3 rounded-2xl border-t border-line px-2 pt-2.5 pb-1 transition-colors hover:bg-bg-deep/60"
      data-testid="last-mended"
    >
      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-gold-soft text-gold" aria-hidden="true">
        <svg viewBox="0 0 24 24" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M12 7v5l3 2" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="12" cy="12" r="8.5" />
        </svg>
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[11.5px] font-semibold tracking-[0.1em] text-ink-faint uppercase">
          Last mended · {date}
        </span>
        <span className="block truncate text-[15px] leading-snug text-ink">
          {renderPromptText(moment.prompt.text, names)}
        </span>
      </span>
      <span className="shrink-0 text-[14px] font-semibold text-primary">Look back</span>
    </Link>
  );
}
