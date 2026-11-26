"use client";

import { createContext, useEffect, useState, type ReactNode } from "react";
import { readThemePreference, writeThemePreference } from "./theme-storage";
import { DEFAULT_THEME, themePalettes, type ThemeName } from "./tokens";

export type ThemeContextValue = {
  theme: ThemeName;
  setTheme: (theme: ThemeName) => void;
};

export const ThemeContext = createContext<ThemeContextValue | null>(null);

function applyTheme(theme: ThemeName) {
  const root = document.documentElement;
  root.dataset.theme = theme;
  for (const [property, value] of Object.entries(themePalettes[theme])) {
    root.style.setProperty(property, value);
  }
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<ThemeName>(DEFAULT_THEME);
  const [storageReady, setStorageReady] = useState(false);

  useEffect(() => {
    const savedTheme = readThemePreference();
    const frame = window.requestAnimationFrame(() => {
      setTheme(savedTheme);
      applyTheme(savedTheme);
      setStorageReady(true);
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    applyTheme(theme);
    if (storageReady) writeThemePreference(theme);
  }, [storageReady, theme]);

  return (
    <ThemeContext.Provider value={{ theme, setTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}
