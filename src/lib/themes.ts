import { PALETTES, type Palette } from './themePalettes';

/** Themes are the palettes recovered from the original app's color resources (scripts/gen-themes.mjs). */
export type Theme = Palette;
export const THEMES: Theme[] = PALETTES;
export const DEFAULT_THEME = 'todoist';

export function resolveTheme(key: string, prefersDark: boolean): Theme {
  if (key === 'auto') return THEMES.find((t) => t.key === (prefersDark ? 'dark' : DEFAULT_THEME))!;
  return THEMES.find((t) => t.key === key) ?? THEMES[0];
}

/** Applied as CSS custom properties on <html>; every component styles itself with these. */
export function applyTheme(t: Theme): void {
  const root = document.documentElement;
  const vars: Record<string, string> = {
    '--accent': t.accent,
    '--on-accent': t.onAccent,
    '--bg-window': t.window,
    '--bg-card': t.card,
    '--bg': t.base,
    '--bg-sidebar': t.baseAlt,
    '--bg-raised': t.raised,
    '--fg': t.fg,
    '--fg-muted': t.fgMuted,
    '--fg-faint': t.fgFaint,
    '--border': t.divider,
    '--hl': t.highlight,
    '--due-today': t.today,
    '--due-tomorrow': t.tomorrow,
    '--due-week': t.nextWeek,
    '--due-overdue': t.overdue,
    '--p1': t.p1,
    '--p2': t.p2,
    '--p3': t.p3,
    '--p4': t.p4,
    '--shadow': t.dark ? '0 8px 30px rgba(0,0,0,.6)' : '0 8px 30px rgba(0,0,0,.18)',
  };
  for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);
  root.style.colorScheme = t.dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t.window);
}

/** Priority colors follow the active theme (dark palettes use lighter tints). */
export const PRIORITY_COLORS: Record<number, { main: string; soft: string }> = {
  1: { main: 'var(--p1)', soft: 'color-mix(in srgb, var(--p1) 10%, transparent)' },
  2: { main: 'var(--p2)', soft: 'color-mix(in srgb, var(--p2) 10%, transparent)' },
  3: { main: 'var(--p3)', soft: 'color-mix(in srgb, var(--p3) 10%, transparent)' },
  4: { main: 'var(--p4)', soft: 'color-mix(in srgb, var(--p4) 10%, transparent)' },
};

/** Project/label colors: the app's own palette (meta_*_fill resources), names from its pt strings. */
export const PROJECT_COLORS: Record<string, { name: string; hex: string }> = {
  berry_red: { name: 'Vermelho cereja', hex: '#b8255f' },
  red: { name: 'Vermelho', hex: '#dc4c3e' },
  orange: { name: 'Laranja', hex: '#f48318' },
  yellow: { name: 'Amarelo', hex: '#fecf05' },
  olive_green: { name: 'Verde oliva', hex: '#aeb83a' },
  lime_green: { name: 'Verde limão', hex: '#7ecc48' },
  green: { name: 'Verde', hex: '#369307' },
  mint_green: { name: 'Verde menta', hex: '#52ccb8' },
  teal: { name: 'Azul petróleo', hex: '#148fad' },
  sky_blue: { name: 'Azul céu', hex: '#3ab9e2' },
  light_blue: { name: 'Azul claro', hex: '#96c3eb' },
  blue: { name: 'Azul', hex: '#2a67e2' },
  grape: { name: 'Uva', hex: '#692ec2' },
  violet: { name: 'Violeta', hex: '#ac30cc' },
  lavender: { name: 'Lavanda', hex: '#eb96c8' },
  magenta: { name: 'Magenta', hex: '#e05095' },
  salmon: { name: 'Salmão', hex: '#c9766f' },
  charcoal: { name: 'Carvão', hex: '#808080' },
  grey: { name: 'Cinza', hex: '#999999' },
  taupe: { name: 'Taupe', hex: '#ccae96' },
};

export const colorHex = (key: string): string => PROJECT_COLORS[key]?.hex ?? PROJECT_COLORS.charcoal.hex;
