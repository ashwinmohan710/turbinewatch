import assert from "node:assert/strict";
import { test } from "node:test";
import { active, excess, positions, type Alert } from "./farm.ts";

const alert: Alert = {
  turbine: 1,
  signal: "gear_oil",
  first_high: "2020-03-01T00:00:00+00:00",
  raised: "2020-03-03T00:00:00+00:00",
  last: "2020-03-05T00:00:00+00:00",
  limit: 4,
  peak: 6,
  logged: null,
};

test("an alert is not shown before its third high day has ended", () => {
  assert.equal(active([alert], Date.parse("2020-03-03T23:00:00Z")).length, 0);
  assert.equal(active([alert], Date.parse("2020-03-04T00:00:00Z")).length, 1);
  assert.equal(active([alert], Date.parse("2020-03-07T00:00:00Z")).length, 0);
});

test("idle samples do not count toward the excess", () => {
  const n = 40;
  const series = {
    power: Array.from({ length: n }, (_, i) => (i < 20 ? 0 : 500)),
    gear_oil: Array.from({ length: n }, (_, i) => (i < 20 ? 90 : 55)),
    expected_gear_oil: Array<number>(n).fill(50),
  };
  assert.equal(excess(series, "gear_oil", n - 1), 5);
  assert.equal(excess(series, "gear_oil", 25), null);
});

test("turbines are placed around the middle of the farm", () => {
  const t = { id: 1, name: "a", longitude: -1, elevation: 100, hub_height: 78, rotor_diameter: 92, rated_kw: 2050 };
  const [south, north] = positions([
    { ...t, latitude: 52 },
    { ...t, latitude: 52.002 },
  ]);
  assert.ok(south.north < 0 && north.north > 0);
  assert.ok(Math.abs(north.north - 110.5) < 1);
});
