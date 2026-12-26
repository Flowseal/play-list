import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/Select";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api";
import type { ListSummary, SourceType } from "@/types/api";
import { SlidersHorizontal } from "lucide-react";
import { useEffect, useState } from "react";

const sources = { steam: "Steam", modpack: "Сборки", other: "Другое" };
const isPlayer = (tag: string) => /игрок|кооп|ммо|player|coop|mmo|pvp|pve/i.test(tag);

type FilterProps = {
  query: URLSearchParams;
  onChange: (params: URLSearchParams) => void;
};

function TagOptions({ path, query, onChange }: FilterProps & { path: string }) {
  const [tags, setTags] = useState<string[] | null>();
  useEffect(() => {
    const controller = new AbortController();
    api
      .get<string[]>(path, { signal: controller.signal })
      .then(setTags)
      .catch(() => {
        if (!controller.signal.aborted) setTags(null);
      });
    return () => controller.abort();
  }, [path]);

  if (tags === undefined) return <Skeleton className="h-16" />;
  if (!tags)
    return (
      <p role="alert" className="text-sm text-destructive">
        Не удалось загрузить теги
      </p>
    );
  if (!tags.length) return <p className="text-sm text-muted-foreground">В списке пока нет тегов.</p>;

  return (["player", "genre"] as const).map((group) => {
    const available = tags.filter((tag) => isPlayer(tag) === (group === "player"));
    if (!available.length) return null;
    const selected = query.getAll(group);
    const mode = group + "_mode";
    const title = group === "player" ? "Игроки" : "Жанры";
    return (
      <div key={group} className="space-y-2" role="group" aria-label={title}>
        <div className="flex items-center gap-3 text-sm">
          <span className="font-medium">{title}</span>
          {available.length > 1 && (
            <Select
              className="h-8 text-muted-foreground"
              aria-label={`Условие фильтра «${title}»`}
              value={query.get(mode) ?? "or"}
              onChange={(event) => {
                const next = new URLSearchParams(query);
                if (event.target.value === "and") next.set(mode, "and");
                else next.delete(mode);
                onChange(next);
              }}
            >
              <option value="or">Любой</option>
              <option value="and">Строгое совпадение</option>
            </Select>
          )}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {available.map((tag) => {
            const active = selected.includes(tag);
            return (
              <Button
                key={tag}
                size="sm"
                variant={active ? "secondary" : "outline"}
                aria-pressed={active}
                className="h-auto min-h-8 whitespace-normal wrap-anywhere aria-pressed:border-foreground"
                onClick={() => {
                  const next = new URLSearchParams(query);
                  if (active) next.delete(group, tag);
                  else next.append(group, tag);
                  onChange(next);
                }}
              >
                {tag}
              </Button>
            );
          })}
        </div>
      </div>
    );
  });
}

export function ListFilters({ list, query, onChange }: FilterProps & { list: ListSummary }) {
  const [expanded, setExpanded] = useState(false);
  const source = query.get("source");
  const options = (Object.keys(sources) as SourceType[]).filter((key) => list.source_counts[key] > 0);
  const tagCount = query.getAll("player").length + query.getAll("genre").length;
  const path = `/lists/${list.id}/items/tags${source ? "?source=" + source : ""}`;
  const setSource = (value: string) => {
    const next = new URLSearchParams();
    if (query.has("sort")) next.set("sort", query.get("sort")!);
    if (value) next.set("source", value);
    onChange(next);
  };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {(options.length > 1 || source) && (
          <div className="mr-auto flex w-full flex-wrap gap-1 sm:w-auto" role="group" aria-label="Источник">
            {["", ...options].map((key) => (
              <Button
                key={key}
                variant={(source ?? "") === key ? "secondary" : "ghost"}
                aria-pressed={(source ?? "") === key}
                onClick={() => setSource(key)}
              >
                {key ? sources[key as SourceType] : "Все"}
              </Button>
            ))}
          </div>
        )}
        <Button variant="outline" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          <SlidersHorizontal />
          Фильтры{tagCount ? ` (${tagCount})` : ""}
        </Button>
        <Select
          aria-label="Сортировка"
          value={query.get("sort") ?? "date_added"}
          onChange={(event) => {
            const next = new URLSearchParams(query);
            if (event.target.value === "date_added") next.delete("sort");
            else next.set("sort", event.target.value);
            onChange(next);
          }}
        >
          <option value="date_added">Сначала новые</option>
          <option value="likes">По лайкам</option>
          <option value="rating">По рейтингу</option>
        </Select>
        {!!(tagCount || source) && (
          <Button variant="ghost" onClick={() => setSource("")}>
            Сбросить
          </Button>
        )}
      </div>
      {expanded && <TagOptions key={path + list.items_count} path={path} query={query} onChange={onChange} />}
    </div>
  );
}
