import { AuthRequiredCard } from "@/components/auth/AuthRequiredCard";
import { ListCard } from "@/components/lists/ListCard";
import { ListNameModal } from "@/components/lists/ListNameModal";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useStoreValue } from "@/hooks/useStoreValue";
import { rootStore } from "@/stores/root-store";
import type { ListSummary } from "@/types/api";
import { Eye, EyeOff, Trash } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";

function SectionGrid({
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

export function ListsPage() {
  const isAuthenticated = useStoreValue(() => rootStore.sessionStore.isAuthenticated);
  const isSessionRefreshing = useStoreValue(() => rootStore.sessionStore.isRefreshing);
  const isLoadingLists = useStoreValue(() => rootStore.listsStore.isLoadingLists);
  const isLoadingTracked = useStoreValue(() => rootStore.listsStore.isLoadingTracked);
  const isCreatingList = useStoreValue(() => rootStore.listsStore.isCreatingList);
  const error = useStoreValue(() => rootStore.listsStore.error);
  const myLists = useStoreValue(() => rootStore.listsStore.myLists);
  const sharedLists = useStoreValue(() => rootStore.listsStore.sharedLists);
  const trackedLists = useStoreValue(() => rootStore.listsStore.trackedLists);

  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [renameTarget, setRenameTarget] = useState<ListSummary | null>(null);

  const loadingCardCount = useMemo(() => [1, 2, 3, 4], []);

  useEffect(() => {
    if (!isAuthenticated) {
      return;
    }

    void rootStore.listsStore.loadLists();
    void rootStore.listsStore.loadTrackedLists();
  }, [isAuthenticated]);

  if (isSessionRefreshing) {
    return <Skeleton className="h-36 w-full" />;
  }

  if (!isAuthenticated) {
    return (
      <AuthRequiredCard
        title="Списки доступны после авторизации"
        description="Авторизуйтесь, чтобы просматривать свои списки, общие списки и отслеживаемые обновления."
      />
    );
  }

  const handleDelete = async (list: ListSummary) => {
    if (!window.confirm(`Удалить список \"${list.name}\"?`)) {
      return;
    }
    await rootStore.listsStore.deleteList(list.id);
  };

  return (
    <section className="space-y-8">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold md:text-3xl">Списки</h1>
        <p className="text-muted-foreground">Управляйте собственными, общими и отслеживаемыми списками.</p>
      </div>

      {error ? <p className="text-destructive text-sm">{error}</p> : null}

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-xl font-semibold">Мои списки</h2>
            <p className="text-muted-foreground text-sm">Списки, созданные вами.</p>
          </div>
          <Button onClick={() => setIsCreateModalOpen(true)}>Новый список</Button>
        </div>

        <div className="flex flex-wrap gap-3">
          {isLoadingLists ? (
            loadingCardCount.map((index) => (
              <Card key={index} className="h-[260px] w-[180px] p-3">
                <Skeleton className="h-[104px] w-full" />
                <Skeleton className="mt-3 h-5 w-5/6" />
                <Skeleton className="mt-2 h-4 w-1/2" />
                <Skeleton className="mt-6 h-7 w-full" />
              </Card>
            ))
          ) : myLists.length === 0 ? (
            <Card>
              <CardContent className="text-muted-foreground py-6">Пока пусто.</CardContent>
            </Card>
          ) : (
            myLists.map((list) => {
              const isPending = rootStore.listsStore.isListActionPending(list.id);

              return (
                <ListCard
                  key={list.id}
                  list={list}
                  footerActions={
                    <>
                      <Button
                        size="icon"
                        variant="outline"
                        className="h-7 px-5"
                        disabled={isPending}
                        onClick={() => void rootStore.listsStore.toggleListSharing(list)}
                      >
                        {list.is_public ? <Eye /> : <EyeOff />}
                      </Button>
                      <Button
                        size="xs"
                        variant="outline"
                        className="h-7 w-18 px-2"
                        disabled={isPending}
                        onClick={() => setRenameTarget(list)}
                      >
                        Имя
                      </Button>
                      <Button
                        size="icon"
                        variant="destructive"
                        className="h-7 px-5"
                        disabled={isPending}
                        onClick={() => void handleDelete(list)}
                      >
                        <Trash />
                      </Button>
                    </>
                  }
                />
              );
            })
          )}
        </div>
      </section>

      <SectionGrid
        title="Списки, в которые вы добавлены"
        description="Списки других пользователей с выданными вам правами."
      >
        {isLoadingLists ? (
          loadingCardCount.map((index) => (
            <Card key={index} className="h-[260px] w-[180px] p-3">
              <Skeleton className="h-[104px] w-full" />
              <Skeleton className="mt-3 h-5 w-5/6" />
              <Skeleton className="mt-2 h-4 w-1/2" />
            </Card>
          ))
        ) : sharedLists.length === 0 ? (
          <Card>
            <CardContent className="text-muted-foreground py-6">Пока пусто.</CardContent>
          </Card>
        ) : (
          sharedLists.map((list) => (
            <ListCard
              key={list.id}
              list={list}
            />
          ))
        )}
      </SectionGrid>

      <SectionGrid
        title="Отслеживаемые списки"
        description="Списки отслеживаемых людей, отсортированные по последнему обновлению."
      >
        {isLoadingTracked ? (
          loadingCardCount.map((index) => (
            <Card key={index} className="h-[260px] w-[180px] p-3">
              <Skeleton className="h-[104px] w-full" />
              <Skeleton className="mt-3 h-5 w-5/6" />
              <Skeleton className="mt-2 h-4 w-1/2" />
            </Card>
          ))
        ) : trackedLists.length === 0 ? (
          <Card>
            <CardContent className="text-muted-foreground py-6">
              Пока нет отслеживаемых списков.
            </CardContent>
          </Card>
        ) : (
          trackedLists.map(({ owner, list }) => (
            <ListCard
              key={`${owner.id}-${list.id}`}
              list={list}
              owner={owner}
            />
          ))
        )}
      </SectionGrid>

      {isCreateModalOpen ? (
        <ListNameModal
          title="Новый список"
          description="Введите название нового списка."
          submitLabel="Создать"
          initialName=""
          isSubmitting={isCreatingList}
          onSubmit={(name) => rootStore.listsStore.createList(name)}
          onClose={() => setIsCreateModalOpen(false)}
        />
      ) : null}

      {renameTarget ? (
        <ListNameModal
          title="Переименовать список"
          description="Укажите новое название."
          submitLabel="Сохранить"
          initialName={renameTarget.name}
          isSubmitting={rootStore.listsStore.isListActionPending(renameTarget.id)}
          onSubmit={(name) => rootStore.listsStore.renameList(renameTarget.id, name)}
          onClose={() => setRenameTarget(null)}
        />
      ) : null}
    </section>
  );
}
