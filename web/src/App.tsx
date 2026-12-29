import { useEffect, useMemo, useRef, useState } from "react";
import { Chart } from "./Chart.tsx";
import { active, excess, PARTS, type Alert, type Farm, type Frames } from "./farm.ts";
import { Nacelle } from "./Nacelle.tsx";
import { createScene } from "./scene.ts";

type Daily = { days: string[]; excess: Record<string, (number | null)[]> };

async function get<T>(url: string): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} failed`);
  return response.json();
}

const day = (value: string | number) =>
  new Date(value).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const moment = (value: string) =>
  `${day(value)} ${new Date(value).getUTCFullYear()}, ${value.slice(11, 16)} UTC`;

export function App() {
  const [farm, setFarm] = useState<Farm | null>(null);
  const [frames, setFrames] = useState<Frames | null>(null);
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState(36);
  const [selected, setSelected] = useState<number | null>(null);
  const [signal, setSignal] = useState("gear_oil");
  const [daily, setDaily] = useState<Daily | null>(null);
  const [error, setError] = useState("");
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<ReturnType<typeof createScene> | null>(null);

  useEffect(() => {
    Promise.all([get<Farm>("/api/farm"), get<Frames>("/api/frames")]).then(
      ([f, r]) => {
        setFarm(f);
        setFrames(r);
        // Open two days before the first alert of the replay, so it can be seen arriving.
        const first = f.alerts.map((a) => Date.parse(a.raised)).filter((t) => t >= Date.parse(f.replay.from)).sort()[0];
        if (first) setStep(Math.max(0, r.times.findIndex((t) => Date.parse(t) >= first - 86_400_000)));
      },
      () => setError("The server could not load the farm."),
    );
  }, []);

  useEffect(() => {
    if (!farm || !host.current) return;
    scene.current = createScene(host.current, farm.turbines, pick);
    return () => scene.current?.dispose();
  }, [farm]);

  const length = frames?.times.length ?? 0;
  useEffect(() => {
    if (!playing || !length) return;
    const timer = setInterval(() => setStep((s) => (s + Math.max(1, Math.round(speed / 10))) % length), 100);
    return () => clearInterval(timer);
  }, [playing, speed, length]);

  const now = frames ? Date.parse(frames.times[step]) : 0;
  const alerts = useMemo(() => (farm ? active(farm.alerts, now) : []), [farm, now]);

  function pick(id: number) {
    setSelected(id);
  }

  useEffect(() => scene.current?.cover(selected ? 400 : 0), [selected, farm]);

  useEffect(() => {
    if (!selected) return;
    let live = true;
    setDaily(null);
    get<Daily>(`/api/daily/${selected}`).then((d) => live && setDaily(d));
    const flagged = farm?.alerts.find((a) => a.turbine === selected && active([a], now).length);
    if (flagged) setSignal(flagged.signal);
    return () => {
      live = false;
    };
  }, [selected]);

  useEffect(() => {
    if (!farm || !frames) return;
    for (const t of farm.turbines) {
      const s = frames.turbines[t.id];
      const power = s.power[step];
      scene.current?.update(
        t.id,
        {
          rpm: s.rotor_rpm[step] ?? 0,
          heading: s.heading[step] ?? 250,
          alert: alerts.some((a) => a.turbine === t.id),
          selected: selected === t.id,
        },
        `T${t.id} · ${power == null ? "no data" : `${Math.max(0, Math.round(power))} kW`}`,
      );
    }
  }, [farm, frames, step, alerts, selected]);

  const jump = (alert: Alert) => {
    if (!frames) return;
    const i = frames.times.findIndex((t) => Date.parse(t) >= Date.parse(alert.raised) + 86_400_000);
    if (i >= 0 && Date.parse(alert.raised) >= Date.parse(frames.times[0])) {
      setStep(i);
      setPlaying(false);
    }
    setSelected(alert.turbine);
    setSignal(alert.signal);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const series = selected && frames ? frames.turbines[selected] : null;
  const heat: Record<string, number> = {};
  if (series && selected && farm)
    for (const name of Object.keys(PARTS)) {
      const over = excess(series, name, step);
      heat[name] = over == null ? 0 : Math.max(0, over) / farm.limits[selected][name];
    }
  const followed = farm?.alerts.filter((a) => a.logged).length ?? 0;
  const value = (name: string) => series?.[name]?.[step];

  return (
    <main>
      <div className="hill">
        <div ref={host} className="canvas" />
        <header>
          <h1>TurbineWatch</h1>
          <p>Six turbines at Kelmarsh, England, replayed from their own sensor logs.</p>
        </header>
        {error && <p className="error">{error}</p>}
        {frames && (
          <div className="clock">
            <button onClick={() => setPlaying(!playing)}>{playing ? "Pause" : "Play"}</button>
            <time>{moment(frames.times[step])}</time>
            <input type="range" min="0" max={length - 1} value={step} aria-label="Replay time" onChange={(e) => { setPlaying(false); setStep(Number(e.target.value)); }} />
            <select value={speed} aria-label="Replay speed" onChange={(e) => setSpeed(Number(e.target.value))}>
              <option value={6}>1 hour a second</option>
              <option value={36}>6 hours a second</option>
              <option value={144}>1 day a second</option>
            </select>
          </div>
        )}
        {alerts.length > 0 && (
          <div className="banner" role="status">
            {alerts.map((a) => (
              <button key={`${a.turbine}${a.signal}`} onClick={() => jump(a)}>
                Turbine {a.turbine}: {PARTS[a.signal].toLowerCase()} running hot
              </button>
            ))}
          </div>
        )}
        {series && farm && selected && (
          <aside>
            <div className="title">
              <h2>Turbine {selected}</h2>
              <button onClick={() => setSelected(null)}>Close</button>
            </div>
            <p className="now">
              {value("power") ?? "–"} kW · wind {value("wind") ?? "–"} m/s · rotor {value("rotor_rpm") ?? "–"} rpm
            </p>
            <Nacelle heat={heat} picked={signal} onPick={setSignal} />
            <h3>{PARTS[signal]}</h3>
            <p>
              Reads {value(signal) ?? "–"} °C, expected {value(`expected_${signal}`) ?? "–"} °C for this load and weather.
            </p>
            <Chart
              title="Last 3 days, °C: measured (solid) and expected (dashed)"
              labels={[day(Date.parse(frames!.times[Math.max(0, step - 432)])), day(now)]}
              lines={[
                { values: series[signal].slice(Math.max(0, step - 432), step + 1), className: "actual" },
                { values: series[`expected_${signal}`].slice(Math.max(0, step - 432), step + 1), className: "expected" },
              ]}
            />
            {daily?.excess[signal] && (
              <Chart
                title="The whole year: daily degrees above expected, alert line dashed"
                labels={[day(daily.days[0]), day(daily.days[daily.days.length - 1])]}
                lines={[{ values: daily.excess[signal], className: "actual" }]}
                limit={farm.limits[selected][signal]}
                cursor={daily.days.findIndex((d) => d === frames!.times[step].slice(0, 10))}
              />
            )}
          </aside>
        )}
      </div>
      {farm && (
        <section className="record">
          <h2>Every alert in the year, and what the operator logged</h2>
          <p>
            {farm.alerts.length} alerts. {followed || "None"} {followed === 1 ? "was" : "were"} followed within 30 days by a forced outage entry naming the same part.
            {Object.keys(farm.logged_part_faults).length > 0 &&
              ` The log's own part faults that year were: ${Object.entries(farm.logged_part_faults).map(([name, n]) => `${name.toLowerCase()} (${n})`).join(", ")}.`}
          </p>
          <ul>
            {farm.alerts.map((a) => (
              <li key={`${a.turbine}${a.signal}${a.raised}`}>
                <button onClick={() => jump(a)}>
                  <b>Turbine {a.turbine}</b>
                  <span>{PARTS[a.signal]}</span>
                  <span>{day(a.raised)} to {day(a.last)}</span>
                  <span>up to {a.peak.toFixed(1)} °C over</span>
                  <em className={a.logged ? "yes" : ""}>{a.logged ? `Logged: ${a.logged.message}, ${day(a.logged.at)}` : "Nothing logged"}</em>
                </button>
              </li>
            ))}
          </ul>
          <p className="credit">
            Data: Kelmarsh wind farm, Cubico Sustainable Investments, CC BY 4.0. Read from {farm.source === "files" ? "the files in this project" : "TimescaleDB"}.
          </p>
        </section>
      )}
    </main>
  );
}
