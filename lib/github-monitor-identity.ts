// The scanner uses GitHub Actions OIDC. No shared API key is needed for worker access.
const issuer = "https://token.actions.githubusercontent.com";
const audience = "sendwise-tiktok-monitor";
const repository = "Xuanming-Guo/ai-growth";
type MonitorWorkflow = "tiktok-monitor.yml" | "prepared-video.yml";
const scannerWorkflow: readonly MonitorWorkflow[] = ["tiktok-monitor.yml"];
let cachedKeys: (JsonWebKey & { kid?: string; alg?: string; use?: string })[] = [];
let keysExpireAt = 0;

async function signingKeys() {
  if (Date.now() < keysExpireAt) return cachedKeys;
  const response = await fetch(`${issuer}/.well-known/jwks`, { signal: AbortSignal.timeout(4000) });
  if (!response.ok) throw new Error("GitHub identity keys unavailable");
  const data = await response.json() as { keys?: (JsonWebKey & { kid?: string; alg?: string; use?: string })[] };
  if (!Array.isArray(data.keys)) throw new Error("GitHub identity keys malformed");
  cachedKeys = data.keys;
  keysExpireAt = Date.now() + 5 * 60_000;
  return cachedKeys;
}

function decodeJson(part: string): Record<string, unknown> | null {
  try {
    const normalized = part.replace(/-/g, "+").replace(/_/g, "/");
    const bytes = Uint8Array.from(atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=")), (char) => char.charCodeAt(0));
    const value: unknown = JSON.parse(new TextDecoder().decode(bytes));
    return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
  } catch { return null; }
}

export async function authorizedMonitorRun(request: Request, allowedWorkflows: readonly MonitorWorkflow[] = scannerWorkflow): Promise<boolean> {
  const authorization = request.headers.get("authorization") || "";
  if (!authorization.startsWith("Bearer ") || authorization.length > 6000) return false;
  const token = authorization.slice(7);
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  const header = decodeJson(parts[0]), claims = decodeJson(parts[1]);
  if (!header || !claims || header.alg !== "RS256" || typeof header.kid !== "string" || header.kid.length > 200) return false;
  const now = Math.floor(Date.now() / 1000);
  const validWorkflow = allowedWorkflows.some((workflow) => claims.workflow_ref === `${repository}/.github/workflows/${workflow}@refs/heads/main`);
  if (claims.iss !== issuer || claims.aud !== audience || claims.repository !== repository ||
    !validWorkflow || claims.ref !== "refs/heads/main" ||
    !["schedule", "workflow_dispatch", "push"].includes(String(claims.event_name)) ||
    claims.runner_environment !== "github-hosted" ||
    typeof claims.exp !== "number" || claims.exp <= now || claims.exp > now + 900 ||
    typeof claims.iat !== "number" || claims.iat > now + 60 || claims.iat < now - 900 ||
    (typeof claims.nbf === "number" && claims.nbf > now + 60)) return false;
  try {
    const keys = await signingKeys();
    const jwk = keys.find((key) => key.kid === header.kid && key.kty === "RSA" && key.alg === "RS256" && key.use === "sig");
    if (!jwk) return false;
    const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    const signature = Uint8Array.from(atob(parts[2].replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(parts[2].length / 4) * 4, "=")), (char) => char.charCodeAt(0));
    return crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, signature, new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
  } catch { return false; }
}
