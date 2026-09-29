export const ADMIN_USER_IDS = new Set([
  "user_3JnsvJTkYgx5lEKjNr1B970s6UW",
  "user_3Jrozs5MWWwqWWoqe3vZKJm8cvf",
  "user_3Jo4RdrlmAAanmNXOORzQxjLxsV",
  "user_3Ju9dhLo9EbQ5EhyHYIcYfIIX97",
])

export function isAdminUser(userId: string | null | undefined): boolean {
  return userId !== null && userId !== undefined && ADMIN_USER_IDS.has(userId)
}
