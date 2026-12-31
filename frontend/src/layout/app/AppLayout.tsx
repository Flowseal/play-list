import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { ActionMenu } from "@/components/ui/ActionMenu";
import { Separator } from "@/components/ui/separator";
import { useStoreValue } from "@/hooks/useStoreValue";
import { api } from "@/lib/api";
import { getNewYearState, subscribeToCalendar } from "@/lib/new-year";
import { cn } from "@/lib/utils";
import { getPublicProfilePath, PENDING_INVITE_REDIRECT_KEY, RoutePath } from "@/routes";
import { rootStore } from "@/stores/root-store";
import type { NotificationCollectionResponse } from "@/types/api";
import {
  Bell,
  Library,
  LogIn,
  MoonStar,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Sun,
  SunMoon,
  Users,
} from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router";
import "./winter.css";

const navItems = [
  { to: RoutePath.Lists, label: "Списки", icon: Library },
  { to: RoutePath.Search, label: "Поиск", icon: Search },
  { to: RoutePath.Friends, label: "Друзья", icon: Users },
  { to: RoutePath.Notifications, label: "Уведомления", icon: Bell },
];

const themes = {
  system: { label: "Системная", icon: SunMoon },
  light: { label: "Светлая", icon: Sun },
  dark: { label: "Тёмная", icon: MoonStar },
};

export function AppLayout() {
  const navigate = useNavigate();
  const location = useLocation();
  const newYear = useSyncExternalStore(subscribeToCalendar, getNewYearState);
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem("sidebar") === "collapsed");
  const [unread, setUnread] = useState(0);
  const user = useStoreValue(() => rootStore.sessionStore.user);
  const theme = useStoreValue(() => rootStore.themeStore.mode);

  useEffect(() => {
    void rootStore.sessionStore.refreshSession();
  }, []);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    const loadUnread = async () => {
      try {
        const response = await api.get<NotificationCollectionResponse>("/notifications");
        if (!cancelled) setUnread(response.notifications.length);
      } catch {
        if (!cancelled) setUnread(0);
      }
    };
    void loadUnread();
    const timer = window.setInterval(loadUnread, 15_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [user, location.pathname]);

  useEffect(() => {
    if (!user) return;
    const path = localStorage.getItem(PENDING_INVITE_REDIRECT_KEY);
    if (!path) return;
    localStorage.removeItem(PENDING_INVITE_REDIRECT_KEY);
    if (path.startsWith("/lists/") && path !== location.pathname + location.search) {
      navigate(path, { replace: true });
    }
  }, [user, location.pathname, location.search, navigate]);

  const text = cn(
    "hidden min-w-0 truncate lg:block motion-safe:transition-[opacity,transform] motion-safe:duration-200",
    collapsed ? "-translate-x-2 opacity-0" : "opacity-100",
  );
  const link =
    "relative flex size-10 shrink-0 items-center justify-center gap-3 rounded-lg text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground aria-[current=page]:bg-secondary aria-[current=page]:text-foreground md:w-full md:justify-start md:px-2.5 [&>svg]:shrink-0";
  const toggleLabel = collapsed ? "Развернуть панель" : "Свернуть панель";

  return (
    <div className="min-h-dvh md:flex" data-new-year={newYear}>
      <aside
        className={cn(
          "bg-background sticky top-0 z-30 flex items-center justify-between gap-1 border-b px-3 py-2 md:h-dvh md:w-18 md:shrink-0 md:flex-col md:items-stretch md:justify-start md:gap-5 md:overflow-x-hidden md:overflow-y-auto md:border-r md:border-b-0 md:px-4 md:py-5",
          "lg:motion-safe:transition-[width] lg:motion-safe:duration-300 lg:motion-safe:ease-[cubic-bezier(0.22,1,0.36,1)]",
          !collapsed && "lg:w-56",
        )}
      >
        <button
            type="button"
            className={cn(link, "hidden lg:flex")}
            title={toggleLabel}
            aria-label={toggleLabel}
            aria-expanded={!collapsed}
            onClick={() => {
              localStorage.setItem("sidebar", collapsed ? "expanded" : "collapsed");
              setCollapsed(!collapsed);
            }}
          >
          {collapsed ? <PanelLeftOpen className="size-5" /> : <PanelLeftClose className="size-5" />}
          <span className={text}>{toggleLabel}</span>
        </button>

        <Separator className="hidden lg:block" />

        <NavLink
          to={user ? getPublicProfilePath(user.id) : RoutePath.Auth}
          title={user?.username ?? "Войти"}
          aria-label={user ? `Профиль ${user.username}` : "Войти"}
          className={cn(link, "text-foreground", user && "md:gap-2.5 md:px-1")}
        >
          {user ? (
            <Avatar>
              <AvatarImage src={user.avatar_url ?? undefined} alt="" />
              <AvatarFallback>{user.username.slice(0, 2).toUpperCase()}</AvatarFallback>
            </Avatar>
          ) : (
            <LogIn className="size-5" />
          )}
          <span className={text}>{user?.username ?? "Войти"}</span>
        </NavLink>

        <Separator className="hidden md:block" />

        <nav aria-label="Навигация" className="flex items-center gap-1 md:flex-col md:gap-1.5">
          {navItems.map(({ to, icon: Icon, label }) => (
            <NavLink
              key={to}
              to={to}
              title={label}
              aria-label={label}
              className={link}
            >
              <Icon className="size-5" />
              <span className={text}>{label}</span>
              {to === RoutePath.Notifications && user && unread > 0 && (
                <span
                  className={cn(
                    "absolute -top-1 -right-1 min-w-5 rounded-full bg-notification px-1 text-center text-xs leading-5 font-semibold text-white",
                    !collapsed && "lg:static lg:ml-auto",
                  )}
                >
                  {unread > 99 ? "99+" : unread}
                </span>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="flex items-center gap-1 md:mt-auto md:flex-col md:gap-2">
          <ActionMenu
            className={cn(link, "overflow-hidden", collapsed && "[&>span]:opacity-0")}
            text="Тема"
            icon={themes[theme].icon}
            label={`${themes[theme].label}`}
            actions={(Object.keys(themes) as (keyof typeof themes)[]).map((key) => ({
              ...themes[key],
              onSelect: () => rootStore.themeStore.setTheme(key),
            }))}
          />
        </div>
      </aside>

      <main className="min-w-0 flex-1">
        <div className={cn("mx-auto w-full px-4 py-6 md:px-8 md:py-9 xl:px-12", location.pathname === RoutePath.Search ? "max-w-[96rem]" : "max-w-7xl")}>
          <Outlet />
        </div>
      </main>
    </div>
  );
}
