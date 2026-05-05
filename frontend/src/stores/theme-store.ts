import { makeAutoObservable } from "mobx";

import type { ThemeMode } from "@/types/api";

const STORAGE_KEY = "flowseal-theme";
const SYSTEM_QUERY = "(prefers-color-scheme: dark)";

export class ThemeStore {
  mode: ThemeMode = "system";

  private mediaQuery: MediaQueryList | null = null;

  constructor() {
    makeAutoObservable(this, {}, { autoBind: true });
    this.restoreMode();
    this.setupSystemWatcher();
    this.applyTheme();
  }

  get resolvedTheme(): "light" | "dark" {
    if (this.mode === "system") {
      return this.mediaQuery?.matches ? "dark" : "light";
    }
    return this.mode;
  }

  setTheme(mode: ThemeMode): void {
    this.mode = mode;
    if (typeof window !== "undefined") {
      window.localStorage.setItem(STORAGE_KEY, mode);
    }
    this.applyTheme();
  }

  cycleTheme(): void {
    const sequence: ThemeMode[] = ["system", "light", "dark"];
    const currentIndex = sequence.indexOf(this.mode);
    const nextIndex = (currentIndex + 1) % sequence.length;
    this.setTheme(sequence[nextIndex]);
  }

  private restoreMode(): void {
    if (typeof window === "undefined") {
      return;
    }

    const storedMode = window.localStorage.getItem(STORAGE_KEY);
    if (storedMode === "system" || storedMode === "light" || storedMode === "dark") {
      this.mode = storedMode;
    }
  }

  private setupSystemWatcher(): void {
    if (typeof window === "undefined") {
      return;
    }

    this.mediaQuery = window.matchMedia(SYSTEM_QUERY);
    const handler = () => {
      if (this.mode === "system") {
        this.applyTheme();
      }
    };

    this.mediaQuery.addEventListener("change", handler);
  }

  private applyTheme(): void {
    if (typeof document === "undefined") {
      return;
    }

    const isDark = this.resolvedTheme === "dark";
    document.documentElement.classList.toggle("dark", isDark);
  }
}
