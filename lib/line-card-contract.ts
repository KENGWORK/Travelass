// Test-only: the card rules every builder must meet. Never import from production code.
import { expect } from "vitest";
import { CATEGORY_COLOR, EXTRA_COLORS, PALETTE } from "@/lib/line-palette";
import { decodePostback } from "@/lib/line-flex";
import { walk, type Node } from "@/lib/line-test-helpers";

const SIZES = new Set(["xxs", "xs", "sm", "md", "lg", "xl", "xxl", "3xl", "4xl", "5xl"]);
const ALLOWED_COLORS = new Set(
  [...Object.values(PALETTE), ...Object.values(EXTRA_COLORS), ...Object.values(CATEGORY_COLOR)].map((c) => c.toLowerCase()),
);
// Destructive postbacks must be rendered as link text.
const DESTRUCTIVE = new Set(["x_del", "x_cancel", "x_cancel_delete", "x_conflict_drop"]);

export function countPrimary(bubble: unknown): number {
  let n = 0;
  walk(bubble, (o) => {
    const filled = o.backgroundColor === PALETTE.primary || o.backgroundColor === PALETTE.primaryInk;
    if ((o.type === "button" && o.style === "primary") || (o.type === "box" && o.action && filled)) n++;
  });
  return n;
}

export function expectCardContract(messages: unknown): void {
  const list = Array.isArray(messages) ? messages : [messages];
  for (const m of list) {
    const msg = m as Node;
    if (msg.type !== "flex") continue; // plain text messages have no card rules
    expect(typeof msg.altText === "string" && msg.altText.length > 0 && msg.altText.length <= 400).toBe(true);
    const bubbles: Node[] = [];
    walk(msg, (o) => {
      if (o.type === "bubble") bubbles.push(o);
      if (o.type === "carousel") expect((o.contents as unknown[]).length).toBeLessThanOrEqual(12);
    });
    expect(bubbles.length).toBeGreaterThan(0);
    for (const b of bubbles) expect(countPrimary(b)).toBeLessThanOrEqual(1);
    walk(msg, (o) => {
      if (o.type === "text") {
        expect(typeof o.text === "string" && o.text.trim() !== "").toBe(true);
        if (o.size !== undefined) expect(SIZES.has(String(o.size))).toBe(true);
      }
      for (const key of ["color", "backgroundColor"]) {
        const v = o[key];
        if (typeof v === "string") expect({ key, v, ok: ALLOWED_COLORS.has(v.toLowerCase()) }).toEqual({ key, v, ok: true });
      }
      const action = o.action as Node | undefined;
      if (action && action.type === "postback") {
        expect(String(action.data).length).toBeLessThanOrEqual(300);
        if (DESTRUCTIVE.has(decodePostback(String(action.data)).a)) {
          expect(o.type !== "button" && o.backgroundColor === undefined).toBe(true);
        }
      }
    });
  }
}
