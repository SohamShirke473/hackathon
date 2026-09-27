import { SignInButton, SignUpButton, useAuth } from "@clerk/react";
import { useTranslation } from "react-i18next";
import { Outlet } from "react-router";
import { Button } from "./ui/button.tsx";

export function ProtectedRoute() {
  const { isLoaded, isSignedIn } = useAuth();
  const { t } = useTranslation();

  if (!isLoaded) {
    return (
      <div className="flex flex-col items-center justify-center p-12 text-center">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent mb-3" />
        <p className="text-sm text-muted-foreground">{t("protectedRoute.checkingAuth")}</p>
      </div>
    );
  }

  if (!isSignedIn) {
    return (
      <div className="mx-auto max-w-md rounded-xl border bg-card p-8 text-card-foreground shadow-sm text-center my-8">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-primary/10 text-primary">
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="28"
            height="28"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <rect width="18" height="11" x="3" y="11" rx="2" ry="2" />
            <path d="M7 11V7a5 5 0 0 1 10 0v4" />
          </svg>
        </div>
        <h2 className="text-xl font-semibold tracking-tight mb-2">{t("protectedRoute.title")}</h2>
        <p className="text-sm text-muted-foreground mb-6 leading-relaxed">{t("protectedRoute.description")}</p>
        <div className="flex flex-col sm:flex-row gap-3 justify-center">
          <SignInButton mode="modal">
            <Button className="w-full sm:w-auto px-6">{t("protectedRoute.signIn")}</Button>
          </SignInButton>
          <SignUpButton mode="modal">
            <Button variant="outline" className="w-full sm:w-auto px-6">
              {t("protectedRoute.createAccount")}
            </Button>
          </SignUpButton>
        </div>
      </div>
    );
  }

  return <Outlet />;
}
