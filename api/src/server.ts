import { createApp } from "./app.ts";
import { loadEnv } from "./config/env.ts";
import { logger } from "./config/logger.ts";
import { closeDb } from "./db/client.ts";

const env = loadEnv();
const app = createApp();

const server = app.listen(env.PORT, () => {
  logger.info(`API listening on :${env.PORT} (${env.NODE_ENV})`);
});

function shutdown(signal: string) {
  logger.info({ signal }, "Shutting down");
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
  logger.error({ err }, "Unhandled rejection");
  shutdown("unhandledRejection");
});
