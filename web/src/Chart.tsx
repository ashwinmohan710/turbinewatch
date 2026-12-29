type Line = { values: (number | null)[]; className: string };
type Props = { title: string; labels: [string, string]; lines: Line[]; cursor?: number; limit?: number };

export function Chart({ title, labels, lines, cursor, limit }: Props) {
  const all = lines.flatMap((l) => l.values.filter((v): v is number => v != null));
  if (limit != null) all.push(limit, 0);
  if (!all.length) return null;
  const low = Math.floor(Math.min(...all));
  const high = Math.ceil(Math.max(...all)) || low + 1;
  const n = lines[0].values.length;
  const x = (i: number) => (i / Math.max(n - 1, 1)) * 320 + 30;
  const y = (v: number) => 96 - ((v - low) / Math.max(high - low, 1)) * 88;
  const path = (values: (number | null)[]) => {
    let out = "";
    let pen = false;
    values.forEach((v, i) => {
      if (v == null) pen = false;
      else {
        out += `${pen ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`;
        pen = true;
      }
    });
    return out;
  };
  return (
    <figure>
      <figcaption>{title}</figcaption>
      <svg viewBox="0 0 356 112" role="img" aria-label={title}>
        <text x="26" y="12">{high}</text>
        <text x="26" y="98">{low}</text>
        {limit != null && <line className="limit" x1="30" x2="350" y1={y(limit)} y2={y(limit)} />}
        {limit != null && <line className="zero" x1="30" x2="350" y1={y(0)} y2={y(0)} />}
        {lines.map((l) => (
          <path key={l.className} className={l.className} d={path(l.values)} />
        ))}
        {cursor != null && <line className="cursor" x1={x(cursor)} x2={x(cursor)} y1="6" y2="98" />}
        <text className="start" x="30" y="110">{labels[0]}</text>
        <text x="350" y="110">{labels[1]}</text>
      </svg>
    </figure>
  );
}
