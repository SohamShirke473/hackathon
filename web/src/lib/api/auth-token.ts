/**
 * Bridge between Clerk (a React hook) and the plain API client.
 * The root layout registers Clerk's `getToken` here. Until it has, fall back to
 * the Clerk instance Clerk's React SDK puts on `window`.
 */

type TokenGetter = () => Promise<string | null>;

type ClerkGlobal = { session?: { getToken: () => Promise<string | null> } | null };

let getter: TokenGetter | null = null;

export function setTokenGetter(next: TokenGetter) {
  getter = next;
}

export async function getSessionToken(): Promise<string | null> {
  if (getter) return getter();
  const clerk = (window as unknown as { Clerk?: ClerkGlobal }).Clerk;
  return (await clerk?.session?.getToken()) ?? null;
}
