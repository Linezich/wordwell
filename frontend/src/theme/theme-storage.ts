import { DEFAULT_THEME, themePalettes, type ThemeName } from "./tokens";

const STORAGE_KEY = "english-learning.appearance.theme";

function isThemeName(value: string | null): value is ThemeName {
  return value !== null && Object.prototype.hasOwnProperty.call(themePalettes, value);
}

export function readThemePreference(): ThemeName {
  try {
    if (typeof window === "undefined") return DEFAULT_THEME;
    const saved = window.localStorage.getItem(STORAGE_KEY);
    return isThemeName(saved) ? saved : DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}

export function writeThemePreference(theme: ThemeName) {
  try {
    if (typeof window !== "undefined") window.localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // Appearance remains usable for this session if browser storage is blocked.
  }
}
