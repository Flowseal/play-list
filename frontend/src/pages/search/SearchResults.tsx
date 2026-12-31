import { EntryCard } from "@/components/lists/EntryCard";
import { ListNameModal } from "@/components/lists/ListNameModal";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useStoreValue } from "@/hooks/useStoreValue";
import { api, ApiError } from "@/lib/api";
import { RoutePath } from "@/routes";
import { rootStore } from "@/stores/root-store";
import type { ListSummary } from "@/types/api";
import { Check, ChevronDown, ListPlus, Plus, RotateCw } from "lucide-react";
import { DropdownMenu } from "radix-ui";
import { useEffect, useRef, useState } from "react";
import { preload } from "react-dom";
import { Link } from "react-router";
import { Virtuoso } from "react-virtuoso";
import type { useListActions } from "./useListActions";
import { appendPage, type Feed } from "./feed";
import { providers, type Offsets, type SearchCard, type SearchResponse } from "./query";

const store = rootStore.listsStore;
type Membership = Record<string, string[]>;
const date = (value: string) => value.split("-").reverse().join(".");

function SaveMenu({
  lists,
  saved,
  pending,
  create,
  save,
}: {
  lists: ListSummary[];
  saved?: string[];
  pending: boolean;
  create: () => void;
  save: (id: string) => void;
}) {
  const savedNames = lists.filter((list) => saved?.includes(list.id)).map((list) => list.name);
  return (
    <>
      {savedNames.length > 0 && (
        <span className="text-muted-foreground line-clamp-2 min-w-0 text-[13px] wrap-anywhere" role="status">
          Уже в {savedNames.map((name) => `«${name}»`).join(", ")}
        </span>
      )}
      <DropdownMenu.Root>
        <DropdownMenu.Trigger asChild>
          <Button variant="outline" className="ml-auto" disabled={pending || !saved}>
            <ListPlus />
            {pending ? "Добавляем…" : "В список"}
            <ChevronDown />
          </Button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content
            align="end"
            sideOffset={6}
            collisionPadding={10}
            className="bg-popover text-popover-foreground z-50 max-h-[min(22rem,var(--radix-dropdown-menu-content-available-height))] w-[min(18rem,88vw)] overflow-y-auto rounded-xl p-1.5 shadow-lg shadow-overlay/25 ring-1 ring-border"
          >
            {lists.map((list) => (
              <DropdownMenu.Item
                key={list.id}
                onSelect={() => save(list.id)}
                disabled={saved?.includes(list.id)}
                className="flex items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-sm wrap-anywhere outline-none data-highlighted:bg-accent data-disabled:text-muted-foreground"
              >
                {list.name}
                {saved?.includes(list.id) && (
                  <Check aria-label="Уже добавлено" className="text-success size-4 shrink-0" />
                )}
              </DropdownMenu.Item>
            ))}
            {lists.length > 0 && <DropdownMenu.Separator className="bg-border my-1 h-px" />}
            <DropdownMenu.Item
              onSelect={create}
              className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm outline-none data-highlighted:bg-accent"
            >
              <Plus className="size-4" />
              Новый список
            </DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
    </>
  );
}

function Result({ card, children }: { card: SearchCard; children: React.ReactNode }) {
  const steam = card.provider === "steam";
  if (card.images[0]) preload(card.images[0], { as: "image", fetchPriority: "high" });
  return (
    <div className="pb-5">
      <EntryCard
        besideFilters
        url={card.url}
        metadata={{ ...card, source_type: steam ? "steam" : "modpack" }}
        byline={
          <>
            {card.author && <span className="truncate">{card.author}</span>}
            {card.loader && <span>{card.loader}</span>}
            {card.version && <span className="truncate">{card.version}</span>}
            {card.updated ? (
              <span>Обновлено {date(card.updated)}</span>
            ) : (
              card.released && <time dateTime={card.released}>{date(card.released)}</time>
            )}
          </>
        }
        details={
          <>
            {card.mod_count != null && <span>Модов: {card.mod_count.toLocaleString("ru")}</span>}
            {card.reviews_count != null && <span>Всего: {card.reviews_count.toLocaleString("ru")}</span>}
            {card.players != null && <span>В игре: {card.players.toLocaleString("ru")}</span>}
          </>
        }
      >
        <div className="col-span-full flex min-w-0 flex-wrap items-center gap-2 self-end px-4 @xl:col-span-1 @xl:px-5 @xl:pb-5">
          {card.price && (
            <div className="mr-auto flex flex-wrap items-baseline gap-2 font-semibold">
              {!!card.discount && <span className="text-success text-sm">−{card.discount}%</span>}
              {card.price}
              {card.region === "KZ" && (
                <span className="text-muted-foreground text-xs font-medium" title="Цена в Казахстане">
                  KZ
                </span>
              )}
            </div>
          )}
          {children}
        </div>
      </EntryCard>
    </div>
  );
}

function membership(urls: string[], signal: AbortSignal) {
  return api.post<{ lists_by_url: Membership }>("/lists/membership", { urls }, { signal });
}

const hasKeys = (data?: Offsets) => data != null && Object.keys(data).length > 0;

