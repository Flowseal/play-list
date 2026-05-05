import { makeAutoObservable, runInAction } from "mobx";

import { api } from "@/lib/api";
import type {
  FollowingListResponse,
  ListCollectionResponse,
  ListSummary,
  TrackedList,
} from "@/types/api";
import type { SessionStore } from "@/stores/session-store";

export class ListsStore {
  lists: ListSummary[] = [];
  trackedLists: TrackedList[] = [];
  isLoadingLists = false;
  isLoadingTracked = false;
  isCreatingList = false;
  error: string | null = null;
  pendingListIds = new Set<string>();

  private sessionStore: SessionStore;

  constructor(sessionStore: SessionStore) {
    this.sessionStore = sessionStore;
    makeAutoObservable<ListsStore, "sessionStore">(
      this,
      { sessionStore: false },
      { autoBind: true },
    );
  }

  get myLists(): ListSummary[] {
    const currentUserId = this.sessionStore.user?.id;
    if (!currentUserId) {
      return [];
    }
    return this.lists.filter((list) => list.owner_id === currentUserId);
  }

  get sharedLists(): ListSummary[] {
    const currentUserId = this.sessionStore.user?.id;
    if (!currentUserId) {
      return [];
    }
    return this.lists.filter((list) => list.owner_id !== currentUserId);
  }

  isListActionPending(listId: string): boolean {
    return this.pendingListIds.has(listId);
  }

  async loadLists(): Promise<void> {
    runInAction(() => {
      this.isLoadingLists = true;
      this.error = null;
    });

    try {
      const response = await api.get<ListCollectionResponse>("/lists/my");
      runInAction(() => {
        this.lists = response.lists;
      });
    } catch (error) {
      runInAction(() => {
        this.lists = [];
        this.error = error instanceof Error ? error.message : "Не удалось загрузить списки";
      });
    } finally {
      runInAction(() => {
        this.isLoadingLists = false;
      });
    }
  }

  async loadTrackedLists(): Promise<void> {
    runInAction(() => {
      this.isLoadingTracked = true;
      this.error = null;
    });

    try {
      const followingResponse = await api.get<FollowingListResponse>("/follows/me");
      const trackedCollections = await Promise.all(
        followingResponse.users.map(async (user) => {
          const listsResponse = await api.get<ListCollectionResponse>(`/profiles/${user.id}/lists`);
          return listsResponse.lists.map((list) => ({ owner: user, list }));
        }),
      );

      runInAction(() => {
        this.trackedLists = trackedCollections
          .flat()
          .sort(
            (first, second) =>
              new Date(second.list.updated_at).getTime() -
              new Date(first.list.updated_at).getTime(),
          );
      });
    } catch (error) {
      runInAction(() => {
        this.trackedLists = [];
        this.error = error instanceof Error ? error.message : "Не удалось загрузить отслеживаемые списки";
      });
    } finally {
      runInAction(() => {
        this.isLoadingTracked = false;
      });
    }
  }

  async createList(name: string): Promise<boolean> {
    const trimmedName = name.trim();
    if (!trimmedName) {
      runInAction(() => {
        this.error = "Название списка не может быть пустым";
      });
      return false;
    }

    runInAction(() => {
      this.isCreatingList = true;
      this.error = null;
    });

    try {
      const created = await api.post<ListSummary>("/lists", { name: trimmedName });
      runInAction(() => {
        this.lists = [created, ...this.lists];
      });
      return true;
    } catch (error) {
      runInAction(() => {
        this.error = error instanceof Error ? error.message : "Не удалось создать список";
      });
      return false;
    } finally {
      runInAction(() => {
        this.isCreatingList = false;
      });
    }
  }

  async renameList(listId: string, name: string): Promise<boolean> {
    const trimmedName = name.trim();
    if (!trimmedName) {
      runInAction(() => {
        this.error = "Название списка не может быть пустым";
      });
      return false;
    }

    if (this.pendingListIds.has(listId)) {
      return false;
    }

    runInAction(() => {
      this.pendingListIds.add(listId);
      this.error = null;
    });

    try {
      const updated = await api.patch<ListSummary>(`/lists/${listId}`, { name: trimmedName });
      runInAction(() => {
        this.lists = this.lists.map((list) => (list.id === listId ? updated : list));
      });
      return true;
    } catch (error) {
      runInAction(() => {
        this.error = error instanceof Error ? error.message : "Не удалось переименовать список";
      });
      return false;
    } finally {
      runInAction(() => {
        this.pendingListIds.delete(listId);
      });
    }
  }

  async toggleListSharing(list: ListSummary): Promise<boolean> {
    if (this.pendingListIds.has(list.id)) {
      return false;
    }

    runInAction(() => {
      this.pendingListIds.add(list.id);
      this.error = null;
    });

    try {
      const updated = await api.patch<ListSummary>(`/lists/${list.id}`, {
        is_public: !list.is_public,
      });
      runInAction(() => {
        this.lists = this.lists.map((item) => (item.id === list.id ? updated : item));
      });
      return true;
    } catch (error) {
      runInAction(() => {
        this.error = error instanceof Error ? error.message : "Не удалось обновить доступ к списку";
      });
      return false;
    } finally {
      runInAction(() => {
        this.pendingListIds.delete(list.id);
      });
    }
  }

  async deleteList(listId: string): Promise<boolean> {
    if (this.pendingListIds.has(listId)) {
      return false;
    }

    runInAction(() => {
      this.pendingListIds.add(listId);
      this.error = null;
    });
    const previousLists = [...this.lists];
    runInAction(() => {
      this.lists = this.lists.filter((list) => list.id !== listId);
    });

    try {
      await api.delete(`/lists/${listId}`);
      return true;
    } catch (error) {
      runInAction(() => {
        this.lists = previousLists;
        this.error = error instanceof Error ? error.message : "Не удалось удалить список";
      });
      return false;
    } finally {
      runInAction(() => {
        this.pendingListIds.delete(listId);
      });
    }
  }
}
