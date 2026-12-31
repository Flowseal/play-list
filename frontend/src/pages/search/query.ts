import type { ListItemMetadata } from "@/types/api";

export type Catalog = "modpack" | "steam";
export type SearchOption = {
  kind: "tag" | "category" | "mod" | "version";
  value: string;
  label: string;
  hint?: string;
};
export type Term = SearchOption & { negated?: boolean };
export type Group = { op: "and" | "or"; negated?: boolean; children: (Term | Group)[] };
export type Multi = "providers" | "loaders" | "versions" | "genres" | "modes" | "platforms" | "languages";
export type Numeric = "price" | "discount" | "rating" | "reviews" | "mods" | "downloads";
export type Dates = "released" | "updated";
export type Filters = Partial<
  Record<Multi, string[]> &
    Record<`${Numeric}_${"min" | "max"}`, number> &
    Record<`${Dates}_${"from" | "to"}`, string>
> & {
  author?: string;
  free?: boolean;
  currency?: "RUB" | "KZT";
  expression?: Group;
};
export type SearchState = Filters & { catalog: Catalog; q?: string; sort?: string };

export const providers: Record<string, string> = {
  curseforge: "CurseForge",
  modrinth: "Modrinth",
  ftb: "FTB",
  steam: "Steam",
};

export type SearchCard = Omit<ListItemMetadata, "source_type" | "last_parsed_at"> & {
  url: string;
  provider: string;
  price: string | null;
  discount: number | null;
  region: string | null;
  reviews_count: number | null;
  players: number | null;
  author: string | null;
  loader: string | null;
  version: string | null;
  mod_count: number | null;
  released: string | null;
  updated: string | null;
};

export type Offsets = Record<string, number | string>;
export type SearchResponse = {
  items: SearchCard[];
  offsets: Offsets;
  boundaries: Record<string, number | string>;
  failed: Offsets;
  warnings: string[];
};

// Empty groups are editing affordances. They must not change the result of OR or NOT.
export function activeGroup(group?: Group): Group | undefined {
  if (!group) return;
  const children: Group["children"] = [];
  for (const child of group.children) {
    const next = "op" in child ? activeGroup(child) : child;
    if (next) children.push(next);
  }
  if (children.length) return { ...group, children };
}

function validNode(node: unknown): node is Group | Term {
  if (!node || typeof node !== "object") return false;
  if ("op" in node) {
    return (
      (node.op === "and" || node.op === "or") &&
      "children" in node &&
      Array.isArray(node.children) &&
      node.children.every(validNode)
    );
  }
  return (
    "kind" in node &&
    ["tag", "mod", "category"].includes(String(node.kind)) &&
    "value" in node &&
    typeof node.value === "string" &&
    "label" in node &&
    typeof node.label === "string"
  );
}

export function readQuery(params: URLSearchParams): SearchState {
  const steam = params.get("catalog") === "steam";
  const state: SearchState = { catalog: steam ? "steam" : "modpack" };
  const sort = params.get("sort") || "";
  if ((steam ? ["online", "relevance"] : ["downloads", "updated"]).includes(sort)) state.sort = sort;
  if (params.get("q")) state.q = params.get("q")!.slice(0, 160);
  if (!steam && params.get("author")) state.author = params.get("author")!.slice(0, 100);
  if (steam && params.has("free")) state.free = true;
  if (steam && params.get("currency") === "KZT") state.currency = "KZT";
  const multi: Multi[] = steam
    ? ["genres", "modes", "platforms", "languages"]
    : ["providers", "versions", "loaders"];
  for (const key of multi) {
    const values = params.getAll(key).filter(Boolean);
    if (values.length) state[key] = values;
  }
  const numbers: Numeric[] = steam ? ["price", "discount", "rating", "reviews"] : ["mods", "downloads"];
  for (const key of numbers) {
    for (const end of ["min", "max"] as const) {
      const field = `${key}_${end}` as const;
      const value = params.get(field);
      if (value && Number.isFinite(Number(value))) state[field] = Number(value);
    }
  }
  for (const field of ["released_from", "released_to", "updated_from", "updated_to"] as const) {
    const value = params.get(field);
    if (value && /^\d{4}-\d{2}-\d{2}$/.test(value)) state[field] = value;
  }
  if (params.has("expression")) {
    try {
      const tree: unknown = JSON.parse(params.get("expression")!);
      if (validNode(tree) && "op" in tree) state.expression = tree;
    } catch {
      /* Ignore incomplete links. */
    }
  }
  return state;
}

export function writeQuery(state: SearchState): URLSearchParams {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(state)) {
    if (value == null || value === false || value === "") continue;
    if (Array.isArray(value)) value.forEach((v) => params.append(key, v));
    else params.set(key, typeof value === "object" ? JSON.stringify(value) : String(value));
  }
  return params;
}

export function requestFor(state: SearchState) {
  const q = state.q?.trim() || "";
  const sort = state.catalog === "steam" && state.sort !== "online" ? (q ? "relevance" : "popular") : state.sort;
  return { ...state, q, sort, expression: activeGroup(state.expression) };
}

export function invalidRange(state: SearchState) {
  for (const key of ["price", "discount", "rating", "reviews", "mods", "downloads"] as const) {
    const low = state[`${key}_min`],
      high = state[`${key}_max`];
    const max = key === "discount" || key === "rating" ? 100 : Infinity;
    if (
      [low, high].some((n) => n !== undefined && (n < 0 || n > max || (key !== "price" && !Number.isInteger(n))))
    )
      return "Проверьте границы числовых фильтров";
    if (low !== undefined && high !== undefined && low > high) return "Значение «от» больше значения «до»";
  }
  for (const key of ["released", "updated"] as const) {
    const from = state[`${key}_from`],
      to = state[`${key}_to`];
    if (from && to && from > to) return "Дата начала позже даты окончания";
  }
}
