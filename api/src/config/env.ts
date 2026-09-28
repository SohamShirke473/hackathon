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
    NIM_MODEL: z.string().default("openai/gpt-oss-20b"),
    // Model provider switch: vercel AI gateway (default) or NIM fallback.
    MODEL_PROVIDER: z.enum(["gateway", "nim"]).default("gateway"),
    AI_GATEWAY_API_KEY: z.string().optional(),
    AI_GATEWAY_MODEL: z.string().default("openai/gpt-5-nano"),
    RAG_ENABLED: z.enum(["true", "false"]).default("false").transform(v => v === "true"),
    AI_GATEWAY_EMBEDDING_MODEL: z.literal("voyage/voyage-4-lite").default("voyage/voyage-4-lite"),
    RAG_TOP_K: z.coerce.number().int().min(1).max(20).default(8),
    RAG_MIN_SIMILARITY: z.coerce.number().min(0).max(1).default(0.5),
    RAG_MAX_LOOKUPS: z.coerce.number().int().min(1).max(6).default(3),
    SOURCE_CACHE_TTL_HOURS: z.coerce.number().int().min(1).max(168).default(24),
    EXA_API_KEY: z.string().optional(),
    FIRECRAWL_API_KEY: z.string().optional(),
    MULTI_AGENT_ENABLED: z.enum(["true", "false"]).default("true").transform(v => v === "true"),
    RESEARCH_MAX_AGENTS: z.coerce.number().int().min(1).max(3).default(3),
    RESEARCH_DEADLINE_MS: z.coerce.number().int().min(1000).max(300000).default(90000),
    RESEARCH_FINALISE_MS: z.coerce.number().int().min(1000).max(180000).default(60000),
    // Chat follow-ups ("ask") get a much shorter budget than full roadmap generation:
    // saved evidence already answers most questions, so a slow live-research fallback
    // should fail fast with an apology instead of running for minutes.
    RESEARCH_ASK_DEADLINE_MS: z.coerce.number().int().min(1000).max(120000).default(40000),
    RESEARCH_ASK_FINALISE_MS: z.coerce.number().int().min(1000).max(60000).default(20000),
    RESEARCH_CALL_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60000).default(25000),
    RESEARCH_MAX_MODEL_CALLS: z.coerce.number().int().min(4).max(30).default(18),
    FIRECRAWL_MAX_CREDITS_PER_RUN: z.coerce.number().int().min(0).max(20).default(3),
    // Token/budget guards for the research loop. Lower = fewer tokens per run.
    RESEARCH_MAX_SEARCHES: z.coerce.number().int().min(1).max(12).default(6),
    // Shared ordinary-turn allowance: intake consumes one before research begins.
    RESEARCH_MAX_TURNS: z.coerce.number().int().min(1).max(20).default(16),
    RESEARCH_FINALISATION_TURNS: z.coerce.number().int().min(1).max(8).default(4),
    RESEARCH_MAX_EXTRACT_URLS: z.coerce.number().int().min(1).max(12).default(8),
    RESEARCH_MAX_PDF_PAGES: z.coerce.number().int().min(1).max(20).default(12),
    MODEL_SOURCE_CHARS: z.coerce.number().int().min(2000).max(40000).default(24000),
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
