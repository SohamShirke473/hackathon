import { z } from "zod";

const envSchema = z.object({
  VITE_API_URL: z.string().url().default("http://localhost:3000"),
  VITE_CLERK_PUBLISHABLE_KEY: z.string().min(1, "VITE_CLERK_PUBLISHABLE_KEY is required"),
  /** "true" = use the in-browser mock API with sample data instead of the real backend. */
  VITE_USE_MOCK_API: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
});

export const env = envSchema.parse(import.meta.env);
