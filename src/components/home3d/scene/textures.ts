import { CanvasTexture, RepeatWrapping, SRGBColorSpace, type Texture } from "three";
import { seededRandom } from "@/lib/game/selection";

/**
 * Every surface pattern in the courtyard is painted here, on small canvases, when the scene opens.
 * Nothing is downloaded, and the look stays close to the hand-drawn art it grew out of.
 */

function canvas(width: number, height: number) {
  const el = document.createElement("canvas");
  el.width = width;
  el.height = height;
  const g = el.getContext("2d");
  if (!g) throw new Error("Canvas unavailable");
  return { el, g };
}

function finish(el: HTMLCanvasElement, repeat = false): CanvasTexture {
  const texture = new CanvasTexture(el);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  if (repeat) texture.wrapS = texture.wrapT = RepeatWrapping;
  return texture;
}

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

/** Shifts a hex colour lighter or darker by a fraction. */
function tone(hex: string, by: number): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (c: number) => Math.max(0, Math.min(255, Math.round(c + 255 * by)));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

/** Courses of stone that tile seamlessly. `rows` courses fit the square; blocks vary in width. */
function masonry(opts: {
  size: number;
  rows: number;
  minBlock: number;
  maxBlock: number;
  colors: string[];
  joint: string;
  gap: number;
  radius: number;
  seed: number;
}): HTMLCanvasElement {
  const { size, rows, minBlock, maxBlock, colors, joint, gap, radius } = opts;
  const { el, g } = canvas(size, size);
  const random = seededRandom(opts.seed);
  g.fillStyle = joint;
  g.fillRect(0, 0, size, size);
  const rowH = size / rows;

  for (let row = 0; row < rows; row++) {
    // Pick widths that add up to exactly one tile, so the pattern wraps.
    const widths: number[] = [];
    let total = 0;
    while (total < size) {
      const w = minBlock + random() * (maxBlock - minBlock);
      widths.push(w);
      total += w;
    }
    const fit = size / total;
    let x = -random() * maxBlock;
    for (const raw of widths) {
      const w = raw * fit;
      const base = colors[Math.floor(random() * colors.length)];
      const fill = tone(base, (random() - 0.5) * 0.05);
      const chips = Array.from({ length: 26 }, () => [random(), random(), random()] as const);
      // Draw twice so a block cut by the tile's edge continues on the other side.
      for (const shift of [0, size]) {
        const bx = x + shift + gap / 2;
        const by = row * rowH + gap / 2;
        const bw = w - gap;
        const bh = rowH - gap;
        if (bx > size || bx + bw < 0) continue;
        roundRect(g, bx, by, bw, bh, radius);
        g.fillStyle = fill;
        g.fill();
        // A lit top edge and a shaded bottom edge make each block sit proud of its joint.
        g.save();
        g.clip();
        const light = g.createLinearGradient(0, by, 0, by + bh);
        light.addColorStop(0, "rgba(255,255,255,0.20)");
        light.addColorStop(0.16, "rgba(255,255,255,0)");
        light.addColorStop(0.8, "rgba(0,0,0,0)");
        light.addColorStop(1, "rgba(0,0,0,0.13)");
        g.fillStyle = light;
        g.fillRect(bx, by, bw, bh);
        for (const [cx, cy, cs] of chips) {
          g.fillStyle = cs > 0.5 ? "rgba(255,255,255,0.07)" : "rgba(60,40,20,0.06)";
          g.beginPath();
          g.ellipse(bx + cx * bw, by + cy * bh, 1 + cs * 3, 1 + cs * 1.6, cs * 3, 0, Math.PI * 2);
          g.fill();
        }
        g.restore();
      }
      x += w;
    }
  }
  return el;
}

function stoneWall(): CanvasTexture {
  return finish(
    masonry({
      size: 512,
      rows: 8,
      minBlock: 92,
      maxBlock: 170,
      colors: ["#ead9bb", "#ead9bb", "#ead9bb", "#dcc6a0", "#e3cfad"],
      joint: "#cbb48c",
      gap: 5,
      radius: 5,
      seed: 11,
    }),
    true,
  );
}

function pavers(): CanvasTexture {
  return finish(
    masonry({
      size: 512,
      rows: 4,
      minBlock: 120,
      maxBlock: 230,
      colors: ["#d8c29c", "#d8c29c", "#cfb78d", "#c5ab80", "#dcc8a4"],
      joint: "#b39a70",
      gap: 6,
      radius: 9,
      seed: 23,
    }),
    true,
  );
}

