export type Turbine = {
  id: number;
  name: string;
  latitude: number;
  longitude: number;
  elevation: number;
  hub_height: number;
  rotor_diameter: number;
  rated_kw: number;
};
export type Alert = {
  turbine: number;
  signal: string;
  first_high: string;
  raised: string;
  last: string;
  limit: number;
  peak: number;
  logged: { at: string; message: string } | null;
};
export type Stop = { turbine: number; at: string; message: string; category: string };
export type Farm = {
  turbines: Turbine[];
  alerts: Alert[];
  stops: Stop[];
  limits: Record<string, Record<string, number>>;
  replay: { from: string; to: string };
  logged_part_faults: Record<string, number>;
  source: string;
};
export type Series = Record<string, (number | null)[]>;
export type Frames = { times: string[]; turbines: Record<string, Series> };

export const PARTS: Record<string, string> = {
  main_bearing_front: "Main bearing, front",
  main_bearing_rear: "Main bearing, rear",
  gear_oil: "Gearbox oil",
  gear_oil_inlet: "Gearbox oil inlet",
  generator_bearing_front: "Generator bearing, front",
  generator_bearing_rear: "Generator bearing, rear",
  stator: "Generator stator",
  transformer: "Transformer",
};

const DAY = 86_400_000;

/** An alert is known at the end of the day that raised it and clears the day after its last high day. */
export function active(alerts: Alert[], at: number): Alert[] {
  return alerts.filter((a) => Date.parse(a.raised) + DAY <= at && at < Date.parse(a.last) + 2 * DAY);
}

/** Degrees above expectation over the hours before index i, ignoring gaps and idle samples. */
export function excess(series: Series, signal: string, i: number, span = 144): number | null {
  let sum = 0;
  let count = 0;
  for (let k = Math.max(0, i - span + 1); k <= i; k++) {
    const actual = series[signal]?.[k];
    const expected = series[`expected_${signal}`]?.[k];
    if (actual == null || expected == null || (series.power[k] ?? 0) <= 50) continue;
    sum += actual - expected;
    count++;
  }
  return count >= 18 ? sum / count : null;
}

/** Metres east and north of the middle of the farm. */
export function positions(turbines: Turbine[]) {
  const lat = turbines.reduce((s, t) => s + t.latitude, 0) / turbines.length;
  const lon = turbines.reduce((s, t) => s + t.longitude, 0) / turbines.length;
  const low = Math.min(...turbines.map((t) => t.elevation));
  return turbines.map((t) => ({
    east: (t.longitude - lon) * 111_320 * Math.cos((lat * Math.PI) / 180),
    north: (t.latitude - lat) * 110_540,
    up: t.elevation - low,
  }));
}
