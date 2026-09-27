import { readFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { log, error } from "node:console";
import { parse } from "dotenv";

const root = fileURLToPath(new URL("../", import.meta.url));
let config;
try { config = { ...parse(readFileSync(new URL("../api/.env", import.meta.url))), ...process.env }; }
catch { error("Create api/.env from api/.env.example first. See DEMO.md."); process.exit(1); }
const required = ["DATABASE_URL", "CLERK_PUBLISHABLE_KEY", "CLERK_SECRET_KEY", "EXA_API_KEY",
  config.MODEL_PROVIDER === "nim" ? "NIM_API_KEY" : "AI_GATEWAY_API_KEY"];
const missing = required.filter(name => !config[name]);
if (missing.length) { error(`Missing backend settings: ${missing.join(", ")}`); process.exit(1); }
const port = Number(config.DEMO_API_PORT || 3006);
const webPort = Number(config.DEMO_WEB_PORT || 5176);
const inngestPort = Number(config.DEMO_INNGEST_PORT || 8296);
if ([port, webPort, inngestPort].some(p => !Number.isInteger(p) || p < 1024 || p > 65535)) throw new Error("Invalid demo port");
const api = `http://127.0.0.1:${port}`;
const frontend = `http://localhost:${webPort}`;
const children = [];
let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) {
    if (!child.pid || child.exitCode !== null) continue;
    if (process.platform === "win32") spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" });
    else child.kill("SIGTERM");
  }
  setTimeout(() => process.exit(code), 700);
}
function start(command, args, options = {}) {
  const child = spawn(command, args, { cwd: root, stdio: "inherit", windowsHide: true, ...options });
  children.push(child);
  child.on("error", () => { error("A demo process could not start. Check DEMO.md."); stop(1); });
  child.on("exit", code => { if (!stopping) { error(`A demo process stopped (${code ?? "signal"}).`); stop(code ?? 1); } });
}
log(`Starting the real app at ${frontend}. Sign in with Clerk, create a new plan, and confirm its research brief.`);
log(`Inngest: http://127.0.0.1:${inngestPort}. This is live research and uses your API allowances. Press Ctrl+C to stop all three processes.`);
start(process.execPath, ["--env-file=api/.env", "--import", "tsx", "api/src/server.ts"], {
  env: { ...process.env, PORT: String(port), AUTH_MODE: "clerk", LOG_LEVEL: config.DEMO_LOG_LEVEL || "warn", INNGEST_DEV: "1", INNGEST_BASE_URL: `http://127.0.0.1:${inngestPort}`, MULTI_AGENT_ENABLED: "true",
    CORS_ORIGIN: `${frontend},http://127.0.0.1:${webPort}`, CLERK_AUTHORIZED_PARTIES: `${frontend},http://127.0.0.1:${webPort}` },
});
start(process.execPath, [fileURLToPath(new URL("../node_modules/vite/bin/vite.js", import.meta.url)), "--host", "127.0.0.1", "--port", String(webPort), "--strictPort"], {
  cwd: fileURLToPath(new URL("../web/", import.meta.url)),
  env: { ...process.env, VITE_API_URL: api, VITE_CLERK_PUBLISHABLE_KEY: config.CLERK_PUBLISHABLE_KEY, VITE_USE_MOCK_API: "false" },
});
const inngestArgs = ["--yes", "inngest-cli@latest", "--log-level", "warn", "dev", "--host", "127.0.0.1", "--port", String(inngestPort),
  "--no-discovery", "--connect-gateway-port", "8297", "--connect-gateway-grpc-port", "50156", "--connect-executor-grpc-port", "50157", "-u", `${api}/api/inngest`];
if (process.platform === "win32") start("cmd.exe", ["/d", "/s", "/c", `npx ${inngestArgs.join(" ")}`]);
else start("npx", inngestArgs);
process.on("SIGINT", () => stop());
process.on("SIGTERM", () => stop());
