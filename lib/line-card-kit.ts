// Visual-hierarchy kit shared by every LINE Flex card. Pure: imports only the palette (never line-flex).
import { PALETTE, TONES, type Tone } from "@/lib/line-palette";

export type FlexNode = Record<string, unknown>;
export type { Tone } from "@/lib/line-palette";
type Opts = Record<string, unknown>;

function keep<T>(items: (T | null | undefined | false)[]): T[] {
  return items.filter((x): x is T => x !== null && x !== undefined && x !== false);
}

function chunk<T>(items: T[], n: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += n) out.push(items.slice(i, i + n));
  return out;
}

function textNode(text: string, opts: Opts = {}): FlexNode {
  return { type: "text", text, wrap: true, ...opts };
}

// Flex rejects text: "" -- empty/blank text becomes null and callers drop it.
function t(text: string | null | undefined, opts: Opts = {}): FlexNode | null {
  if (text == null || text.trim() === "") return null;
  return textNode(text, opts);
}

function labelOf(action: FlexNode): string {
  return typeof action.label === "string" && action.label.trim() !== "" ? action.label : "เปิด";
}

// ---- text levels ----
/** L1: the single most important fact of a card. */
export const heroText = (text: string | null | undefined, opts: Opts = {}): FlexNode | null =>
  t(text, { size: "xl", weight: "bold", color: PALETTE.text, ...opts });
/** L2: context. */
export const bodyText = (text: string | null | undefined, opts: Opts = {}): FlexNode | null =>
  t(text, { size: "sm", color: PALETTE.text, ...opts });
/** L3: secondary meta, small and muted. */
export const metaText = (text: string | null | undefined, opts: Opts = {}): FlexNode | null =>
  t(text, { size: "xs", color: PALETTE.muted, ...opts });

// ---- status / rows ----
export function badge(label: string | null | undefined, tone: Tone = "muted"): FlexNode | null {
  const text = t(label, { size: "xxs", weight: "bold", color: TONES[tone].ink, wrap: false });
  if (!text) return null;
  return {
    type: "box",
    layout: "vertical",
    flex: 0,
    paddingTop: "2px",
    paddingBottom: "2px",
    paddingStart: "8px",
    paddingEnd: "8px",
    cornerRadius: "10px",
    backgroundColor: TONES[tone].bg,
    contents: [text],
  };
}

// A vertical parent stretches its children; a horizontal row with a filler lets the pill hug its text.
export function badgeRow(b: FlexNode | null): FlexNode | null {
  if (!b) return null;
  return { type: "box", layout: "horizontal", contents: [b, { type: "filler" }] };
}

/** One topic per row: small muted label left, value right. An empty value hides the whole row. */
export function metaRow(
  label: string,
  value: string | null | undefined,
  opts: { valueColor?: string; bold?: boolean } = {},
): FlexNode | null {
  const l = t(label, { size: "xs", color: PALETTE.muted, flex: 2, gravity: "center" });
  const v = t(value, { size: "sm", color: opts.valueColor ?? PALETTE.text, weight: opts.bold ? "bold" : "regular", flex: 5, align: "end" });
  if (!l || !v) return null;
  return { type: "box", layout: "horizontal", spacing: "md", contents: [l, v] };
}

export type ChipState = "idle" | "next" | "past";

export function chip(label: string | null | undefined, state: ChipState = "idle"): FlexNode | null {
  const text = t(label, {
    size: "xs",
    align: "center",
    wrap: false,
    color: state === "next" ? PALETTE.primaryInk : state === "past" ? PALETTE.muted : PALETTE.text,
    weight: state === "next" ? "bold" : "regular",
    ...(state === "past" ? { decoration: "line-through" } : {}),
  });
  if (!text) return null;
  return {
    type: "box",
    layout: "vertical",
    flex: 1,
    paddingAll: "6px",
    cornerRadius: "8px",
    backgroundColor: state === "next" ? PALETTE.primarySoft : PALETTE.mutedSoft,
    contents: [text],
  };
}

/** A rounded tinted sub-card inside a card; optionally tappable. Null when it would be empty. */
export function panel(
  contents: (FlexNode | null | undefined | false)[],
  opts: { tone?: Tone | "plain"; action?: FlexNode; margin?: string } = {},
): FlexNode | null {
  const cs = keep(contents);
  if (cs.length === 0) return null;
  const bg = opts.tone && opts.tone !== "plain" ? TONES[opts.tone].bg : PALETTE.bg;
  return {
    type: "box",
    layout: "vertical",
    spacing: "xs",
    paddingAll: "10px",
    cornerRadius: "12px",
    backgroundColor: bg,
    ...(opts.margin ? { margin: opts.margin } : {}),
    ...(opts.action ? { action: opts.action } : {}),
    contents: cs,
  };
}

export const divider = (): FlexNode => ({ type: "separator", margin: "md", color: PALETTE.line });

export function categoryDot(color: string): FlexNode {
  return {
    type: "box",
    layout: "vertical",
    flex: 0,
    width: "8px",
    height: "8px",
    cornerRadius: "4px",
    gravity: "center",
    backgroundColor: color,
    contents: [{ type: "filler" }],
  };
}

