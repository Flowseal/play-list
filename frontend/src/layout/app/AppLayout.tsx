import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { useStoreValue } from "@/hooks/useStoreValue";
import { api } from "@/lib/api";
import { getPublicProfilePath, PENDING_INVITE_REDIRECT_KEY, RoutePath } from "@/routes";
import { rootStore } from "@/stores/root-store";
import type { NotificationCollectionResponse } from "@/types/api";
import {
  Bell,
  House,
  ListChecks,
  LogIn,
  MoonStar,
  PanelLeftClose,
  PanelLeftOpen,
  Sun,
  SunMoon,
  Users,
} from "lucide-react";
import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router";

type NavItem = {
  to: string;
  label: string;
  icon: React.FC<React.SVGProps<SVGSVGElement>>;
};

const navItems: NavItem[] = [
  { to: RoutePath.Home, label: "Главная", icon: House },
  { to: RoutePath.Notifications, label: "Уведомления", icon: Bell },
  { to: RoutePath.Lists, label: "Списки", icon: ListChecks },
  { to: RoutePath.Friends, label: "Друзья", icon: Users },
];

const themeLabelMap = {
  system: "Системная",
  light: "Светлая",
  dark: "Темная",
} as const;

const themeIconMap = {
  system: SunMoon,
  light: Sun,
  dark: MoonStar,
} as const;

const themeOptions: Array<{
  value: keyof typeof themeLabelMap;
  label: string;
}> = [
  { value: "system", label: "Сист." },
  { value: "light", label: "Свет." },
  { value: "dark", label: "Темн." },
];

