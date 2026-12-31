import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/Select";
import { ChevronDown, X } from "lucide-react";
import { useState, type ReactNode } from "react";
import { ExpressionEditor } from "./ExpressionEditor";
import { VersionPicker } from "./TermPicker";
import type { Options } from "./useOptions";
import type { Dates, Filters, Multi, Numeric, SearchState } from "./query";

const choices = {
  providers: { curseforge: "CurseForge", modrinth: "Modrinth", ftb: "FTB" },
  loaders: { forge: "Forge", neoforge: "NeoForge", fabric: "Fabric", quilt: "Quilt" },
  modes: { single: "Одиночная игра", coop: "Кооператив", multi: "Мультиплеер" },
  platforms: { windows: "Windows", mac: "macOS", linux: "Linux" },
  genres: {
    19: "Экшен",
    21: "Приключения",
    122: "Ролевые игры",
    9: "Стратегии",
    492: "Инди",
    599: "Симуляторы",
    701: "Спорт",
    699: "Гонки",
    597: "Казуальные",
    128: "ММО",
  },
  languages: {
    russian: "Русский",
    english: "Английский",
    ukrainian: "Украинский",
    german: "Немецкий",
    french: "Французский",
    italian: "Итальянский",
    spanish: "Испанский",
    latam: "Испанский (Лат. Америка)",
    schinese: "Китайский (упр.)",
    tchinese: "Китайский (традиц.)",
    japanese: "Японский",
    koreana: "Корейский",
    portuguese: "Португальский",
    brazilian: "Португальский (Бразилия)",
    polish: "Польский",
    turkish: "Турецкий",
    czech: "Чешский",
    dutch: "Нидерландский",
    swedish: "Шведский",
    finnish: "Финский",
    danish: "Датский",
    norwegian: "Норвежский",
    hungarian: "Венгерский",
    romanian: "Румынский",
    thai: "Тайский",
    vietnamese: "Вьетнамский",
    greek: "Греческий",
    arabic: "Арабский",
    bulgarian: "Болгарский",
  },
};

type Props = {
  editGroups: () => void;
  state: SearchState;
  update: (patch: Filters) => void;
  options: Options;
};

function Section({
  title,
  children,
  expanded = true,
}: {
  title: string;
  children: ReactNode;
  expanded?: boolean;
}) {
  const [open, setOpen] = useState(expanded);
  return (
    <section className="py-3">
      <button
        type="button"
        className="flex min-h-8 w-full items-center justify-between text-left text-sm font-medium"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {title}
        <ChevronDown className={`text-muted-foreground size-4 ${open ? "" : "-rotate-90"}`} />
      </button>
      {open && <div className="space-y-3 pt-2">{children}</div>}
    </section>
  );
}

