import pino from "pino";
import { loadEnv } from "./env.ts";

const env = loadEnv();
const isDev = env.NODE_ENV !== "production";

export const logger = pino({
  level: env.LOG_LEVEL,
  redact: ["req.headers.authorization", "req.headers.cookie", "res.headers['set-cookie']"],
  transport: isDev
    ? { target: "pino-pretty", options: { colorize: true, singleLine: true } }
    : undefined,
});
