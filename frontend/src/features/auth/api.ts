import { apiRequest } from "../../shared/api/http";
import type { Credentials, LoginResult, Registration } from "./types";
import type { User } from "./types";
export const login = (credentials: Credentials) =>
  apiRequest<LoginResult>(
    "/api/auth/login",
    { method: "POST", body: JSON.stringify(credentials) },
    false,
  );
export const register = (data: Registration) =>
  apiRequest(
    "/api/auth/register",
    { method: "POST", body: JSON.stringify(data) },
    false,
  );
export async function getCurrentUser(signal?: AbortSignal): Promise<User> {
  const context = await apiRequest<{
    user: User;
    roles?: string[];
    permissions?: string[];
  }>("/api/auth/me", { signal, cache: "no-store" });
  return {
    ...context.user,
    roles: context.roles ?? [],
    permissions: context.permissions ?? [],
  };
}
function csrfToken() {
  if (typeof document === "undefined") return "";
  const cookieName = process.env.NODE_ENV === "production" ? "__Host-wordwell_csrf" : "wordwell_csrf";
  const prefix = `${cookieName}=`;
  const item = document.cookie.split(";").map((part) => part.trim()).find((part) => part.startsWith(prefix));
  return item ? decodeURIComponent(item.slice(prefix.length)) : "";
}

// Logout deliberately uses its captured access token after local sign-out.
export async function revokeSession(accessToken: string) {
  await fetch("/api/auth/logout", {
    method: "POST",
    credentials: "same-origin",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${accessToken}`,
      "x-csrf-token": csrfToken(),
    },
    body: "{}",
  });
}
