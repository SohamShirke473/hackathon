import { Navigate, createBrowserRouter } from "react-router";
import { ProtectedRoute } from "./components/protected-route.tsx";
import { AdminRoute } from "./components/admin-route.tsx";
import { RootLayout } from "./routes/root.tsx";
import { SignInRoute } from "./routes/sign-in.tsx";
import { SignUpRoute } from "./routes/sign-up.tsx";
import { HomePage } from "./routes/home-page.tsx";

export const router = createBrowserRouter([
  {
    element: <RootLayout />,
    children: [
      { index: true, element: <HomePage /> },
      { path: "explore", lazy: async () => ({ Component: (await import("./routes/explore-page.tsx")).ExplorePage }) },
      { path: "resources", lazy: async () => ({ Component: (await import("./routes/resources-page.tsx")).ResourcesPage }) },
      {
        element: <ProtectedRoute />,
        children: [
          { path: "plans", lazy: async () => ({ Component: (await import("./routes/plans-page.tsx")).PlansPage }) },
          { path: "plans/:planId", lazy: async () => ({ Component: (await import("./routes/plan-page.tsx")).PlanPage }) },
          {
            element: <AdminRoute />,
            children: [{ path: "admin", lazy: async () => ({ Component: (await import("./routes/admin-page.tsx")).AdminPage }) }],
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
