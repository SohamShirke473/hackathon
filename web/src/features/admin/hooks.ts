import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { adminApi } from "../../lib/api/admin-client.ts";
import type {
  AdminContentEdit,
  AdminRegistryEdit,
  NewAdminContent,
  NewAdminRegistry,
} from "../../lib/api/admin-types.ts";

export const adminKeys = {
  content: (filters: { reviewed?: boolean }) => ["admin", "content", filters] as const,
  registry: (filters: { authority?: string }) => ["admin", "registry", filters] as const,
  analytics: ["admin", "analytics"] as const,
};

export function useAdminAnalytics(days = 30) {
  return useQuery({
    queryKey: [...adminKeys.analytics, days],
    queryFn: () => adminApi.getAnalytics(days),
    refetchOnWindowFocus: false,
  });
}

export function useAdminContent(filters: { reviewed?: boolean } = {}) {
  return useQuery({
    queryKey: adminKeys.content(filters),
    queryFn: () => adminApi.listContent({ limit: 50, reviewed: filters.reviewed }),
  });
}

export function useAdminRegistry(filters: { authority?: string } = {}) {
  return useQuery({
    queryKey: adminKeys.registry(filters),
    queryFn: () => adminApi.listRegistry({ limit: 50, authority: filters.authority }),
  });
}

export function useCreateContent() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: NewAdminContent) => adminApi.createContent(input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin", "content"] }),
  });
}

export function useEditContent() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: AdminContentEdit }) => adminApi.editContent(id, input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin", "content"] }),
  });
}

export function useReviewContent() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, expectedVersion, reviewed }: { id: string; expectedVersion: number; reviewed: boolean }) =>
      adminApi.reviewContent(id, { expectedVersion, reviewed }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin", "content"] }),
  });
}

export function useDeleteContent() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, expectedVersion }: { id: string; expectedVersion: number }) =>
      adminApi.deleteContent(id, { expectedVersion }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin", "content"] }),
  });
}

export function useCreateRegistry() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: NewAdminRegistry) => adminApi.createRegistry(input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin", "registry"] }),
  });
}

export function useEditRegistry() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ slug, input }: { slug: string; input: AdminRegistryEdit }) => adminApi.editRegistry(slug, input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin", "registry"] }),
  });
}

export function useDeleteRegistry() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ slug, expectedVersion }: { slug: string; expectedVersion: number }) =>
      adminApi.deleteRegistry(slug, { expectedVersion }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin", "registry"] }),
  });
}
