import type { DayPeriod } from "@/lib/time";

/** The courtyard's colours: Jerusalem limestone, tekhelet blue, olive, pomegranate, and gold. */
export const C = {
  wall: 0xead9bb,
  wallShade: 0xdcc6a0,
  mortar: 0xcbb48c,
  floor: 0xd8c29c,
  floorShade: 0xc5ab80,
  wood: 0x8a5a36,
  woodDark: 0x5f3c22,
  woodLight: 0xb07c4f,
  door: 0x2c5a8c,
  doorDark: 0x1f4570,
  clay: 0xb6643c,
  clayDark: 0x874427,
  clayLight: 0xd58b5d,
  olive: 0x66753a,
  oliveDark: 0x46522a,
  leaf: 0x7c9148,
  pomegranate: 0xa3283a,
  pomegranateLight: 0xc94a58,
  gold: 0xb9862c,
  goldBright: 0xe4b450,
  brass: 0xc9a45a,
  brassDark: 0x8c6a2a,
  cream: 0xf7f0e1,
  linen: 0xe9dcc4,
  ink: 0x3a2e25,
  iron: 0x3b3531,
  blossom: 0xc8478c,
  blossomLight: 0xe07ab0,
  lavender: 0x8f7fc0,
  straw: 0xcfae6a,
  tea: 0xb8651f,
  flame: 0xffd36b,
  lamp: 0xffcf8a,
} as const;

/** How the day's light falls on the courtyard at each time of day. */
export type Mood = {
  /** Sky colours from straight up, through the middle of the sky, down to the horizon. */
  zenith: number;
  sky: number;
  horizon: number;
  /** A warm wash low in the sky behind the back wall, where the sun is rising or setting. */
  glow: number;
  glowStrength: number;
  sun: number;
  sunPower: number;
  /** Direction towards the sun (or the moon). */
  sunFrom: [number, number, number];
  ambientSky: number;
  ambientGround: number;
  ambientPower: number;
  /** 0..1: how brightly the lanterns and string lights burn. */
  lamps: number;
  /** 0..1: how visible the stars are. */
  stars: number;
  cloud: number;
  cloudOpacity: number;
  hillNear: number;
  hillFar: number;
  land: number;
  cypress: number;
  /** How much the light inside the vessel is allowed to light the room. */
  vesselLight: number;
  exposure: number;
};

export const MOODS: Record<DayPeriod, Mood> = {
  dawn: {
    zenith: 0x9fb4dc,
    sky: 0xf0b98f,
    horizon: 0xfbe3c4,
    glow: 0xffc48a,
    glowStrength: 0.7,
    sun: 0xffd0a2,
    sunPower: 2.3,
    sunFrom: [-0.62, 0.5, 0.7],
    ambientSky: 0xf7dccb,
    ambientGround: 0xb5967a,
    ambientPower: 1.25,
    lamps: 0.35,
    stars: 0,
    cloud: 0xffe6d6,
    cloudOpacity: 0.75,
    hillNear: 0xa9a87e,
    hillFar: 0xd3b9a0,
    land: 0xb8a87c,
    cypress: 0x4c5b3a,
    vesselLight: 0.7,
    exposure: 1.0,
  },
  day: {
    zenith: 0x5c9bd8,
    sky: 0x8fbde6,
    horizon: 0xd9ebf7,
    glow: 0xffffff,
    glowStrength: 0.15,
    sun: 0xfff2da,
    sunPower: 3.1,
    sunFrom: [0.46, 0.92, 0.62],
    ambientSky: 0xd4e4f5,
    ambientGround: 0xc7ad86,
    ambientPower: 1.45,
    lamps: 0,
    stars: 0,
    cloud: 0xffffff,
    cloudOpacity: 0.85,
    hillNear: 0x94a874,
    hillFar: 0xb9c79a,
    land: 0xb9b07e,
    cypress: 0x3f5a37,
    vesselLight: 0.45,
    exposure: 1.0,
  },
  dusk: {
    zenith: 0x3d3b72,
    sky: 0x6d5a93,
    horizon: 0xf0a57a,
    glow: 0xff9a5e,
    glowStrength: 0.95,
    sun: 0xff9c5f,
    sunPower: 1.9,
    sunFrom: [0.72, 0.34, 0.6],
    ambientSky: 0x9b88bd,
    ambientGround: 0x6e5148,
    ambientPower: 1.05,
    lamps: 0.9,
    stars: 0.25,
    cloud: 0xffcdb5,
    cloudOpacity: 0.6,
    hillNear: 0x6e5466,
    hillFar: 0x8c6a7a,
    land: 0x6a5a55,
    cypress: 0x2c3530,
    vesselLight: 1,
    exposure: 1.05,
  },
  night: {
    zenith: 0x070c1e,
    sky: 0x0d1730,
    horizon: 0x27375f,
    glow: 0x4a5d94,
    glowStrength: 0.35,
    sun: 0x91a9e4,
    sunPower: 0.62,
    sunFrom: [-0.38, 0.8, 0.5],
    ambientSky: 0x33467a,
    ambientGround: 0x1c1712,
    ambientPower: 0.75,
    lamps: 1,
    stars: 1,
    cloud: 0x2a3555,
    cloudOpacity: 0.3,
    hillNear: 0x141d38,
    hillFar: 0x1b2747,
    land: 0x10162a,
    cypress: 0x0c1220,
    vesselLight: 1.25,
    exposure: 1.12,
  },
};

/** CSS colours for the sky at each time of day, used behind the canvas while it loads. */
export const SKY_CSS: Record<DayPeriod, [string, string]> = {
  dawn: ["#f0b98f", "#fbe3c4"],
  day: ["#8fbde6", "#d9ebf7"],
  dusk: ["#5d4f8c", "#f0a57a"],
  night: ["#0d1730", "#27375f"],
};

/** Whether the sky is dark enough that words drawn over it should be light. */
export function darkSky(period: DayPeriod): boolean {
  return period === "dusk" || period === "night";
}
