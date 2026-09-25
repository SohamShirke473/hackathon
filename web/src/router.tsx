import { createBrowserRouter } from "react-router";
import { ProtectedRoute } from "./components/protected-route.tsx";
import { RootLayout } from "./routes/root.tsx";
import { SignInRoute } from "./routes/sign-in.tsx";
import { SignUpRoute } from "./routes/sign-up.tsx";
import { TodosPage } from "./routes/todos-page.tsx";

export const router = createBrowserRouter([
  {
    element: <RootLayout />,
    children: [
      {
        element: <ProtectedRoute />,
        children: [{ index: true, element: <TodosPage /> }],
      },
      { path: "sign-in/*", element: <SignInRoute /> },
      { path: "sign-up/*", element: <SignUpRoute /> },
    ],
  },
]);
