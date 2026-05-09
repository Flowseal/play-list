import { createBrowserRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import { AppLayout } from '@/layout/app/AppLayout'
import { ErrorLayout } from "./layout/error/ErrorLayout";
import { RoutePath } from '@/routes'
import { HomePage } from "@/pages/home/HomePage";
import { ListsPage } from "@/pages/lists/ListsPage.tsx";
import { ListDetailsPage } from "@/pages/lists/ListDetailsPage.tsx";
import { NotificationsPage } from "@/pages/notifications/NotificationsPage";
import { FriendsPage } from "@/pages/friends/FriendsPage";
import { PublicProfilePage } from "@/pages/profile/PublicProfilePage.tsx";
import { AuthPage } from "@/pages/auth/AuthPage";

function App() {
  const routes = createBrowserRouter([
    {
      element: <AppLayout />,
      errorElement: <ErrorLayout />,
      children: [
        { index: true, Component: HomePage },
        { path: RoutePath.Lists, Component: ListsPage },
        { path: RoutePath.ListDetails, Component: ListDetailsPage },
        { path: RoutePath.Notifications, Component: NotificationsPage },
        { path: RoutePath.Friends, Component: FriendsPage },
        { path: RoutePath.PublicProfile, Component: PublicProfilePage },
        { path: RoutePath.Auth, Component: AuthPage },
      ],
    },
  ]);

  return <RouterProvider router={routes} />
}

export default App
