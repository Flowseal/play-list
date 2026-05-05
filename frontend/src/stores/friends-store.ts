import { makeAutoObservable, runInAction } from "mobx";

import { api, ApiError } from "@/lib/api";
import type { FollowingListResponse, UserProfile } from "@/types/api";
import type { SessionStore } from "@/stores/session-store";

export class FriendsStore {
  followingUsers: UserProfile[] = [];
  searchResults: UserProfile[] = [];
  searchQuery = "";
  hasLoadedFollowing = false;
  isLoading = false;
  isSearching = false;
  backendSearchAvailable = true;
  error: string | null = null;

  private sessionStore: SessionStore;

  constructor(sessionStore: SessionStore) {
    this.sessionStore = sessionStore;
    makeAutoObservable<FriendsStore, "sessionStore">(
      this,
      { sessionStore: false },
      { autoBind: true },
    );
  }

  get hasFollowings(): boolean {
    return this.followingUsers.length > 0;
  }

  setSearchQuery(value: string): void {
    this.searchQuery = value;
  }

  isFollowing(userId: string): boolean {
    return this.followingUsers.some((user) => user.id === userId);
  }

  async ensureFollowingLoaded(): Promise<void> {
    if (this.hasLoadedFollowing || this.isLoading) {
      return;
    }
    await this.loadFollowing();
  }

  async loadFollowing(): Promise<void> {
    runInAction(() => {
      this.isLoading = true;
      this.error = null;
    });

    try {
      const response = await api.get<FollowingListResponse>("/follows/me");
      runInAction(() => {
        this.followingUsers = response.users;
        this.hasLoadedFollowing = true;
      });
    } catch (error) {
      runInAction(() => {
        this.followingUsers = [];
        this.error = error instanceof Error ? error.message : "Не удалось загрузить список отслеживаемых";
      });
    } finally {
      runInAction(() => {
        this.isLoading = false;
      });
    }
  }

  async searchUsers(): Promise<void> {
    const query = this.searchQuery.trim();

    if (query.length < 2) {
      runInAction(() => {
        this.searchResults = [];
      });
      return;
    }

    runInAction(() => {
      this.isSearching = true;
      this.error = null;
    });

    try {
      const response = await api.get<FollowingListResponse>(
        `/profiles/search?q=${encodeURIComponent(query)}`,
      );
      runInAction(() => {
        this.searchResults = response.users.filter((user) => user.id !== this.sessionStore.user?.id);
        this.backendSearchAvailable = true;
      });
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) {
        runInAction(() => {
          this.backendSearchAvailable = false;
          this.searchResults = this.followingUsers.filter((user) =>
            user.username.toLowerCase().includes(query.toLowerCase()),
          );
        });
      } else {
        runInAction(() => {
          this.searchResults = [];
          this.error = error instanceof Error ? error.message : "Не удалось выполнить поиск";
        });
      }
    } finally {
      runInAction(() => {
        this.isSearching = false;
      });
    }
  }

  async followUser(userId: string): Promise<void> {
    if (this.isFollowing(userId)) {
      return;
    }

    const previousFollowing = [...this.followingUsers];
    const previousSearchResults = [...this.searchResults];

    const userFromSearch = this.searchResults.find((user) => user.id === userId);
    if (userFromSearch) {
      runInAction(() => {
        this.followingUsers = [userFromSearch, ...this.followingUsers];
        this.searchResults = this.searchResults.filter((user) => user.id !== userId);
      });
    }

    try {
      await api.post(`/follows/${userId}`);
      await this.loadFollowing();
    } catch (error) {
      runInAction(() => {
        this.followingUsers = previousFollowing;
        this.searchResults = previousSearchResults;
        this.error = error instanceof Error ? error.message : "Не удалось подписаться";
      });
    }
  }

  async unfollowUser(userId: string): Promise<void> {
    if (!this.isFollowing(userId)) {
      return;
    }

    const previousFollowing = [...this.followingUsers];
    runInAction(() => {
      this.followingUsers = this.followingUsers.filter((user) => user.id !== userId);
    });

    try {
      await api.delete(`/follows/${userId}`);
      await this.loadFollowing();
    } catch (error) {
      runInAction(() => {
        this.followingUsers = previousFollowing;
        this.error = error instanceof Error ? error.message : "Не удалось отписаться";
      });
    }
  }
}
