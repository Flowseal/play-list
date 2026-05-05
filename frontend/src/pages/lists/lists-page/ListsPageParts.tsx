import {
  Card,
  CardContent,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { ReactNode } from "react";

export function SectionGrid({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <section className="space-y-3">
      <div className="space-y-1">
        <h2 className="text-xl font-semibold">{title}</h2>
        <p className="text-muted-foreground text-sm">{description}</p>
      </div>
      <div className="flex flex-wrap gap-3">{children}</div>
    </section>
  );
}

export function ListsSkeletonCards({
  cardKeys,
  withFooter,
}: {
  cardKeys: number[];
  withFooter: boolean;
}) {
  return (
    <>
      {cardKeys.map((key) => (
        <Card key={key} className="h-[260px] w-[180px] p-3">
          <Skeleton className="h-[104px] w-full" />
          <Skeleton className="mt-3 h-5 w-5/6" />
          <Skeleton className="mt-2 h-4 w-1/2" />
          {withFooter ? <Skeleton className="mt-6 h-7 w-full" /> : null}
        </Card>
      ))}
    </>
  );
}

export function EmptyListState({ text }: { text: string }) {
  return (
    <Card>
      <CardContent className="text-muted-foreground py-6">{text}</CardContent>
    </Card>
  );
}
