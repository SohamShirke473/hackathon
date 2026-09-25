import { QueryClient } from "@tanstack/react-query";

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 30_000,
      refetchOnWindowFocus: false,
    },
  },
});

export const todoKeys = {
  all: ["todos"] as const,
  list: (completed?: boolean) => ["todos", "list", completed ?? "all"] as const,
};