export function SearchResults({
  query,
  userId,
  actions,
}: {
  query: string;
  userId?: string;
  actions: ReturnType<typeof useListActions>;
}) {
  const { pending, errors, save, added } = actions;
  const [feed, setFeed] = useState<Feed>({ cards: [], failed: {}, warnings: [] });
  const [saved, setSaved] = useState<Membership>({});
  const [membershipError, setMembershipError] = useState(false);
  const [creating, setCreating] = useState<string>();
  const allLists = useStoreValue(() => store.lists);
  const lists = allLists.filter((list) => list.owner_id === userId);
  const listError = useStoreValue(() => store.error);
  const isCreating = useStoreValue(() => store.isCreatingList);
  const [nearEnd, setNearEnd] = useState(true);
  const [paused, setPaused] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const sentinel = useRef<HTMLDivElement>(null);
  const more = feed.offsets === undefined || hasKeys(feed.offsets);
  const loading = more && (nearEnd || retrying) && !paused && !feed.error;

  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setNearEnd(entry.isIntersecting), {
      rootMargin: "700px",
    });
    observer.observe(sentinel.current!);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!loading) return;
    const controller = new AbortController();
    const { signal } = controller;
    const timer = window.setTimeout(
      async () => {
        try {
          const request = JSON.parse(query);
          const page = await api.post<SearchResponse>(
            "/search",
            { query: request, offsets: feed.offsets },
            { signal },
          );
          if (signal.aborted) return;
          setRetrying(false);
          setFeed((previous) => appendPage(previous, page, request.sort));
        } catch (error) {
          if (!signal.aborted)
            setFeed((previous) => ({
              ...previous,
              error:
                error instanceof ApiError && error.status === 422
                  ? "Проверьте параметры фильтров"
                  : "Не удалось загрузить результаты",
            }));
        }
      },
      feed.offsets ? 180 : 0,
    );
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [loading, feed.offsets, query]);

  // Membership is private and independent of the public search response.
  // Check each new batch once, without re-reading all of the user's lists.
  const [checked, setChecked] = useState(0);
  const batch = feed.cards.slice(checked, checked + 100);
  const urls = JSON.stringify(batch.map((card) => card.url));
  useEffect(() => {
    if (!userId || urls === "[]" || membershipError) return;
    const controller = new AbortController();
    const keys: string[] = JSON.parse(urls);
    membership(keys, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setSaved((previous) => ({
          ...Object.fromEntries(keys.map((url) => [url, result.lists_by_url[url] || []])),
          ...previous,
        }));
        setChecked((n) => n + keys.length);
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setMembershipError(true);
      });
    return () => controller.abort();
  }, [userId, urls, membershipError]);

  const failed = Object.keys(feed.failed)
    .map((key) => providers[key])
    .join(", ");
  const retry = (
    <Button
      variant="outline"
      size="sm"
      onClick={() => {
        setPaused(false);
        setRetrying(true);
        setFeed((prev) => ({
          ...prev,
          error: undefined,
          offsets: prev.offsets && { ...prev.offsets, ...prev.failed },
          failed: {},
        }));
      }}
    >
      <RotateCw />
      Повторить
    </Button>
  );
  return (
    <div className="min-w-0">
      {(failed || feed.warnings.length > 0) && (
        <div role="status" className="text-muted-foreground mb-4 flex flex-wrap items-center gap-2 text-sm">
          {failed && `Недоступно: ${failed}`}
          {feed.warnings.map((w) => (
            <span key={w}>{w}</span>
          ))}
          {failed && retry}
        </div>
      )}
      {userId && (listError || membershipError) && (
        <Button
          className="mb-3"
          variant="outline"
          onClick={() => {
            void store.loadLists();
            setMembershipError(false);
          }}
        >
          Повторить загрузку списков
        </Button>
      )}
      {feed.cards.length > 0 && (
        <Virtuoso
          data={feed.cards}
          useWindowScroll
          defaultItemHeight={420}
          increaseViewportBy={600}
          computeItemKey={(_, card) => card.url}
          itemContent={(_, card) => (
            <Result card={card}>
              {errors[card.url] && (
                <span role="alert" className="text-destructive text-sm">
                  {errors[card.url]}
                </span>
              )}
              {userId ? (
                <SaveMenu
                  lists={lists}
                  pending={pending.has(card.url)}
                  saved={saved[card.url] && [...saved[card.url], ...(added[card.url] ?? [])]}
                  create={() => setCreating(card.url)}
                  save={(id) => void save(card.url, id)}
                />
              ) : (
                <Button asChild variant="outline" className="ml-auto">
                  <Link to={RoutePath.Auth}>Войти и добавить</Link>
                </Button>
              )}
            </Result>
          )}
        />
      )}
      <div ref={sentinel} className="min-h-px">
        {feed.error && (
          <div role="alert" className="flex items-center justify-center gap-3 text-sm">
            {feed.error}
            {retry}
          </div>
        )}
        {more &&
          !feed.error &&
          (feed.offsets ? (
            <div className="text-muted-foreground flex items-center justify-center gap-3 text-sm" role="status">
              {paused ? "Поиск приостановлен" : "Ищем совпадения…"}
              <Button size="sm" variant="ghost" onClick={() => setPaused(!paused)}>
                {paused ? "Продолжить" : "Остановить"}
              </Button>
            </div>
          ) : (
            <Skeleton className="h-[400px] w-full rounded-xl" />
          ))}
        {!more && !feed.cards.length && !failed && (
          <p role="status" className="text-muted-foreground py-12 text-center">
            Ничего не найдено. Попробуйте изменить условия.
          </p>
        )}
      </div>
      {creating && (
        <ListNameModal
          title="Новый список"
          submitLabel="Создать и добавить"
          initialName=""
          isSubmitting={isCreating || pending.has(creating)}
          onClose={() => setCreating(undefined)}
          onSubmit={async (name) => {
            if (isCreating || pending.has(creating) || !(await store.createList(name))) return false;
            const id = store.myLists[0]?.id;
            if (id) await save(creating, id);
            return true;
          }}
        />
      )}
    </div>
  );
}
