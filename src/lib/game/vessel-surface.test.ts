import { describe, expect, it } from "vitest";
import { SHARDS_PER_VESSEL, VESSEL_SHAPES } from "./vessel-shapes";
import { shardArea, vesselSurface, vesselSurfaceShards, type UV } from "./vessel-surface";

function triangleArea(a: UV, b: UV, c: UV): number {
  return Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2;
}

describe("vesselSurface", () => {
  it.each(VESSEL_SHAPES)("describes a closed %s whose wall faces outward", (shape) => {
    const surface = vesselSurface(shape);
    expect(surface.at(0).h).toBeCloseTo(surface.height);
    // The wall ends in the middle of the base, on the axis.
    expect(surface.at(surface.length).r).toBeCloseTo(0);
    expect(surface.at(surface.length).h).toBeCloseTo(0);
    expect(surface.at(surface.length).nh).toBeCloseTo(-1);
    // Around the belly the wall faces away from the axis.
    expect(surface.at(surface.length * 0.4).nr).toBeGreaterThan(0.5);
    expect(surface.angle(surface.turn)).toBeCloseTo(Math.PI * 2);
  });
});

describe("vesselSurfaceShards", () => {
  it.each(VESSEL_SHAPES)("wraps a %s in exactly 18 pieces that cover it once", (shape) => {
    const surface = vesselSurface(shape);
    for (let i = 0; i < 25; i++) {
      const shards = vesselSurfaceShards(shape, `seed-${i}`, 24);
      expect(shards).toHaveLength(SHARDS_PER_VESSEL);
      const covered = shards.reduce((sum, s) => sum + shardArea(s), 0);
      expect(covered / (surface.turn * surface.length)).toBeCloseTo(1, 6);
    }
  });

  it("is deterministic and orders pieces from the foot upward", () => {
    const a = vesselSurfaceShards("amphora", "abc");
    const b = vesselSurfaceShards("amphora", "abc");
    expect(a).toEqual(b);
    for (let i = 1; i < a.length; i++) {
      expect(a[i].centroid[1]).toBeLessThanOrEqual(a[i - 1].centroid[1]);
    }
  });

  it("meshes every piece without gaps or overlaps", () => {
    for (const shard of vesselSurfaceShards("juglet", "mesh")) {
      const meshed = shard.triangles.reduce((sum, _, i, t) => {
        if (i % 3 !== 0) return sum;
        return sum + triangleArea(shard.points[t[i]], shard.points[t[i + 1]], shard.points[t[i + 2]]);
      }, 0);
      expect(meshed / shardArea(shard)).toBeCloseTo(1, 4);
      expect(shard.crack).toHaveLength(shard.outline);
    }
  });

  it("keeps gold off the rim", () => {
    const shards = vesselSurfaceShards("krater", "rim");
    const rimSteps = shards.flatMap((s) => s.crack.filter((isCrack, i) => !isCrack && s.points[i][1] < 1e-6));
    expect(rimSteps.length).toBeGreaterThan(0);
    for (const s of shards) {
      s.crack.forEach((isCrack, i) => {
        const next = s.points[(i + 1) % s.outline];
        if (s.points[i][1] < 1e-6 && next[1] < 1e-6) expect(isCrack).toBe(false);
      });
    }
  });
});
