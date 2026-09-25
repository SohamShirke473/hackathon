import { z } from "zod";

const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(3000),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace"]).default("info"),
  CORS_ORIGIN: z.string().default("http://localhost:3000,http://localhost:5173"),
  DATABASE_URL: z.string().url().startsWith("postgresql"),
  CLERK_PUBLISHABLE_KEY: z.string().min(1),
  CLERK_SECRET_KEY: z.string().min(1),
});

export type Env = z.infer<typeof envSchema>;

let cached: Env | undefined;

export function loadEnv(): Env {
  if (cached) return cached;
  cached = envSchema.parse(process.env);
  return cached;
}

export function corsOrigins(): (string | RegExp)[] {
  const env = loadEnv();
  const configured = env.CORS_ORIGIN.split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  if (env.NODE_ENV === "development") {
    return [...configured, /^http:\/\/localhost:\d+$/, /^http:\/\/127\.0\.0\.1:\d+$/];
  }

  return configured;
}
