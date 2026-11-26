"use client";
import type { ReactNode } from "react";
import { AuthProvider } from "../features/auth/auth-provider";
import { QueryProvider } from "../shared/query/query-provider";
import { ThemeProvider } from "../theme/theme-provider";
export function Providers({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider>
      <QueryProvider>
        <AuthProvider>{children}</AuthProvider>
      </QueryProvider>
    </ThemeProvider>
  );
}
