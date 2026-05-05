import { makeAutoObservable, runInAction } from "mobx";

import { api, ApiError, setTokenRefreshHandler } from "@/lib/api";
import type { AuthProvider, AuthUser, ProvidersListResponse } from "@/types/api";

export class SessionStore {
  user: AuthUser | null = null;
  providers: AuthProvider[] = [];
  isRefreshing = false;
  isProvidersLoading = false;
  error: string | null = null;
  private refreshPromise: Promise<boolean> | null = null;

  constructor() {
    makeAutoObservable<SessionStore, "refreshPromise">(
      this,
      { refreshPromise: false },
      { autoBind: true },
    );
    setTokenRefreshHandler(this.refreshSessionSilently);
  }

  get isAuthenticated(): boolean {
    return this.user !== null;
  }

  async refreshSession(): Promise<void> {
    await this.refreshSessionInternal(true);
  }

  private async refreshSessionSilently(): Promise<boolean> {
    return this.refreshSessionInternal(false);
  }

  private async refreshSessionInternal(showLoader: boolean): Promise<boolean> {
    if (this.refreshPromise) {
      return this.refreshPromise;
    }

    const refreshTask = async (): Promise<boolean> => {
      if (showLoader) {
        runInAction(() => {
          this.isRefreshing = true;
          this.error = null;
        });
      }

      try {
        const user = await api.post<AuthUser>("/auth/refresh", undefined, {
          skipAuthRefresh: true,
        });
        runInAction(() => {
          this.user = user;
        });
        return true;
      } catch (error) {
        runInAction(() => {
          this.user = null;
          if (showLoader && !(error instanceof ApiError && error.status === 401)) {
            this.error = error instanceof Error ? error.message : "Не удалось обновить сессию";
          }
        });
        return false;
      } finally {
        if (showLoader) {
          runInAction(() => {
            this.isRefreshing = false;
          });
        }
      }
    };

    this.refreshPromise = refreshTask().finally(() => {
      this.refreshPromise = null;
    });

    return this.refreshPromise;
  }

  async loadProviders(): Promise<void> {
    runInAction(() => {
      this.isProvidersLoading = true;
      this.error = null;
    });

    try {
      const response = await api.get<ProvidersListResponse>("/auth/providers");
      runInAction(() => {
        this.providers = response.providers;
      });
    } catch (error) {
      runInAction(() => {
        this.error = error instanceof Error ? error.message : "Не удалось загрузить провайдеров";
      });
    } finally {
      runInAction(() => {
        this.isProvidersLoading = false;
      });
    }
  }
}