export const AppLayout: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [isExpanded, setIsExpanded] = useState(false);
  const [unreadNotificationsCount, setUnreadNotificationsCount] = useState(0);
  const currentUser = useStoreValue(() => rootStore.sessionStore.user);
  const isAuthenticated = useStoreValue(() => rootStore.sessionStore.isAuthenticated);
  const selectedTheme = useStoreValue(() => rootStore.themeStore.mode);

  useEffect(() => {
    void rootStore.sessionStore.refreshSession();
  }, []);

  useEffect(() => {
    if (!isAuthenticated) {
      setUnreadNotificationsCount(0);
      return;
    }

    let cancelled = false;

    const loadUnreadNotifications = async () => {
      try {
        const response = await api.get<NotificationCollectionResponse>("/notifications");
        if (!cancelled) {
          setUnreadNotificationsCount(response.notifications.length);
        }
      } catch {
        if (!cancelled) {
          setUnreadNotificationsCount(0);
        }
      }
    };

    void loadUnreadNotifications();
    const intervalId = window.setInterval(() => {
      void loadUnreadNotifications();
    }, 15_000);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, [isAuthenticated, location.pathname]);

  useEffect(() => {
    if (!isAuthenticated) {
      return;
    }

    const pendingPath = localStorage.getItem(PENDING_INVITE_REDIRECT_KEY);
    if (!pendingPath) {
      return;
    }

    localStorage.removeItem(PENDING_INVITE_REDIRECT_KEY);

    if (!pendingPath.startsWith("/lists/")) {
      return;
    }

    const currentPath = `${location.pathname}${location.search}`;
    if (currentPath === pendingPath) {
      return;
    }

    navigate(pendingPath, { replace: true });
  }, [isAuthenticated, location.pathname, location.search, navigate]);

  const ThemeIcon = themeIconMap[selectedTheme];

  const userInitials = currentUser?.username.slice(0, 2).toUpperCase() ?? "U";
  const textVisibilityClass = isExpanded
    ? "ml-2 max-w-[180px] translate-x-0 opacity-100"
    : "pointer-events-none ml-0 max-w-0 -translate-x-1 opacity-0";
  const iconPositionClass = isExpanded ? "translate-x-0" : "translate-x-2";

  return (
    <div className="bg-background flex min-h-screen">
      <aside
        className={[
          "border-r border-border bg-card text-card-foreground sticky top-0 flex h-screen shrink-0 flex-col self-start transition-[width] duration-300 ease-in-out",
          isExpanded ? "w-72" : "w-20",
        ].join(" ")}
      >
        <div className="flex h-14 items-center justify-center px-2">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setIsExpanded((prev) => !prev)}
            className="w-full"
            aria-label={isExpanded ? "Свернуть панель" : "Развернуть панель"}
          >
            {isExpanded ? <PanelLeftClose /> : <PanelLeftOpen />}
          </Button>
        </div>

        <Separator />

        <div className="py-2 px-2">
          {isAuthenticated && currentUser ? (
            <button
              className={[
                "hover:bg-accent flex w-full items-center overflow-hidden rounded-2xl p-2 text-left transition-colors duration-300",
              ].join(" ")}
              onClick={() => navigate(getPublicProfilePath(currentUser.id))}
              type="button"
            >
              <span
                className={[
                  "flex size-8 shrink-0 items-center justify-center transition-transform duration-300 ease-in-out",
                  iconPositionClass,
                ].join(" ")}
              >
                <Avatar>
                  <AvatarImage src={currentUser.avatar_url ?? undefined} alt={currentUser.username} />
                  <AvatarFallback>{userInitials}</AvatarFallback>
                </Avatar>
              </span>
              <div
                className={[
                  "min-w-0 overflow-hidden whitespace-nowrap transition-[max-width,opacity,transform,margin] duration-300 ease-in-out",
                  textVisibilityClass,
                ].join(" ")}
              >
                  <p className="truncate text-sm font-medium">{currentUser.username}</p>
                  <p className="text-muted-foreground truncate text-xs">Профиль</p>
              </div>
            </button>
          ) : (
            <Button
              variant="outline"
              className={[
                "w-full justify-start gap-0 overflow-hidden transition-colors duration-300",
              ].join(" ")}
              onClick={() => navigate(RoutePath.Auth)}
            >
              <span
                className={[
                  "flex size-8 shrink-0 items-center justify-center transition-transform duration-300 ease-in-out",
                  iconPositionClass,
                ].join(
                  " "
                )}
              >
                <LogIn />
              </span>
              <span
                className={[
                  "overflow-hidden whitespace-nowrap transition-[max-width,opacity,transform,margin] duration-300 ease-in-out",
                  textVisibilityClass,
                ].join(" ")}
              >
                Авторизация
              </span>
            </Button>
          )}
        </div>

        <Separator />

        <nav className="flex flex-1 flex-col gap-1 px-2 py-3">
          {navItems.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.to === RoutePath.Home}>
              {({ isActive }) => (
                <div
                  className={[
                    "flex items-center overflow-hidden rounded-2xl px-2 py-2 text-sm transition-colors duration-300",
                    isActive ? "bg-primary text-primary-foreground" : "hover:bg-accent",
                  ].join(" ")}
                >
                  <span
                    className={[
                      "relative flex size-8 shrink-0 items-center justify-center transition-transform duration-300 ease-in-out",
                      iconPositionClass,
                    ].join(
                      " "
                    )}
                  >
                    <item.icon />
                    {item.to === RoutePath.Notifications && unreadNotificationsCount > 0 ? (
                      <span className="absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-semibold leading-none text-white">
                        {unreadNotificationsCount > 99 ? "99+" : unreadNotificationsCount}
                      </span>
                    ) : null}
                  </span>
                  <span
                    className={[
                      "overflow-hidden whitespace-nowrap transition-[max-width,opacity,transform,margin] duration-300 ease-in-out",
                      textVisibilityClass,
                    ].join(" ")}
                  >
                    {item.label}
                  </span>
                </div>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="px-2 py-3">
          <div
            className={[
              "overflow-hidden transition-all duration-300",
              isExpanded ? "max-h-40 translate-y-0 opacity-100" : "max-h-0 -translate-y-1 opacity-0",
            ].join(" ")}
          >
            <div className="space-y-2 pb-1">
              <p className="text-muted-foreground px-1 text-xs">Тема</p>
              <div className="grid grid-cols-3 gap-1">
                {themeOptions.map((option) => (
                  <Button
                    key={option.value}
                    size="sm"
                    variant={selectedTheme === option.value ? "default" : "outline"}
                    className="h-8 px-2"
                    onClick={() => rootStore.themeStore.setTheme(option.value)}
                  >
                    {option.label}
                  </Button>
                ))}
              </div>
            </div>
          </div>

          <div
            className={[
              "overflow-hidden transition-all duration-300",
              isExpanded ? "max-h-0 -translate-y-1 opacity-0" : "max-h-16 translate-y-0 opacity-100",
            ].join(" ")}
          >
            <Button
              variant="outline"
              className="w-full justify-center px-0"
              onClick={() => rootStore.themeStore.cycleTheme()}
              aria-label={themeLabelMap[selectedTheme]}
            >
              <ThemeIcon />
            </Button>
          </div>
        </div>
      </aside>

      <main className="min-w-0 flex-1">
        <div className="mx-auto w-full max-w-7xl px-4 py-6 md:px-6 md:py-8">
          <Outlet />
        </div>
      </main>
    </div>
  );
};