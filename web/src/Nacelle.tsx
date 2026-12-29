import { PARTS } from "./farm.ts";

type Props = { heat: Record<string, number>; picked: string; onPick: (signal: string) => void };

/** Side view of the drive train. Each part is shaded by how far above expectation it runs. */
export function Nacelle({ heat, picked, onPick }: Props) {
  const part = (signal: string, shape: React.ReactNode) => {
    const level = heat[signal] ?? 0;
    return (
      <g
        className={`part ${level >= 1 ? "hot" : ""} ${picked === signal ? "picked" : ""}`}
        style={{ "--heat": `${Math.min(level, 1.2) / 1.2}` } as React.CSSProperties}
        role="button"
        tabIndex={0}
        aria-label={PARTS[signal]}
        onClick={() => onPick(signal)}
        onKeyDown={(e) => e.key === "Enter" && onPick(signal)}
      >
        <title>{PARTS[signal]}</title>
        {shape}
      </g>
    );
  };
  return (
    <svg className="nacelle" viewBox="0 0 360 170" aria-label="Drive train cutaway">
      <path className="shell" d="M58 30H330Q348 30 348 52V122Q348 140 326 140H74Q58 140 58 120Z" />
      <path className="shell" d="M58 52Q14 62 12 84Q14 108 58 118Z" />
      <rect className="shaft" x="52" y="78" width="200" height="12" />
      {part("main_bearing_front", <rect x="72" y="62" width="20" height="44" rx="3" />)}
      {part("main_bearing_rear", <rect x="102" y="62" width="20" height="44" rx="3" />)}
      {part("gear_oil", <path d="M134 52H186L196 70V112H134Z" />)}
      {part("gear_oil_inlet", <rect x="140" y="118" width="48" height="16" rx="3" />)}
      {part("generator_bearing_front", <rect x="212" y="66" width="13" height="36" rx="2" />)}
      {part("stator", <rect x="229" y="54" width="54" height="60" rx="6" />)}
      {part("generator_bearing_rear", <rect x="287" y="66" width="13" height="36" rx="2" />)}
      {part("transformer", <path d="M306 100h34v34h-34zM312 92v8M323 92v8M334 92v8" />)}
      <text x="165" y="44">Gearbox</text>
      <text x="256" y="46">Generator</text>
      <text x="97" y="52">Main shaft</text>
    </svg>
  );
}
