import { AdminApiError } from "@/lib/api/admin-client.ts"

export const maxCount = (values: number[]) => Math.max(1, ...values)

export function isForbidden(error: unknown) {
  return error instanceof AdminApiError && error.status === 403
}