/** A flat-woven rug: a deep red field, blue medallions edged in gold, striped ends. */
function rug(): CanvasTexture {
  const w = 512;
  const h = 336;
  const { el, g } = canvas(w, h);
  g.fillStyle = "#8f2a37";
  g.fillRect(0, 0, w, h);

  // Striped ends.
  const stripes = ["#f1e6cf", "#1f3a5f", "#b9862c", "#f1e6cf", "#2c5a8c"];
  stripes.forEach((color, i) => {
    g.fillStyle = color;
    g.fillRect(i * 9, 0, 9, h);
    g.fillRect(w - (i + 1) * 9, 0, 9, h);
  });

  // Border of little triangles along both long sides.
  for (let x = 50; x < w - 50; x += 22) {
    g.fillStyle = "#f1e6cf";
    g.beginPath();
    g.moveTo(x, 10);
    g.lineTo(x + 11, 26);
    g.lineTo(x + 22, 10);
    g.closePath();
    g.fill();
    g.beginPath();
    g.moveTo(x, h - 10);
    g.lineTo(x + 11, h - 26);
    g.lineTo(x + 22, h - 10);
    g.closePath();
    g.fill();
  }
  g.fillStyle = "#1f3a5f";
  g.fillRect(45, 0, w - 90, 8);
  g.fillRect(45, h - 8, w - 90, 8);

  // Three medallions down the middle.
  const diamond = (cx: number, cy: number, rx: number, ry: number) => {
    g.beginPath();
    g.moveTo(cx, cy - ry);
    g.lineTo(cx + rx, cy);
    g.lineTo(cx, cy + ry);
    g.lineTo(cx - rx, cy);
    g.closePath();
  };
  for (const cx of [128, 256, 384]) {
    diamond(cx, h / 2, 58, 104);
    g.fillStyle = "#b9862c";
    g.fill();
    diamond(cx, h / 2, 50, 92);
    g.fillStyle = "#1f3a5f";
    g.fill();
    diamond(cx, h / 2, 30, 56);
    g.fillStyle = "#f1e6cf";
    g.fill();
    diamond(cx, h / 2, 16, 30);
    g.fillStyle = "#a3283a";
    g.fill();
  }
  for (const cx of [192, 320]) {
    for (const cy of [70, h - 70]) {
      diamond(cx, cy, 14, 22);
      g.fillStyle = "#e4b450";
      g.fill();
    }
  }

  // The weave: faint lines across the whole rug.
  g.globalAlpha = 0.09;
  g.fillStyle = "#000";
  for (let y = 0; y < h; y += 3) g.fillRect(0, y, w, 1);
  g.globalAlpha = 1;
  return finish(el);
}

/** Fired clay with the same three painted bands as the flat vessel art. */
function clay(): CanvasTexture {
  const w = 128;
  const h = 256;
  const { el, g } = canvas(w, h);
  const random = seededRandom(5);
  const body = g.createLinearGradient(0, 0, 0, h);
  body.addColorStop(0, "#c9794b");
  body.addColorStop(0.55, "#b6643c");
  body.addColorStop(1, "#a35833");
  g.fillStyle = body;
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < 900; i++) {
    g.fillStyle = random() > 0.5 ? "rgba(255,225,190,0.07)" : "rgba(70,30,10,0.08)";
    g.fillRect(random() * w, random() * h, 1 + random() * 2, 1 + random() * 1.5);
  }
  const band = (at: number, thick: number, alpha: number) => {
    g.fillStyle = `rgba(135,68,39,${alpha})`;
    g.fillRect(0, at * h, w, thick);
  };
  band(0.3, 3.2, 0.75);
  band(0.325, 1.8, 0.6);
  band(0.72, 2.4, 0.55);
  const texture = finish(el);
  texture.wrapS = RepeatWrapping;
  return texture;
}

/** A soft round glow, used for every light you can look at. */
function glow(): CanvasTexture {
  const { el, g } = canvas(128, 128);
  const fade = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  fade.addColorStop(0, "rgba(255,255,255,1)");
  fade.addColorStop(0.22, "rgba(255,255,255,0.55)");
  fade.addColorStop(0.55, "rgba(255,255,255,0.14)");
  fade.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = fade;
  g.fillRect(0, 0, 128, 128);
  return finish(el);
}

function cloud(): CanvasTexture {
  const { el, g } = canvas(256, 128);
  const puff = (x: number, y: number, r: number) => {
    const fade = g.createRadialGradient(x, y, 0, x, y, r);
    fade.addColorStop(0, "rgba(255,255,255,0.95)");
    fade.addColorStop(0.6, "rgba(255,255,255,0.55)");
    fade.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = fade;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  };
  puff(128, 66, 54);
  puff(84, 76, 40);
  puff(176, 78, 42);
  puff(54, 84, 26);
  puff(210, 86, 26);
  return finish(el);
}

function moon(): CanvasTexture {
  const { el, g } = canvas(128, 128);
  g.fillStyle = "#f6efd8";
  g.beginPath();
  g.arc(64, 64, 44, 0, Math.PI * 2);
  g.fill();
  g.globalCompositeOperation = "destination-out";
  g.beginPath();
  g.arc(84, 54, 40, 0, Math.PI * 2);
  g.fill();
  return finish(el);
}

function flame(): CanvasTexture {
  const { el, g } = canvas(64, 128);
  const fill = g.createLinearGradient(0, 8, 0, 124);
  fill.addColorStop(0, "#fff6d5");
  fill.addColorStop(0.55, "#ffd36b");
  fill.addColorStop(1, "#f08a2c");
  g.fillStyle = fill;
  g.beginPath();
  g.moveTo(32, 6);
  g.bezierCurveTo(56, 52, 54, 104, 32, 122);
  g.bezierCurveTo(10, 104, 8, 52, 32, 6);
  g.fill();
  return finish(el);
}

/** A soft shadow that fades upward, laid where walls meet the floor. */
function shade(): CanvasTexture {
  const { el, g } = canvas(8, 64);
  const fade = g.createLinearGradient(0, 0, 0, 64);
  fade.addColorStop(0, "rgba(0,0,0,0)");
  fade.addColorStop(1, "rgba(0,0,0,1)");
  g.fillStyle = fade;
  g.fillRect(0, 0, 8, 64);
  return finish(el);
}

export type Textures = {
  wall: Texture;
  floor: Texture;
  rug: Texture;
  clay: Texture;
  glow: Texture;
  cloud: Texture;
  moon: Texture;
  flame: Texture;
  shade: Texture;
};

export function paintTextures(): Textures {
  return {
    wall: stoneWall(),
    floor: pavers(),
    rug: rug(),
    clay: clay(),
    glow: glow(),
    cloud: cloud(),
    moon: moon(),
    flame: flame(),
    shade: shade(),
  };
}
