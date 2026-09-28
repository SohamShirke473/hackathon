import { Navigate, createBrowserRouter } from "react-router";
import { ProtectedRoute } from "./components/protected-route.tsx";
import { AdminRoute } from "./components/admin-route.tsx";
import { RootLayout } from "./routes/root.tsx";
import { SignInRoute } from "./routes/sign-in.tsx";
import { SignUpRoute } from "./routes/sign-up.tsx";
import { HomePage } from "./routes/home-page.tsx";
import { ExplorePage } from "./routes/explore-page.tsx";
import { ResourcesPage } from "./routes/resources-page.tsx";
import { PlansPage } from "./routes/plans-page.tsx";
import { PlanPage } from "./routes/plan-page.tsx";
import { AdminPage } from "./routes/admin-page.tsx";

export const router = createBrowserRouter([
  {
    element: <RootLayout />,
    children: [
      { index: true, element: <HomePage /> },
      { path: "explore", element: <ExplorePage /> },
      { path: "resources", element: <ResourcesPage /> },
      {
        element: <ProtectedRoute />,
        children: [
          { path: "plans", element: <PlansPage /> },
          { path: "plans/:planId", element: <PlanPage /> },
          {
            element: <AdminRoute />,
            children: [{ path: "admin", element: <AdminPage /> }],
          },
        ],
      },
      // Old link from before the rename.
      { path: "roadmap", element: <Navigate to="/plans" replace /> },
      { path: "sign-in/*", element: <SignInRoute /> },
      { path: "sign-up/*", element: <SignUpRoute /> },
    ],
  },
]);
