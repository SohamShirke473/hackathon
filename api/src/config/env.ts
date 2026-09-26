import { z } from "zod";

const envSchema = z
  .object({
    PORT: z.coerce.number().int().positive().default(3000),
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace"]).default("info"),
    CORS_ORIGIN: z.string().default("http://localhost:3000,http://localhost:5173"),
    DATABASE_URL: z.string().url().startsWith("postgresql").optional(),
    AUTH_MODE: z.enum(["clerk", "local-test"]).default("clerk"),
    CLERK_PUBLISHABLE_KEY: z.string().min(1).optional(),
    CLERK_SECRET_KEY: z.string().min(1).optional(),
    CLERK_JWT_KEY: z.string().min(1).optional(),
    CLERK_AUTHORIZED_PARTIES: z.string().optional(),
    NIM_API_KEY: z.string().optional(),
    NIM_MODEL: z.string().default("z-ai/glm-5.3-flash"),
    // Vercel AI Gateway. Takes priority over Groq and NIM when set.
    AI_GATEWAY_API_KEY: z.string().optional(),
    AI_GATEWAY_MODEL: z.string().default("openai/gpt-oss-120b"),
    // Groq (OpenAI-compatible). Used instead of NIM when GROQ_API_KEY is set.
    GROQ_API_KEY: z.string().optional(),
    GROQ_MODEL: z.string().default("openai/gpt-oss-120b"),
    EXA_API_KEY: z.string().optional(),
    FIRECRAWL_API_KEY: z.string().optional(),
    RESEARCH_TIMEOUT_MS: z.coerce.number().int().min(1000).max(600000).default(120000),
  })
  .superRefine((value, ctx) => {
    if (value.AUTH_MODE === "local-test" && value.NODE_ENV === "production")
      ctx.addIssue({ code: "custom", message: "local-test authentication is forbidden in production" });
    if (value.AUTH_MODE === "clerk" && (!value.CLERK_SECRET_KEY || !value.CLERK_PUBLISHABLE_KEY))
      ctx.addIssue({ code: "custom", message: "Clerk keys are required in clerk mode" });
    if (value.NODE_ENV === "production" && !value.DATABASE_URL)
      ctx.addIssue({ code: "custom", message: "DATABASE_URL is required in production" });
    const parties = (value.CLERK_AUTHORIZED_PARTIES ?? value.CORS_ORIGIN)
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (
      value.AUTH_MODE === "clerk" &&
      (!parties.length ||
        parties.some((origin) => {
          try {
            const url = new URL(origin);
            return !["http:", "https:"].includes(url.protocol) || url.origin !== origin;
          } catch {
            return true;
          }
        }))
    )
      ctx.addIssue({
        code: "custom",
        message:
          "Clerk authorized parties must be comma-separated HTTP(S) origins without paths or wildcards",
      });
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

export function clerkAuthorizedParties(): string[] {
  const env = loadEnv();
  return (env.CLERK_AUTHORIZED_PARTIES ?? env.CORS_ORIGIN)
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}
