import { FriendsStore } from "@/stores/friends-store";
import { ListsStore } from "@/stores/lists-store";
import { SessionStore } from "@/stores/session-store";
import { ThemeStore } from "@/stores/theme-store";

class RootStore {
  themeStore: ThemeStore;
  sessionStore: SessionStore;
  listsStore: ListsStore;
  friendsStore: FriendsStore;

  constructor() {
    this.themeStore = new ThemeStore();
    this.sessionStore = new SessionStore();
    this.listsStore = new ListsStore(this.sessionStore);
    this.friendsStore = new FriendsStore(this.sessionStore);
  }
}

export const rootStore = new RootStore();
