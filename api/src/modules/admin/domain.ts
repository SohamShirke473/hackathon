import { CivicError } from "../civic/domain.ts";

// Structural checks only — these endpoints never fetch the URL themselves,
// so there is no SSRF surface to guard against beyond rejecting obviously
// local/private literals and anything carrying credentials or a custom port.
const PRIVATE_HOSTNAME = [
  /^localhost$/i,
  /^127\./,
  /^10\./,
  /^172\.(1[6-9]|2\d|3[01])\./,
  /^192\.168\./,
  /^169\.254\./,
  /^0\.0\.0\.0$/,
  /^\[?::1\]?$/,
  /^\[?fc[0-9a-f]{2}:/i,
  /^\[?fe80:/i,
];

/** Throws unless `raw` is a public http(s) URL with no userinfo/custom port. Returns it unchanged (fragment included). */
export function validatePublicUrl(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new CivicError(400, "VALIDATION_ERROR", "url must be a valid absolute URL");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:")
    throw new CivicError(400, "VALIDATION_ERROR", "url must use http or https");
  if (url.username || url.password)
    throw new CivicError(400, "VALIDATION_ERROR", "url must not contain credentials");
  if (url.port) throw new CivicError(400, "VALIDATION_ERROR", "url must not specify a custom port");
  if (PRIVATE_HOSTNAME.some((pattern) => pattern.test(url.hostname)))
    throw new CivicError(400, "VALIDATION_ERROR", "url must be a public address");
  return raw;
}
