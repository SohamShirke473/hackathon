import { createApp } from "./app.ts";
import { loadEnv } from "./config/env.ts";
import { logger } from "./config/logger.ts";
import { closeDb } from "./db/client.ts";
import { startDispatch } from "./inngest/civic.ts";
import { inngest } from "./inngest/index.ts";

const env = loadEnv();
const app = createApp();

const server = app.listen(env.PORT, env.AUTH_MODE === "local-test" ? "127.0.0.1" : "0.0.0.0", () => {
  logger.info(`API listening on :${env.PORT} (${env.NODE_ENV})`);
});
const stopDispatch = startDispatch(inngest, () =>
  logger.warn("Research dispatch unavailable; queued runs will be retried"),
);

function shutdown(signal: string) {
  logger.info({ signal }, "Shutting down");
  stopDispatch();
  server.close(async () => {
    await closeDb();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}

for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, () => shutdown(sig));
}

process.on("unhandledRejection", (err) => {
  logger.error({ errorName: err instanceof Error ? err.name : "UnknownError" }, "Unhandled rejection");
  shutdown("unhandledRejection");
});
