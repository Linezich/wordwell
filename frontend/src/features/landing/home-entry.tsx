"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "../auth/auth-provider";
import { LandingPage } from "./landing-page";

export function HomeEntry() {
  const { user, initializing } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!initializing && user) router.replace("/app/today");
  }, [initializing, router, user]);

  if (initializing || user) {
    return (
      <main className="auth-page">
        <div className="loading-state" role="status" aria-live="polite">
          Restoring your session…
        </div>
      </main>
    );
  }

  return <LandingPage />;
}
