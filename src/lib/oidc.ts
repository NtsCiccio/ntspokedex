import { pollOidc, SyncApiError } from "@/services/syncApi";

export const OIDC_STORAGE_KEY = "ntspokedex.oidc.pending";

export interface PendingOidcFlow {
  baseUrl: string;
  flowId: string;
  pollSecret: string;
  expiresAt: string;
}

function localHostname(hostname: string): boolean {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]";
}

export function validateOidcUrl(raw: string | undefined, errorCode = "oidc_start_failed"): string {
  if (!raw) throw new SyncApiError(500, errorCode, "Server did not return a redirect URL");
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new SyncApiError(500, errorCode, "Server returned an invalid redirect URL");
  }
  if (url.protocol !== "https:" && !(url.protocol === "http:" && localHostname(url.hostname))) {
    throw new SyncApiError(500, errorCode, "Server returned an insecure redirect URL");
  }
  return url.toString();
}

export function validateSameOriginOidcUrl(raw: string | undefined, baseUrl: string): string {
  const url = new URL(validateOidcUrl(raw));
  if (url.origin !== baseUrl) {
    throw new SyncApiError(500, "oidc_start_failed", "Server returned a foreign redirect URL");
  }
  return url.toString();
}

export function savePendingOidcFlow(flow: PendingOidcFlow): void {
  try {
    sessionStorage.setItem(OIDC_STORAGE_KEY, JSON.stringify(flow));
  } catch (error) {
    console.warn("failed to persist pending OIDC flow", error);
  }
}

export function readPendingOidcFlow(): PendingOidcFlow | null {
  try {
    const raw = sessionStorage.getItem(OIDC_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingOidcFlow>;
    if (
      typeof parsed.baseUrl !== "string" ||
      typeof parsed.flowId !== "string" ||
      typeof parsed.pollSecret !== "string" ||
      typeof parsed.expiresAt !== "string" ||
      !Number.isFinite(Date.parse(parsed.expiresAt))
    ) {
      clearPendingOidcFlow();
      return null;
    }
    return {
      baseUrl: parsed.baseUrl,
      flowId: parsed.flowId,
      pollSecret: parsed.pollSecret,
      expiresAt: parsed.expiresAt,
    };
  } catch (error) {
    console.warn("failed to read pending OIDC flow", error);
    clearPendingOidcFlow();
    return null;
  }
}

export function clearPendingOidcFlow(): void {
  try {
    sessionStorage.removeItem(OIDC_STORAGE_KEY);
  } catch (error) {
    console.warn("failed to clear pending OIDC flow", error);
  }
}

export interface WaitForOidcOptions {
  cancelled?: () => boolean;
  intervalMs?: number;
  wait?: (ms: number) => Promise<void>;
  now?: () => number;
}

export async function waitForOidcToken(
  flow: PendingOidcFlow,
  options: WaitForOidcOptions = {},
): Promise<string> {
  const intervalMs = options.intervalMs ?? 1500;
  const wait =
    options.wait ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const now = options.now ?? Date.now;
  const expiresAt = Date.parse(flow.expiresAt);

  while (true) {
    if (options.cancelled?.()) {
      throw new SyncApiError(0, "oidc_cancelled", "Sign-in cancelled");
    }
    if (now() >= expiresAt) {
      throw new SyncApiError(404, "oidc_flow_expired", "Sign-in flow expired");
    }
    const result = await pollOidc(flow.baseUrl, flow.flowId, flow.pollSecret);
    if (result.status === "complete") return result.token;
    if (result.status === "failed") {
      throw new SyncApiError(401, result.error, result.error);
    }
    await wait(intervalMs);
  }
}
