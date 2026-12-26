import { AuthRequiredCard } from "@/components/auth/AuthRequiredCard";
import { ListCard } from "@/components/lists/ListCard";
import { ListMenu } from "@/components/lists/ListMenu";
import { ListNameModal } from "@/components/lists/ListNameModal";
import { Button } from "@/components/ui/button";
import { useStoreValue } from "@/hooks/useStoreValue";
import { ListGrid, ListsSkeletonCards } from "@/pages/lists/lists-page/ListsPageParts";
import { rootStore } from "@/stores/root-store";
import type { ListSummary } from "@/types/api";
import { Plus } from "lucide-react";
import { useEffect, useState } from "react";

const store = rootStore.listsStore;

function OwnList({ list, onRename }: { list: ListSummary; onRename: () => void }) {
  const pending = useStoreValue(() => store.isListActionPending(list.id));
  return (
    <ListCard
      list={list}
      actions={
        <ListMenu
          list={list}
          pending={pending}
          onRename={onRename}
          onToggle={() => void store.toggleListSharing(list)}
          onDelete={() => {
            if (window.confirm(`Удалить список «${list.name}»?`)) void store.deleteList(list.id);
          }}
        />
      }
    />
  );
}

export function ListsPage() {
  const isAuthenticated = useStoreValue(() => rootStore.sessionStore.isAuthenticated);
  const isSessionRefreshing = useStoreValue(() => rootStore.sessionStore.isRefreshing);
  const isLoadingLists = useStoreValue(() => store.isLoadingLists && !store.lists.length);
  const isLoadingTracked = useStoreValue(() => store.isLoadingTracked && !store.trackedLists.length);
  const error = useStoreValue(() => store.error);
  const myLists = useStoreValue(() => store.myLists);
  const sharedLists = useStoreValue(() => store.sharedLists);
  const trackedLists = useStoreValue(() => store.trackedLists);
  const [dialog, setDialog] = useState<ListSummary | "create" | null>(null);
  const isSaving = useStoreValue(() =>
    dialog && dialog !== "create" ? store.isListActionPending(dialog.id) : store.isCreatingList,
  );

  useEffect(() => {
    if (!isAuthenticated) return;
    void store.loadLists();
    void store.loadTrackedLists();
  }, [isAuthenticated]);

  if (isSessionRefreshing) return <ListsSkeletonCards />;
  if (!isAuthenticated) {
    return (
      <AuthRequiredCard
        title="Ваши списки"
        description="Войдите, чтобы создавать списки и делиться ими с друзьями."
      />
    );
  }

  return (
    <section className="space-y-10">
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-semibold md:text-3xl">Мои списки</h1>
          <Button onClick={() => setDialog("create")}>
            <Plus />
            Новый список
          </Button>
        </div>
        {error && !dialog && (
          <p role="alert" className="text-destructive text-sm">
            {error}
          </p>
        )}
        {isLoadingLists ? (
          <ListsSkeletonCards />
        ) : myLists.length ? (
          <ListGrid
            entries={myLists}
            label="Мои списки"
            renderCard={(list) => <OwnList key={list.id} list={list} onRename={() => setDialog(list)} />}
          />
        ) : (
          !error && (
            <p className="text-muted-foreground">Создайте первый список для игр Steam и сборок Minecraft.</p>
          )
        )}
      </div>

      {sharedLists.length > 0 && !isLoadingLists && (
        <section className="space-y-4">
          <h2 className="text-xl font-semibold">Доступные мне</h2>
          <ListGrid
            entries={sharedLists}
            label="Доступные мне списки"
            renderCard={(list) => <ListCard key={list.id} list={list} />}
          />
        </section>
      )}

      {isLoadingTracked && !isLoadingLists ? (
        <ListsSkeletonCards />
      ) : (
        trackedLists.length > 0 && (
          <section className="space-y-4">
            <h2 className="text-xl font-semibold">Отслеживаемые</h2>
            <ListGrid
              entries={trackedLists}
              label="Отслеживаемые списки"
              renderCard={({ owner, list }) => <ListCard key={list.id} list={list} owner={owner} />}
            />
          </section>
        )
      )}

      {dialog && (
        <ListNameModal
          title={dialog === "create" ? "Новый список" : "Переименовать список"}
          submitLabel={dialog === "create" ? "Создать" : "Сохранить"}
          initialName={dialog === "create" ? "" : dialog.name}
          isSubmitting={isSaving}
          onSubmit={async (name) => {
            if (dialog !== "create") return store.renameList(dialog.id, name);
            return store.createList(name);
          }}
          onClose={() => setDialog(null)}
        />
      )}
    </section>
  );
}
