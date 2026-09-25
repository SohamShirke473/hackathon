import { env } from "../env.ts";

export type TokenGetter = () => Promise<string | null>;

export class ApiClientError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
  }
}

type RequestOptions = {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  body?: unknown;
};

/** fetch wrapper: base URL, Clerk Bearer token, API {message} errors, 401 passthrough. */
export async function api<T>(path: string, getToken: TokenGetter, options: RequestOptions = {}): Promise<T> {
  const token = await getToken();
  const res = await fetch(`${env.VITE_API_URL}${path}`, {
    method: options.method ?? "GET",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });

  if (res.status === 401) {
    throw new ApiClientError(401, "Unauthorized");
  }
  if (!res.ok) {
    const data = (await res.json().catch(() => null)) as { message?: string } | null;
    throw new ApiClientError(res.status, data?.message ?? `Request failed (${res.status})`);
  }
  return (await res.json()) as T;
}
