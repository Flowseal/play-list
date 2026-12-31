import type { Offsets, SearchCard, SearchResponse } from "./query";

export type Feed = {
  cards: SearchCard[];
  offsets?: Offsets;
  failed: Offsets;
  warnings: string[];
  error?: string;
  buffered?: { items: SearchCard[]; offsets: Offsets; boundaries: Record<string, number> };
};

export function appendPage(previous: Feed, page: SearchResponse, sort?: string): Feed {
  const seen = new Set(previous.cards.map((card) => card.url));
  const pending = [...(previous.buffered?.items ?? []), ...page.items].filter((card) => {
    if (seen.has(card.url)) return false;
    seen.add(card.url);
    return true;
  });
  const result: Feed = {
    cards: previous.cards,
    offsets: page.offsets,
    failed: { ...previous.failed, ...page.failed },
    warnings: [...new Set([...previous.warnings, ...page.warnings])],
  };
  if (sort !== "updated" && sort !== "downloads") {
    // The server interleaves provider recommendations. Steam has its own global rank.
    result.cards = [...previous.cards, ...pending];
    return result;
  }

  // Merge descending streams without reordering cards the user has already seen.
  // Stop when one source needs another batch before we can compare the next row.
  const rank = (card: SearchCard) =>
    sort === "downloads" ? (card.modpack_downloads ?? -1) : Date.parse(card.updated ?? "") || 0;
  pending.sort((a, b) => rank(b) - rank(a));
  const offsets = { ...previous.buffered?.offsets, ...page.offsets };
  const bounds = { ...previous.buffered?.boundaries };
  for (const key of Object.keys(page.offsets)) {
    const value = page.boundaries[key];
    bounds[key] = typeof value === "number" ? value : value ? Date.parse(value) : Infinity;
  }
  const threshold = Math.max(-Infinity, ...Object.values(bounds));
  const split = pending.findIndex((card) => rank(card) < threshold);
  const emit = split < 0 ? pending.length : split;
  result.cards = [...previous.cards, ...pending.slice(0, emit)];
  result.buffered = { items: pending.slice(emit), offsets: {}, boundaries: {} };
  result.offsets = {};
  for (const [key, value] of Object.entries(offsets)) {
    if (bounds[key] === threshold) result.offsets[key] = value;
    else {
      result.buffered.offsets[key] = value;
      result.buffered.boundaries[key] = bounds[key];
    }
  }
  return result;
}
