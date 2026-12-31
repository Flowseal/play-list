import { createBrowserRouter, redirect } from "react-router";
import { RouterProvider } from "react-router/dom";
import { Skeleton } from "@/components/ui/skeleton";
import { AppLayout } from "@/layout/app/AppLayout";
import { ErrorLayout } from "@/layout/error/ErrorLayout";
import { ListsPage } from "@/pages/lists/ListsPage";
import { RoutePath } from "@/routes";

const router = createBrowserRouter([
  {
    element: <AppLayout />,
    errorElement: <ErrorLayout />,
    hydrateFallbackElement: <Skeleton className="m-6 h-36" />,
    children: [
      {
        index: true,
        loader: () => redirect(RoutePath.Lists),
      },
      {
        path: RoutePath.Lists,
        Component: ListsPage,
      },
      {
        path: RoutePath.Search,
        lazy: async () => ({ Component: (await import("@/pages/search/SearchPage")).SearchPage }),
      },
      {
        path: RoutePath.ListDetails,
        lazy: async () => ({ Component: (await import("@/pages/lists/ListDetailsPage")).ListDetailsPage }),
      },
      {
        path: RoutePath.Notifications,
        lazy: async () => ({
          Component: (await import("@/pages/notifications/NotificationsPage")).NotificationsPage,
        }),
      },
      {
        path: RoutePath.Friends,
        lazy: async () => ({ Component: (await import("@/pages/friends/FriendsPage")).FriendsPage }),
      },
      {
        path: RoutePath.PublicProfile,
        lazy: async () => ({
          Component: (await import("@/pages/profile/PublicProfilePage")).PublicProfilePage,
        }),
      },
      {
        path: RoutePath.Auth,
        lazy: async () => ({ Component: (await import("@/pages/auth/AuthPage")).AuthPage }),
      },
    ],
  },
]);

export default function App() {
  return <RouterProvider router={router} />;
}
