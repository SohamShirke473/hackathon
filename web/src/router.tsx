import { createBrowserRouter } from "react-router";
import { ProtectedRoute } from "./components/protected-route.tsx";
import { RootLayout } from "./routes/root.tsx";
import { SignInRoute } from "./routes/sign-in.tsx";
import { SignUpRoute } from "./routes/sign-up.tsx";
import { HomePage } from "./routes/home-page.tsx";
import { RoadmapPage } from "./routes/roadmap-page.tsx";

export const router = createBrowserRouter([
  {
    element: <RootLayout />,
    children: [
      { index: true, element: <HomePage /> },
      {
        element: <ProtectedRoute />,
        children: [{ path: "roadmap", element: <RoadmapPage /> }],
      },
      { path: "sign-in/*", element: <SignInRoute /> },
      { path: "sign-up/*", element: <SignUpRoute /> },
    ],
  },
]);
