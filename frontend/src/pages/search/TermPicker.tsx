import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { Check, CircleMinus, Plus, Search, X } from "lucide-react";
import { Popover } from "radix-ui";
import { useRef, useState } from "react";
import type { SearchOption, Term } from "./query";
import { useOptions, type Options } from "./useOptions";

type Props = {
  options: Options;
  selected: Term[];
  choose: (item: Term) => void;
  type: "version" | "steam" | "modpack";
};

const placeholders = { version: "Найти версию", steam: "Найти тег", modpack: "Категория или мод" };

function rank(item: SearchOption, text: string) {
  return Math.min(
    ...[item.label, item.hint].map((s) => {
      const value = s?.toLowerCase();
      return value === text ? 0 : value?.startsWith(text) ? 1 : value?.includes(text) ? 2 : 3;
    }),
  );
}

export function TermPicker({ type, options, selected, choose }: Props) {
  const versions = type === "version";
  const [text, setText] = useState("");
  const [open, setOpen] = useState(versions);
  const input = useRef<HTMLInputElement>(null);
  const results = useRef<HTMLDivElement>(null);
  const query = text.trim().toLowerCase();
  const mods = useOptions("mod", open && type === "modpack" ? text : "");
  const kind = versions ? "version" : type === "steam" ? "tag" : "category";
  const local = options.items?.filter((item) => item.kind === kind && rank(item, query) < 3) ?? [];
  const matches = [...local, ...(mods.items ?? [])].sort((a, b) => rank(a, query) - rank(b, query));
  const pending = (!options.items && !options.error) || (!mods.wait && !mods.items && !mods.error);
  const error = options.error ? options : mods.error ? mods : null;
  const pick = (option: SearchOption, exclude = false) => {
    const { kind, value, label } = option;
    choose(exclude ? { kind, value, label, negated: true } : { kind, value, label });
    if (!versions) {
      input.current?.focus({ preventScroll: true });
      setText("");
      setOpen(false);
    }
  };
  const field = (
    <div className="relative">
      <Search aria-hidden className="text-muted-foreground absolute top-2.5 left-2.5 size-4" />
      <Input
        ref={input}
        value={text}
        placeholder={placeholders[type]}
        aria-label={placeholders[type]}
        className="pl-8"
        maxLength={100}
        autoComplete="off"
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onChange={(event) => {
          setText(event.target.value);
          setOpen(true);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter" && open && matches.length && !event.nativeEvent.isComposing) {
            event.preventDefault();
            pick(matches[0]);
          }
        }}
      />
    </div>
  );
  const list = (
    <div
      key={query}
      ref={results}
      data-suggestions
      className="max-h-56 overflow-y-auto overscroll-contain text-sm"
    >
      {matches.map((item) => {
        const chosen = selected.find((v) => v.kind === item.kind && v.value === item.value);
        return (
          <div className="flex items-center gap-1" key={item.kind + item.value}>
            <button
              type="button"
              data-option
              aria-pressed={!!chosen && !chosen.negated}
              className="flex min-h-9 min-w-0 flex-1 items-center justify-between gap-1 rounded-lg px-2 py-2 text-left hover:bg-accent focus-visible:outline-offset-[-2px]"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => pick(item)}
            >
              <span className="min-w-0 wrap-anywhere">
                {item.label}
                {item.hint && item.hint !== item.label && (
                  <span className="text-muted-foreground block text-xs">{item.hint}</span>
                )}
              </span>
              {chosen && !chosen.negated && <Check className="size-4 shrink-0" />}
            </button>
            {!versions && (
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Исключить ${item.label}`}
                title={`Исключить ${item.label}`}
                aria-pressed={!!chosen?.negated}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => pick(item, true)}
                className="text-muted-foreground hover:text-destructive aria-pressed:text-destructive focus-visible:outline-offset-[-2px]"
              >
                <CircleMinus />
              </Button>
            )}
          </div>
        );
      })}
      {pending && (
        <p className="text-muted-foreground p-2" role="status">
          {type === "modpack" && !mods.wait ? "Ищем моды…" : "Загрузка…"}
        </p>
      )}
      {error && (
        <Button size="sm" variant="ghost" onClick={error.retry}>
          Повторить загрузку
        </Button>
      )}
      {!matches.length && !pending && !error && (
        <p className="text-muted-foreground p-2" role="status">
          {type === "modpack" && mods.wait ? "Введите ещё один символ для поиска модов" : "Совпадений нет"}
        </p>
      )}
    </div>
  );
  return (
    <div
      className="min-w-0"
      onKeyDown={(event) => {
        if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
        event.preventDefault();
        setOpen(true);
        const items = Array.from(results.current?.querySelectorAll<HTMLButtonElement>("[data-option]") ?? []);
        const index = items.indexOf(event.target as HTMLButtonElement);
        const next = index + (event.key === "ArrowDown" ? 1 : -1);
        if (next < 0) input.current?.focus();
        else items[next]?.focus();
      }}
    >
      {versions ? (
        <>
          {field}
          {list}
        </>
      ) : (
        <Popover.Root open={open} onOpenChange={setOpen}>
          <Popover.Anchor asChild>{field}</Popover.Anchor>
          <Popover.Portal>
            <Popover.Content
              align="start"
              sideOffset={4}
              collisionPadding={10}
              aria-label="Подсказки"
              onOpenAutoFocus={(event) => event.preventDefault()}
              onCloseAutoFocus={(event) => event.preventDefault()}
              onInteractOutside={(event) => {
                if (event.target === input.current) event.preventDefault();
              }}
              className="bg-popover text-popover-foreground z-[60] max-h-[var(--radix-popover-content-available-height)] w-[var(--radix-popover-trigger-width)] overflow-auto rounded-xl p-1 shadow-lg shadow-overlay/25 ring-1 ring-border"
            >
              {list}
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>
      )}
    </div>
  );
}

export function VersionPicker({
  options,
  selected,
  choose,
}: {
  options: Options;
  selected: string[];
  choose: (value: string) => void;
}) {
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <Button size="sm" variant="outline">
          <Plus />
          Выбрать версию
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={6}
          collisionPadding={12}
          aria-label="Версия"
          className="bg-popover text-popover-foreground z-[60] max-h-[var(--radix-popover-content-available-height)] w-[min(19rem,90vw)] overflow-auto rounded-xl p-1.5 shadow-lg shadow-overlay/25 ring-1 ring-border"
        >
          <TermPicker
            type="version"
            options={options}
            selected={selected.map((value) => ({ kind: "version", value, label: value }))}
            choose={(item) => choose(item.value)}
          />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

export function TermChips({ items, change }: { items: Term[]; change: (index: number, value?: Term) => void }) {
  if (!items.length) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map((item, index) => {
        const action = item.negated ? "Включить" : "Исключить";
        return (
          <span
            key={item.kind + item.value + index}
            className={cn(
              "inline-flex min-w-0 max-w-full items-stretch rounded-lg text-[13px] font-medium",
              item.negated ? "bg-destructive/10 text-destructive" : "bg-secondary text-secondary-foreground",
            )}
          >
            <button
              type="button"
              className="min-w-0 rounded-l-lg py-1.5 pr-1 pl-2.5 text-left wrap-anywhere hover:underline"
              aria-label={`${action} ${item.label}`}
              title={`${action} ${item.label}`}
              onClick={() => change(index, { ...item, negated: !item.negated })}
            >
              {item.negated && "Без "}
              {item.label}
            </button>
            <button
              type="button"
              aria-label={`Убрать ${item.label}`}
              onClick={() => change(index)}
              className="grid min-w-7 shrink-0 place-items-center rounded-r-lg hover:bg-foreground/10"
            >
              <X className="size-3.5" />
            </button>
          </span>
        );
      })}
    </div>
  );
}
