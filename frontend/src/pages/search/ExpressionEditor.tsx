import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/Select";
import { ArrowLeft, ChevronRight, ListTree, Plus, X } from "lucide-react";
import { Dialog } from "radix-ui";
import { useState } from "react";
import { describe, putChild, simpleGroup, simpleView } from "./expression";
import { activeGroup, type Group, type Term } from "./query";
import { TermChips, TermPicker } from "./TermPicker";
import type { Options } from "./useOptions";

type Props = {
  group?: Group;
  change: (group?: Group) => void;
  options: Options;
  steam: boolean;
};

function Terms({
  items,
  change,
  steam,
  options,
}: Pick<Props, "steam" | "options"> & {
  items: Term[];
  change: (index: number, value?: Term) => void;
}) {
  const choose = (term: Term) => {
    const index = items.findIndex((item) => item.kind === term.kind && item.value === term.value);
    if (index < 0) change(items.length, term);
    else if (!!items[index].negated === !!term.negated) change(index);
    else change(index, term);
  };
  return (
    <>
      <TermChips items={items} change={change} />
      <TermPicker type={steam ? "steam" : "modpack"} options={options} selected={items} choose={choose} />
    </>
  );
}

export function ExpressionEditor({
  group,
  change,
  options,
  steam,
  editGroups,
}: Props & { editGroups: () => void }) {
  const simple = simpleView(group);
  const items = simple?.terms ?? [];
  const multiple = items.filter((item) => !item.negated).length > 1;
  return (
    <div className="space-y-2.5">
      {simple ? (
        <>
          {multiple && (
            <div className="bg-muted flex gap-1 rounded-lg p-0.5" role="group" aria-label="Совпадение">
              {[false, true].map((any) => (
                <Button
                  key={String(any)}
                  variant="ghost"
                  size="sm"
                  className="text-muted-foreground flex-1 px-2 text-[13px] aria-pressed:bg-background aria-pressed:text-foreground aria-pressed:shadow-xs"
                  aria-pressed={simple.any === any}
                  onClick={() => change(simpleGroup({ terms: items, any }))}
                >
                  {any ? "Хотя бы один" : "Все сразу"}
                </Button>
              ))}
            </div>
          )}
          <Terms
            items={items}
            options={options}
            steam={steam}
            change={(index, item) => {
              const terms = [...items];
              if (item) terms[index] = item;
              else terms.splice(index, 1);
              change(simpleGroup({ terms, any: simple.any }));
            }}
          />
        </>
      ) : (
        group && <p className="text-sm leading-relaxed wrap-anywhere">{describe(group)}</p>
      )}
      {group && (
        <div className="flex items-center justify-between gap-1">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="text-muted-foreground -ml-2 gap-1.5 px-2 text-[13px]"
            aria-haspopup="dialog"
            onClick={editGroups}
          >
            <ListTree />
            {simple ? "Настроить группы" : "Изменить группы"}
          </Button>
          {!simple && (
            <Button variant="ghost" size="icon-sm" aria-label="Очистить условия" onClick={() => change()}>
              <X />
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

type Parent = { group: Group; index: number };

export function GroupDialog({ group, steam, options, change, close }: Props & { close: () => void }) {
  // Keep the entire query as a draft, but only edit one level at a time.
  const [current, setCurrent] = useState<Group>(group ?? { op: "and", children: [] });
  const [parents, setParents] = useState<Parent[]>([]);
  const root = parents.reduceRight((child, { group, index }) => putChild(group, index, child), current);
  const nested = parents.length > 0;
  const open = (parent: Group, index: number, child: Group) => {
    setParents([...parents, { group: parent, index }]);
    setCurrent(child);
  };
  const back = () => {
    const parent = parents.at(-1)!;
    setCurrent(putChild(parent.group, parent.index, activeGroup(current)));
    setParents(parents.slice(0, -1));
  };
  const indices = current.children.flatMap((item, i) => ("kind" in item ? [i] : []));
  const terms = current.children.filter((item) => "kind" in item);
  const edit = (index: number, value?: Term) => setCurrent(putChild(current, index, value));
  const summary = describe(root);

  return (
    <Dialog.Content
      className="bg-background fixed top-1/2 left-1/2 z-50 flex max-h-[92dvh] w-[min(32rem,calc(100%-1.5rem))] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-xl shadow-xl"
      aria-describedby={undefined}
      onEscapeKeyDown={(event) => {
        if (nested) {
          event.preventDefault();
          back();
        }
      }}
    >
      <div className="flex items-center gap-2 border-b px-4 py-3 sm:px-6">
        {nested && (
          <Button variant="ghost" size="icon-sm" aria-label="Назад к группе" className="-ml-2" onClick={back}>
            <ArrowLeft />
          </Button>
        )}
        <Dialog.Title className="text-base font-semibold sm:text-lg">
          {nested ? "Вложенная группа" : "Группы условий"}
        </Dialog.Title>
        <Button variant="ghost" size="icon-sm" aria-label="Закрыть" className="ml-auto" onClick={close}>
          <X />
        </Button>
      </div>
      <div className="space-y-3 overflow-y-auto overscroll-contain px-4 py-5 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-1">
          <Select
            aria-label="Как сочетать условия"
            value={(current.negated ? "not-" : "") + current.op}
            className="text-[13px]"
            onChange={(event) => {
              const value = event.target.value;
              setCurrent({
                ...current,
                op: value.endsWith("or") ? "or" : "and",
                negated: value.startsWith("not-"),
              });
            }}
          >
            <option value="and">Все условия</option>
            <option value="or">Хотя бы одно</option>
            <option value="not-or">Ни одного</option>
            <option value="not-and">Не все сразу</option>
          </Select>
          <Button
            size="sm"
            variant="ghost"
            onClick={() =>
              open(current, current.children.length, { op: current.op === "or" ? "and" : "or", children: [] })
            }
          >
            <Plus />
            Группа
          </Button>
        </div>
        <Terms
          key={parents.length}
          steam={steam}
          options={options}
          items={terms}
          change={(i, term) => edit(indices[i] ?? current.children.length, term)}
        />
        {current.children.map(
          (child, index) =>
            "op" in child && (
              <div key={index} className="bg-muted flex items-center rounded-lg pr-1">
                <button
                  type="button"
                  className="flex min-w-0 flex-1 items-center gap-2 rounded-lg px-3 py-2.5 text-left text-sm hover:bg-accent"
                  onClick={() => open(current, index, child)}
                >
                  <ListTree className="text-muted-foreground size-4 shrink-0" />
                  <span className="min-w-0 wrap-anywhere">{describe(child) || "Пустая группа"}</span>
                  <ChevronRight className="text-muted-foreground ml-auto size-4 shrink-0" />
                </button>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label={`Убрать группу ${describe(child)}`}
                  onClick={() => edit(index)}
                >
                  <X />
                </Button>
              </div>
            ),
        )}
        {current.children.length > 1 && (current.op !== "or" || current.negated) && (
          <Button
            size="sm"
            variant="ghost"
            className="text-muted-foreground -ml-2 px-2"
            onClick={() => open({ op: "or", children: [current] }, 1, { op: "and", children: [] })}
          >
            <Plus />
            Добавить альтернативу
          </Button>
        )}
      </div>
      <div className="space-y-4 border-t px-4 py-4 sm:px-6">
        <p aria-live="polite" className="max-h-[18dvh] overflow-y-auto text-sm leading-relaxed wrap-anywhere">
          {summary || "Условия не выбраны"}
        </p>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={close}>
            Отмена
          </Button>
          <Button
            onClick={() => {
              change(activeGroup(root));
              close();
            }}
          >
            Применить
          </Button>
        </div>
      </div>
    </Dialog.Content>
  );
}