function Range({
  label,
  start,
  end,
  onChange,
  date = false,
  max,
  step = 1,
}: {
  label: string;
  start?: string | number;
  end?: string | number;
  date?: boolean;
  onChange: (end: boolean, value: string) => void;
  max?: number;
  step?: number;
}) {
  return (
    <fieldset className="min-w-0 space-y-1.5">
      <legend className="text-muted-foreground text-[13px]">{label}</legend>
      <div className={date ? "space-y-2" : "grid grid-cols-2 gap-2"}>
        {["От", "До"].map((caption, i) => (
          <label key={caption} className="flex items-center gap-2 text-sm">
            {date && <span className="w-6 shrink-0">{caption}</span>}
            <Input
              type={date ? "date" : "number"}
              min={date ? undefined : 0}
              max={max}
              step={step}
              value={(i ? end : start) ?? ""}
              placeholder={caption}
              aria-label={`${label}, ${caption.toLowerCase()}`}
              onChange={(event) => onChange(!!i, event.target.value)}
            />
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function SearchFilters({ state, update, options, editGroups }: Props) {
  const steam = state.catalog === "steam";
  const toggle = (field: Multi, id: string) => {
    const current = state[field] ?? [];
    update({ [field]: current.includes(id) ? current.filter((v) => v !== id) : [...current, id] });
  };
  const checklist = (field: keyof typeof choices) => (
    <div className={field === "languages" ? "max-h-52 overflow-y-auto" : "flex flex-wrap gap-x-4 gap-y-1"}>
      {Object.entries(choices[field]).map(([value, name]) => (
        <label key={value} className="flex min-h-8 cursor-pointer items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="size-4"
            checked={state[field]?.includes(value) ?? false}
            onChange={() => toggle(field, value)}
          />
          {name}
        </label>
      ))}
    </div>
  );
  const range = (field: Numeric, label: string) => (
    <Range
      label={label}
      start={state[`${field}_min`]}
      end={state[`${field}_max`]}
      max={field === "rating" || field === "discount" ? 100 : undefined}
      step={field === "price" ? 0.01 : 1}
      onChange={(end, value) => update({ [`${field}_${end ? "max" : "min"}`]: value ? Number(value) : undefined })}
    />
  );
  const dates = (field: Dates, label: string) => (
    <Range
      date
      label={label}
      start={state[`${field}_from`]}
      end={state[`${field}_to`]}
      onChange={(end, value) => update({ [`${field}_${end ? "to" : "from"}`]: value || undefined })}
    />
  );
  return (
    <div className="divide-border divide-y">
      {!steam && <Section title="Источник">{checklist("providers")}</Section>}
      <Section title={steam ? "Теги Steam" : "Категории и моды"}>
        <ExpressionEditor
          steam={steam}
          group={state.expression}
          editGroups={editGroups}
          change={(expression) => update({ expression })}
          options={options}
        />
      </Section>
      {steam ? (
        <>
          <Section title="Режим игры">{checklist("modes")}</Section>
          <Section title="Цена и скидка">
            <label className="flex cursor-pointer items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="size-4"
                checked={!!state.free}
                onChange={(event) =>
                  update({
                    free: event.target.checked,
                    price_min: undefined,
                    price_max: undefined,
                    discount_min: undefined,
                    discount_max: undefined,
                  })
                }
              />
              Только бесплатные
            </label>
            {!state.free && (
              <>
                <div className="grid gap-1">
                  <Select
                    aria-label="Валюта цены"
                    value={state.currency ?? "RUB"}
                    onChange={(event) =>
                      update({
                        currency: event.target.value as "KZT" | "RUB",
                        price_min: undefined,
                        price_max: undefined,
                      })
                    }
                  >
                    <option value="RUB">Рубли (₽)</option>
                    <option value="KZT">Тенге (₸)</option>
                  </Select>
                </div>
                {range("price", "Цена со скидкой")}
                {range("discount", "Скидка, %")}
              </>
            )}
          </Section>
          <Section title="Жанры" expanded={!!state.genres?.length}>
            {checklist("genres")}
          </Section>
          <Section
            title="Отзывы"
            expanded={
              state.rating_min != null ||
              state.rating_max != null ||
              state.reviews_min != null ||
              state.reviews_max != null
            }
          >
            {range("rating", "Положительные отзывы, %")}
            {range("reviews", "Количество отзывов")}
          </Section>
          <Section title="Языки" expanded={!!state.languages?.length}>
            {checklist("languages")}
          </Section>
          <Section title="Операционная система" expanded={!!state.platforms?.length}>
            {checklist("platforms")}
          </Section>
        </>
      ) : (
        <>
          <Section title="Версия Minecraft">
            <div className="flex flex-wrap gap-1.5">
              {state.versions?.map((v) => (
                <Button
                  key={v}
                  size="sm"
                  variant="secondary"
                  aria-label={`Убрать версию ${v}`}
                  onClick={() => toggle("versions", v)}
                >
                  {v}
                  <X />
                </Button>
              ))}
              <VersionPicker
                options={options}
                selected={state.versions ?? []}
                choose={(value) => toggle("versions", value)}
              />
            </div>
          </Section>
          <Section title="Загрузчик">{checklist("loaders")}</Section>
          <Section title="Автор">
            <Input
              placeholder="Имя автора"
              aria-label="Автор сборки"
              value={state.author ?? ""}
              maxLength={100}
              onChange={(event) => update({ author: event.target.value })}
            />
          </Section>
          <Section
            title="Размер и популярность"
            expanded={
              state.mods_min != null ||
              state.mods_max != null ||
              state.downloads_min != null ||
              state.downloads_max != null
            }
          >
            {range("mods", "Количество модов")}
            {range("downloads", "Скачивания")}
          </Section>
        </>
      )}
      <Section
        title={steam ? "Дата выхода" : "Даты"}
        expanded={!!(state.released_from || state.released_to || state.updated_from || state.updated_to)}
      >
        {dates("released", "Дата выхода")}
        {!steam && dates("updated", "Последнее обновление")}
      </Section>
    </div>
  );
}
