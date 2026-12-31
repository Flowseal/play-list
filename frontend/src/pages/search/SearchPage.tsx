import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/Select";
import { useStoreValue } from "@/hooks/useStoreValue";
import { rootStore } from "@/stores/root-store";
import { Search, SlidersHorizontal, X } from "lucide-react";
import { Dialog } from "radix-ui";
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import { useOptions } from "./useOptions";
import { useListActions } from "./useListActions";
import { SearchFilters } from "./SearchFilters";
import { GroupDialog } from "./ExpressionEditor";
import { SearchResults } from "./SearchResults";
import { invalidRange, readQuery, requestFor, writeQuery, type Catalog, type SearchState } from "./query";

function Results({
  query,
  userId,
  actions,
}: {
  query: string;
  userId?: string;
  actions: ReturnType<typeof useListActions>;
}) {
  const [submitted, setSubmitted] = useState(query);
  useEffect(() => {
    if (submitted === query) return;
    const timer = window.setTimeout(() => {
      window.scrollTo({ top: 0, behavior: "instant" });
      setSubmitted(query);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [query, submitted]);
  return <SearchResults key={submitted} query={submitted} userId={userId} actions={actions} />;
}

export function SearchPage() {
  const userId = useStoreValue(() => rootStore.sessionStore.user?.id);
  return <CatalogSearch key={userId} userId={userId} />;
}

function CatalogSearch({ userId }: { userId?: string }) {
  const actions = useListActions();
  const [params, setParams] = useSearchParams();
  const state = readQuery(params);
  const steam = state.catalog === "steam";
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const options = useOptions(steam ? "tag" : "facets");
  const { catalog, q, sort, ...filters } = state;
  const filterCount = Object.keys(filters).length;
  const update = (patch: Partial<SearchState>) => {
    setParams(writeQuery({ ...state, ...patch }), { replace: true, preventScrollReset: true, flushSync: true });
  };
  const changeCatalog = (catalog: Catalog) => {
    if (catalog === state.catalog) return;
    setParams(writeQuery({ catalog }));
    window.scrollTo(0, 0);
  };
  useEffect(() => {
    if (userId) void rootStore.listsStore.loadLists();
  }, [userId]);
  const error = invalidRange(state);
  const query = requestFor(state);
  const reset = (
    <Button
      size="sm"
      variant="ghost"
      className="text-muted-foreground -mr-2"
      disabled={!filterCount}
      onClick={() => setParams(writeQuery({ catalog, q, sort }), { replace: true, flushSync: true })}
    >
      Сбросить
    </Button>
  );
  const controls = (
    <SearchFilters
      key={catalog}
      state={state}
      update={update}
      options={options}
      editGroups={() => setEditing(true)}
    />
  );
  return (
    <section className="space-y-5 md:space-y-6">
      <header className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <h1 className="text-2xl font-semibold md:text-3xl">Поиск</h1>
        <div className="bg-muted inline-flex rounded-xl p-1" role="group" aria-label="Каталог">
          {(["modpack", "steam"] as const).map((key) => (
            <Button
              key={key}
              variant="ghost"
              aria-pressed={catalog === key}
              className="text-muted-foreground h-8 px-4 aria-pressed:bg-background aria-pressed:text-foreground aria-pressed:shadow-xs"
              onClick={() => changeCatalog(key)}
            >
              {key === "steam" ? "Steam" : "Сборки"}
            </Button>
          ))}
        </div>
      </header>
      <div className="grid min-w-0 items-start gap-6 xl:grid-cols-[17rem_minmax(0,1fr)] 2xl:gap-9">
        <aside className="sticky top-5 hidden max-h-[calc(100dvh-2.5rem)] overflow-y-auto overscroll-contain border-r pr-5 pb-6 xl:block">
          <div className="flex h-10 items-center justify-between">
            <h2 className="font-semibold">Фильтры</h2>
            {reset}
          </div>
          {controls}
        </aside>
        <div className="min-w-0 space-y-5">
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <div className="relative min-w-0 basis-full sm:flex-1">
              <Search aria-hidden className="text-muted-foreground absolute top-3 left-3.5 size-4" />
              <Input
                type="text"
                role="searchbox"
                maxLength={160}
                className="h-10 px-10"
                aria-label={steam ? "Название игры" : "Название сборки"}
                placeholder={steam ? "Найти игру в Steam" : "Найти сборку Minecraft"}
                value={q ?? ""}
                onChange={(event) => update({ q: event.target.value })}
              />
              {q && (
                <Button
                  aria-label="Очистить поиск"
                  size="icon-sm"
                  variant="ghost"
                  className="absolute top-1 right-1"
                  onClick={() => update({ q: "" })}
                >
                  <X />
                </Button>
              )}
            </div>
            <Dialog.Root
              open={open || editing}
              onOpenChange={(next) => (editing ? setEditing(false) : setOpen(next))}
            >
              <Dialog.Trigger asChild>
                <Button variant="outline" aria-label="Фильтры" className="h-10 xl:hidden">
                  <SlidersHorizontal />
                  <span className="hidden min-[380px]:inline">Фильтры</span>
                  {filterCount > 0 && <span>{filterCount}</span>}
                </Button>
              </Dialog.Trigger>
              <Dialog.Portal>
                <Dialog.Overlay className="bg-overlay fixed inset-0 z-40" />
                {editing ? (
                  <GroupDialog
                    group={state.expression}
                    steam={steam}
                    options={options}
                    change={(expression) => update({ expression })}
                    close={() => setEditing(false)}
                  />
                ) : (
                  <Dialog.Content
                    className="bg-background fixed inset-y-0 left-0 z-50 flex w-[min(100vw,24rem)] flex-col"
                    aria-describedby={undefined}
                  >
                    <div className="flex items-center justify-between gap-2 border-b px-5 py-3">
                      <Dialog.Title className="mr-auto text-lg font-semibold">Фильтры</Dialog.Title>
                      {reset}
                      <Dialog.Close asChild>
                        <Button size="icon" variant="ghost" aria-label="Закрыть">
                          <X />
                        </Button>
                      </Dialog.Close>
                    </div>
                    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5">{controls}</div>
                    <div className="border-t p-4">
                      {error && (
                        <p role="alert" className="text-destructive mb-2 text-sm">
                          {error}
                        </p>
                      )}
                      <Dialog.Close asChild>
                        <Button disabled={!!error} className="w-full">
                          Показать результаты
                        </Button>
                      </Dialog.Close>
                    </div>
                  </Dialog.Content>
                )}
              </Dialog.Portal>
            </Dialog.Root>
            <div className="grid min-w-0 flex-1 sm:flex-none">
              <Select
                className="h-10"
                aria-label="Сортировка"
                value={query.sort ?? "popular"}
                onChange={(event) => update({ sort: event.target.value })}
              >
                {steam ? (
                  <>
                    {q?.trim() ? (
                      <option value="relevance">По релевантности</option>
                    ) : (
                      <option value="popular">Лидеры продаж</option>
                    )}
                    <option value="online">По онлайну</option>
                  </>
                ) : (
                  <>
                    <option value="popular">Популярное сейчас</option>
                    <option value="updated">Недавно обновлены</option>
                    <option value="downloads">По скачиваниям</option>
                  </>
                )}
              </Select>
            </div>
          </div>
          {error ? (
            <p role="alert" className="text-destructive text-sm">
              {error}
            </p>
          ) : (
            <Results key={catalog} query={JSON.stringify(query)} userId={userId} actions={actions} />
          )}
        </div>
      </div>
    </section>
  );
}
