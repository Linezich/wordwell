// Access tokens stay in memory. The rotating refresh token is held in an
// HttpOnly cookie and is never exposed to application JavaScript.
export type AuthTokens = { accessToken: string };
const SESSION_MARKER_STORAGE_KEY = "wordwell.hasSession";
const CSRF_COOKIE_NAME = process.env.NODE_ENV === "production" ? "__Host-wordwell_csrf" : "wordwell_csrf";
const ACCESS_TOKEN_EXPIRY_MARGIN_MS = 30_000;

// Decoding is only a scheduling hint. The API still verifies the signature,
// session revocation, and permissions on every protected request.
function accessTokenNeedsRefresh(accessToken: string) {
  try {
    const payload = accessToken.split(".")[1];
    const decoded: unknown = JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/")));
    if (!decoded || typeof decoded !== "object" || !("exp" in decoded)) return false;
    return typeof decoded.exp === "number" && Number.isFinite(decoded.exp) &&
      decoded.exp * 1000 <= Date.now() + ACCESS_TOKEN_EXPIRY_MARGIN_MS;
  } catch {
    // Opaque or malformed tokens must be checked by the server, not trusted.
    return false;
  }
}
export class ApiError extends Error {
  readonly status: number;
  readonly body: unknown;

  constructor(
    message: string,
    status: number,
    body: unknown = null,
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.body = body;
  }
}
export function isAborted(error: unknown) {
  return error instanceof Error && error.name === "AbortError";
}
export function errorMessage(
  error: unknown,
  fallback = "Something went wrong.",
) {
  return error instanceof Error ? error.message : fallback;
}
export async function readBody(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}
function messageFrom(body: unknown, fallback: string) {
  return body &&
    typeof body === "object" &&
    "message" in body &&
    typeof body.message === "string"
    ? body.message
    : fallback;
}
function validAccessToken(value: unknown): value is { accessToken: string } {
  return (
    !!value &&
    typeof value === "object" &&
    "accessToken" in value &&
    typeof value.accessToken === "string" &&
    value.accessToken.length > 0
  );
}
async function withCrossTabRefreshLock<T>(operation: () => Promise<T>): Promise<T> {
  if (typeof navigator === "undefined" || !navigator.locks) return operation();
  return await navigator.locks.request("wordwell-auth-refresh", { mode: "exclusive" }, operation);
}
type AuthChannelMessage =
  | { type: "refresh-complete"; accessToken: string; userId: string }
  | { type: "signed-out" };

