export const themePalettes = {
  "golden-twilight": {
    "--color-background": "#f5f7f2",
    "--color-surface": "#ffffff",
    "--color-elevated-surface": "#eff4ed",
    "--color-text": "#263a2f",
    "--color-muted-text": "#718076",
    "--color-border": "#dce6dc",
    "--color-primary": "#397a55",
    "--color-primary-text": "#ffffff",
    "--color-focus": "#a9ce91",
    "--color-focus-ring": "rgba(57, 122, 85, .32)",
    "--color-primary-soft": "rgba(57, 122, 85, .11)",
    "--color-hover-surface": "#e7f0e5",
    "--color-success": "#28734e",
    "--color-success-soft": "rgba(40, 115, 78, .11)",
    "--color-warning": "#8b641e",
    "--color-warning-soft": "rgba(190, 143, 48, .13)",
    "--color-danger": "#a34d42",
    "--color-danger-soft": "rgba(163, 77, 66, .10)",
    "--color-info": "#34738a",
  },
} as const;

export type ThemeName = keyof typeof themePalettes;
export const DEFAULT_THEME: ThemeName = "golden-twilight";
