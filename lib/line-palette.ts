// LINE Flex palette = the web app's "Pastel Pop" theme (app/globals.css), LIGHT values only.
// Flex has no dark mode and cannot load the app's Kanit / Sarabun fonts. Leaf module: no runtime imports.
import type { Category } from "@/lib/models/types";

export const PALETTE = {
  primary: "#6366f1",
  primaryInk: "#4f46e5", // primary-button fill (white on it = 6.29:1) and text on primarySoft
  primarySoft: "#ececfb",
  accent: "#e86b84", // big/bold numbers only
  accentInk: "#be3a55", // accent as normal-size text
  bg: "#fbf7f9",
  surface: "#ffffff",
  mutedSoft: "#f3f0f6",
  line: "#ece6ee",
  text: "#302a3d",
  muted: "#6e6780",
  success: "#16a34a",
  successInk: "#15803d",
  successSoft: "#dcfce7",
  warning: "#d97706",
  warningInk: "#b45309",
  warningSoft: "#fef3c7",
  danger: "#e24b62",
  dangerInk: "#be123c",
  dangerSoft: "#ffe4e8",
} as const;

// Allowed outside the palette: text on dark scrims, photo overlays, the full-screen big-text card.
export const EXTRA_COLORS = { white: "#FFFFFF", black: "#000000", scrimLight: "#FFFFFFE6", scrimDark: "#00000080" } as const;

export const CATEGORY_COLOR: Record<Category, string> = {
  "อาหาร": "#d98e5a",
  "เดินทาง": "#3fa9a0",
  "ที่พัก": "#6e72d9",
  "ช้อป": "#d96b85",
  "ตั๋ว": "#b0a23c",
  "อื่นๆ": "#9b8fb5",
};

export type Tone = "primary" | "success" | "warning" | "danger" | "muted";

export const TONES: Record<Tone, { bg: string; ink: string }> = {
  primary: { bg: PALETTE.primarySoft, ink: PALETTE.primaryInk },
  success: { bg: PALETTE.successSoft, ink: PALETTE.successInk },
  warning: { bg: PALETTE.warningSoft, ink: PALETTE.warningInk },
  danger: { bg: PALETTE.dangerSoft, ink: PALETTE.dangerInk },
  muted: { bg: PALETTE.mutedSoft, ink: PALETTE.muted },
};

// Every (text color, background) pair the kit renders; the kit test asserts contrast >= 4.5 for each.
export const TEXT_PAIRS: readonly { name: string; fg: string; bg: string }[] = [
  { name: "text/surface", fg: PALETTE.text, bg: PALETTE.surface },
  { name: "text/bg", fg: PALETTE.text, bg: PALETTE.bg },
  { name: "text/primarySoft", fg: PALETTE.text, bg: PALETTE.primarySoft },
  { name: "text/mutedSoft", fg: PALETTE.text, bg: PALETTE.mutedSoft },
  { name: "muted/surface", fg: PALETTE.muted, bg: PALETTE.surface },
  { name: "muted/bg", fg: PALETTE.muted, bg: PALETTE.bg },
  { name: "muted/primarySoft", fg: PALETTE.muted, bg: PALETTE.primarySoft },
  { name: "muted/mutedSoft", fg: PALETTE.muted, bg: PALETTE.mutedSoft },
  { name: "primaryInk/primarySoft", fg: PALETTE.primaryInk, bg: PALETTE.primarySoft },
  { name: "primaryInk/surface", fg: PALETTE.primaryInk, bg: PALETTE.surface },
  { name: "white/primaryInk", fg: "#ffffff", bg: PALETTE.primaryInk },
  { name: "successInk/successSoft", fg: PALETTE.successInk, bg: PALETTE.successSoft },
  { name: "successInk/surface", fg: PALETTE.successInk, bg: PALETTE.surface },
  { name: "successInk/bg", fg: PALETTE.successInk, bg: PALETTE.bg },
  { name: "accentInk/surface", fg: PALETTE.accentInk, bg: PALETTE.surface },
  { name: "accentInk/bg", fg: PALETTE.accentInk, bg: PALETTE.bg },
  { name: "warningInk/surface", fg: PALETTE.warningInk, bg: PALETTE.surface },
  { name: "warningInk/warningSoft", fg: PALETTE.warningInk, bg: PALETTE.warningSoft },
  { name: "dangerInk/surface", fg: PALETTE.dangerInk, bg: PALETTE.surface },
  { name: "dangerInk/dangerSoft", fg: PALETTE.dangerInk, bg: PALETTE.dangerSoft },
];

/** @deprecated Old "clay" palette. Alias onto the new tokens until every builder uses the kit (removed in the last task). */
export const CLAY = {
  cream: PALETTE.bg,
  card: PALETTE.surface,
  coral: PALETTE.primaryInk,
  peach: PALETTE.primaryInk,
  ink: PALETTE.text,
  muted: PALETTE.muted,
  line: PALETTE.line,
  doneBg: PALETTE.successSoft,
  doneInk: PALETTE.successInk,
  nextBg: PALETTE.primarySoft,
  nextInk: PALETTE.primaryInk,
  grayInk: PALETTE.muted,
} as const;