function tokenUserId(token: string): string | null {
  try {
    const payload = token.split(".")[1];
    const decoded: unknown = JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/")));
    return decoded && typeof decoded === "object" && "id" in decoded && typeof decoded.id === "string"
      ? decoded.id
      : null;
  } catch {
    return null;
  }
}
function csrfToken() {
  if (typeof document === "undefined") return "";
  const prefix = `${CSRF_COOKIE_NAME}=`;
  const item = document.cookie.split(";").map((part) => part.trim()).find((part) => part.startsWith(prefix));
  return item ? decodeURIComponent(item.slice(prefix.length)) : "";
}
// Factory makes refresh races testable without a browser or a real backend.
export function createApiClient(
  fetcher: typeof fetch = (...args) => fetch(...args),
) {
  let tokens: AuthTokens | null = null;
  let generation = 0;
  let refresh: Promise<boolean> | null = null;
  let restoration: Promise<AuthTokens | null> | null = null;
  const listeners = new Set<() => void>();
  const channel = typeof window !== "undefined" && "BroadcastChannel" in window
    ? new BroadcastChannel("wordwell-auth")
    : null;
  function updateSessionMarker(hasSession: boolean) {
    try {
      if (typeof window === "undefined") return;
      if (hasSession) window.sessionStorage.setItem(SESSION_MARKER_STORAGE_KEY, "1");
      else window.sessionStorage.removeItem(SESSION_MARKER_STORAGE_KEY);
    } catch {
      // Cookie-backed session restoration still works without browser storage.
    }
  }
  function readSessionMarker() {
    try {
      return typeof window !== "undefined" && window.sessionStorage.getItem(SESSION_MARKER_STORAGE_KEY) === "1";
    } catch {
      return false;
    }
  }
  function setTokens(next: AuthTokens | null) {
    tokens = next;
    updateSessionMarker(next !== null);
    generation += 1;
    refresh = null;
    restoration = null;
    for (const listener of listeners) listener();
    if (!next) channel?.postMessage({ type: "signed-out" } satisfies AuthChannelMessage);
  }
  function installRefreshedToken(accessToken: string, announce: boolean) {
    tokens = { accessToken };
    updateSessionMarker(true);
    for (const listener of listeners) listener();
    if (announce) {
      const userId = tokenUserId(accessToken);
      if (userId) channel?.postMessage({ type: "refresh-complete", accessToken, userId } satisfies AuthChannelMessage);
    }
  }
  channel?.addEventListener("message", (event: MessageEvent<AuthChannelMessage>) => {
    const message = event.data;
    if (message?.type === "signed-out") {
      tokens = null;
      updateSessionMarker(false);
      generation += 1;
      refresh = null;
      restoration = null;
      for (const listener of listeners) listener();
      return;
    }
    if (
      message?.type === "refresh-complete" &&
      validAccessToken({ accessToken: message.accessToken }) &&
      tokenUserId(message.accessToken) === message.userId &&
      (!tokens || tokenUserId(tokens.accessToken) === message.userId)
    ) {
      installRefreshedToken(message.accessToken, false);
    }
  });
  function assertCurrent(expected: number, signal?: AbortSignal | null) {
    if (expected !== generation || signal?.aborted) {
      throw new DOMException(
        "Request belongs to an inactive session.",
        "AbortError",
      );
    }
  }
  async function refreshTokens(expected: number) {
    if (refresh) return refresh;
    const tokenBeforeRefresh = tokens?.accessToken;
    // Refresh tokens rotate and are single-use. Never automatically retry
    // this POST after a network failure: the server may have consumed the old
    // cookie even if the browser did not receive the response. A manual retry
    // may also require sign-in if the replacement cookie was lost.
    const operation = withCrossTabRefreshLock(async () => {
      assertCurrent(expected);
      // A different tab may have completed rotation while this tab waited for
      // the shared lock. Let its BroadcastChannel message arrive before using
      // the single-use refresh cookie again.
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      assertCurrent(expected);
      if (tokens?.accessToken && tokens.accessToken !== tokenBeforeRefresh) return true;
      const response = await fetcher("/api/auth/refresh", {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "content-type": "application/json",
          "x-csrf-token": csrfToken(),
        },
        body: "{}",
      });
      assertCurrent(expected);
      const body = await readBody(response);
      assertCurrent(expected);
      if (response.status === 401 || response.status === 403) {
        setTokens(null);
        throw new DOMException("Session expired.", "AbortError");
      }
      if (!response.ok)
        throw new ApiError(
          messageFrom(body, "Could not refresh your session. Try again."),
          response.status,
          body,
        );
      if (!validAccessToken(body))
        throw new ApiError("Invalid authentication response.", 502);
      installRefreshedToken(body.accessToken, true);
      return true;
    });
    refresh = operation;
    try {
      return await operation;
    } finally {
      if (refresh === operation) refresh = null;
    }
  }
  function restoreSession(): Promise<AuthTokens | null> {
    if (tokens?.accessToken && !accessTokenNeedsRefresh(tokens.accessToken)) return Promise.resolve(tokens);
    if (restoration) return restoration;
    if (!tokens && !readSessionMarker() && !csrfToken()) return Promise.resolve(null);
    const expected = generation;
    const operation = refreshTokens(expected)
      .then(() => tokens)
      .catch((error: unknown) => {
        if (error instanceof Error && error.name === "AbortError") return null;
        throw error;
      });
    restoration = operation;
    void operation.then(
      () => { if (restoration === operation) restoration = null; },
      () => { if (restoration === operation) restoration = null; },
    );
    return operation;
  }
  async function request<T>(
    path: string,
    init: RequestInit = {},
    authenticated = true,
  ): Promise<T> {
    const expected = generation;
    if (authenticated) {
      // Lessons and all other protected callers share the same restoration
      // promise instead of retrieving or caching tokens in individual screens.
      await restoreSession();
      assertCurrent(expected, init.signal);
      if (!tokens) {
        setTokens(null);
        throw new DOMException("Sign in to continue.", "AbortError");
      }
    }
    const previousAccessToken = tokens?.accessToken;
    function send() {
      const headers = new Headers(init.headers);
      // Do not assign JSON headers to FormData or other arbitrary request bodies.
      if (typeof init.body === "string" && !headers.has("content-type"))
        headers.set("content-type", "application/json");
      if (authenticated) headers.delete("authorization");
      if (authenticated && tokens)
        headers.set("authorization", `Bearer ${tokens.accessToken}`);
      return fetcher(path, { ...init, credentials: "same-origin", headers });
    }
    let response = await send();
    assertCurrent(expected, init.signal);
    if (response.status === 401 && authenticated && tokens) {
      // Another request may already have completed a refresh.
      if (
        tokens.accessToken !== previousAccessToken ||
        (await refreshTokens(expected))
      ) {
        assertCurrent(expected, init.signal);
        response = await send();
      }
    }
    assertCurrent(expected, init.signal);
    const body = await readBody(response);
    assertCurrent(expected, init.signal);
    if (response.status === 401 && authenticated) {
      setTokens(null);
      throw new DOMException("Session expired.", "AbortError");
    }
    if (!response.ok)
      throw new ApiError(
        messageFrom(body, `Request failed (${response.status})`),
        response.status,
        body,
      );
    return body as T;
  }
  return {
    request,
    setTokens,
    getTokens: () => tokens,
    restoreSession,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
export const apiClient = createApiClient();
export const apiRequest = apiClient.request;
