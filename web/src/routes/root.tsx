import { SignInButton, SignUpButton, UserButton, useAuth } from "@clerk/react";
import {
  Landmark,
  Languages,
  MapPin,
  Moon,
  Sun,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link, NavLink, Outlet } from "react-router";

import { setTokenGetter } from "@/lib/api/auth-token.ts";
import { Button } from "@/components/ui/button.tsx";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu.tsx";
import { useTheme } from "@/components/theme-provider.tsx";

const navLinkClass = ({ isActive }: { isActive: boolean }) =>
  [
    "relative rounded-lg px-3 py-2 text-sm font-medium transition-all duration-150",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30",
    isActive
      ? "bg-primary/10 text-primary font-semibold"
      : "text-muted-foreground hover:bg-muted/70 hover:text-foreground",
  ].join(" ");

const mobileNavLinkClass = ({ isActive }: { isActive: boolean }) =>
  [
    "rounded-lg px-2 py-2 text-xs font-medium transition-all duration-150",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30",
    isActive
      ? "bg-primary/10 text-primary font-semibold"
      : "text-muted-foreground hover:bg-muted/70 hover:text-foreground",
  ].join(" ");

const LANGUAGES = [
  { code: "en", label: "English" },
  { code: "hi", label: "हिन्दी" },
  { code: "mr", label: "मराठी" },
];

export function RootLayout() {
  const { isLoaded, isSignedIn, getToken } = useAuth();

  useEffect(() => {
    setTokenGetter(() => getToken());
  }, [getToken]);

  const { resolvedTheme, setTheme } = useTheme();
  const [language, setLanguage] = useState(LANGUAGES[0].code);

  return (
    <div className="min-h-svh bg-background text-foreground">
      <header className="sticky top-0 z-40 border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/85">
        <div className="mx-auto flex h-16 w-full max-w-[1600px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          {/* Brand */}
          <Link
            to="/"
            aria-label="CivicPath home"
            className="group flex shrink-0 items-center gap-2.5"
          >
            <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-sm transition-transform duration-150 group-hover:scale-[1.03]">
              <Landmark className="size-4" />
            </span>

            <span className="hidden text-[15px] font-semibold tracking-tight sm:inline">
              CivicPath
            </span>
          </Link>

          {/* Desktop navigation */}
          <nav
            aria-label="Main navigation"
            className="hidden items-center gap-1 sm:flex"
          >
            <NavLink to="/" end className={navLinkClass}>
              Home
            </NavLink>

            <NavLink to="/explore" className={navLinkClass}>
              Explore
            </NavLink>

            <NavLink to="/plans" className={navLinkClass}>
              My Tasks
            </NavLink>

            <NavLink to="/resources" className={navLinkClass}>
              Resources
            </NavLink>

            <NavLink to="/admin" className={navLinkClass}>
              Admin
            </NavLink>
          </nav>

          {/* Right actions */}
          <div className="flex items-center gap-1.5 sm:gap-2">
            {/* Location */}
            <div className="hidden items-center gap-1.5 rounded-full border bg-muted/30 px-3 py-1.5 text-xs font-medium text-muted-foreground md:flex">
              <MapPin className="size-3.5" />
              <span>Mumbai, MH</span>
            </div>

            {/* Language */}
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-9 rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
                    aria-label="Choose language"
                  />
                }
              >
                <Languages className="size-4" />
              </DropdownMenuTrigger>

              <DropdownMenuContent align="end" className="w-36">
                <DropdownMenuRadioGroup
                  value={language}
                  onValueChange={setLanguage}
                >
                  {LANGUAGES.map(({ code, label }) => (
                    <DropdownMenuRadioItem key={code} value={code}>
                      {label}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Theme */}
            <Button
              variant="ghost"
              size="icon"
              className="size-9 rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
              aria-label={
                resolvedTheme === "dark"
                  ? "Switch to light mode"
                  : "Switch to dark mode"
              }
              onClick={() =>
                setTheme(resolvedTheme === "dark" ? "light" : "dark")
              }
            >
              {resolvedTheme === "dark" ? (
                <Moon className="size-4" />
              ) : (
                <Sun className="size-4" />
              )}
            </Button>

            {/* Authentication */}
            {isLoaded &&
              (isSignedIn ? (
                <div className="ml-0.5">
                  <UserButton
                    appearance={{
                      elements: {
                        avatarBox: "size-8",
                      },
                    }}
                  />
                </div>
              ) : (
                <div className="ml-1 flex items-center gap-1.5">
                  <SignInButton mode="modal">
                    <Button
                      size="sm"
                      variant="ghost"
                      className="hidden rounded-lg sm:inline-flex"
                    >
                      Sign in
                    </Button>
                  </SignInButton>

                  <SignUpButton mode="modal">
                    <Button size="sm" className="rounded-lg">
                      Sign up
                    </Button>
                  </SignUpButton>
                </div>
              ))}
          </div>
        </div>

        {/* Mobile navigation */}
        <nav
          aria-label="Mobile navigation"
          className="grid grid-cols-4 gap-1 border-t bg-background px-3 py-2 sm:hidden"
        >
          <NavLink to="/" end className={mobileNavLinkClass}>
            Home
          </NavLink>

          <NavLink to="/explore" className={mobileNavLinkClass}>
            Explore
          </NavLink>

          <NavLink to="/plans" className={mobileNavLinkClass}>
            My Tasks
          </NavLink>

          <NavLink to="/resources" className={mobileNavLinkClass}>
            Resources
          </NavLink>
        </nav>
      </header>

      <main className="w-full min-w-0">
        <Outlet />
      </main>
    </div>
  );
}