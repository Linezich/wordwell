"use client";
import {
  createContext,
  useContext,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import { apiClient, ApiError, errorMessage, isAborted } from "../../shared/api/http";
import * as authApi from "./api";
import type { Credentials, User } from "./types";
const SESSION_RESTORE_TIMEOUT_MS = 12_000;
const SESSION_CHECK_INTERVAL_MS = 60_000;
const SESSION_FOCUS_CHECK_MIN_MS = 15_000;
type AuthContextValue = {
  user: User | null;
  initializing: boolean;
  restoreError: string | null;
  retryRestore: () => Promise<void>;
  signIn: (credentials: Credentials) => Promise<void>;
  signOut: () => void;
};
const AuthContext = createContext<AuthContextValue | null>(null);
export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<User | null>(null);
  const [initializing, setInitializing] = useState(true);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const operation = useRef({ id: 0 });
  const lastSessionCheck = useRef(0);
  const restore = useCallback(async () => {
    const id = ++operation.current.id;
    setInitializing(true);
    setRestoreError(null);
    const timeout = window.setTimeout(() => {
      if (id !== operation.current.id) return;

      // Invalidate any pending refresh or /me request so a late response
      // cannot restore a session after this attempt has timed out.
      operation.current.id++;
      apiClient.setTokens(null);
      setUser(null);
      setRestoreError("Session restoration timed out. Check that the backend is running, then try again.");
      setInitializing(false);
    }, SESSION_RESTORE_TIMEOUT_MS);
    try {
      const tokens = await apiClient.restoreSession();
      if (!tokens || id !== operation.current.id) return;
      let restoredUser: User;
      for (let attempt = 0; ; attempt += 1) {
        try {
          restoredUser = await authApi.getCurrentUser();
          break;
        } catch (error) {
          const transient = error instanceof TypeError ||
            error instanceof ApiError && (error.status === 429 || error.status >= 500);
          if (!transient || attempt >= 2) throw error;
          await new Promise((resolve) => setTimeout(resolve, 300 * (attempt + 1)));
          if (id !== operation.current.id) return;
        }
      }
      if (id === operation.current.id) {
        lastSessionCheck.current = Date.now();
        setUser(restoredUser);
      }
    } catch (error) {
      if (id === operation.current.id && !isAborted(error)) {
        const transient = error instanceof TypeError ||
          error instanceof ApiError && (error.status === 429 || error.status >= 500);
        if (apiClient.getTokens() || transient) {
          setRestoreError(`Could not restore your session. ${errorMessage(error, "Check your connection and try again.")}`);
        }
      }
    } finally {
      window.clearTimeout(timeout);
      if (id === operation.current.id) setInitializing(false);
    }
  }, []);
  useEffect(() => {
    const currentOperation = operation.current;
    const unsubscribe = apiClient.subscribe(() => {
      if (!apiClient.getTokens()) {
        setUser(null);
        setRestoreError(null);
        // clear() cancels active queries before removing cached account data.
        // In-flight API responses are also rejected by the client generation.
        queryClient.clear();
      }
    });
    const initialRestore = window.setTimeout(() => { void restore(); }, 0);
    return () => {
      unsubscribe();
      window.clearTimeout(initialRestore);
      currentOperation.id++;
    };
  }, [queryClient, restore]);
  const userId = user?.id;
  useEffect(() => {
    if (!userId) return;
    let checking = false;
    let disposed = false;
    let activeController: AbortController | null = null;
    async function checkSession() {
      if (checking || document.visibilityState === "hidden" ||
        Date.now() - lastSessionCheck.current < SESSION_FOCUS_CHECK_MIN_MS) return;
      checking = true;
      lastSessionCheck.current = Date.now();
      const id = operation.current.id;
      const controller = new AbortController();
      activeController = controller;
      const timeout = window.setTimeout(() => controller.abort(), SESSION_RESTORE_TIMEOUT_MS);
      try {
        const currentUser = await authApi.getCurrentUser(controller.signal);
        if (!disposed && id === operation.current.id) setUser(currentUser);
      } catch {
        // Definitive authentication rejection clears state in the API client.
        // An offline browser or temporary server failure is not a logout.
      } finally {
        window.clearTimeout(timeout);
        if (activeController === controller) activeController = null;
        checking = false;
      }
    }
    const check = () => { void checkSession(); };
    window.addEventListener("focus", check);
    window.addEventListener("online", check);
    document.addEventListener("visibilitychange", check);
    const interval = window.setInterval(check, SESSION_CHECK_INTERVAL_MS);
    return () => {
      disposed = true;
      activeController?.abort();
      window.clearInterval(interval);
      window.removeEventListener("focus", check);
      window.removeEventListener("online", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, [userId]);
  async function signIn(credentials: Credentials) {
    const id = ++operation.current.id;
    setRestoreError(null);
    const result = await authApi.login(credentials);
    
    if (id !== operation.current.id)
      throw new DOMException("Sign-in cancelled.", "AbortError");
    queryClient.clear();
    apiClient.setTokens({
      accessToken: result.accessToken,
    });
    lastSessionCheck.current = Date.now();
    setUser(result.user);
    setInitializing(false);
    try {
      const currentUser = await authApi.getCurrentUser();
      if (id === operation.current.id) setUser(currentUser);
    } catch {
      // Keep the signed-in profile usable if loading the access context fails.
    }
  }
  function signOut() {
    const previous = apiClient.getTokens();
    operation.current.id++;
    queryClient.clear();
    apiClient.setTokens(null);
    setUser(null);
    setRestoreError(null);
    if (previous)
      void authApi
        .revokeSession(previous.accessToken)
        .catch(() => {
          // Local sign-out succeeds even when remote revocation is unavailable.
        });
       
  }
  return (
    <AuthContext.Provider value={{ user, initializing, restoreError, retryRestore: restore, signIn, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}
export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside AuthProvider.");
  return value;
}
