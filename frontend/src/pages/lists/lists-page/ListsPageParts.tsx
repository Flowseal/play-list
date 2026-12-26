import { Virtuoso } from "react-virtuoso";
import { Skeleton } from "@/components/ui/skeleton";
import { useSyncExternalStore, type ReactNode } from "react";

const grid = "grid grid-cols-2 gap-x-4 gap-y-7 sm:grid-cols-3 lg:gap-x-5 xl:grid-cols-4 2xl:grid-cols-5";

export function ListsSkeletonCards() {
  return (
    <div className={grid} aria-label="Загрузка списков" aria-busy>
      {[1, 2, 3, 4].map((key) => (
        <div key={key}>
          <Skeleton className="aspect-[2/1] rounded-xl" />
          <Skeleton className="mt-3 h-5 w-5/6" />
          <Skeleton className="mt-1.5 h-5 w-1/2" />
        </div>
      ))}
    </div>
  );
}

// Virtualize whole rows so a wrapped title can change the height of its row.
const breakpoints = ["40rem", "80rem", "96rem"].map((size) => window.matchMedia(`(min-width: ${size})`));
const getColumns = () => 2 + breakpoints.filter((query) => query.matches).length;
function subscribeToColumns(onChange: () => void) {
  for (const query of breakpoints) query.addEventListener("change", onChange);
  return () => {
    for (const query of breakpoints) query.removeEventListener("change", onChange);
  };
}

export function ListGrid<T>({
  entries,
  renderCard,
  label,
}: {
  entries: T[];
  renderCard: (entry: T) => ReactNode;
  label: string;
}) {
  const columns = useSyncExternalStore(subscribeToColumns, getColumns);
  const rows = Math.ceil(entries.length / columns);

  return (
    <Virtuoso
      key={columns}
      useWindowScroll
      aria-label={label}
      totalCount={rows}
      defaultItemHeight={226}
      increaseViewportBy={350}
      itemContent={(row) => (
        <div className={row + 1 < rows ? grid + " pb-7" : grid}>
          {entries.slice(row * columns, (row + 1) * columns).map(renderCard)}
        </div>
      )}
    />
  );
}
