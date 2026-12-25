import type { VesselShape } from "@/lib/game/vessel-shapes";
import type { DayPeriod } from "@/lib/time";

/** Places the camera can stand. "overview" is the whole courtyard; the rest are a step closer to one thing. */
export type StationId = "overview" | "vessel" | "tree" | "shelf" | "photos";

/** How many album photos hang on the wall. */
export const MAX_PHOTOS = 6;

export type ScenePhoto = {
  id: string;
  width: number;
  height: number;
  caption: string | null;
  /** A small copy for the frame on the wall, and the full photo for looking at it closely. */
  thumb: string;
  full: string;
};

/** Everything the courtyard shows. Plain data, so it can come straight from the server. */
export type SceneInput = {
  period: DayPeriod;
  vessel: { id: string; shape: VesselShape; mended: number } | null;
  shelf: { id: string; shape: VesselShape }[];
  tree: { growth: number; fruit: number; seed: string };
  candlesLit: boolean;
  /** Today's moment is waiting for this person: the plinth glows to say so. */
  attention: boolean;
  /** Index of a piece to fly into place as the scene opens, or null. */
  landing: number | null;
  /** Newest album photos, hung on the wall. */
  photos: ScenePhoto[];
  /** There is a little one in this home, so a few of her things are about. */
  child: boolean;
};

export type SceneEvents = {
  /** The camera has started moving to a station (or back to the overview). */
  onStation(station: StationId): void;
  /** A framed photo was tapped while standing at the photo wall. */
  onPhoto(photoId: string): void;
  /** The thing the camera is standing at was tapped again. */
  onOpen(station: StationId): void;
  /** The person dragged to look around. */
  onLook(): void;
  /** The piece that was flying in has settled. */
  onLanded(): void;
  /** The first frame is on screen. */
  onReady(): void;
  /** The graphics context was lost and did not come back. */
  onLost(): void;
};

export type SceneHandle = {
  goTo(station: StationId): void;
  /** Parts of the screen covered by the header and the sheet, in CSS pixels; the view centres between them. */
  setInsets(top: number, bottom: number): void;
  pause(): void;
  resume(): void;
  dispose(): void;
};
