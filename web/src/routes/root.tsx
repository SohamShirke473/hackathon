import { SignInButton, SignUpButton, UserButton, useAuth } from "@clerk/react";
import { Map, Monitor, Moon, Sun } from "lucide-react";
import { useEffect } from "react";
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
  `rounded-md px-2.5 py-1.5 text-sm font-medium transition-colors ${
    isActive ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground"
  }`;

export function RootLayout() {
  const { isLoaded, isSignedIn, getToken } = useAuth();

  // Let the API client attach the current Clerk session token to every request.
  useEffect(() => {
    setTokenGetter(() => getToken());
  }, [getToken]);

  const { theme, resolvedTheme, setTheme } = useTheme();

  return (
    <div className="min-h-svh bg-background text-foreground">
      <header className="sticky top-0 z-40 border-b bg-background/85 backdrop-blur supports-[backdrop-filter]:bg-background/70">
        <div className="mx-auto flex h-14 w-full max-w-[1600px] items-center justify-between gap-4 px-4">
          <div className="flex items-center gap-6">
            <Link to="/" className="flex items-center gap-2 font-semibold tracking-tight">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                <Map className="h-4 w-4" />
              </span>
              <span className="hidden sm:inline">Civic Roadmap</span>
            </Link>
            <nav aria-label="Main" className="flex items-center gap-1">
              <NavLink to="/" end className={navLinkClass}>
                Home
              </NavLink>
              <NavLink to="/plans" className={navLinkClass}>
                Plans
              </NavLink>
            </nav>
          </div>

          <div className="flex items-center gap-2">
            {isLoaded &&
              (isSignedIn ? (
                <UserButton />
              ) : (
                <>
                  <SignInButton mode="modal">
                    <Button size="sm" variant="ghost">
                      Sign in
                    </Button>
                  </SignInButton>
                  <SignUpButton mode="modal">
                    <Button size="sm">Sign up</Button>
                  </SignUpButton>
                </>
              ))}

            <DropdownMenu>
              <DropdownMenuTrigger
                render={<Button variant="ghost" size="icon" className="size-11" aria-label="Choose theme" />}
              >
                {resolvedTheme === "dark" ? <Moon /> : <Sun />}
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-36">
                <DropdownMenuRadioGroup value={theme} onValueChange={(v) => setTheme(v as "light" | "dark" | "system")}>
                  <DropdownMenuRadioItem value="light">
                    <Sun /> Light
                  </DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="dark">
                    <Moon /> Dark
                  </DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="system">
                    <Monitor /> System
                  </DropdownMenuRadioItem>
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </header>
      <main className="w-full min-w-0">
        <Outlet />
      </main>
    </div>
  );
}
