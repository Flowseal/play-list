import type { ListSummary, SourceType } from "@/types/api";

const palettes = {
  steam: [214, 48],
  modpack: [159, 67],
  other: [32, 11],
} satisfies Record<SourceType, [number, number]>;

function seededRandom(name: string) {
  let seed = 2166136261;
  for (const char of name.normalize("NFC")) {
    seed = Math.imul(seed ^ char.codePointAt(0)!, 16777619);
  }
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

// A diagonal stop at 20% of a gradient covers less than 20% of a 2:1 cover.
// Invert the projected area of the two triangular ends and the centre strip.
function positionForArea(share: number, angle: number) {
  const radians = (angle * Math.PI) / 180;
  const x = 2 * Math.abs(Math.sin(radians));
  const y = Math.abs(Math.cos(radians));
  const [short, long] = [Math.min(x, y), Math.max(x, y)];
  const tail = Math.min(share, 1 - share);
  const distance = tail < short / (2 * long) ? Math.sqrt(2 * short * long * tail) : long * tail + short / 2;
  const position = distance / (long + short);
  return 100 * (share > 0.5 ? 1 - position : position);
}

export function listGradient({ name, source_counts }: Pick<ListSummary, "name" | "source_counts">) {
  const random = seededRandom(name);
  const angle = 33 + Math.floor(random() * 25) + 90 * Math.floor(random() * 4);
  const sources = (Object.keys(palettes) as SourceType[]).filter((key) => source_counts[key] > 0);
  const total = sources.reduce((sum, key) => sum + source_counts[key], 0);
  if (!total) sources.push("other");

  // Give each source a single continuous tone. Shade the whole cover separately
  // so touching sources never reset from light to dark at their shared edge.
  const colors = sources.map((source) => {
    const [hue, saturation] = palettes[source];
    const h = Math.round(hue + random() * 18 - 9);
    return `hsl(${h} ${saturation}% ${Math.round(42 + random() * 12)}%)`;
  });
  const stops: string[] = [];
  if (sources.length === 1) {
    const [hue, saturation] = palettes[sources[0]];
    stops.push(`hsl(${hue + 9} ${saturation}% 27%) 0%`, `${colors[0]} 100%`);
  } else {
    let count = 0;
    const edges = [
      0,
      ...sources.map((key) => {
        count += source_counts[key];
        return positionForArea(count / total, angle);
      }),
    ];
    for (let i = 1; i < edges.length - 1; i++) {
      const centre = edges[i];
      const left = (centre - edges[i - 1]) * (i === 1 ? 1 : 0.5);
      const right = (edges[i + 1] - centre) * (i === sources.length - 1 ? 1 : 0.5);
      const blend = Math.min(left, right);
      stops.push(`${colors[i - 1]} ${centre - blend}%`, `${colors[i]} ${centre + blend}%`);
    }
  }

  return [
    `linear-gradient(${angle}deg, #081728ad, transparent 70%, #ffffff38)`,
    `linear-gradient(${angle}deg in oklab, ${stops.join(", ")})`,
  ].join(", ");
}

const plural = new Intl.PluralRules("ru");
export function itemCount(count: number) {
  const form = plural.select(count);
  return `${count.toLocaleString("ru")} ${form === "one" ? "запись" : form === "few" ? "записи" : "записей"}`;
}