// ---- buttons (L4) ----
/** The one primary action of a bubble: solid fill, white label. */
export function primaryButton(action: FlexNode): FlexNode {
  return { type: "button", style: "primary", color: PALETTE.primaryInk, height: "sm", action };
}

// Flex's secondary button cannot set its label color, so it is a tappable box.
export function secondaryButton(action: FlexNode): FlexNode {
  return {
    type: "box",
    layout: "vertical",
    justifyContent: "center",
    paddingAll: "10px",
    cornerRadius: "10px",
    backgroundColor: PALETTE.primarySoft,
    action,
    contents: [textNode(labelOf(action), { size: "sm", weight: "bold", color: PALETTE.primaryInk, align: "center" })],
  };
}

/** Destructive and minor actions: small muted underlined text, never a button. */
export function linkText(action: FlexNode): FlexNode {
  return {
    type: "box",
    layout: "vertical",
    flex: 1,
    paddingAll: "6px",
    action,
    contents: [textNode(labelOf(action), { size: "xs", color: PALETTE.muted, decoration: "underline", align: "center" })],
  };
}

/** Small square icon action (📞 🔗 📋) at the end of a list row. */
export function iconButton(action: FlexNode): FlexNode {
  return {
    type: "box",
    layout: "vertical",
    flex: 0,
    justifyContent: "center",
    paddingAll: "6px",
    cornerRadius: "8px",
    backgroundColor: PALETTE.primarySoft,
    action,
    contents: [textNode(labelOf(action), { size: "md", color: PALETTE.primaryInk, align: "center", wrap: false })],
  };
}

export function buttonRow(buttons: (FlexNode | null | undefined | false)[]): FlexNode | null {
  const bs = keep(buttons);
  if (bs.length === 0) return null;
  if (bs.length === 1) return bs[0];
  return { type: "box", layout: "horizontal", spacing: "sm", contents: bs.map((b) => ({ ...b, flex: 1 })) };
}

export function linkRow(links: FlexNode[]): FlexNode {
  return { type: "box", layout: "horizontal", spacing: "sm", contents: links };
}

export function btn(action: FlexNode, style: "primary" | "secondary" | "link" = "secondary"): FlexNode {
  if (style === "primary") return primaryButton(action);
  if (style === "link") return linkText(action);
  return secondaryButton(action);
}

export interface ActionSet {
  primary?: FlexNode | null; // at most one by construction
  secondary?: (FlexNode | null | undefined | false)[];
  links?: (FlexNode | null | undefined | false)[];
  nav?: (FlexNode | null | undefined | false)[]; // prev/next style links, own row(s)
}

/** Footer children in emphasis order: primary, secondary rows (2 per row), link rows (3 per row). */
export function actionStack(a: ActionSet): FlexNode[] {
  const secondaryRows = chunk(keep(a.secondary ?? []), 2).map((c) => buttonRow(c));
  const linkRows = [...chunk(keep(a.links ?? []), 3), ...chunk(keep(a.nav ?? []), 3)].map((c) => linkRow(c));
  return keep<FlexNode>([a.primary ?? null, ...secondaryRows, ...linkRows]);
}

export function isPrimary(n: FlexNode): boolean {
  return n.type === "button" && n.style === "primary";
}

// ---- frame ----
export function headerBar(title: string, right?: FlexNode | null): FlexNode {
  return {
    type: "box",
    layout: "horizontal",
    spacing: "md",
    paddingAll: "14px",
    backgroundColor: PALETTE.primarySoft,
    contents: keep<FlexNode>([
      textNode(title.trim() || "TravelAss", { size: "lg", weight: "bold", color: PALETTE.primaryInk, flex: 1, gravity: "center" }),
      right ?? null,
    ]),
  };
}

export interface ShellOpts {
  size?: "kilo" | "mega" | "giga";
  image?: FlexNode; // bubble hero (photo)
  header?: FlexNode;
  body: (FlexNode | null | undefined | false)[];
  footer?: (FlexNode | null | undefined | false)[];
  action?: FlexNode; // tapping the whole bubble
}

/** bg frame (10px) -> white surface card (radius 16, padding 14, spacing sm) -> body; footer on the bg. */
export function shell(o: ShellOpts): FlexNode {
  const body = keep(o.body);
  const footer = keep(o.footer ?? []);
  return {
    type: "bubble",
    size: o.size ?? "kilo",
    ...(o.image ? { hero: o.image } : {}),
    ...(o.header ? { header: o.header } : {}),
    ...(o.action ? { action: o.action } : {}),
    body: {
      type: "box",
      layout: "vertical",
      paddingAll: "10px",
      backgroundColor: PALETTE.bg,
      contents: [
        { type: "box", layout: "vertical", spacing: "sm", paddingAll: "14px", cornerRadius: "16px", backgroundColor: PALETTE.surface, contents: body },
      ],
    },
    ...(footer.length > 0
      ? { footer: { type: "box", layout: "vertical", spacing: "sm", paddingAll: "12px", paddingTop: "0px", backgroundColor: PALETTE.bg, contents: footer } }
      : {}),
  };
}
