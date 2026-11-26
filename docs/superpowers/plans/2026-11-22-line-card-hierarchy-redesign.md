# LINE Card Visual-Hierarchy Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Re-skin every LINE Flex card (expense, plan, booking, transport, places, quick info, notes, guide, menu, ambiguity) by visual hierarchy with the web app's "Pastel Pop" palette, and cut the bot's reply count ("Reply economy"): at most 2 replies per expense in the happy path, one message per action elsewhere. Everything except the reply count is visual-only.

**Architecture:** A leaf `lib/line-palette.ts` (tokens, plus a deprecated `CLAY` alias so un-migrated builders keep compiling and already pick up the new colors) and a pure `lib/line-card-kit.ts` (text levels, badge, metaRow, chip, panel, buttons, `shell`, `actionStack`). The expense flow gets its reply economy right after the kit (static question card, silent taps with `displayText`, race mitigation, merged notices); builders are then migrated group by group, one commit each, and a final task merges the remaining text+card replies; a test-only `lib/line-card-contract.ts` asserts the rules (<= 1 primary button per bubble, no empty text, colors inside the palette, destructive actions are links, carousel <= 12, postback <= 300, altText <= 400) on fixtures of every group. The last task deletes the alias.

**Tech Stack:** TypeScript (strict), vitest (`npm test -- <path>`), LINE Flex Messages, Next.js 16 (no Next.js API touched; AGENTS.md warning noted).

## Global Constraints

Copied from `docs/superpowers/specs/2026-11-22-line-card-hierarchy-redesign-design.md`:

- Visual-only except Reply economy. Commands, postback data strings and any text that existing tests or users rely on stay identical, except the rows of the spec table "ข้อความที่เปลี่ยน" (saved card pill/buttons, removed progress counters/✓ rows, banner notices, header amount hero, decision cards, ambiguity card, plan "ต่อไป" strip, transport "รอบถัดไป" strip, menu/guide header bar). Reply counts change ONLY where "Reply economy" says so.
- Palette (light only): primary `#6366f1`, primaryInk `#4f46e5` (primary-button fill + text on primarySoft), primarySoft `#ececfb`, accent `#e86b84`, accentInk `#be3a55`, bg `#fbf7f9`, surface `#ffffff`, mutedSoft `#f3f0f6`, line `#ece6ee`, text `#302a3d`, muted `#6e6780`, success `#16a34a` / successInk `#15803d` / successSoft `#dcfce7`, warning `#d97706` / `#b45309` / `#fef3c7`, danger `#e24b62` / `#be123c` / `#ffe4e8`; categories food `#d98e5a`, transport `#3fa9a0`, lodging `#6e72d9`, shopping `#d96b85`, tickets `#b0a23c`, other `#9b8fb5`. Allowed extras: `#FFFFFF`, `#000000`, `#FFFFFFE6`, `#00000080`.
- Levels: L1 largest (one per card), L2 `sm`/`md`, L3 `xs` muted, badges `xxs` bold. Text contrast >= 4.5:1.
- Buttons: AT MOST ONE primary (`button style=primary`, fill primaryInk) per bubble; secondary = tappable box on primarySoft; destructive actions (`x_del`, `x_cancel`, `x_cancel_delete`, `x_conflict_drop`) are small muted underlined link text, never a button or tinted box.
- Missing-fields expense card is STATIC (it is sent once and never re-sent mid-way): no ✓ rows, no counters; it shows only the fields missing when it is sent, in the fixed field order (amount -> currency -> payer -> split -> partner -> owed), a typed-answer hint row (`ถ้าเลือกหารไม่เท่า พิมพ์ ฝาก 20 ได้เลย` while the split is asked, `พิมพ์ตัวเลข เช่น 120` for the amount), `@asker` (L3), amount as L1, notices as a banner inside the card. (The earlier "answered rows move down" idea is superseded by Reply economy.)
- Reply economy (the one deliberate behavior change; replies are already free of LINE quota, so this is about chat clutter and latency, at the cost of less visible progress): expense happy path = (1) one static question card, (2) the saved card. Every expense button and quick reply is a `postback` WITH `displayText` (label), so the user's own bubble echoes the choice. A tap on the draft card is silent while fields are missing; the bot replies only: (a) draft complete -> saved card; (b) a rejected typed answer (owed over total, amount <= 0) -> one short `ยังต้อง:` line with the notice; `ฝาก 0` re-sends the card (it holds the เปลี่ยนเป็นไม่หาร / ใส่ใหม่ buttons); (c) a typed answer that filled some but not all fields -> one `ยังต้อง: …` line with quick replies; (d) an old button after save/expiry -> one short stale line; (e) cancel/conflict prompts as before. A tap is silent only when every still-missing field is already covered by the card (`FlowData.shown`; owed counts as covered whenever the split was asked); otherwise one progress line. Unparseable text or `ทำต่อ` re-sends the current static card with a banner (self-heal).
- Race mitigation: each tap is an idempotent field set; after writing, the session is re-read once and, if our value is missing (`bundleApplied`), re-applied on the fresh state and written again (max 3 attempts); every save re-reads the session and claims it (deletes it before the slow write) and skips if the expense is no longer pending, so a double-tap on the last field sends one saved card; a value the reducer ignores (unknown member) is not retried. No delayed second verification: a serverless handler may be frozen after it replies, an un-awaited timer is unsafe, and awaiting a sleep would add latency to every tap. Residual risk (documented in the spec; two taps that both read the session before either claims it can still both save): a tap read before another tap's write but written after that tap's verification can be lost silently; self-heal shows the field as missing again.
- The draft card ignores the `v` revision (only the expense id `e` is checked); every other step (prompts, editing a saved expense) still checks `v`.
- One message per action: notices/banners live inside the card; plan overview, place bubble and transport list take a `notice`; the quick-info detail is one card (the plain-text value follow-up is removed; flagged in the spec so the user can veto). Still multi-message because asked for: photo albums, full-note texts, long text parts.
- Emoji: none decorative in card bodies except functional status/type icons and strings existing tests assert (kept verbatim).
- Flex limits: carousel <= 12 bubbles, postback data <= 300 chars, no empty text nodes, altText <= 400, button/quick-reply label <= 20 chars.
- Out of scope: behavior, copy outside the changed-text table, commands, dark mode, custom fonts, plain text messages (single-field questions stay text + quick reply).

Plan-level rules:
- After EVERY task commit, `npm test`, `npx tsc --noEmit` and `npx eslint <changed files>` must be clean (the user deploys `main`; Vercel type-checks).
- Regex care: whitespace is `\s+` (never `/s+/`).
- Commit messages end with a blank line then `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- Per the user's memory: no local dev-server / browser testing; verification is vitest + tsc + eslint.
- Standard verify command used below ("VERIFY"): `npm test && npx tsc --noEmit && npx eslint <the files listed in the task>`.

### Spec ambiguities and how this plan resolves them

1. **Primary button fill**: white on `#6366f1` is 4.47:1, so the fill is primaryInk `#4f46e5` (6.29:1).
2. **Soft/secondary buttons**: Flex `button secondary` cannot set its label color, so secondary = tappable `box` (primarySoft, primaryInk bold label). "primary" detection in tests = `button style=primary` or an actionable box filled with primary/primaryInk.
3. **Ambiguity prompt and expense edit/cancel/conflict prompts** become Flex cards (spec lists them); postback data is unchanged and each button gets `displayText = label` like the old quick replies. Single-field questions stay text + quick reply.
3a. **Reply economy vs "one short text" for validation errors**: a rejected typed answer is one short text WITH quick replies (`ยังต้อง: …`), except `ฝาก 0`, which re-sends the card because only the card holds its two buttons. Unparseable text re-sends the card (self-heal) rather than a bare text.
3b. **`rev` on the draft card**: `applyAnswer` keeps bumping `rev` (still used by prompts and editing a saved expense); only the check in the draft step is dropped, and `x_clear` is no longer rendered but still accepted from old cards.
3d. **Old ambiguity cards**: the card can be tapped hours later; a `ts` stamp in both postbacks + a 10-minute expiry in dispatch refuses stale taps (cards without `ts` never expire). A double tap inside the window is already safe because the second `amb_expense` meets a pending draft and becomes the conflict prompt.
3e. **Silent-tap double save**: `saveOnce` re-reads the session, skips unless the same expense is still pending, deletes the session BEFORE the slow write (the session is the claim), and `saveDone(…, dropSession=false)` then does not delete it again; the residual window (two taps both reading before either deletes) is documented.
3c. **Task order**: the user asked for kit -> reply economy -> visuals. Task 2 (static card + messages) and Task 3 (silent taps in the handler) are split so every commit is consistent (between them the handler still re-sends the static card after each tap). The cross-feature merges (plan/places/transport/quick info) are Task 10, after their builders were migrated.
4. **Plan "ต่อไป" strip** needs the clock: `OverviewInput` gains optional `nowHHMM`; the plan handler passes it only when `live`.
5. **Test-bound emoji strings** (`📍 …`, `💰 …`, `🔀 …`, `⚖️ หารหลายคน (แก้ในแอป)`, row icons, `📷`, `›`) are kept even though they contain emoji; only decorative ones nobody asserts are dropped.
6. **Booking ref "monospace spacing"**: Flex has no letter-spacing; the ref stays raw (bold `xxl`, centered) so it copies cleanly.
7. **`mapButtons`** (shared by plan, transport, places, info) switches to the secondary look in Task 4, so later groups inherit it.
8. **Old `btn`/`section`/`btnRow` exports** of `line-plan-messages` / `line-view-kit` are kept as thin wrappers until their last caller migrates (Task 11 removes dead ones).

## File Structure

- Create `lib/line-palette.ts` — tokens, tones, category colors, contrast pairs, deprecated `CLAY` alias (leaf, no runtime imports).
- Create `lib/line-card-kit.ts` — pure Flex helpers (imports only the palette).
- Create `lib/line-card-contract.ts` — test-only `expectCardContract` (not named `*.test.ts`).
- Create `lib/line-card-kit.test.ts` — kit + palette + contract-helper tests.
- Modify `lib/line-flex.ts` (re-export `CLAY`, album via kit), `lib/line-view-kit.ts`, `lib/line-maps.ts`, `lib/line-expense-messages.ts`, `lib/line-plan-messages.ts`, `lib/line-booking-messages.ts`, `lib/line-transport-messages.ts`, `lib/line-places-messages.ts`, `lib/line-info-messages.ts`, `lib/line-guide.ts`, `lib/line-menu.ts`, `lib/line-expense-flow.ts` (`shown`, `coveredFields`, `bundleApplied`), `lib/line-handlers/expense.ts` (silent taps, race retry), `lib/line-handlers/plan.ts` (pass `nowHHMM`, notices), `lib/line-handlers/places.ts` and `lib/line-handlers/transport.ts` (notices), `lib/line-expense-flow-economy.test.ts` (new), their tests, `lib/line-dispatch.test.ts`, `docs/line-bot-how-to.md`.

---

### Task 1: Palette, card kit, contract helper

**Files:**
- Create: `lib/line-palette.ts`, `lib/line-card-kit.ts`, `lib/line-card-contract.ts`
- Test: `lib/line-card-kit.test.ts`
- Modify: `lib/line-flex.ts:1-10` (CLAY), `lib/line-flex.test.ts:29`

**Interfaces:**
- Produces (palette): `PALETTE`, `EXTRA_COLORS`, `CATEGORY_COLOR: Record<Category,string>`, `type Tone = "primary"|"success"|"warning"|"danger"|"muted"`, `TONES: Record<Tone,{bg:string;ink:string}>`, `TEXT_PAIRS`, deprecated `CLAY`.
- Produces (kit): `type FlexNode`; `heroText/bodyText/metaText(text, opts?) => FlexNode|null`; `badge(label, tone?)`, `badgeRow(badge)`, `metaRow(label, value, {valueColor?, bold?})`, `chip(label, "idle"|"next"|"past")`, `panel(contents, {tone?, action?, margin?})`, `divider()`, `categoryDot(color)`, `iconButton(action)`, `primaryButton(action)`, `secondaryButton(action)`, `linkText(action)`, `buttonRow(buttons)`, `linkRow(links)`, `actionStack({primary?, secondary?, links?, nav?})`, `btn(action, "primary"|"secondary"|"link")`, `shell({size?, image?, header?, body, footer?, action?})`, `headerBar(title, right?)`, `isPrimary(node)`.
- Produces (contract): `expectCardContract(messages: unknown | unknown[]): void`, `countPrimary(bubble): number`.

- [ ] **Step 1: Write the failing test** — create `lib/line-card-kit.test.ts`

```ts
import { describe, it, expect } from "vitest";
import { PALETTE, TONES, TEXT_PAIRS, CATEGORY_COLOR, CLAY } from "./line-palette";
import {
  heroText, bodyText, metaText, badge, badgeRow, metaRow, chip, panel, divider, categoryDot, iconButton,
  primaryButton, secondaryButton, linkText, buttonRow, actionStack, btn, shell, headerBar, isPrimary, type FlexNode,
} from "./line-card-kit";
import { expectCardContract, countPrimary } from "./line-card-contract";
import { flexMessage, postbackAction, uriAction } from "./line-flex";
import { hasEmptyText, texts, walk } from "./line-test-helpers";

function lum(hex: string): number {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
function contrast(a: string, b: string): number {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const act = (label: string, a = "x") => postbackAction(label, { a });

describe("palette", () => {
  it("matches the web app's Pastel Pop light tokens", () => {
    expect(PALETTE.primary).toBe("#6366f1");
    expect(PALETTE.primarySoft).toBe("#ececfb");
    expect(PALETTE.accent).toBe("#e86b84");
    expect(PALETTE.bg).toBe("#fbf7f9");
    expect(PALETTE.text).toBe("#302a3d");
    expect(PALETTE.muted).toBe("#6e6780");
    expect(CATEGORY_COLOR["อาหาร"]).toBe("#d98e5a");
  });

  it("every text/background pair the kit uses has contrast >= 4.5", () => {
    for (const p of TEXT_PAIRS) expect({ name: p.name, ok: contrast(p.fg, p.bg) >= 4.5 }).toEqual({ name: p.name, ok: true });
  });

  it("tones use ink-on-soft pairs", () => {
    for (const tone of Object.values(TONES)) expect(contrast(tone.ink, tone.bg)).toBeGreaterThanOrEqual(4.5);
  });

  it("the deprecated CLAY alias points at palette values", () => {
    expect(CLAY.ink).toBe(PALETTE.text);
    expect(CLAY.cream).toBe(PALETTE.bg);
    expect(CLAY.nextBg).toBe(PALETTE.primarySoft);
  });
});

describe("text levels", () => {
  it("return null for empty text", () => {
    for (const f of [heroText, bodyText, metaText]) {
      expect(f("")).toBeNull();
      expect(f("   ")).toBeNull();
      expect(f(null)).toBeNull();
      expect(f(undefined)).toBeNull();
    }
  });

  it("L1 is large and bold, L2 is sm, L3 is xs muted; options override", () => {
    expect(heroText("120")).toMatchObject({ type: "text", text: "120", size: "xl", weight: "bold", color: PALETTE.text });
    expect(heroText("120", { size: "xxl" })).toMatchObject({ size: "xxl" });
    expect(bodyText("a")).toMatchObject({ size: "sm", color: PALETTE.text });
    expect(metaText("a")).toMatchObject({ size: "xs", color: PALETTE.muted });
  });
});

describe("badge / badgeRow / metaRow / chip / panel", () => {
  it("badge is a tinted pill, null when empty", () => {
    expect(badge("")).toBeNull();
    const b = badge("✓ บันทึกแล้ว", "success")!;
    expect(b.backgroundColor).toBe(PALETTE.successSoft);
    expect(texts(b)).toEqual(["✓ บันทึกแล้ว"]);
    expect(walkFind(b, (n) => n.type === "text")?.color).toBe(PALETTE.successInk);
  });

  it("badgeRow keeps the pill from stretching and is null without a badge", () => {
    expect(badgeRow(null)).toBeNull();
    expect((badgeRow(badge("x"))!.contents as FlexNode[]).some((n) => n.type === "filler")).toBe(true);
  });

  it("metaRow: label left, value right, hidden when the value is empty", () => {
    const row = metaRow("คนจ่าย", "เก่ง")!;
    expect(row.layout).toBe("horizontal");
    expect(texts(row)).toEqual(["คนจ่าย", "เก่ง"]);
    expect(metaRow("คนจ่าย", "")).toBeNull();
    expect(metaRow("คนจ่าย", "  ")).toBeNull();
    expect(metaRow("คนจ่าย", undefined)).toBeNull();
    const accent = metaRow("โอคืน", "270฿", { valueColor: PALETTE.accentInk, bold: true })!;
    expect(walkFind(accent, (n) => n.text === "270฿")).toMatchObject({ color: PALETTE.accentInk, weight: "bold" });
  });

  it("chip states", () => {
    expect(chip("")).toBeNull();
    expect(walkFind(chip("09:00", "past")!, (n) => n.type === "text")?.decoration).toBe("line-through");
    const next = chip("10:30", "next")!;
    expect(next.backgroundColor).toBe(PALETTE.primarySoft);
    expect(walkFind(next, (n) => n.type === "text")).toMatchObject({ weight: "bold", color: PALETTE.primaryInk });
    expect(walkFind(chip("12:00")!, (n) => n.type === "text")?.decoration).toBeUndefined();
  });

  it("panel is null when empty, tinted by tone, carries an action", () => {
    expect(panel([null, null])).toBeNull();
    const p = panel([bodyText("x")], { tone: "primary", action: act("เปิด") })!;
    expect(p.backgroundColor).toBe(PALETTE.primarySoft);
    expect((p.action as FlexNode).label).toBe("เปิด");
  });

  it("divider and categoryDot", () => {
    expect(divider()).toMatchObject({ type: "separator", color: PALETTE.line });
    expect(categoryDot(CATEGORY_COLOR["อาหาร"])).toMatchObject({ backgroundColor: "#d98e5a", width: "8px" });
  });
});

describe("buttons", () => {
  it("primary is a solid primaryInk button; isPrimary sees it", () => {
    const b = primaryButton(act("ตกลง"));
    expect(b).toMatchObject({ type: "button", style: "primary", color: PALETTE.primaryInk });
    expect(isPrimary(b)).toBe(true);
  });

  it("secondary is a soft tappable box with the action label, never primary", () => {
    const b = secondaryButton(act("แก้ไข"));
    expect(b).toMatchObject({ type: "box", backgroundColor: PALETTE.primarySoft });
    expect(texts(b)).toEqual(["แก้ไข"]);
    expect((b.action as FlexNode).label).toBe("แก้ไข");
    expect(isPrimary(b)).toBe(false);
  });

  it("link text is small, muted, underlined and has no fill", () => {
    const l = linkText(act("ลบรายการ"));
    expect(l.backgroundColor).toBeUndefined();
    expect(walkFind(l, (n) => n.type === "text")).toMatchObject({ size: "xs", color: PALETTE.muted, decoration: "underline" });
  });

  it("iconButton shows the label as an icon", () => {
    expect(texts(iconButton(act("📋")))).toEqual(["📋"]);
  });

  it("buttonRow: null for none, the button itself for one, an equal-flex row for several", () => {
    expect(buttonRow([null])).toBeNull();
    const one = secondaryButton(act("a"));
    expect(buttonRow([one])).toBe(one);
    const row = buttonRow([secondaryButton(act("a")), secondaryButton(act("b"))])!;
    expect((row.contents as FlexNode[]).map((c) => c.flex)).toEqual([1, 1]);
  });

  it("btn maps emphasis to the three button kinds", () => {
    expect(isPrimary(btn(act("a"), "primary"))).toBe(true);
    expect(btn(act("a"))).toMatchObject({ type: "box", backgroundColor: PALETTE.primarySoft });
    expect(btn(act("a"), "link").backgroundColor).toBeUndefined();
  });

  it("actionStack: primary first, secondary in rows of 2, then link rows of 3; one primary by construction", () => {
    const stack = actionStack({
      primary: primaryButton(act("p")),
      secondary: [secondaryButton(act("s1")), secondaryButton(act("s2")), secondaryButton(act("s3"))],
      links: [linkText(act("l1")), null, linkText(act("l2"))],
      nav: [linkText(act("n1"))],
    });
    expect(stack).toHaveLength(5);
    expect(isPrimary(stack[0])).toBe(true);
    expect(texts(stack[1])).toEqual(["s1", "s2"]);
    expect(texts(stack[2])).toEqual(["s3"]);
    expect(texts(stack[3])).toEqual(["l1", "l2"]);
    expect(texts(stack[4])).toEqual(["n1"]);
    expect(actionStack({})).toEqual([]);
  });
});

describe("shell / headerBar", () => {
  it("builds bg -> surface card, filters nulls, omits the footer when empty", () => {
    const b = shell({ body: [bodyText("a"), null, bodyText("b")] });
    expect(b).toMatchObject({ type: "bubble", size: "kilo" });
    expect(b.footer).toBeUndefined();
    const body = b.body as FlexNode;
    expect(body.backgroundColor).toBe(PALETTE.bg);
    const card = (body.contents as FlexNode[])[0];
    expect(card.backgroundColor).toBe(PALETTE.surface);
    expect(texts(card)).toEqual(["a", "b"]);
  });

  it("passes image, header, size, action and footer through", () => {
    const img = { type: "image", url: "https://x/y.png" };
    const b = shell({ size: "mega", image: img, header: headerBar("หัว"), body: [bodyText("a")], footer: [primaryButton(act("ok"))], action: uriAction("o", "https://x") });
    expect(b.hero).toBe(img);
    expect(b.size).toBe("mega");
    expect((b.footer as FlexNode).backgroundColor).toBe(PALETTE.bg);
    expect((b.action as FlexNode).type).toBe("uri");
    expect(texts(b.header)).toEqual(["หัว"]);
    expect((b.header as FlexNode).backgroundColor).toBe(PALETTE.primarySoft);
  });

  it("no helper ever emits an empty text node", () => {
    const m = flexMessage("alt", shell({ body: [heroText(""), metaRow("a", ""), badge(""), panel([bodyText("")]), bodyText("ok")], header: headerBar("  ") }));
    expect(hasEmptyText(m)).toBe(false);
  });
});

describe("expectCardContract", () => {
  const ok = flexMessage("alt", shell({ body: [bodyText("a")], footer: [primaryButton(act("go"))] }));

  it("accepts a good card and ignores plain text messages", () => {
    expect(() => expectCardContract([ok, { type: "text", text: "hi" }])).not.toThrow();
    expect(countPrimary((ok.contents as FlexNode))).toBe(1);
  });

  it("rejects two primary buttons in one bubble", () => {
    const bad = flexMessage("alt", shell({ body: [bodyText("a")], footer: [primaryButton(act("a")), primaryButton(act("b"))] }));
    expect(() => expectCardContract(bad)).toThrow();
  });

  it("rejects an off-palette color, an empty text and an oversized carousel", () => {
    expect(() => expectCardContract(flexMessage("alt", shell({ body: [bodyText("a", { color: "#ff0000" })] })))).toThrow();
    expect(() => expectCardContract(flexMessage("alt", shell({ body: [{ type: "text", text: "" }] })))).toThrow();
    const many = { type: "carousel", contents: Array.from({ length: 13 }, () => shell({ body: [bodyText("a")] })) };
    expect(() => expectCardContract(flexMessage("alt", many))).toThrow();
  });

  it("rejects a destructive action that is not link text", () => {
    const bad = flexMessage("alt", shell({ body: [bodyText("a")], footer: [secondaryButton(postbackAction("ลบ", { a: "x_del" }))] }));
    expect(() => expectCardContract(bad)).toThrow();
    const good = flexMessage("alt", shell({ body: [bodyText("a")], footer: [linkText(postbackAction("ลบ", { a: "x_del" }))] }));
    expect(() => expectCardContract(good)).not.toThrow();
  });
});

function walkFind(root: unknown, pred: (n: FlexNode) => boolean): FlexNode | undefined {
  let found: FlexNode | undefined;
  walk(root, (n) => {
    if (!found && pred(n)) found = n;
  });
  return found;
}
```

Note: `walk` in `line-test-helpers.ts` is exported as `walk(root, visit)` — confirm with `grep -n "export function walk" lib/line-test-helpers.ts` (it is).

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run lib/line-card-kit.test.ts`
Expected: FAIL — cannot resolve `./line-palette`.

- [ ] **Step 3: Implement** — create `lib/line-palette.ts`

```ts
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
```

- [ ] **Step 4: Implement** — create `lib/line-card-kit.ts`

```ts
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
```

- [ ] **Step 5: Implement** — create `lib/line-card-contract.ts` (test-only)

```ts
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
```

- [ ] **Step 6: Alias CLAY in line-flex**

In `lib/line-flex.ts` replace the block from `// Flex Message building blocks` through the end of the `CLAY` constant (lines 1-10) with:

```ts
// Flex Message building blocks shared by every LINE feature. Pure.
// Colors live in lib/line-palette.ts (web app "Pastel Pop"); CLAY is a deprecated alias of it.
import { CLAY } from "@/lib/line-palette";

export { CLAY };
```

In `lib/line-flex.test.ts` line 29 change `color: "#5B4636"` to `color: "#302a3d"`.

- [ ] **Step 7: Run VERIFY**

Run: `npm test && npx tsc --noEmit && npx eslint lib/line-palette.ts lib/line-card-kit.ts lib/line-card-contract.ts lib/line-card-kit.test.ts lib/line-flex.ts lib/line-flex.test.ts`
Expected: all tests PASS (old builders now render with new colors through the alias), no tsc/eslint output.

- [ ] **Step 8: Commit**

```bash
git add lib/line-palette.ts lib/line-card-kit.ts lib/line-card-contract.ts lib/line-card-kit.test.ts lib/line-flex.ts lib/line-flex.test.ts
git commit -m "feat(line): Pastel Pop palette and card kit with contract helper

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Expense cards: static question card, saved card, decision prompts (messages only)

This is the pure half of "Reply economy" for expenses: the question card becomes STATIC (never re-sent mid-way, so no ✓ rows, no counters), notices become a banner inside the card, every button carries `displayText`, and a one-line `progressMessage` exists for the typed-partial case. The handler still re-sends the card after every tap until Task 3 makes taps silent, so every commit stays consistent.

**Files:**
- Modify: `lib/line-expense-messages.ts` (imports; `questionMessage`; everything from `// Cards` to the end)
- Test: `lib/line-expense-messages.test.ts`, `lib/line-handlers/expense.test.ts` (string updates only)

**Interfaces:**
- Consumes: kit helpers from Task 1; `CATEGORY_COLOR`, `PALETTE`.
- Produces: unchanged signatures `savedCard(e,d,origin,tripName)`, `missingCard(st,env,cc,notice?) => FlexNode[]` (now ALWAYS exactly one message; the notice is a banner inside it), `questionMessage(st,env,notice?)`, `stepMessages`, `amountLine`, `splitLine`, `MSG`, `reaskFor`, `CATEGORY_EMOJI`; NEW `progressMessage(st: FlowState, env: FlowEnv, notice?: string): FlexNode` (text + quick replies for the fields still missing). `questionMessage` returns a Flex card for steps `edit`, `confirm_cancel`, `conflict`; text + quick reply for the rest. Every postback in these cards/quick replies has `displayText`.

- [ ] **Step 1: Update tests** in `lib/line-expense-messages.test.ts`

Add imports: `import { expectCardContract } from "./line-card-contract";`, extend the existing `./line-test-helpers` import with `walk, type Node`, and add `progressMessage` to the `./line-expense-messages` import list. Add this helper under the `card` helper:

```ts
// Every postback of an expense message echoes the choice into the user's own chat bubble.
function expectDisplayText(msg: unknown): void {
  let seen = 0;
  walk(msg, (n: Node) => {
    if (n.type === "postback") {
      seen++;
      expect(typeof n.displayText === "string" && n.displayText !== "").toBe(true);
    }
  });
  expect(seen).toBeGreaterThan(0);
}
```

Replace the test `"is one flex bubble: title, how many are left, hint, cancel, trip name"` with:

```ts
  it("is one static flex bubble: amount, hint, cancel, trip name, no progress counters", () => {
    const msgs = card(open);
    expect(msgs).toHaveLength(1);
    expect(msgs[0].type).toBe("flex");
    const t = texts(msgs[0]);
    expect(t).toContain("120");
    expect(t).toContain("HKD");
    expect(t).toContain("ข้าว");
    expect(t).toContain('พิมพ์ตอบทีเดียวก็ได้ เช่น "HKD เก่ง หารเท่า"');
    expect(t).toContain("ทริป HKG กวางโจว");
    expect(t).toContain("@เก่ง");
    expect(t.some((s) => s.includes("เหลือ") || s.startsWith("✓"))).toBe(false);
    expect(actions(msgs[0]).map((a) => a.label)).toContain("🗑 ยกเลิก");
    expect(msgs[0].altText).toBe("💸 120 HKD · ข้าว");
  });

  it("shows only the fields still missing, in the fixed field order", () => {
    const labelsInOrder = (msg: unknown) => texts(msg).filter((s) => ["ยอด", "สกุลเงิน", "คนจ่าย", "หาร"].includes(s));
    const none = S("missing", { amount: 0, description: "", payer: "", splits: [] }, { currencyConfirmed: undefined, splitMode: undefined });
    expect(labelsInOrder(card(none)[0])).toEqual(["ยอด", "สกุลเงิน", "คนจ่าย", "หาร"]);
    expect(labelsInOrder(card(open)[0])).toEqual(["คนจ่าย", "หาร"]);
  });

  it("the typed-answer hint for หารไม่เท่า shows while the split is still asked", () => {
    expect(texts(card(open)[0])).toContain("ถ้าเลือกหารไม่เท่า พิมพ์ ฝาก 20 ได้เลย");
    const answered = S("missing", { payer: "" }, { splitMode: "equal" });
    expect(texts(card(answered)[0])).not.toContain("ถ้าเลือกหารไม่เท่า พิมพ์ ฝาก 20 ได้เลย");
    // a trip with one member offers only ไม่หาร, so the unequal hint would be a lie
    const solo = card(S("missing", { payer: "", splits: [] }, { splitMode: undefined }), { ...env, members: ["เก่ง"] });
    expect(texts(solo[0])).not.toContain("ถ้าเลือกหารไม่เท่า พิมพ์ ฝาก 20 ได้เลย");
  });
```

Replace `"has buttons only for the missing fields, plus a tap-to-change row for each answered one"` and `"answered rows show ✓ label and value"` with:

```ts
  it("has buttons only for the missing fields; answered fields have no row and no x_clear", () => {
    const acts = actions(card(open)[0]).filter((a) => a.data.a !== "x_cancel");
    const sets = acts.filter((a) => a.data.a === "x_set").map((a) => [a.data.f, a.data.w]);
    expect(sets).toEqual([["payer", "เก่ง"], ["payer", "โอ"], ["split", "none"], ["split", "equal"], ["split", "unequal"]]);
    expect(acts.filter((a) => a.data.a === "x_clear")).toEqual([]);
    expect(acts.every((a) => a.data.e === "e1" && a.data.v === "2")).toBe(true);
  });

  it("every postback has displayText so the user's own bubble echoes the choice", () => {
    expectDisplayText(card(open)[0]);
    expect(JSON.stringify(card(open)[0])).toContain('"displayText":"โอ"');
  });

  it("a notice is a banner inside the single card, not a separate message", () => {
    const msgs = card(open, env, "ปุ่มนี้หมดอายุแล้ว");
    expect(msgs).toHaveLength(1);
    expect(texts(msgs[0])).toContain("ปุ่มนี้หมดอายุแล้ว");
    expect(texts(card(open)[0])).not.toContain("ปุ่มนี้หมดอายุแล้ว");
    expectCardContract(msgs);
  });
```

Delete the old test `"puts a notice in a plain text message above the card"`. Replace `"title: photo-only and brand-new drafts"` and `"the currency is not shown in the title until it was chosen"` with:

```ts
  it("photo-only and brand-new drafts have a heading instead of an amount", () => {
    const photo = S("missing", { amount: 0, description: "", slip_photo_ids: ["p1"] }, { currencyConfirmed: undefined });
    expect(texts(card(photo)[0])).toContain("📸 รับสลิปแล้ว");
    expect(JSON.stringify(card(photo)[0])).toContain("https://app.test/api/img/p1");
    const blank = S("missing", { amount: 0, description: "" }, { currencyConfirmed: undefined });
    expect(texts(card(blank)[0])).toContain("รายการใหม่");
  });

  it("the currency is not shown beside the amount until it was chosen", () => {
    const st = S("missing", {}, { currencyConfirmed: undefined });
    const hero = findNode(card(st)[0], (n) => n.layout === "baseline");
    expect(texts(hero)).toEqual(["120"]);
    const chosen = findNode(card(S("missing", {}))[0], (n) => n.layout === "baseline");
    expect(texts(chosen)).toEqual(["120", "HKD"]);
  });
```

In the `owed row` test replace the last two expects (the `ok` ones) with `expect(texts(ok[0]).some((s) => s.includes("เหลือ"))).toBe(false);`. After the `for (const st of sts)` loop in `"never has an empty text node, long labels or oversized postback data"` add `expectCardContract(card(sts[0])); expectDisplayText(card(sts[0])[0]);` and inside the loop add `expectCardContract(msg);`.

Add a new describe after `describe("questionMessage …")`:

```ts
describe("progressMessage (typed partial answer: one short line + quick replies)", () => {
  it("lists what is still needed and offers the same buttons as quick replies", () => {
    const st = S("missing", { payer: "", splits: [] }, { splitMode: undefined });
    const msg = progressMessage(st, env);
    expect(msg.type).toBe("text");
    expect(msg.text).toBe("@เก่ง ยังต้อง: คนจ่าย · หาร");
    const items = ((msg.quickReply as Node).items as Node[]).map((i) => i.action as Node);
    expect(items.map((a) => a.label)).toEqual(["เก่ง", "โอ", "ไม่หาร", "หารเท่า", "หารไม่เท่า"]);
    expect(items.every((a) => a.type === "postback" && typeof a.displayText === "string")).toBe(true);
  });

  it("typed-only fields (amount, owed) are named but have no quick replies; a notice goes first", () => {
    const st = S("missing", { amount: 0, description: "" }, { splitMode: "none" });
    const msg = progressMessage(st, env, "ยอดต้องมากกว่า 0 นะ");
    expect(msg.text).toBe("@เก่ง ยอดต้องมากกว่า 0 นะ\nยังต้อง: ยอด (พิมพ์ตัวเลข)");
    expect(msg.quickReply).toBeUndefined();
    const owed = progressMessage(S("missing", { amount: 500 }, { splitMode: "unequal" }), env);
    expect(owed.text).toBe("@เก่ง ยังต้อง: ฝากจ่าย (พิมพ์ เช่น ฝาก 20)");
  });

  it("keeps labels within 20 characters", () => {
    const st = S("missing", { amount: 0, payer: "" }, { currencyConfirmed: undefined, splitMode: undefined });
    const items = ((progressMessage(st, { ...env, members: ["เก่ง", "โอ", "ต้น"] }).quickReply as Node).items as Node[]).map((i) => i.action as Node);
    for (const a of items) expect(String(a.label).length).toBeLessThanOrEqual(20);
  });
});
```

Replace the first three tests of `describe("savedCard")` with:

```ts
  it("shows the green pill, amount hero, ≈ THB + note, rows and the trip name", () => {
    expect(msg.altText).toBe("บันทึกแล้ว: 120 HKD (~540฿)");
    const t = texts(msg);
    expect(t).toContain("✓ บันทึกแล้ว");
    expect(t).toEqual(expect.arrayContaining(["120", "HKD", "≈ 540฿ · ข้าว", "คนจ่าย", "เก่ง", "หาร", "หารเท่า", "โอคืน", "270฿", "อาหาร", "ทริป HKG กวางโจว"]));
    expect(findNode(msg, (n) => n.text === "270฿")?.color).toBe("#be3a55");
    expect(findNode(msg, (n) => n.text === "✓ บันทึกแล้ว")?.color).toBe("#15803d");
    expect(JSON.stringify(msg)).toContain("https://app.test/api/img/p1");
  });

  it("has แก้ไข (secondary) and ลบรายการ (link) that carry only the expense id, plus the app link", () => {
    const acts = actions(msg);
    expect(acts.filter((a) => a.type === "postback").map((a) => [a.label, a.data])).toEqual([
      ["แก้ไข", { a: "x_edit", e: "e1" }], ["ลบรายการ", { a: "x_del", e: "e1" }],
    ]);
    expect(acts.find((a) => a.type === "uri" && a.uri.endsWith("/trips/t1/money"))).toBeDefined();
    expect(findNode(msg, (n) => n.type === "button")).toBeUndefined();
    expectDisplayText(msg);
  });

  it("THB expenses have no ≈ line, and unequal / no split / locked splits get their own rows", () => {
    const thb = savedCard(exp({ pending: false, currency: "THB", amount: 500, amount_thb: 500, description: "" }), { splitMode: "none" }, "https://app.test", "HK");
    expect(texts(thb).some((s) => s.startsWith("≈"))).toBe(false);
    expect(texts(thb)).toContain("ไม่หาร");
    const un = savedCard(
      exp({ pending: false, currency: "THB", amount: 500, amount_thb: 500, splits: [{ name: "โอ", amount_thb: 20, paid: false, paid_slip_photo_ids: [] }] }),
      { splitMode: "unequal", owedAmount: 20 }, "https://app.test", "HK",
    );
    expect(texts(un)).toEqual(expect.arrayContaining(["หารไม่เท่า (เก่ง 480 · โอ 20)", "20฿"]));
    expect(texts(savedCard(exp({ pending: false }), { lockedSplits: true }, "https://app.test", "HK"))).toContain("หารหลายคน (แก้ในแอป)");
  });

  it("meets the card contract", () => {
    expectCardContract([msg, savedCard(exp({ pending: false }), { fxFailed: true }, "https://app.test", "")]);
  });
```
Keep the existing `"has no ✅ ยืนยัน button and warns…"` and `"omits the trip line…"` tests.

Decision cards: in `"the picker offers the six fields"` change the first expect to `expect(texts(msg)).toContain("แก้ข้อไหน?"); expect(texts(msg)).toContain("@เก่ง"); expect(msg.type).toBe("flex"); expectDisplayText(msg);` (keep the `actions(msg).map(...)` expect). Replace `"cancel prompt differs for a draft and a saved expense"` with:

```ts
  it("cancel prompt: the safe choice is the primary button, the delete is a link", () => {
    const draft = questionMessage(S("confirm_cancel"), env);
    expect(actions(draft).map((a) => [a.label, a.data.a])).toEqual([["เก็บไว้กรอกทีหลัง", "x_cancel_keep"], ["ลบทิ้ง", "x_cancel_delete"]]);
    expect(findNode(draft, (n) => n.type === "button")?.style).toBe("primary");
    const saved = questionMessage(S("confirm_cancel", { pending: false }), env);
    expect(texts(saved)).toContain("รายการนี้บันทึกแล้ว ลบทิ้งจริงไหม?");
    expect(actions(saved).map((a) => [a.label, a.data.a])).toEqual([["ไม่ลบ", "x_cancel_keep"], ["ลบรายการนี้", "x_cancel_delete"]]);
    expectCardContract([draft, saved]);
    expectDisplayText(draft);
  });
```
Replace `"conflict text shows the currency once chosen, and says แก้ for a saved expense"` with:

```ts
  it("conflict text shows the currency once chosen, and says แก้ for a saved expense", () => {
    expect(texts(questionMessage(S("conflict", {}, { currencyConfirmed: undefined }), env))).toContain("มีรายการค้างอยู่ (120 ข้าว) จะทำยังไงดี?");
    expect(texts(questionMessage(S("conflict"), env))).toContain("มีรายการค้างอยู่ (120 HKD ข้าว) จะทำยังไงดี?");
    expect(texts(questionMessage(S("conflict", { pending: false }), env))).toContain("กำลังแก้รายการ (120 HKD ข้าว) อยู่ จะทำยังไงดี?");
    const conflict = questionMessage(S("conflict"), env);
    expect(actions(conflict).map((a) => a.data.a)).toEqual(["x_conflict_resume", "x_conflict_park", "x_conflict_drop"]);
    expect(actions(conflict).every((a) => a.data.e === "e1" && a.data.v === "2")).toBe(true);
    expectCardContract(conflict);
    expectDisplayText(conflict);
  });
```

- [ ] **Step 2: Run to verify failure**

Run: `npx vitest run lib/line-expense-messages.test.ts`
Expected: FAIL (old strings, no `progressMessage`).

- [ ] **Step 3: Implement** in `lib/line-expense-messages.ts`

Replace the `@/lib/line-flex` import block at the top with:

```ts
import { CATEGORY_COLOR, PALETTE } from "@/lib/line-palette";
import {
  actionStack,
  badge,
  badgeRow,
  bodyText,
  buttonRow,
  categoryDot,
  divider,
  heroText,
  linkText,
  metaRow,
  metaText,
  panel,
  primaryButton,
  secondaryButton,
  shell,
} from "@/lib/line-card-kit";
import {
  compact,
  flexMessage,
  imageUrl,
  postbackAction,
  quickReply,
  textMessage,
  uriAction,
  type FlexNode,
} from "@/lib/line-flex";
```

Replace `questionMessage` with:

```ts
const DECISION_STEPS: FlowStep[] = ["edit", "confirm_cancel", "conflict"];
const PRIMARY_ACTIONS = new Set(["x_cancel_keep", "x_conflict_resume"]);
const LINK_ACTIONS = new Set(["x_cancel_delete", "x_conflict_drop"]);

// edit picker / cancel / conflict: a decision card. The safe choice is the one primary
// button, destructive choices are small links, the rest are secondary buttons.
// Every button echoes its label into the user's chat bubble (displayText).
function decisionCard(st: FlowState, env: FlowEnv, notice?: string): FlexNode {
  const question = questionText(st, env);
  const asker = st.data.asker ? `@${st.data.asker}` : "";
  const items = questionItems(st, env).slice(0, 13);
  const act = (it: Item) => postbackAction(it.label, it.data ?? {}, it.label);
  const primary = items.find((it) => PRIMARY_ACTIONS.has(String(it.data?.a)));
  const links = items.filter((it) => LINK_ACTIONS.has(String(it.data?.a)));
  const rest = items.filter((it) => it !== primary && !links.includes(it));
  const body = compact<FlexNode>([
    metaText(asker),
    bodyText(notice, { color: PALETTE.warningInk }),
    heroText(question, { size: "lg" }),
  ]);
  const footer = actionStack({
    primary: primary ? primaryButton(act(primary)) : null,
    secondary: rest.map((it) => secondaryButton(act(it))),
    links: links.map((it) => linkText(act(it))),
  });
  return flexMessage(`${asker} ${question}`.trim().slice(0, 400), shell({ body, footer }));
}

export function questionMessage(st: FlowState, env: FlowEnv, notice?: string): FlexNode {
  if (DECISION_STEPS.includes(st.step)) return decisionCard(st, env, notice);
  const prefix = st.data.asker ? `@${st.data.asker} ` : "";
  const text = `${prefix}${notice ? `${notice}\n` : ""}${questionText(st, env)}`;
  const items = questionItems(st, env).slice(0, 13);
  return textMessage(text, items.length > 0 ? quickReply(items) : undefined);
}
```

Replace everything from the `// Cards` banner to the end of the file (keep `amountLine`, `splitLine`, `CATEGORY_EMOJI`, `MSG`, `pb`, `setPb`, `questionText`, `questionItems` above it untouched) with:

```ts
// ---------------------------------------------------------------------------
// Cards
// ---------------------------------------------------------------------------

const amountHero = (amount: string, currency: string): FlexNode => ({
  type: "box",
  layout: "baseline",
  spacing: "sm",
  contents: compact<FlexNode>([heroText(amount, { size: "xxl", flex: 0, wrap: false }), metaText(currency, { size: "md", flex: 0, wrap: false })]),
});

function slipImage(e: Expense, origin: string): FlexNode | undefined {
  const photo = e.slip_photo_ids[0];
  if (!photo) return undefined;
  const url = imageUrl(origin, photo);
  return { type: "image", url, size: "full", aspectRatio: "20:13", aspectMode: "cover", action: uriAction("ดูรูป", url) };
}

const tripLine = (tripName: string): FlexNode | null => metaText(tripName ? `ทริป ${tripName}` : null, { align: "center" });

function footnote(category: Category, tripName: string): FlexNode {
  return {
    type: "box",
    layout: "horizontal",
    spacing: "sm",
    margin: "md",
    contents: compact<FlexNode>([
      categoryDot(CATEGORY_COLOR[category] ?? PALETTE.muted),
      metaText(category, { flex: 0, wrap: false }),
      metaText(tripName ? `ทริป ${tripName}` : null, { flex: 1, align: "end" }),
    ]),
  };
}

function splitRows(e: Expense, d: FlowData): (FlexNode | null)[] {
  if (d.lockedSplits) return [metaRow("หาร", "หารหลายคน (แก้ในแอป)")];
  if (!d.splitMode || d.splitMode === "none") return [metaRow("หาร", SPLIT_LABEL.none)];
  const partner = e.splits[0]?.name ?? "อีกคน";
  const owedThb = e.splits[0]?.amount_thb ?? 0;
  const owed = d.owedAmount ?? 0;
  const mode =
    d.splitMode === "equal"
      ? SPLIT_LABEL.equal
      : `${SPLIT_LABEL.unequal} (${e.payer} ${fmtNum(round2(e.amount - owed))} · ${partner} ${fmtNum(owed)})`;
  return [metaRow("หาร", mode), metaRow(`${partner}คืน`, `${fmtNum(owedThb)}฿`, { valueColor: PALETTE.accentInk, bold: true })];
}

export function savedCard(e: Expense, d: FlowData, origin: string, tripName: string): FlexNode {
  const thb = e.currency !== "THB" ? `≈ ${fmtNum(e.amount_thb)}฿` : "";
  const body = compact<FlexNode>([
    badgeRow(badge("✓ บันทึกแล้ว", "success")),
    amountHero(fmtNum(e.amount), e.currency),
    bodyText([thb, e.description].filter(Boolean).join(" · ")),
    d.fxFailed ? panel([bodyText("⚠️ ดึงเรตไม่ได้ (ใช้เรต 1 ไปก่อน) แก้ในแอป", { color: PALETTE.warningInk })], { tone: "warning" }) : null,
    divider(),
    metaRow("คนจ่าย", e.payer),
    ...splitRows(e, d),
    footnote(e.category, tripName),
  ]);
  const footer = actionStack({
    secondary: [secondaryButton(postbackAction("แก้ไข", { a: "x_edit", e: e.id }, "แก้ไข"))],
    links: [
      linkText(postbackAction("ลบรายการ", { a: "x_del", e: e.id }, "ลบรายการ")),
      linkText(uriAction("เปิดในแอป", `${origin}/trips/${e.trip_id}/money`)),
    ],
  });
  return flexMessage(`บันทึกแล้ว: ${amountLine(e)}`.slice(0, 400), shell({ image: slipImage(e, origin), body, footer }));
}

const FIELD_LABEL: Record<Field, string> = {
  amount: "ยอด", currency: "สกุลเงิน", payer: "คนจ่าย", split: "หาร", partner: "หารกับ", owed: "ฝากจ่าย",
};
const PROGRESS_LABEL: Record<Field, string> = {
  amount: "ยอด (พิมพ์ตัวเลข)", currency: "สกุลเงิน", payer: "คนจ่าย", split: "หาร", partner: "หารกับใคร", owed: "ฝากจ่าย (พิมพ์ เช่น ฝาก 20)",
};

// The buttons a field offers, as plain items (the card renders them as buttons, progressMessage as quick replies).
function fieldItems(field: Field, st: FlowState, env: FlowEnv): Item[] {
  const e = st.expense;
  const d = st.data;
  switch (field) {
    case "amount":
      return (d.amountCandidates ?? []).slice(0, 4).map((n) => ({ label: fmtNum(n), data: setPb(st, "amount", n) }));
    case "currency":
      return [...new Set([env.tripCurrency, env.homeCurrency].filter(Boolean))].map((c) => ({ label: c, data: setPb(st, "currency", c) }));
    case "payer":
      return env.members.slice(0, 9).map((m) => ({ label: m, data: setPb(st, "payer", m) }));
    case "split": {
      const modes: SplitMode[] = env.members.length > 1 ? ["none", "equal", "unequal"] : ["none"];
      return modes.map((m) => ({ label: SPLIT_LABEL[m], data: setPb(st, "split", m) }));
    }
    case "partner":
      return otherMembers(e.payer, env.members).slice(0, 9).map((m) => ({ label: m, data: setPb(st, "partner", m) }));
    case "owed":
      return [];
  }
}

function visibleFields(st: FlowState, env: FlowEnv): Field[] {
  const d = st.data;
  const out: Field[] = ["amount", "currency"];
  if (env.members.length > 0) out.push("payer");
  if (d.lockedSplits) return out;
  out.push("split");
  if (d.splitMode && d.splitMode !== "none" && st.expense.payer && otherMembers(st.expense.payer, env.members).length > 1) out.push("partner");
  if (d.splitMode === "unequal") out.push("owed");
  return out;
}

// Buttons carry displayText = label: the user's own chat bubble shows what they chose.
function buttonRows(items: Item[]): FlexNode[] {
  const rows: FlexNode[] = [];
  for (let i = 0; i < items.length; i += 3) {
    const row = buttonRow(items.slice(i, i + 3).map((it) => secondaryButton(postbackAction(it.label, it.data ?? {}, it.label))));
    if (row) rows.push(row);
  }
  return rows;
}

function todoBody(field: Field, st: FlowState, env: FlowEnv): FlexNode[] {
  const e = st.expense;
  const d = st.data;
  switch (field) {
    case "amount":
      return compact<FlexNode>([bodyText("พิมพ์ตัวเลข เช่น 120", { color: PALETTE.muted }), ...buttonRows(fieldItems("amount", st, env))]);
    case "owed": {
      if (d.owedZero) {
        return compact<FlexNode>([
          bodyText("ฝากจ่าย 0 — เปลี่ยนเป็นไม่หารไหม?", { color: PALETTE.dangerInk }),
          ...buttonRows([
            { label: "เปลี่ยนเป็นไม่หาร", data: pb(st, "x_owed_zero", { w: "none" }) },
            { label: "ใส่ใหม่", data: pb(st, "x_owed_zero", { w: "retry" }) },
          ]),
        ]);
      }
      if (!(e.amount > 0)) return compact<FlexNode>([bodyText("ใส่ยอดรวมก่อน")]);
      const owed = d.owedAmount;
      const over = owed != null && owed > e.amount;
      return compact<FlexNode>([
        over ? bodyText(`ฝากจ่าย ${fmtNum(owed)} เกินยอดรวม ${fmtNum(e.amount)} ใส่ใหม่นะ`, { color: PALETTE.dangerInk }) : null,
        bodyText("ยอดที่ฝากจ่าย — พิมพ์ตัวเลข เช่น ฝาก 20", { color: PALETTE.muted }),
      ]);
    }
    default:
      return buttonRows(fieldItems(field, st, env));
  }
}

function todoRow(field: Field, st: FlowState, env: FlowEnv): FlexNode {
  const label = field === "partner" ? "หารกับใคร" : FIELD_LABEL[field];
  return {
    type: "box",
    layout: "vertical",
    spacing: "xs",
    contents: compact<FlexNode>([bodyText(label, { weight: "bold" }), ...todoBody(field, st, env)]),
  };
}

// Plain-text title, kept for the altText (chat-list preview) only.
function cardTitle(st: FlowState): string {
  const e = st.expense;
  const parts: string[] = [];
  if (e.amount > 0) parts.push(`${fmtNum(e.amount)}${st.data.currencyConfirmed ? ` ${e.currency}` : ""}`);
  if (e.description) parts.push(e.description);
  if (parts.length > 0) return `💸 ${parts.join(" · ")}`;
  return e.slip_photo_ids.length > 0 ? "💸 รับสลิปแล้ว 📸" : "💸 รายการใหม่";
}

// L1 of a draft: the amount (currency only once chosen), or a heading while there is no amount yet.
function draftHero(st: FlowState): FlexNode[] {
  const e = st.expense;
  if (e.amount > 0) {
    return compact<FlexNode>([amountHero(fmtNum(e.amount), st.data.currencyConfirmed ? e.currency : ""), bodyText(e.description)]);
  }
  return compact<FlexNode>([
    heroText(e.slip_photo_ids.length > 0 ? "📸 รับสลิปแล้ว" : "รายการใหม่", { size: "lg" }),
    bodyText(e.description),
  ]);
}

// The ONE question card of a draft. It is STATIC: the bot stays silent while taps fill it in, so it
// never shows progress (no ✓ rows, no counters). It lists the fields still missing when it is sent,
// in the fixed field order, plus a hint for the fields that must be typed. A notice is a banner
// inside the card (one message, not two).
export function missingCard(st: FlowState, env: FlowEnv, cc: CardCtx, notice?: string): FlexNode[] {
  const e = st.expense;
  const d = st.data;
  const missing = missingFields(e, d, env.members);
  const todo = visibleFields(st, env).filter((f) => missing.includes(f)).map((f) => todoRow(f, st, env));
  const body = compact<FlexNode>([
    metaText(d.asker ? `@${d.asker}` : null),
    notice ? panel([bodyText(notice, { color: PALETTE.primaryInk })], { tone: "primary" }) : null,
    ...draftHero(st),
    divider(),
    ...todo,
    // Only where หารไม่เท่า is offered (a trip with a single member can only choose ไม่หาร).
    missing.includes("split") && env.members.length > 1 ? metaText("ถ้าเลือกหารไม่เท่า พิมพ์ ฝาก 20 ได้เลย") : null,
    d.lockedSplits ? bodyText(splitLine(e, d)) : null,
    metaText('พิมพ์ตอบทีเดียวก็ได้ เช่น "HKD เก่ง หารเท่า"', { margin: "md" }),
  ]);
  const footer = compact<FlexNode>([
    ...actionStack({ links: [linkText(postbackAction("🗑 ยกเลิก", pb(st, "x_cancel"), "🗑 ยกเลิก"))] }),
    tripLine(cc.tripName),
  ]);
  const title = cardTitle(st);
  return [flexMessage(title.slice(0, 400), shell({ image: slipImage(e, cc.origin), body, footer }))];
}

// The one short line sent when a typed answer filled some but not all fields (or was rejected):
// what is still needed, with the same choices as quick replies. Quick replies echo their label too.
export function progressMessage(st: FlowState, env: FlowEnv, notice?: string): FlexNode {
  const missing = missingFields(st.expense, st.data, env.members);
  const prefix = st.data.asker ? `@${st.data.asker} ` : "";
  const head = `${prefix}${notice ? `${notice}\n` : ""}`;
  const text = missing.length > 0 ? `${head}ยังต้อง: ${missing.map((f) => PROGRESS_LABEL[f]).join(" · ")}` : head.trimEnd() || `${prefix}รับแล้ว`;
  const items = missing.flatMap((f) => fieldItems(f, st, env)).slice(0, 13);
  return textMessage(text, items.length > 0 ? quickReply(items) : undefined);
}

export function stepMessages(st: FlowState, env: FlowEnv, cc: CardCtx, notice?: string): FlexNode[] {
  if (st.step === "missing") return missingCard(st, env, cc, notice);
  return [questionMessage(st, env, notice)];
}
```
Delete the old `infoLines`, old `shell`, `tripLine`, `savedCard`, `buttonRows`, `doneValue`, `doneRow`, `todoBody`, `todoRow`, `cardTitle`, `missingCard`, `stepMessages`, `FIELD_LABEL`, `visibleFields` (all replaced above). `Category` stays imported (used by `CATEGORY_EMOJI` and `footnote`). Remove any import eslint flags as unused (`primaryButton` is used by `decisionCard`).

- [ ] **Step 4: Fix the handler-test strings** in `lib/line-handlers/expense.test.ts` (card text only; behavior is unchanged in this task). The altText no longer carries a counter, so `JSON.stringify` output has no `เหลือ` any more.

First run `grep -n "✅ บันทึกแล้ว\|เหลืออีก\|โอคืน\|(~540฿)\|⚖️\|✏️ แก้\|🗑 ลบ" lib/line-handlers/expense.test.ts` and fix EVERY hit by these rules (at the time of writing the hits are lines ~117, 130, 145, 162, 222-223, 232-233, 243, 254, 397, 434, 456; test titles that only mention the old labels need no change):
- every `toContain("✅ บันทึกแล้ว")` (lines ~117, 145, 434, 456) -> `toContain("✓ บันทึกแล้ว")`.
- `"an incomplete entry is saved as a pending draft…"` (~130): replace `expect(o).toContain("เหลืออีก 2 อย่าง");` with `expect(o).not.toContain("เหลือ");`.
- `"a partial typed answer re-sends the card with fewer rows left"` (~162): replace `expect(out(reply)).toContain("เหลืออีก 1 อย่าง");` with `expect(out(reply)).toContain("f=split"); expect(out(reply)).not.toContain("f=currency");` (Task 3 rewrites this test again).
- `"120 → HKD → ยกเลิก → เก็บไว้ → ทำต่อ resumes with only the split row open"` (~397): delete `expect(out(reply)).toContain("เหลืออีก 1 อย่าง");` (the following `f=split` / `not f=currency&w` asserts stay).
- `"(a) …"` (~222): `toContain("หารเท่า: โอคืน 270฿")` -> `toContain("270฿")` (keep the `not.toContain("⚖️ ไม่หาร")`).
- `"(d) …"` (~232-233): `toContain("120 HKD (~540฿)")` -> `toContain("≈ 540฿")`; `toContain("หารเท่า: โอคืน 270฿")` -> `toContain("270฿")`.
- `"(f) …"` and `"editing a saved split …"` (~243, 254): `toContain("โอคืน 90฿")` -> `toContain("90฿")`.
- Any assertion on the old button labels `✏️ แก้` / `🗑 ลบ`: use `แก้ไข` / `ลบรายการ`; postback data checks do not change.
Then `grep -rn "✅ บันทึกแล้ว\|✏️ แก้\|🗑 ลบ\|เหลืออีก" lib --include=*.test.ts` must show only test titles and the removed-flow strings (no assertion).

- [ ] **Step 5: Run VERIFY**

Run: `npm test && npx tsc --noEmit && npx eslint lib/line-expense-messages.ts lib/line-expense-messages.test.ts lib/line-handlers/expense.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add lib/line-expense-messages.ts lib/line-expense-messages.test.ts lib/line-handlers/expense.test.ts
git commit -m "feat(line): static expense question card, banner notices, displayText and progress line

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Expense reply economy in the handler (silent taps, race mitigation, merged notices)

**Files:**
- Modify: `lib/line-expense-flow.ts` (`FlowData.shown`, `coveredFields`, `bundleApplied`), `lib/line-handlers/expense.ts` (full replacement below)
- Create: `lib/line-expense-flow-economy.test.ts`
- Test: `lib/line-handlers/expense.test.ts`

**Interfaces:**
- Consumes: `progressMessage`, `missingCard`, `savedCard` from Task 2; `missingFields`, `settle`, `applyAnswer` from the flow.
- Produces: `coveredFields(missing: Field[]): Field[]` (fields the question card displays or hints: the missing ones, plus `owed` whenever `split` is missing because the card hints "ฝาก 20"); `bundleApplied(st: FlowState, b: Bundle): boolean` (does `st` already hold every value of `b`, used to detect a lost update); `FlowData.shown?: Field[]` (what the last question card covered). Handler behavior: a tap on the draft card is SILENT unless it completes the draft (saved card) or newly requires a field the card never showed (one `progressMessage`); a typed answer that fills some fields replies with ONE `progressMessage`; unparseable text / `ทำต่อ` re-send the static card with a banner; the draft card ignores `v` (only `e` is checked), every other step still checks `v`.

- [ ] **Step 1: Write the failing tests**

Create `lib/line-expense-flow-economy.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import type { Expense } from "./models/types";
import { bundleApplied, coveredFields, type FlowState } from "./line-expense-flow";

const exp = (over: Partial<Expense> = {}): Expense => ({
  id: "e1", trip_id: "t1", datetime: "2026-11-21T03:00:00.000Z", category: "อาหาร", description: "ข้าว",
  amount: 120, currency: "HKD", fx_rate: 4.5, amount_thb: 540, payer: "เก่ง", slip_photo_ids: [], splits: [], pending: true, ...over,
});
const st = (e: Partial<Expense> = {}, data: FlowState["data"] = {}): FlowState => ({ expense: exp(e), step: "missing", data });

describe("coveredFields", () => {
  it("is the missing fields, plus owed whenever split is asked (the card hints ฝาก 20)", () => {
    expect(coveredFields(["currency"])).toEqual(["currency"]);
    expect(coveredFields(["currency", "split"])).toEqual(["currency", "split", "owed"]);
    expect(coveredFields([])).toEqual([]);
  });
});

describe("bundleApplied (lost-update check)", () => {
  it("is true only when every value of the bundle is in the state", () => {
    expect(bundleApplied(st({}, { currencyConfirmed: true }), { currency: "HKD" })).toBe(true);
    expect(bundleApplied(st({}, {}), { currency: "HKD" })).toBe(false); // currency equals the default but was never confirmed
    expect(bundleApplied(st({ currency: "THB" }, { currencyConfirmed: true }), { currency: "HKD" })).toBe(false);
    expect(bundleApplied(st({ payer: "โอ" }), { payer: "โอ" })).toBe(true);
    expect(bundleApplied(st({ payer: "" }), { payer: "โอ" })).toBe(false);
    expect(bundleApplied(st({}, { splitMode: "equal" }), { split: "equal" })).toBe(true);
    expect(bundleApplied(st({}, { splitMode: "none" }), { split: "equal" })).toBe(false);
    expect(bundleApplied(st({}, { partner: "ต้น" }), { partner: "ต้น" })).toBe(true);
    expect(bundleApplied(st({ amount: 50 }), { amount: 50 })).toBe(true);
    expect(bundleApplied(st({ amount: 0 }), { amount: 50 })).toBe(false);
    expect(bundleApplied(st({}, { owedAmount: 20 }), { owed: 20 })).toBe(true);
    expect(bundleApplied(st({}, {}), { owed: 20 })).toBe(false);
  });

  it("an empty bundle is always applied", () => {
    expect(bundleApplied(st(), {})).toBe(true);
  });
});
```

In `lib/line-handlers/expense.test.ts`:

1. Add imports: `afterEach` to the `vitest` import, `import { readFlowSession, writeFlowSession } from "@/lib/line-session";` (the module is mocked, so these are the mock functions) and `import { texts } from "@/lib/line-test-helpers";`.

2. Replace the tests `"an incomplete entry is saved as a pending draft and asks everything missing in ONE card"`, `"buttons answer one field each and the last one saves"` and `"a partial typed answer re-sends the card with fewer rows left"` with:

```ts
  it("an incomplete entry is saved as a pending draft and asks everything missing in ONE static card", async () => {
    const reply = await say("120 ข้าว");
    expect(expenses()[0]).toMatchObject({ amount: 120, payer: "เก่ง", pending: true });
    expect(session()).toMatchObject({ step: "missing", expense_id: expenses()[0].id });
    expect((session()?.data as { rev: number }).rev).toBe(1);
    expect((session()?.data as { shown: string[] }).shown).toEqual(["currency", "split", "owed"]);
    const o = out(reply);
    expect(texts(reply.mock.calls.at(-1)?.[0]).some((s) => s.includes("เหลือ"))).toBe(false);
    expect(o).toContain("f=currency");
    expect(o).toContain("f=split");
    expect(o).toContain('"displayText":"หารเท่า"');
    expect(o).not.toContain("ใครจ่าย?");
    expect(reply.mock.calls).toHaveLength(1);
    expect(reply.mock.calls.at(-1)?.[0]).toHaveLength(1);
  });

  it("buttons answer one field each: silent until the last one, which saves (2 replies in total)", async () => {
    const first = await say("120 ข้าว");
    expect(first.mock.calls).toHaveLength(1);
    const t1 = await tap({ a: "x_set", f: "currency", w: "HKD", ...live() });
    expect(t1).not.toHaveBeenCalled();
    expect(expenses()[0]).toMatchObject({ currency: "HKD", fx_rate: 4.5, amount_thb: 540, pending: true });
    expect(rev()).toBe("2");
    const t2 = await tap({ a: "x_set", f: "split", w: "equal", ...live() });
    expect(t2.mock.calls).toHaveLength(1);
    expect(expenses()[0]).toMatchObject({ pending: false, splits: [{ name: "โอ", amount_thb: 270, paid: false, paid_slip_photo_ids: [] }] });
    expect(session()).toBeUndefined();
    expect(out(t2)).toContain("✓ บันทึกแล้ว");
    expect(out(t2)).toContain("https://app.test/trips/t1/money");
  });

  it("a partial typed answer gets ONE short line with quick replies for what is left", async () => {
    await say("120 ข้าว");
    const reply = await answer("HKD");
    expect(reply.mock.calls).toHaveLength(1);
    const [msg] = reply.mock.calls[0][0] as { type: string; text: string; quickReply?: { items: { action: { data: string; displayText: string } }[] } }[];
    expect(msg.type).toBe("text");
    expect(msg.text).toBe("@เก่ง ยังต้อง: หาร");
    expect(msg.quickReply?.items.map((i) => i.action.displayText)).toEqual(["ไม่หาร", "หารเท่า", "หารไม่เท่า"]);
    expect(session()?.step).toBe("missing");
    expect((session()?.data as { currencyConfirmed?: boolean }).currencyConfirmed).toBe(true);
    expect(expenses()[0].pending).toBe(true);
  });
```

3. In `describe("stale buttons")` replace `"a wrong revision does nothing and re-sends the current card with the expired notice"` with:

```ts
  it("the draft card ignores the revision: an older card's tap still applies, silently", async () => {
    await say("120 ข้าว");
    const reply = await tap({ a: "x_set", f: "currency", w: "HKD", e: expenses()[0].id, v: "0" });
    expect(reply).not.toHaveBeenCalled();
    expect(expenses()[0]).toMatchObject({ currency: "HKD", amount_thb: 540 });
    expect((session()?.data as Record<string, unknown>).currencyConfirmed).toBe(true);
  });
```
Keep `"a button of another expense does nothing"` (it now sees a banner inside the card; the `ปุ่มนี้หมดอายุแล้ว` assertion still holds). Keep `"a late tap on the card of an already SAVED expense just says expired, without ทำต่อ"` and `"a button tapped after the card was replaced by the cancel prompt is stale"` unchanged (non-draft steps keep the revision check).

4. Append a new describe at the end of the file:

```ts
describe("reply economy", () => {
  // Keep the in-memory implementations so tests can wrap them and ALWAYS restore them (no leaking once-mocks).
  const realRead = vi.mocked(readFlowSession).getMockImplementation();
  const realWrite = vi.mocked(writeFlowSession).getMockImplementation();
  afterEach(() => {
    if (realRead) vi.mocked(readFlowSession).mockImplementation(realRead);
    if (realWrite) vi.mocked(writeFlowSession).mockImplementation(realWrite);
  });

  const three = () => {
    db.rows.members = [member("m1", "เก่ง"), member("m2", "โอ"), member("m3", "ต้น")] as unknown as Record<string, unknown>[];
  };

  it("a complete typed message is 1 reply; card + typed full answer is 2", async () => {
    expect((await say("120 HKD ข้าว หาร")).mock.calls).toHaveLength(1);
    db.rows.expenses = [];
    db.sessions.clear();
    const first = await say("120 ข้าว");
    const second = await answer("HKD หารเท่า");
    expect(first.mock.calls.length + second.mock.calls.length).toBe(2);
    expect(out(second)).toContain("✓ บันทึกแล้ว");
  });

  it("tapping the same choice twice is idempotent and silent", async () => {
    await say("120 ข้าว");
    const id = expenses()[0].id;
    await tap({ a: "x_set", f: "currency", w: "HKD", e: id, v: "1" });
    const snapshot = JSON.stringify([expenses()[0], (session()?.data as Record<string, unknown>).currencyConfirmed]);
    const again = await tap({ a: "x_set", f: "currency", w: "HKD", e: id, v: "1" });
    expect(again).not.toHaveBeenCalled();
    expect(JSON.stringify([expenses()[0], (session()?.data as Record<string, unknown>).currencyConfirmed])).toBe(snapshot);
  });

  it("tapping a different choice overrides the earlier one", async () => {
    await say("120 ข้าว");
    const id = expenses()[0].id;
    await tap({ a: "x_set", f: "currency", w: "HKD", e: id, v: "1" });
    await tap({ a: "x_set", f: "currency", w: "THB", e: id, v: "1" });
    expect(expenses()[0]).toMatchObject({ currency: "THB", pending: true });
  });

  it("หารไม่เท่า is silent (the card already hints ฝาก 20); typing the amount then saves", async () => {
    await say("500 HKD ข้าว");
    const t = await tap({ a: "x_set", f: "split", w: "unequal", ...live() });
    expect(t).not.toHaveBeenCalled();
    const done = await answer("ฝาก 20");
    expect(done.mock.calls).toHaveLength(1);
    expect(out(done)).toContain("✓ บันทึกแล้ว");
  });

  it("a tap that newly requires a field the card never showed replies with ONE progress line (3 members: หารกับใคร)", async () => {
    three();
    await say("120 HKD ข้าว");
    const t = await tap({ a: "x_set", f: "split", w: "equal", ...live() });
    expect(t.mock.calls).toHaveLength(1);
    const [msg] = t.mock.calls[0][0] as { text: string; quickReply: { items: { action: { displayText: string } }[] } }[];
    expect(msg.text).toBe("@เก่ง ยังต้อง: หารกับใคร");
    expect(msg.quickReply.items.map((i) => i.action.displayText)).toEqual(["โอ", "ต้น"]);
    const done = await tap({ a: "x_set", f: "partner", w: "ต้น", ...live() });
    expect(out(done)).toContain("✓ บันทึกแล้ว");
  });

  it("a rejected typed answer is ONE short line with the notice, state unchanged", async () => {
    await say("500 HKD ข้าว");
    await tap({ a: "x_set", f: "split", w: "unequal", ...live() });
    const reply = await answer("ฝาก 600");
    expect(reply.mock.calls).toHaveLength(1);
    const [msg] = reply.mock.calls[0][0] as { type: string; text: string }[];
    expect(msg.type).toBe("text");
    expect(msg.text).toContain("เกินยอดรวม 500");
    expect(msg.text).toContain("ยังต้อง: ฝากจ่าย");
    expect(expenses()[0].pending).toBe(true);
  });

  it("ฝาก 0 re-sends the card (it has the เปลี่ยนเป็นไม่หาร / ใส่ใหม่ buttons)", async () => {
    await say("500 HKD ข้าว");
    await tap({ a: "x_set", f: "split", w: "unequal", ...live() });
    const reply = await answer("ฝาก 0");
    expect(out(reply)).toContain("x_owed_zero");
  });

  it("text the bot does not understand re-sends the static card with a banner (self-heal), and so does ทำต่อ", async () => {
    await say("120 ข้าว");
    const { ctx, reply } = textCtx("สวัสดี");
    await handleRoute(ctx, { kind: "flow_reask" });
    expect(reply.mock.calls).toHaveLength(1);
    expect(reply.mock.calls[0][0]).toHaveLength(1);
    expect(out(reply)).toContain("ไม่เข้าใจ ลองกดปุ่ม หรือพิมพ์ เช่น HKD เก่ง หารเท่า");
    const resumed = await say("ทำต่อ");
    expect(resumed.mock.calls).toHaveLength(1);
    expect(out(resumed)).toContain("f=currency");
  });

  it("the old button after the expense was saved gets ONE short stale line", async () => {
    await say("120 ข้าว");
    const id = expenses()[0].id;
    await tap({ a: "x_set", f: "currency", w: "HKD", e: id, v: "1" });
    await tap({ a: "x_set", f: "split", w: "equal", e: id, v: "1" });
    expect(expenses()[0].pending).toBe(false);
    const late = await tap({ a: "x_set", f: "currency", w: "THB", e: id, v: "1" });
    expect(late.mock.calls).toHaveLength(1);
    expect(out(late)).toContain("ปุ่มนี้หมดอายุแล้ว");
    expect(expenses()[0].currency).toBe("HKD");
  });

  it("photo + notice are ONE card with a banner, not a text plus a card", async () => {
    await say("120 ข้าว");
    const { ctx, reply } = makeCtx({ message: { id: "m2", type: "image" } });
    await handleImage(ctx);
    expect(reply.mock.calls).toHaveLength(1);
    expect(reply.mock.calls[0][0]).toHaveLength(1);
    expect(out(reply)).toContain("แนบรูปเข้ารายการที่ค้างแล้ว");
  });

  it("typed ทำต่อ mid-flow (flow_answer) re-sends the static card, never just a progress line", async () => {
    await say("120 ข้าว");
    const reply = await answer("ทำต่อ");
    expect(reply.mock.calls).toHaveLength(1);
    expect(out(reply)).toContain("f=currency");
    expect(out(reply)).toContain("f=split");
  });

  it("typed ทำต่อ on a draft that is already complete saves it (flow_answer)", async () => {
    db.rows.expenses = [DONE({ id: "p1", pending: true, splits: [] })];
    db.sessions.set(KEY, {
      id: KEY, trip_id: "t1", expense_id: "p1", step: "missing", updated_at: NOW.toISOString(),
      data: { asker: "เก่ง", currencyConfirmed: true, splitMode: "none", rev: 3 },
    });
    const reply = await answer("ทำต่อ");
    expect(reply.mock.calls).toHaveLength(1);
    expect(out(reply)).toContain("✓ บันทึกแล้ว");
    expect(expenses()[0].pending).toBe(false);
    expect(session()).toBeUndefined();
  });

  it("a button for a member that does not exist is rejected ONCE: one stale line, a single write, no retries", async () => {
    await say("120 ข้าว");
    const writes = vi.mocked(writeFlowSession).mock.calls.length;
    const reply = await tap({ a: "x_set", f: "payer", w: "ผี", ...live() });
    expect(reply.mock.calls).toHaveLength(1);
    expect(out(reply)).toContain("ปุ่มนี้หมดอายุแล้ว");
    expect(vi.mocked(writeFlowSession).mock.calls.length - writes).toBe(1);
    expect(expenses()[0].payer).toBe("เก่ง");
  });

  it("double-tapping the LAST field produces exactly one saved card (the second tap is stale)", async () => {
    await say("120 ข้าว");
    const id = expenses()[0].id;
    await tap({ a: "x_set", f: "currency", w: "HKD", e: id, v: "1" });
    const first = await tap({ a: "x_set", f: "split", w: "equal", e: id, v: "1" });
    const second = await tap({ a: "x_set", f: "split", w: "equal", e: id, v: "1" });
    expect(out(first)).toContain("✓ บันทึกแล้ว");
    expect(second.mock.calls).toHaveLength(1);
    expect(out(second)).toContain("ปุ่มนี้หมดอายุแล้ว");
    expect(out(second)).not.toContain("✓ บันทึกแล้ว");
    expect(expenses()).toHaveLength(1);
  });

  it("CLAIM: if another tap already took the session when we are about to save, we neither save nor reply", async () => {
    await say("120 ข้าว");
    const id = expenses()[0].id;
    await tap({ a: "x_set", f: "currency", w: "HKD", e: id, v: "1" });
    if (!realRead) throw new Error("readFlowSession mock has no implementation");
    let reads = 0;
    // read #1 = handlePostback's own, read #2 = saveOnce's fresh check: the other tap's save already deleted the session
    vi.mocked(readFlowSession).mockImplementation(async (key, now) => (++reads === 2 ? null : realRead(key, now)));
    const reply = await tap({ a: "x_set", f: "split", w: "equal", e: id, v: "1" });
    expect(reply).not.toHaveBeenCalled();
    expect(expenses()[0].pending).toBe(true);
  });

  it("an already saved (not pending) expense is never saved or announced twice", async () => {
    await say("120 ข้าว");
    const id = expenses()[0].id;
    await tap({ a: "x_set", f: "currency", w: "HKD", e: id, v: "1" });
    if (!realRead) throw new Error("readFlowSession mock has no implementation");
    let reads = 0;
    vi.mocked(readFlowSession).mockImplementation(async (key, now) => {
      if (++reads === 2) (db.rows.expenses[0] as { pending: boolean }).pending = false; // saved by a parallel tap just now
      return realRead(key, now);
    });
    const reply = await tap({ a: "x_set", f: "split", w: "equal", e: id, v: "1" });
    expect(reply).not.toHaveBeenCalled();
  });

  it("LOST UPDATE: a parallel writer overwrote the session right after our write → we re-apply and write again, still silent", async () => {
    await say("120 ข้าว");
    const id = expenses()[0].id;
    if (!realWrite) throw new Error("writeFlowSession mock has no implementation");
    const before = vi.mocked(writeFlowSession).mock.calls.length;
    let writes = 0;
    vi.mocked(writeFlowSession).mockImplementation(async (s, now) => {
      await realWrite(s, now);
      if (++writes === 1) {
        // a parallel tap read the old state and writes it back over ours
        const clobbered = { ...(db.sessions.get(KEY) as Record<string, unknown>) };
        clobbered.data = { ...(clobbered.data as Record<string, unknown>), currencyConfirmed: undefined };
        db.sessions.set(KEY, clobbered);
      }
    });
    const reply = await tap({ a: "x_set", f: "currency", w: "HKD", e: id, v: "1" });
    expect(reply).not.toHaveBeenCalled();
    expect((session()?.data as Record<string, unknown>).currencyConfirmed).toBe(true);
    expect(vi.mocked(writeFlowSession).mock.calls.length - before).toBe(2);
    expect(expenses()[0]).toMatchObject({ currency: "HKD", pending: true });
  });
});
```
Notes for the executor: `makeCtx`, `member`, `db`, `KEY`, `NOW`, `DONE`, `say`, `answer`, `tap`, `out`, `live`, `session`, `expenses`, `rev`, `textCtx` already exist in this file. The wrappers use `mockImplementation` with a read/write counter (not `mockImplementationOnce`) and the `afterEach` above restores the in-memory implementations, so nothing leaks into later tests; they need no casts because `getMockImplementation()` is typed by the real module signatures. The CLAIM tests rely on the handler reading the session exactly twice for a tap that completes the draft (once in `handlePostback`, once in `saveOnce`); if your count differs, change the `=== 2` (never loosen the assertions).

5. Run the whole file once: `npx vitest run lib/line-handlers/expense.test.ts`. Remaining failures are tests written against the old "every tap replies" behavior. Fix them by these rules only (never loosen a postback-data assertion): a tap/typed answer that leaves a draft incomplete no longer replies with a card (assert state instead, or the `ยังต้อง:` line for typed answers); a typed answer that completes still replies with the saved card; tests on edit/delete/cancel/conflict prompts are unchanged.

- [ ] **Step 2: Run to verify failure**

Run: `npx vitest run lib/line-expense-flow-economy.test.ts lib/line-handlers/expense.test.ts`
Expected: FAIL (`coveredFields` / `bundleApplied` not exported, taps still reply).

- [ ] **Step 3: Implement the flow helpers** in `lib/line-expense-flow.ts`

In `FlowData` add after `pendingPhotoId?`: 

```ts
  shown?: Field[];                // fields the last question card displayed/hinted (taps on them stay silent)
```
After `missingFields` add:

```ts
// What a question card built for these missing fields covers: the fields themselves, plus the owed
// amount whenever the split is asked (the card hints "ถ้าเลือกหารไม่เท่า พิมพ์ ฝาก 20").
export function coveredFields(missing: Field[]): Field[] {
  return missing.includes("split") ? [...missing, "owed"] : missing;
}

// Does `st` already hold every value of `b`? Used to detect a lost update after a silent tap.
export function bundleApplied(st: FlowState, b: Bundle): boolean {
  const e = st.expense;
  const d = st.data;
  if (b.amount !== undefined && b.amount > 0 && e.amount !== b.amount) return false;
  if (b.currency !== undefined && !(d.currencyConfirmed && e.currency === b.currency)) return false;
  if (b.payer !== undefined && e.payer !== b.payer) return false;
  if (b.split !== undefined && d.splitMode !== b.split) return false;
  if (b.partner !== undefined && d.partner !== b.partner) return false;
  if (b.owed !== undefined && b.owed > 0 && d.owedAmount !== b.owed) return false;
  return true;
}
```
(`FlowState` is declared later in the file; function declarations referencing it are fine.)

- [ ] **Step 4: Replace `lib/line-handlers/expense.ts`** with:

```ts
// lib/line-handlers/expense.ts
// I/O side of the LINE expense flow. All decisions live in the pure
// lib/line-expense-{parse,flow,answers,messages}.ts. This file loads state,
// calls them, fetches the FX rate, saves and replies.
//
// Reply economy: a button tap on the draft card is SILENT (it only updates the session) unless
// it completes the draft (saved card) or makes a field the card never showed necessary (one short
// line). A typed answer that fills some fields gets ONE short line. See the spec section "Reply economy".
import { randomUUID } from "node:crypto";
import { listRows, updateRow, deleteRow, saveImage } from "@/lib/store";
import { fetchRate } from "@/lib/fx";
import { fetchLineDisplayName, fetchLineImageContent, matchMemberName } from "@/lib/line";
import { readFlowSession, writeFlowSession, deleteFlowSession } from "@/lib/line-session";
import { textMessage, type FlexNode } from "@/lib/line-flex";
import { selectPendingExpenses } from "@/lib/pending-expense";
import { expenseCommand, parseExpenseText, parseNumber } from "@/lib/line-expense-parse";
import {
  applyAnswer,
  attachPhoto,
  bundleApplied,
  coveredFields,
  enterConflict,
  finalize,
  initialState,
  missingFields,
  needsRate,
  normalizeStep,
  settle,
  stateFromExpense,
  withRate,
  type Answer,
  type FlowData,
  type FlowEnv,
  type FlowState,
  type Outcome,
} from "@/lib/line-expense-flow";
import { extractAtMember, interpretAnswer, postbackToAnswer } from "@/lib/line-expense-answers";
import { MSG, progressMessage, reaskFor, savedCard, stepMessages, type CardCtx } from "@/lib/line-expense-messages";
import type { Route } from "@/lib/line-router";
import type { HandlerCtx, PostbackData } from "@/lib/line-handlers/types";
import type { Expense, LineSession, Member, Trip } from "@/lib/models/types";

const say = (text: string): FlexNode => textMessage(text);

// A silent tap re-applies itself at most this many times when a parallel writer overwrote it.
const MAX_TAP_ATTEMPTS = 3;

function sessionData(session: LineSession): FlowData {
  return (session.data && !Array.isArray(session.data) ? session.data : {}) as FlowData;
}

const cardCtx = (ctx: HandlerCtx, trip: Trip): CardCtx => ({ origin: ctx.origin, tripName: trip.name });

async function loadEnv(trip: Trip): Promise<FlowEnv> {
  const members = await listRows<Member>("members", trip.id);
  return { members: members.map((m) => m.name), tripCurrency: trip.trip_currency, homeCurrency: trip.home_currency };
}

async function loadState(session: LineSession): Promise<FlowState | null> {
  const expense = (await listRows<Expense>("expenses", session.trip_id)).find((e) => e.id === session.expense_id);
  if (!expense) return null;
  // A row left over from the old one-question flow just continues on the new steps.
  return { expense, step: normalizeStep(session.step, expense.pending), data: sessionData(session) };
}

// The caller's live session and its expense. A session whose expense was
// deleted in the app is removed here (session set, st null = "gone").
async function current(ctx: HandlerCtx): Promise<{ session: LineSession | null; st: FlowState | null }> {
  const session = await readFlowSession(ctx.userKey, ctx.now);
  if (!session) return { session: null, st: null };
  const st = await loadState(session);
  if (!st) await deleteFlowSession(ctx.userKey);
  return { session, st };
}

const memberMatch = (name: string | null, env: FlowEnv): string =>
  matchMemberName(name, env.members.map((n) => ({ name: n })));

async function withFreshRate(st: FlowState): Promise<FlowState> {
  if (!needsRate(st)) return st;
  try {
    return withRate(st, await fetchRate(st.expense.currency), false);
  } catch {
    return withRate(st, 1, true);
  }
}

const joinNotice = (...parts: (string | undefined)[]): string | undefined => {
  const out = parts.filter((p): p is string => !!p).join("\n");
  return out === "" ? undefined : out;
};

// Writes the state (row + session) WITHOUT replying. `markShown` records which fields the
// question card about to be sent covers, so later silent taps know what the user can see.
async function persist(ctx: HandlerCtx, st: FlowState, env: FlowEnv, markShown: boolean): Promise<FlowState> {
  // Opening the edit picker / delete prompt of a saved expense changes nothing yet:
  // leave the row byte-identical (no finalize, no rate fetch, no updateRow).
  const untouched = !st.expense.pending && (st.step === "edit" || st.step === "confirm_cancel" || st.step === "conflict");
  const finalized = untouched ? st : finalize(await withFreshRate(st), env.members);
  const ready =
    markShown && finalized.step === "missing"
      ? { ...finalized, data: { ...finalized.data, shown: coveredFields(missingFields(finalized.expense, finalized.data, env.members)) } }
      : finalized;
  await Promise.all([
    untouched ? Promise.resolve() : updateRow<Expense>("expenses", ready.expense.id, ready.expense),
    writeFlowSession(
      { id: ctx.userKey, trip_id: ready.expense.trip_id, expense_id: ready.expense.id, step: ready.step, data: ready.data as Record<string, unknown> },
      ctx.now,
    ),
  ]);
  return ready;
}

// Writes the (still incomplete, or being edited) state and sends the next card / question.
// A notice is a banner inside the card, never a separate message.
async function show(ctx: HandlerCtx, trip: Trip, st: FlowState, env: FlowEnv, notice?: string): Promise<void> {
  const ready = await persist(ctx, st, env, true);
  await ctx.reply(stepMessages(ready, env, cardCtx(ctx, trip), notice));
}

// Everything is known: fetch the rate if needed, write the final row, drop the
// session and send the saved card. Also the path of a one-line complete entry.
// `st` is the state AFTER the answer (outcome.state): finalize, the rate fetch
// and the saved card all use its data (splitMode, owedAmount, currencyConfirmed...).
async function saveDone(
  ctx: HandlerCtx,
  trip: Trip,
  st: FlowState,
  env: FlowEnv,
  lead: FlexNode[] = [],
  dropSession = true, // false when saveOnce already claimed (deleted) the session
): Promise<void> {
  const ready = finalize(await withFreshRate(st), env.members);
  await Promise.all([updateRow<Expense>("expenses", ready.expense.id, ready.expense), dropSession ? deleteFlowSession(ctx.userKey) : Promise.resolve()]);
  await ctx.reply([...lead, savedCard(ready.expense, ready.data, ctx.origin, trip.name)]);
}

// Re-shows the current state of a session (self-heal). A draft on the card that turns out
// complete is saved instead of showing an empty card.
async function reopen(ctx: HandlerCtx, trip: Trip, st: FlowState, env: FlowEnv, notice?: string): Promise<void> {
  if (st.step === "missing") return runOutcome(ctx, trip, st, settle(st, env.members, notice), env);
  return show(ctx, trip, st, env, notice);
}

async function startDraft(
  ctx: HandlerCtx,
  trip: Trip,
  env: FlowEnv,
  input: { text?: string; photoId?: string },
  leadNotice?: string,
): Promise<void> {
  const displayName = await fetchLineDisplayName(ctx.event.source, ctx.accessToken);
  // "@เก่ง" in the first message names the payer (over the LINE-name match) and is not part of the note.
  const at = extractAtMember(input.text ?? "", env.members);
  const st = initialState({
    id: randomUUID(),
    tripId: trip.id,
    now: ctx.now.toISOString(),
    tripCurrency: trip.trip_currency,
    parsed: parseExpenseText(at?.text ?? input.text ?? ""),
    payer: at?.payer ?? memberMatch(displayName, env),
    photoId: input.photoId,
    asker: displayName ?? undefined,
  });
  await runOutcome(ctx, trip, st, settle(st, env.members), env, leadNotice);
}

async function runOutcome(ctx: HandlerCtx, trip: Trip, st: FlowState, outcome: Outcome, env: FlowEnv, leadNotice?: string): Promise<void> {
  switch (outcome.k) {
    case "ask":
      return show(ctx, trip, outcome.state, env, joinNotice(leadNotice, outcome.notice));
    case "saved":
      return saveDone(ctx, trip, outcome.state, env, leadNotice ? [say(leadNotice)] : []);
    case "delete":
      await Promise.all([deleteRow("expenses", st.expense.id), deleteFlowSession(ctx.userKey)]);
      return ctx.reply([say(MSG.deleted)]);
    case "keep":
      // Only the session goes. A confirmed expense's row is left exactly as it is.
      await deleteFlowSession(ctx.userKey);
      return ctx.reply([say(st.expense.pending ? MSG.kept : MSG.keptConfirmed)]);
    case "park":
      // The old expense stays as it is; startDraft overwrites this user's session row.
      return startDraft(ctx, trip, env, { text: outcome.pendingText, photoId: outcome.pendingPhotoId }, MSG.parked);
    case "drop":
      // Never delete a SAVED expense that was only being edited.
      if (st.expense.pending) await deleteRow("expenses", st.expense.id);
      return startDraft(ctx, trip, env, { text: outcome.pendingText, photoId: outcome.pendingPhotoId }, st.expense.pending ? MSG.dropped : MSG.droppedEdit);
  }
}

// A typed answer that left the draft incomplete (or was rejected): persist it and send ONE short
// line with quick replies instead of a new card. The ฝาก-0 prompt needs its card (it has the buttons).
function isProgress(st: FlowState, outcome: Outcome): outcome is Extract<Outcome, { k: "ask" }> {
  return st.step === "missing" && outcome.k === "ask" && outcome.state.step === "missing" && !outcome.state.data.owedZero;
}

async function replyProgress(ctx: HandlerCtx, env: FlowEnv, outcome: Extract<Outcome, { k: "ask" }>): Promise<void> {
  const next = await persist(ctx, outcome.state, env, false);
  await ctx.reply([progressMessage(next, env, outcome.notice)]);
}

// Saves a draft from a silent tap, at most once. The session is the claim: it is read fresh and
// deleted BEFORE the slow part (rate fetch, row write), so a second tap that completes the same
// draft finds it gone (or the expense already saved) and stays silent. Residual risk: two taps that
// both read the session before either deletes it can still both save (the window is one read).
async function saveOnce(ctx: HandlerCtx, trip: Trip, st: FlowState, env: FlowEnv): Promise<void> {
  const live = await current(ctx);
  if (!live.st || live.st.expense.id !== st.expense.id || !live.st.expense.pending) return;
  await deleteFlowSession(ctx.userKey);
  return saveDone(ctx, trip, st, env, [], false);
}

// A button tap on the draft card. Idempotent field set, written silently; afterwards the session is
// re-read once and, if a parallel tap overwrote our value, re-applied on the fresh state (bounded).
// Every save goes through saveOnce (fresh existence + still-pending check). A value the reducer
// ignores (unknown member, unsupported currency) is NOT retried: the button is stale. Speaks only to
// save, or when the answer made a field necessary that the card never showed.
async function applyTap(ctx: HandlerCtx, trip: Trip, st: FlowState, ans: Extract<Answer, { k: "set" }>, env: FlowEnv): Promise<void> {
  let base = st;
  for (let attempt = 0; attempt < MAX_TAP_ATTEMPTS; attempt++) {
    const outcome = applyAnswer(base, ans, env);
    if (outcome.k === "saved") return saveOnce(ctx, trip, outcome.state, env);
    if (outcome.k !== "ask" || outcome.notice || outcome.state.step !== "missing") return runOutcome(ctx, trip, base, outcome, env);
    if (!bundleApplied(outcome.state, ans.bundle)) return reopen(ctx, trip, st, env, MSG.staleButton);
    await persist(ctx, outcome.state, env, false);
    const fresh = await current(ctx);
    // Saved, cancelled or taken over by a parallel tap in the meantime: nothing left to do here.
    if (!fresh.st || fresh.st.expense.id !== st.expense.id) return;
    base = fresh.st;
    if (bundleApplied(base, ans.bundle)) break;
  }
  const done = settle(base, env.members);
  if (done.k === "saved") return saveOnce(ctx, trip, done.state, env);
  const covered = base.data.shown ?? [];
  if (missingFields(base.expense, base.data, env.members).every((f) => covered.includes(f))) return;
  await ctx.reply([progressMessage(base, env)]);
}

async function openExisting(ctx: HandlerCtx, trip: Trip, env: FlowEnv, cmd: "resume" | "edit_last"): Promise<void> {
  const { st } = await current(ctx);
  if (st && cmd === "resume") return reopen(ctx, trip, st, env);
  const displayName = await fetchLineDisplayName(ctx.event.source, ctx.accessToken);
  const me = memberMatch(displayName, env);
  const all = await listRows<Expense>("expenses", trip.id);
  if (cmd === "resume") {
    // My drafts first. Then drafts nobody has claimed yet (payer still
    // empty), which is where a draft started under an unmatched LINE name ends up.
    const target = (me ? selectPendingExpenses(all.filter((e) => e.payer === me))[0] : undefined)
      ?? selectPendingExpenses(all.filter((e) => e.payer === ""))[0];
    if (!target) return ctx.reply([say(MSG.nothingPending)]);
    const fresh = stateFromExpense(target, trip.trip_currency, displayName ?? undefined);
    return runOutcome(ctx, trip, fresh, settle(fresh, env.members), env);
  }
  // แก้ล่าสุด: the saved card of my newest saved expense. No session until แก้ไข is tapped.
  if (!me) return ctx.reply([say(MSG.unknownMember)]);
  const target = all.filter((e) => e.payer === me && !e.pending).sort((a, b) => b.datetime.localeCompare(a.datetime))[0];
  if (!target) return ctx.reply([say(MSG.noLatest)]);
  const fresh = stateFromExpense(target, trip.trip_currency, displayName ?? undefined);
  return ctx.reply([savedCard(target, fresh.data, ctx.origin, trip.name)]);
}

async function savePhoto(ctx: HandlerCtx, trip: Trip): Promise<string> {
  const { buf, mime } = await fetchLineImageContent(ctx.event.message!.id, ctx.accessToken);
  return saveImage(buf, mime, trip.name, "slips", `line-${ctx.now.getTime()}.jpg`);
}

export async function handleRoute(ctx: HandlerCtx, route: Route): Promise<void> {
  const trip = ctx.trip;
  if (!trip) return ctx.reply([say(MSG.noTrip)]);
  const env = await loadEnv(trip);
  const text = ctx.event.message?.text ?? "";

  switch (route.kind) {
    case "expense_new": {
      // Router decision 6: bare ทำต่อ / แก้ล่าสุด / ยกเลิก arrive here as text.
      const cmd = expenseCommand(route.text);
      if (cmd === "resume" || cmd === "edit_last") return openExisting(ctx, trip, env, cmd);
      if (cmd === "cancel" || cmd === "back") return ctx.reply([say(MSG.nothingPending)]);
      return startDraft(ctx, trip, env, { text: route.text });
    }
    case "flow_answer": {
      const { session, st } = await current(ctx);
      if (session && !st) return ctx.reply([say(MSG.goneExpense)]);
      if (!st) {
        // Session expired between routing and now: treat a number as a new entry.
        if (parseNumber(text) != null) return startDraft(ctx, trip, env, { text });
        return;
      }
      const ans = interpretAnswer(st, text, env.members);
      // Not understood: send the current card again (self-heal) with the not-understood banner.
      if (!ans) return reopen(ctx, trip, st, env, reaskFor(st.step));
      // ทำต่อ typed mid-flow: show the current static card again (or save a draft that is already complete).
      if (ans.k === "resume" && st.step === "missing") return reopen(ctx, trip, st, env);
      const outcome = applyAnswer(st, ans, env);
      // Only a typed field answer gets the one-line progress reply.
      if (ans.k === "set" && isProgress(st, outcome)) return replyProgress(ctx, env, outcome);
      return runOutcome(ctx, trip, st, outcome, env);
    }
    case "flow_conflict": {
      const { st } = await current(ctx);
      if (!st) return startDraft(ctx, trip, env, { text: route.text });
      return show(ctx, trip, enterConflict(st, { text: route.text }), env);
    }
    case "flow_reask": {
      const { session, st } = await current(ctx);
      if (session && !st) return ctx.reply([say(MSG.goneExpense)]);
      if (!st) return;
      return reopen(ctx, trip, st, env, reaskFor(st.step));
    }
    default:
      return;
  }
}

// แก้ไข / ลบรายการ on a saved card. That card has no session behind it, so the
// buttons carry only the expense id; the state is rebuilt from the row.
async function handleSavedAction(ctx: HandlerCtx, trip: Trip, env: FlowEnv, data: PostbackData): Promise<void> {
  const expense = (await listRows<Expense>("expenses", trip.id)).find((e) => e.id === data.e);
  if (!expense) return ctx.reply([say(MSG.goneExpense)]);
  if (expense.pending) return ctx.reply([say(MSG.expiredButton)]);
  const { st: liveSt } = await current(ctx);
  // Never overwrite a live flow of another expense.
  if (liveSt && liveSt.expense.id !== expense.id) return reopen(ctx, trip, liveSt, env, MSG.busy);
  const displayName = await fetchLineDisplayName(ctx.event.source, ctx.accessToken);
  const base = liveSt ?? stateFromExpense(expense, trip.trip_currency, displayName ?? undefined);
  const ans: Answer = data.a === "x_edit" ? { k: "edit" } : { k: "ask_delete" };
  return runOutcome(ctx, trip, base, applyAnswer(base, ans, env), env);
}

export async function handlePostback(ctx: HandlerCtx, data: PostbackData): Promise<void> {
  const trip = ctx.trip;
  if (!trip) return ctx.reply([say(MSG.noTrip)]);
  const env = await loadEnv(trip);
  if (data.a === "x_edit" || data.a === "x_del") return handleSavedAction(ctx, trip, env, data);
  const ans = postbackToAnswer(data);
  // Buttons of the removed one-question flow land here too.
  if (!ans) return ctx.reply([say(MSG.expiredButton)]);
  const { session, st } = await current(ctx);
  if (session && !st) return ctx.reply([say(MSG.goneExpense)]);
  // The draft card is never re-sent mid-way, so only the expense id is checked there.
  // Every other step (prompts, editing a saved expense) still checks the revision.
  if (st && st.expense.id === data.e && (st.step === "missing" || String(st.data.rev ?? 0) === data.v)) {
    if (st.step === "missing" && ans.k === "set") return applyTap(ctx, trip, st, ans, env);
    return runOutcome(ctx, trip, st, applyAnswer(st, ans, env), env);
  }
  // Old button (another expense, or an older prompt): never act on it.
  const found = (await listRows<Expense>("expenses", trip.id)).find((e) => e.id === data.e);
  if (st) return reopen(ctx, trip, st, env, joinNotice(found ? undefined : MSG.goneExpense, MSG.staleButton));
  if (!found) return ctx.reply([say(MSG.goneExpense)]);
  // A saved expense has no session any more: a late tap on its old card is just stale
  // (no "type ทำต่อ", there is nothing to resume).
  return ctx.reply([say(found.pending ? MSG.expiredButton : MSG.staleButton)]);
}

export async function handleImage(ctx: HandlerCtx): Promise<void> {
  const trip = ctx.trip;
  if (!trip) return ctx.reply([say(MSG.noTrip)]);
  const env = await loadEnv(trip);
  const { st } = await current(ctx);
  if (st && (st.step === "conflict" || st.step === "confirm_cancel")) return show(ctx, trip, st, env, MSG.reaskPrompt);
  const photoId = await savePhoto(ctx, trip);
  if (!st) return startDraft(ctx, trip, env, { photoId });
  if (st.expense.slip_photo_ids.length === 0) return show(ctx, trip, attachPhoto(st, photoId), env, MSG.photoAttached);
  return show(ctx, trip, enterConflict(st, { photoId }), env);
}

export async function flowAnswerPredicate(ctx: HandlerCtx, session: LineSession): Promise<(text: string) => boolean> {
  const [members, expenses] = await Promise.all([
    ctx.trip ? listRows<Member>("members", ctx.trip.id).then((rows) => rows.map((m) => m.name)) : Promise.resolve([] as string[]),
    listRows<Expense>("expenses", session.trip_id),
  ]);
  const expense = expenses.find((e) => e.id === session.expense_id);
  if (!expense) return () => false;
  const st = { expense, step: normalizeStep(session.step, expense.pending), data: sessionData(session) };
  return (text: string) => interpretAnswer(st, text, members) !== null;
}
```

Notes: `rev` bookkeeping in `applyAnswer` is intentionally left in place (the non-draft steps still use it); `x_clear` is no longer rendered but `postbackToAnswer` still accepts it so a tap on an old card keeps working.

- [ ] **Step 5: Run VERIFY**

Run: `npm test && npx tsc --noEmit && npx eslint lib/line-expense-flow.ts lib/line-expense-flow-economy.test.ts lib/line-handlers/expense.ts lib/line-handlers/expense.test.ts`
Expected: PASS. If `lib/line-dispatch.test.ts` or `lib/line-expense-flow*.test.ts` assert the old `lead: FlexNode[]` messages (`parked`, `dropped`, `photoAttached` as separate text messages), change them to expect the text inside the single card (`JSON.stringify(...)` contains it) — the texts themselves are unchanged.

- [ ] **Step 6: Commit**

```bash
git add lib/line-expense-flow.ts lib/line-expense-flow-economy.test.ts lib/line-handlers/expense.ts lib/line-handlers/expense.test.ts
git commit -m "feat(line): expense reply economy - silent taps, progress line, race retry, merged notices

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Plan cards, pickers, album and map buttons

**Files:**
- Modify: `lib/line-plan-messages.ts`, `lib/line-flex.ts` (album), `lib/line-maps.ts`, `lib/line-handlers/plan.ts:87-113`
- Test: `lib/line-plan-messages.test.ts`, `lib/line-maps.test.ts`, `lib/line-flex.test.ts`

**Interfaces:**
- Consumes: kit (Task 1).
- Produces: `OverviewInput.nowHHMM?: string`; `btn`/`btnRow`/`section`/`albumMessage`/`heroImage`/`PAGE_SIZE`/`dm`/`trunc`/`needsReadMore`/`clampPage`/`tripRangeText`/`buildDayPicker`/`buildAltPicker`/`buildPlanOverview`/`buildPlanDetail` keep their signatures (transport still imports `PAGE_SIZE, btn, btnRow, clampPage, dm, needsReadMore, section, trunc`). `mapButtons` returns secondary boxes (`type: "box"` with a `uri` action).

- [ ] **Step 1: Update tests**

`lib/line-maps.test.ts`: replace `expect(buttons.every((b) => b.type === "button")).toBe(true);` with `expect(buttons.every((b) => (b.action as { type: string }).type === "uri")).toBe(true);`.

`lib/line-plan-messages.test.ts`: change line 4 to `import { imageUrl } from "@/lib/line-flex";` and add `import { PALETTE } from "@/lib/line-palette"; import { expectCardContract } from "@/lib/line-card-contract";`. Replace the test `"colors rows by status and marks the next item"` with:

```ts
  it("marks the next item with a tinted row + badge, mutes done/skipped rows and strikes them", () => {
    const msg = buildPlanOverview({ ...BASE, items: ITEMS, nextIndex: 1 });
    const a = rowFor(msg, "a")!;
    expect(a.backgroundColor).toBeUndefined();
    expect(texts(a)).toContain("✓");
    expect(findNode(a, (n) => n.text === "Breakfast")).toMatchObject({ color: PALETTE.muted, decoration: "line-through" });
    expect(findNode(a, (n) => n.text === "✓")?.color).toBe(PALETTE.successInk);
    const b = rowFor(msg, "b")!;
    expect(b.backgroundColor).toBe(PALETTE.primarySoft);
    expect(texts(b)).toContain("ต่อไป");
    const c = rowFor(msg, "c")!;
    expect(texts(c)).toEqual(expect.arrayContaining(["ข้าม", "⏭"]));
    expect(findNode(c, (n) => n.text === "Shopping")?.decoration).toBe("line-through");
    const d = rowFor(msg, "d")!;
    expect(texts(d)).toEqual(expect.arrayContaining(["ย้ายไป 21/11", "➡️"]));
  });

  it("today: a ต่อไป strip with the countdown, next time and title sits on top", () => {
    const msg = buildPlanOverview({ ...BASE, items: ITEMS, nextIndex: 1, nowHHMM: "10:35" });
    const t = texts(msg);
    expect(t).toContain("ต่อไป · อีก 25 นาที");
    expect(t).toContain("11:00 Peak Tram");
    expect(t.indexOf("ต่อไป · อีก 25 นาที")).toBeLessThan(t.indexOf(`📅 วันที่ 2 · ${thaiDateLabel("2026-11-20")}`));
    expect(texts(buildPlanOverview({ ...BASE, items: ITEMS, nextIndex: 1, nowHHMM: "11:00" }))).toContain("ต่อไป · ตอนนี้");
    expect(texts(buildPlanOverview({ ...BASE, items: ITEMS, nextIndex: 1 }))).toContain("ต่อไป");
    expect(texts(buildPlanOverview({ ...BASE, items: ITEMS })).some((s) => s.startsWith("ต่อไป ·"))).toBe(false);
  });

  it("at most one primary button even when ดูต่อ and แพลนพรุ่งนี้ both apply", () => {
    const many = Array.from({ length: 20 }, (_, i) => item({ id: `i${i}`, status: "done", time: "08:00" }));
    const msg = buildPlanOverview({ ...BASE, items: many, finished: true });
    expect(labels(msg)).toEqual(expect.arrayContaining(["ดูต่อ", "แพลนพรุ่งนี้"]));
    expectCardContract(msg);
  });
```

Replace `"linked booking section shows the ref big and taps through"`'s unchanged body (it already asserts size `xl`) — no change needed. Append at the end of the `describe("buildPlanDetail")` block:

```ts
  it("meets the card contract (one primary: ✓ เสร็จ)", () => {
    const full = buildPlanDetail({ ...BASE_D, transport: TR, booking: BK, item: { ...IT, notes: "x".repeat(200) } });
    expectCardContract([full, buildPlanDetail({ ...BASE_D, item: { ...IT, status: "done" } }), buildPlanDetail(BASE_D)]);
    expect(findNode(full, (n) => n.type === "button")?.style).toBe("primary");
    expect(labels(full)).toContain("✓ เสร็จ");
  });
```
and a new top-level describe:

```ts
describe("plan card contract", () => {
  it("overview, empty overview, pickers and album satisfy the rules", () => {
    expectCardContract([
      buildPlanOverview({ ...BASE, items: ITEMS, nextIndex: 1, nowHHMM: "10:35", otherPlans: [{ id: "p2", name: "ฝนตก" }] }),
      buildPlanOverview(BASE),
      buildPlanOverview({ ...BASE, items: ITEMS, isAlt: true, planId: "p2", planName: "ฝนตก" }),
      albumMessage({ origin: "https://app.test", photoIds: ["a", "b"], title: "Peak", moreUrl: "https://app.test/x" }),
    ]);
  });
});
```

`lib/line-flex.test.ts`: append inside the album `describe`:

```ts
  it("meets the card contract (more bubble has the single primary button)", () => {
    expectCardContract(flexMessage("alt", buildPhotoAlbum({ ...base, photoIds: ids(15) })));
    expectCardContract(flexMessage("alt", buildPhotoAlbum({ ...base, photoIds: [] })));
  });
```
with `import { expectCardContract } from "./line-card-contract";` added at the top.

- [ ] **Step 2: Run to verify failure**

Run: `npx vitest run lib/line-plan-messages.test.ts lib/line-maps.test.ts lib/line-flex.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement** `lib/line-maps.ts`

Replace `import { uriAction, type FlexNode } from "@/lib/line-flex";` with:

```ts
import { uriAction, type FlexNode } from "@/lib/line-flex";
import { secondaryButton } from "@/lib/line-card-kit";
```
and replace `mapButton` with:

```ts
function mapButton(label: string, uri: string): FlexNode {
  return secondaryButton(uriAction(label, uri));
}
```

- [ ] **Step 4: Implement** the album in `lib/line-flex.ts`

Add `import { heroText, metaText, primaryButton, shell } from "@/lib/line-card-kit";` under the palette import, then replace `photoBubble` and `moreBubble` with:

```ts
function photoBubble(url: string, caption: string): FlexNode {
  return shell({
    size: "kilo",
    image: { type: "image", url, size: "full", aspectRatio: "1:1", aspectMode: "cover", action: uriAction("ดูรูป", url) },
    body: [metaText(caption, { align: "center" })],
  });
}

function moreBubble(message: string, moreUrl: string): FlexNode {
  return shell({
    size: "kilo",
    action: uriAction("เปิดแอป", moreUrl),
    body: [heroText(message, { size: "md", align: "center" })],
    footer: [primaryButton(uriAction("เปิดแอป", moreUrl))],
  });
}
```
Remove the now-unused `CLAY` usage inside `line-flex.ts` (the `import { CLAY } ...; export { CLAY };` lines stay for the alias). `compact` and `txt` remain used elsewhere in the file.

- [ ] **Step 5: Implement** `lib/line-plan-messages.ts`

Replace the import block (lines 1-17) with:

```ts
// lib/line-plan-messages.ts
import type { Booking, DayPlan, ItineraryItem, Transport } from "@/lib/models/types";
import {
  compact,
  postbackAction,
  uriAction,
  imageUrl,
  flexMessage,
  textMessage,
  quickReply,
  buildPhotoAlbum,
  type FlexNode,
} from "@/lib/line-flex";
import { PALETTE, EXTRA_COLORS } from "@/lib/line-palette";
import {
  actionStack,
  badge,
  badgeRow,
  bodyText,
  buttonRow,
  divider,
  heroText,
  linkText,
  metaText,
  panel,
  primaryButton,
  secondaryButton,
  shell,
  type Tone,
} from "@/lib/line-card-kit";
import { mapButtons } from "@/lib/line-maps";
import { thaiDateLabel, tripDayIndex, addDays } from "@/lib/line-date";
import { formatDuration } from "@/lib/time";
import { countdown } from "@/lib/line-transport";

export { btn } from "@/lib/line-card-kit";
```

Replace `btn`, `btnRow`, `section` with:

```ts
export function btnRow(buttons: FlexNode[]): FlexNode | null {
  return buttonRow(buttons);
}

// A tinted sub-card inside a bubble body; optionally tappable as a whole.
export function section(contents: FlexNode[], action?: FlexNode): FlexNode {
  const node = panel(contents, { action, margin: "md" });
  if (!node) throw new Error("section needs contents");
  return node;
}
```
(Keep `dm`, `trunc`, `needsReadMore`, `tripRangeText`, `albumMessage`, `buildDayPicker`, `buildAltPicker`, `PAGE_SIZE`, `MAIN_PLAN_NAME` as they are.)

In `OverviewInput` add after `page: number;`: `nowHHMM?: string;                            // viewing today: clock for the "ต่อไป" countdown`

Replace `overviewRow` with:

```ts
function overviewRow(it: ItineraryItem, n: number, isNext: boolean, date: string): FlexNode {
  const dimmed = it.status === "done" || it.status === "skipped" || it.status === "moved";
  const struck = it.status === "done" || it.status === "skipped";
  const ink = dimmed ? PALETTE.muted : isNext ? PALETTE.primaryInk : PALETTE.text;
  const weight = isNext ? "bold" : "regular";
  const tone: Tone = isNext ? "primary" : "muted";
  return {
    type: "box",
    layout: "horizontal",
    spacing: "sm",
    paddingAll: "8px",
    cornerRadius: "10px",
    ...(isNext ? { backgroundColor: PALETTE.primarySoft } : {}),
    action: postbackAction("เปิด", { a: "plan_detail", i: it.id, d: date }),
    contents: compact<FlexNode>([
      metaText(String(n), { flex: 0 }),
      {
        type: "box",
        layout: "vertical",
        flex: 0,
        width: "52px",
        contents: compact<FlexNode>([
          bodyText(it.time || "—", { color: ink, weight }),
          metaText(it.time && it.end_time ? `–${it.end_time}` : null),
        ]),
      },
      {
        type: "box",
        layout: "vertical",
        flex: 1,
        spacing: "xs",
        contents: compact<FlexNode>([
          bodyText(it.title || "(ไม่มีชื่อ)", { color: ink, weight, ...(struck ? { decoration: "line-through" } : {}) }),
          metaText(it.place),
          badgeRow(badge(rowSuffix(it, isNext), tone)),
        ]),
      },
      bodyText(rowIcon(it), { flex: 0, color: it.status === "done" ? PALETTE.successInk : PALETTE.muted }),
    ]),
  };
}

// "ต่อไป · อีก 25 นาที" + the next item's time, title and place. Not tappable: the row below opens it.
function nextStrip(it: ItineraryItem, nowHHMM: string | undefined): FlexNode | null {
  const left = nowHHMM && it.time ? countdown(nowHHMM, it.time).replace("ออกตอนนี้", "ตอนนี้") : "";
  return panel(
    [
      bodyText(left ? `ต่อไป · ${left}` : "ต่อไป", { size: "xs", weight: "bold", color: PALETTE.primaryInk }),
      heroText(`${it.time ? `${it.time} ` : ""}${it.title || "(ไม่มีชื่อ)"}`, { size: "lg", color: PALETTE.primaryInk }),
      metaText(it.place),
    ],
    { tone: "primary" },
  );
}
```

Replace `buildPlanOverview` with:

```ts
export function buildPlanOverview(input: OverviewInput): FlexNode {
  const p = { ...input, page: clampPage(input.page, input.items.length) };
  const pageStart = (p.page - 1) * PAGE_SIZE;
  const shown = p.items.slice(pageStart, pageStart + PAGE_SIZE);
  const remaining = p.items.length - pageStart - shown.length;
  const pid = p.planId ?? undefined;
  const tomorrow = addDays(p.date, 1);
  const nextItem = p.nextIndex !== null ? p.items[p.nextIndex] : undefined;
  const strip = nextItem ? nextStrip(nextItem, p.nowHHMM) : null;

  const subtitle = p.isAlt
    ? `${p.planName} (สำรอง — ดูอย่างเดียว) · ${p.items.length} รายการ`
    : `${p.planName} · ${p.items.length} รายการ${p.otherPlans.length > 0 ? ` · มีแพลนสำรอง ${p.otherPlans.length}` : ""}`;

  const rows = shown.map((it, i) => overviewRow(it, pageStart + i + 1, p.nextIndex === pageStart + i, p.date));

  const body = compact<FlexNode>([
    strip,
    bodyText(`📅 วันที่ ${tripDayIndex(p.date, p.start)} · ${thaiDateLabel(p.date)}`, { weight: "bold", size: "md", ...(strip ? { margin: "md" } : {}) }),
    metaText(subtitle),
    divider(),
    ...(rows.length > 0 ? rows : [metaText(`${thaiDateLabel(p.date)} ยังไม่มีแพลน`, { size: "sm", margin: "md" })]),
    remaining > 0 ? metaText(`อีก ${remaining} รายการ`, { margin: "md" }) : null,
    p.finished ? panel([bodyText("จบแพลนวันนี้แล้ว 🎉", { weight: "bold", color: PALETTE.successInk })], { tone: "success", margin: "md" }) : null,
  ]);

  // The first of these that applies is the single primary button; the rest become secondary.
  const leads = compact<FlexNode>([
    remaining > 0 ? postbackAction("ดูต่อ", { a: "plan_overview", d: p.date, p: pid, n: p.page + 1 }) : null,
    p.finished && tomorrow <= p.end ? postbackAction("แพลนพรุ่งนี้", { a: "plan_overview", d: tomorrow }) : null,
    p.items.length === 0 ? uriAction("เปิดแอป", p.appUrl) : null,
  ]);
  const altActions: FlexNode[] = p.isAlt
    ? [postbackAction("กลับแพลนหลัก", { a: "plan_overview", d: p.date })]
    : p.otherPlans.length > 2
      ? [postbackAction("แพลนอื่น", { a: "plan_alt", d: p.date })]
      : p.otherPlans.map((o) => postbackAction(trunc(o.name || "แพลน", 16), { a: "plan_overview", d: p.date, p: o.id }));

  const footer = actionStack({
    primary: leads[0] ? primaryButton(leads[0]) : null,
    secondary: [...leads.slice(1), ...altActions].map(secondaryButton),
    nav: [
      p.date > p.start ? linkText(postbackAction("◀ วันก่อน", { a: "plan_overview", d: addDays(p.date, -1) })) : null,
      p.date < p.end ? linkText(postbackAction("วันถัดไป ▶", { a: "plan_overview", d: tomorrow })) : null,
    ],
  });
  return flexMessage(trunc(`แพลน ${thaiDateLabel(p.date)}`, 400), shell({ size: "mega", body, footer }));
}
```

Replace `badgeFor` with:

```ts
function badgeFor(it: ItineraryItem): { text: string; tone: Tone } {
  switch (it.status) {
    case "done":
      return { text: "✓ เสร็จแล้ว", tone: "success" };
    case "skipped":
      return { text: "⏭ ข้าม", tone: "muted" };
    case "moved":
      return { text: it.moved_to_date ? `➡️ ย้ายไป ${dm(it.moved_to_date)}` : "➡️ ย้ายแล้ว", tone: "muted" };
    default:
      return { text: "ตามแผน", tone: "muted" };
  }
}
```

In `heroImage` change `backgroundColor: "#00000080"` to `backgroundColor: EXTRA_COLORS.scrimDark` and `color: "#FFFFFF"` to `color: EXTRA_COLORS.white`.

Replace `buildPlanDetail` with:

```ts
export function buildPlanDetail(p: DetailInput): FlexNode {
  const it = p.item;
  const range = it.time && it.end_time ? `${it.time}–${it.end_time}` : it.time;
  const status = badgeFor(it);
  const t = p.transport;
  const b = p.booking;

  const transportSection = t
    ? section(
        compact<FlexNode>([
          metaText("การเดินทาง"),
          bodyText([t.mode, `${t.from} → ${t.to}`].filter(Boolean).join(" · ")),
          metaText(
            [t.depart_time ? `ออก ${t.depart_time}` : "", formatDuration(t.duration_min), t.price_amount > 0 ? `${t.price_amount} ${t.price_currency}` : ""]
              .filter(Boolean)
              .join(" · "),
          ),
        ]),
        postbackAction("การเดินทาง", { a: "tr_detail", id: t.id }),
      )
    : null;

  const bookingSection = b
    ? section(
        compact<FlexNode>([metaText("การจอง"), bodyText(b.vendor), heroText(b.ref_no, { size: "xl" })]),
        postbackAction("การจอง", { a: "bk_detail", b: b.id }),
      )
    : null;

  const body = compact<FlexNode>([
    {
      type: "box",
      layout: "horizontal",
      contents: compact<FlexNode>([
        bodyText(range ? `${p.index} · ${range}` : String(p.index), { weight: "bold", color: PALETTE.primaryInk, flex: 1, gravity: "center" }),
        badge(status.text, status.tone),
      ]),
    },
    heroText(it.title || "(ไม่มีชื่อ)", { size: "xl" }),
    bodyText(it.place ? `📍 ${it.place}` : null, { color: PALETTE.muted }),
    bodyText(it.notes, { maxLines: 3, margin: "md" }),
    it.notes && needsReadMore(it.notes) ? linkText(postbackAction("อ่านต่อ", { a: "plan_note", i: it.id })) : null,
    transportSection,
    bookingSection,
  ]);

  // Query = place only: no place but a maps_link -> empty query -> mapButtons
  // returns just the Google button (an Amap search by title is useless);
  // neither -> no buttons at all.
  const maps = mapButtons({ query: it.place, mapsLink: it.maps_link || undefined });
  const photoCount = it.photo_ids.length;
  const footer = actionStack({
    primary: it.status === "planned" ? primaryButton(postbackAction("✓ เสร็จ", { a: "plan_done", i: it.id })) : null,
    secondary: [
      ...maps,
      it.status === "done" ? secondaryButton(postbackAction("↩ ยังไม่เสร็จ", { a: "plan_undone", i: it.id })) : null,
    ],
    links: [photoCount > 0 ? linkText(postbackAction(`📷 ดูรูปทั้งหมด (${photoCount})`, { a: "plan_photos", i: it.id })) : null],
    nav: [
      p.prevId ? linkText(postbackAction("◀ ก่อนหน้า", { a: "plan_detail", i: p.prevId, d: it.day_date })) : null,
      linkText(postbackAction("ภาพรวม", { a: "plan_overview", d: it.day_date, p: p.overviewPlanId })),
      p.nextId ? linkText(postbackAction("ถัดไป ▶", { a: "plan_detail", i: p.nextId, d: it.day_date })) : null,
    ],
  });

  return flexMessage(
    trunc(`${p.index}. ${it.title || "รายการ"}`, 400),
    shell({ size: "mega", image: photoCount > 0 ? heroImage(p.origin, it.photo_ids[0]) : undefined, body, footer }),
  );
}
```
(`CLAY` no longer used in this file; remove it if any reference remains.)

- [ ] **Step 6: Implement** the handler: in `lib/line-handlers/plan.ts` `overviewMessage`, add `nowHHMM: live ? L.now : undefined,` after the `finished:` line inside the `buildPlanOverview({...})` call.

- [ ] **Step 7: Run VERIFY**

Run: `npm test && npx tsc --noEmit && npx eslint lib/line-plan-messages.ts lib/line-plan-messages.test.ts lib/line-flex.ts lib/line-flex.test.ts lib/line-maps.ts lib/line-maps.test.ts lib/line-handlers/plan.ts`
Expected: PASS. (Transport/places/info tests still pass: they use `btn`/`section`/`mapButtons` through the new wrappers and the CLAY alias.) If `lib/line-transport-messages.test.ts` fails on `backgroundColor` / `color` equality it compares against `CLAY.*`, which still alias the palette — it must still pass; if not, fix the cause, not the test.

- [ ] **Step 8: Commit**

```bash
git add lib/line-plan-messages.ts lib/line-plan-messages.test.ts lib/line-flex.ts lib/line-flex.test.ts lib/line-maps.ts lib/line-maps.test.ts lib/line-handlers/plan.ts
git commit -m "feat(line): plan cards, album and map buttons by visual hierarchy

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Booking cards and shared view-kit

**Files:**
- Modify: `lib/line-view-kit.ts` (imports, `btn`, `emptyStateMessage`, `zoomHero`), `lib/line-booking-messages.ts`
- Test: `lib/line-booking-messages.test.ts`, `lib/line-view-kit.test.ts`

**Interfaces:**
- Consumes: kit. Produces: unchanged public API of both files.

- [ ] **Step 1: Update tests**

`lib/line-booking-messages.test.ts`: add `import { expectCardContract } from "./line-card-contract";` and `import { PALETTE } from "./line-palette";`. Append inside `describe("buildBookingDetail")`:

```ts
  it("the ref is the L1: a centered xxl box; copy is the only primary; photos/plan/back are links", () => {
    const msg = buildBookingDetail({ origin: ORIGIN, booking: rich, filter: ALL, linked: [mkItem({ id: "i1" })], today: TODAY, nowHHMM: NOW });
    const ref = JSON.parse(JSON.stringify(msg)) as unknown;
    expect(JSON.stringify(ref)).toContain('"text":"CX703"');
    expect(findNode(msg, (n) => n.text === "CX703")).toMatchObject({ size: "xxl", align: "center", weight: "bold" });
    expect(findNode(msg, (n) => n.type === "button")?.style).toBe("primary");
    expect(findNode(msg, (n) => n.text === "อีก 3 วัน")?.color).toBe(PALETTE.primaryInk);
    expectCardContract([
      msg,
      buildBookingDetail({ origin: ORIGIN, booking: hotel, filter: ALL, linked: [], today: TODAY, nowHHMM: NOW }),
      buildBookingDetail({ origin: ORIGIN, booking: mkBooking({ id: "z", type: "car", vendor: "Taxi" }), filter: ALL, linked: [], today: TODAY, nowHHMM: NOW }),
    ]);
  });
```
and import `findNode` from `./line-test-helpers` (`import { findNode } from "./line-test-helpers";`). Append to the list `describe` (the one containing "caps at 15 rows"):

```ts
  it("meets the card contract", () => {
    expectCardContract(buildBookingList({ origin: ORIGIN, bookings: [flight, hotel], filter: ALL, page: 1, today: TODAY }));
  });
```
(`flight`/`hotel` are the file's existing fixtures; check their names with `grep -n "const flight\|const hotel" lib/line-booking-messages.test.ts` and adapt if they differ.)

`lib/line-view-kit.test.ts`: add to `describe("flex helpers")`:

```ts
  it("emptyStateMessage has one primary open-app button and meets the contract", () => {
    const msg = emptyStateMessage("ยังไม่มี", "https://app.test/x");
    expectCardContract(msg);
    expect(JSON.stringify(msg)).toContain('"style":"primary"');
    expectCardContract(zoomHero({ origin: ORIGIN, photoId: "p1", badge: "⭐ ต้องลอง" }) && flexMessage("alt", { type: "bubble", hero: zoomHero({ origin: ORIGIN, photoId: "p1", badge: "⭐" }), body: { type: "box", layout: "vertical", contents: [{ type: "text", text: "x" }] } }));
  });
```
with imports `import { expectCardContract } from "./line-card-contract";` and `import { imageUrl, flexMessage } from "./line-flex";` (replace the existing `imageUrl` import line).

- [ ] **Step 2: Run to verify failure**

Run: `npx vitest run lib/line-booking-messages.test.ts lib/line-view-kit.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement** `lib/line-view-kit.ts`

Replace the first import line with:

```ts
import { compact, txt, uriAction, imageUrl, flexMessage, textMessage, buildPhotoAlbum, type FlexNode } from "@/lib/line-flex";
import { EXTRA_COLORS, PALETTE } from "@/lib/line-palette";
import { heroText, primaryButton, shell } from "@/lib/line-card-kit";
export { btn } from "@/lib/line-card-kit";
```
Delete the old `btn` function. Replace `emptyStateMessage` with:

```ts
export function emptyStateMessage(text: string, openUrl: string): FlexNode {
  return flexMessage(truncate(text, 400), shell({ body: [heroText(text, { size: "md" })], footer: [primaryButton(uriAction("เปิดแอป", openUrl))] }));
}
```
In `zoomHero` replace `"#FFFFFFE6"` with `EXTRA_COLORS.scrimLight`, `CLAY.ink` with `PALETTE.text`, `"#00000080"` with `EXTRA_COLORS.scrimDark`, `"#FFFFFF"` with `EXTRA_COLORS.white`. (`CLAY` is no longer imported here.)

- [ ] **Step 4: Implement** `lib/line-booking-messages.ts`

Replace the imports (lines 1-10) with:

```ts
// Pure Flex builders for the LINE booking view.
import type { Booking, ItineraryItem, Trip } from "@/lib/models/types";
import { compact, txt, postbackAction, clipboardAction, imageUrl, flexMessage, textMessage, quickReply, type FlexNode } from "@/lib/line-flex";
import { PALETTE } from "@/lib/line-palette";
import {
  actionStack, badge, bodyText, headerBar, heroText, linkText, metaRow, metaText, panel, primaryButton, secondaryButton, shell,
} from "@/lib/line-card-kit";
import { thaiDateLabel } from "@/lib/line-date";
import {
  BOOKING_TYPES, typeMeta, bookingTitle, filterBookings, sortBookings, isPast, coversDate, isStaying, nights,
  countdown, linkedPlanItems, type BookingFilter,
} from "@/lib/line-booking";
import { appUrl, btn, emptyStateMessage, exceedsLines, joinParts, pageSlice, truncate, zoomHero } from "@/lib/line-view-kit";
```
Replace `typeFooter` with:

```ts
function typeFooter(): FlexNode[] {
  return actionStack({
    secondary: BOOKING_TYPES.map((t) => secondaryButton(postbackAction(`${typeMeta(t).icon} ${typeMeta(t).label}`, { a: "bk_list", t }))),
  });
}
```
Replace `groupHeader` and `bookingRow` with:

```ts
function groupHeader(group: string, today: string): FlexNode | null {
  const label = group === "past" ? "ผ่านไปแล้ว" : group === "nodate" ? "ไม่ระบุวัน" : `${thaiDateLabel(group)}${group === today ? " · วันนี้" : ""}`;
  return metaText(label, { weight: "bold", color: group === "past" ? PALETTE.muted : PALETTE.primaryInk, margin: "md" });
}

function bookingRow(b: Booking, origin: string, today: string, filter: BookingFilter): FlexNode {
  const past = isPast(b, today);
  const thumb = b.slip_photo_ids[0];
  return {
    type: "box",
    layout: "horizontal",
    spacing: "md",
    paddingAll: "8px",
    cornerRadius: "12px",
    ...(coversDate(b, today) ? { backgroundColor: PALETTE.primarySoft } : {}),
    action: postbackAction("ดูรายละเอียด", { a: "bk_detail", b: b.id, ...filterPostback(filter) }),
    contents: compact([
      txt(typeMeta(b.type).icon, { flex: 0, size: "lg", gravity: "center" }),
      {
        type: "box",
        layout: "vertical",
        flex: 1,
        contents: compact([
          bodyText(bookingTitle(b), { weight: "bold", maxLines: 2, color: past ? PALETTE.muted : PALETTE.text }),
          metaText(rowLine2(b, today) || null, { maxLines: 2 }),
        ]),
      },
      thumb ? { type: "image", url: imageUrl(origin, thumb), size: "40px", aspectRatio: "1:1", aspectMode: "cover", flex: 0 } : null,
    ]),
  };
}
```
Replace the `return flexMessage(truncate(title, 400), {...})` at the end of `buildBookingList` (from `return flexMessage(` to the closing `});`) with:

```ts
  return flexMessage(
    truncate(title, 400),
    shell({
      size: "mega",
      header: headerBar(title),
      body: [
        metaText("เรียงตามวัน · ที่ผ่านไปแล้วอยู่ท้าย"),
        ...rows,
        hasMore ? linkText(postbackAction("ดูต่อ", { a: "bk_list", ...filterPostback(p.filter), n: page + 1 })) : null,
      ],
      footer: typeFooter(),
    }),
  );
```
Replace `whenLines`, `amountLine`'s emoji-free neighbors: delete `whenLines` and `refBox` and `planButton`, keep `amountLine` unchanged, and add:

```ts
function whenRows(b: Booking): (FlexNode | null)[] {
  if (!b.date_from) return [];
  if (b.type === "hotel") {
    const out = metaRow("เช็คอิน", `${thaiDateLabel(b.date_from)}${b.time_from ? ` ${b.time_from}` : ""}`);
    if (b.date_to && b.date_to !== b.date_from) {
      return [out, metaRow("เช็คเอาท์", thaiDateLabel(b.date_to)), metaRow("พักกี่คืน", `${nights(b)} คืน`)];
    }
    return [out];
  }
  const until = b.date_to && b.date_to !== b.date_from ? ` ถึง ${thaiDateLabel(b.date_to)}` : "";
  return [metaRow("วันที่", joinParts([thaiDateLabel(b.date_from), b.time_from]) + until)];
}

// L1 of a booking: the reference number, big and centered, in its own box.
function refBox(ref: string): FlexNode | null {
  return panel(
    [metaText("เลขจอง", { align: "center" }), heroText(ref, { size: "xxl", align: "center", color: PALETTE.primaryInk })],
    { tone: "primary", margin: "md" },
  );
}
```
Replace `buildBookingDetail` with:

```ts
export function buildBookingDetail(p: { origin: string; booking: Booking; filter: BookingFilter; linked: ItineraryItem[]; today: string; nowHHMM: string }): FlexNode {
  const b = p.booking;
  const meta = typeMeta(b.type);
  const title = bookingTitle(b);
  const photo = b.slip_photo_ids[0];
  const cd = b.date_from ? countdown(b, p.today, p.nowHHMM) : "";
  const body = compact<FlexNode>([
    {
      type: "box",
      layout: "horizontal",
      contents: compact<FlexNode>([metaText(`${meta.icon} ${meta.label}`, { flex: 1, gravity: "center" }), badge(cd, "primary")]),
    },
    bodyText(title, { weight: "bold", size: "md" }),
    b.vendor && b.vendor !== title ? metaText(b.vendor) : null,
    b.ref_no ? refBox(b.ref_no) : null,
    ...whenRows(b),
    b.detail.trim() && b.detail.trim() !== title ? bodyText(b.detail, { margin: "md" }) : null,
    b.amount ? bodyText(amountLine(b), { margin: "md" }) : null,
    b.notes ? bodyText(b.notes, { maxLines: 3, color: PALETTE.muted, margin: "md" }) : null,
  ]);
  const planAction =
    p.linked.length === 0
      ? null
      : p.linked.length === 1
        ? postbackAction("📅 ดูในแพลน", { a: "plan_detail", i: p.linked[0].id, d: p.linked[0].day_date })
        : postbackAction("📅 ดูในแพลน", { a: "bk_plan", b: b.id });
  const footer = actionStack({
    primary: b.ref_no ? primaryButton(clipboardAction("📋 คัดลอกเลขจอง", truncate(b.ref_no, 1000))) : null,
    links: [
      b.slip_photo_ids.length ? linkText(postbackAction(`📷 ดูรูปทั้งหมด (${b.slip_photo_ids.length})`, { a: "bk_photos", b: b.id })) : null,
      b.notes && exceedsLines(b.notes, 3) ? linkText(postbackAction("📝 อ่านโน้ตต่อ", { a: "bk_note", b: b.id })) : null,
      planAction ? linkText(planAction) : null,
    ],
    nav: [linkText(postbackAction("กลับรายการ", { a: "bk_list", ...filterPostback(p.filter) }))],
  });
  return flexMessage(
    truncate(`${meta.icon} ${title}${b.ref_no ? ` · ${b.ref_no}` : ""}`, 400),
    shell({ size: "mega", image: photo ? zoomHero({ origin: p.origin, photoId: photo }) : undefined, body, footer }),
  );
}
```
Remove from the import any now-unused name (`btn`, `secondaryButton`, `primaryButton` etc.): after the edit `btn` is unused here — delete `btn` from the `line-view-kit` import line, and `secondaryButton` is used only by `typeFooter` (keep). `txt`, `compact` stay used. Fix any "unused import" eslint errors accordingly.

Note `amountLine` keeps its `💰` string (existing test asserts it).

- [ ] **Step 5: Run VERIFY**

Run: `npm test && npx tsc --noEmit && npx eslint lib/line-view-kit.ts lib/line-view-kit.test.ts lib/line-booking-messages.ts lib/line-booking-messages.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add lib/line-view-kit.ts lib/line-view-kit.test.ts lib/line-booking-messages.ts lib/line-booking-messages.test.ts
git commit -m "feat(line): booking cards and shared empty/zoom helpers by visual hierarchy

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Transport cards

**Files:**
- Modify: `lib/line-transport-messages.ts`
- Test: `lib/line-transport-messages.test.ts`

**Interfaces:** Consumes kit and `countdown`, `effectiveDeparture`, `nextTransport` from `lib/line-transport.ts`. Public API unchanged (`buildTransportList`, `buildTransportDetail`, `buildPlanPicker`, `TransportListInput`, `TransportDetailInput`).

- [ ] **Step 1: Update tests** in `lib/line-transport-messages.test.ts`

Change line 4 to `import { imageUrl } from "@/lib/line-flex";` and add `import { PALETTE } from "@/lib/line-palette"; import { expectCardContract } from "@/lib/line-card-contract";`. Replace `CLAY.nextBg` with `PALETTE.primarySoft`, `CLAY.grayInk` with `PALETTE.muted`, `CLAY.nextInk` with `PALETTE.primaryInk` (three places). Append to `describe("buildTransportList")`:

```ts
  it("today: a รอบถัดไป strip with the countdown sits above the rows", () => {
    const t = texts(list());
    expect(t).toContain("รอบถัดไป · อีก 30 นาที");
    expect(t).toContain("10:30 Central → Disneyland");
    expect(texts(list({ today: "2026-11-19" })).some((s) => s.startsWith("รอบถัดไป ·"))).toBe(false);
  });

  it("meets the card contract", () => {
    expectCardContract([
      list(),
      list({ transports: [] }),
      list({ mode: { kind: "search", query: "c" }, transports: [M1, B1] }),
    ]);
  });
```
Append to `describe("buildTransportDetail")`:

```ts
  it("L1 is the next-departure strip; no primary button; meets the contract", () => {
    const msg = buildTransportDetail(BASE);
    expect(findNode(msg, (n) => n.text === "รอบถัดไป 10:30 · อีก 30 นาที")?.color).toBe(PALETTE.primaryInk);
    expect(findNode(msg, (n) => n.type === "button")).toBeUndefined();
    expectCardContract([
      msg,
      buildTransportDetail({ ...BASE, nowHHMM: "13:00" }),
      buildTransportDetail({ ...BASE, planItems: [item({ id: "it1" })], t: { ...M1, pickup_point: "Exit A", pickup_photo_ids: ["p1", "p2"], alt_option: "Taxi", price_amount: 15, price_currency: "HKD", price_thb: 67.5, notes: "x".repeat(200) } }),
    ]);
  });
```
(`list` is the helper defined in the list describe at the top of that file; if it is scoped inside that describe, define the same arrow inline in the new test. Check with `grep -n "const list" lib/line-transport-messages.test.ts` and use the existing scope.)

- [ ] **Step 2: Run to verify failure**

Run: `npx vitest run lib/line-transport-messages.test.ts` — Expected: FAIL.

- [ ] **Step 3: Implement** — in `lib/line-transport-messages.ts`

Replace the import block (lines 1-27) with:

```ts
// lib/line-transport-messages.ts
// Flex cards for the LINE "เดินทาง" feature. Deliberately never reads
// paid / pay_timing / slip_photo_ids (payment status stays in the app).
import type { ItineraryItem, Transport } from "@/lib/models/types";
import { compact, postbackAction, uriAction, imageUrl, flexMessage, textMessage, quickReply, type FlexNode } from "@/lib/line-flex";
import { PALETTE } from "@/lib/line-palette";
import { actionStack, bodyText, chip, divider, heroText, linkText, metaText, panel, primaryButton, shell } from "@/lib/line-card-kit";
import { mapButtons } from "@/lib/line-maps";
import { thaiDateLabel, addDays } from "@/lib/line-date";
import { formatDuration } from "@/lib/time";
import { PAGE_SIZE, clampPage, dm, needsReadMore, section, trunc } from "@/lib/line-plan-messages";
import {
  arrivalTime,
  countdown,
  departureTimes,
  effectiveDeparture,
  isPast,
  modeIcon,
  nextTransport,
} from "@/lib/line-transport";
```
Replace `listRow` with:

```ts
function listRow(t: Transport, nowHHMM: string, today: string, nextId: string | null, back: Back): FlexNode {
  const isToday = t.day_date === today;
  const dep = effectiveDeparture(t, nowHHMM, isToday);
  const arr = arrivalTime(t, dep.time);
  const past = isToday && isPast(t, nowHHMM);
  const isNext = t.id === nextId;
  const multi = departureTimes(t).length > 0;
  const suffix = past ? "ผ่านไปแล้ว" : isToday && multi && !dep.exhausted && dep.time ? `รอบถัดไป ${dep.time}` : "";
  const ink = past ? PALETTE.muted : isNext ? PALETTE.primaryInk : PALETTE.text;
  const weight = isNext ? "bold" : "regular";
  return {
    type: "box",
    layout: "horizontal",
    spacing: "sm",
    paddingAll: "8px",
    cornerRadius: "10px",
    ...(isNext ? { backgroundColor: PALETTE.primarySoft } : {}),
    action: postbackAction("เปิด", { a: "tr_detail", id: t.id, d: back.d, q: back.q }),
    contents: compact<FlexNode>([
      bodyText(modeIcon(t.mode), { flex: 0 }),
      {
        type: "box",
        layout: "vertical",
        flex: 0,
        width: "52px",
        contents: compact<FlexNode>([bodyText(dep.time || "—", { color: ink, weight }), metaText(arr ? `–${arr}` : null)]),
      },
      {
        type: "box",
        layout: "vertical",
        flex: 1,
        contents: compact<FlexNode>([
          bodyText(`${t.from || "?"} → ${t.to || "?"}`, { color: ink, weight }),
          metaText([t.mode, suffix].filter(Boolean).join(" · "), { color: past ? PALETTE.muted : PALETTE.muted }),
        ]),
      },
    ]),
  };
}

// L1 of the day list while viewing today: the next departure and how long until it.
function nextStrip(t: Transport, nowHHMM: string): FlexNode | null {
  const dep = effectiveDeparture(t, nowHHMM, true);
  const left = dep.exhausted ? "" : countdown(nowHHMM, dep.time);
  return panel(
    [
      bodyText(left ? `รอบถัดไป · ${left}` : "รอบถัดไป", { size: "xs", weight: "bold", color: PALETTE.primaryInk }),
      heroText(`${dep.time ? `${dep.time} ` : ""}${t.from || "?"} → ${t.to || "?"}`, { size: "lg", color: PALETTE.primaryInk }),
      metaText(t.mode),
    ],
    { tone: "primary" },
  );
}
```
Replace the part of `buildTransportList` from `const rows:` to the final `return flexMessage(...)` with:

```ts
  const nextT = p.page === 1 && nextId ? p.transports.find((t) => t.id === nextId) : undefined;
  const strip = nextT ? nextStrip(nextT, p.nowHHMM) : null;

  const rows: (FlexNode | null)[] = [];
  let lastDay: string | null = null;
  for (const t of shown) {
    if (p.mode.kind === "search" && t.day_date !== lastDay) {
      rows.push(metaText(t.day_date ? thaiDateLabel(t.day_date) : "ไม่ระบุวัน", { weight: "bold", color: PALETTE.primaryInk, margin: "md" }));
      lastDay = t.day_date;
    }
    rows.push(listRow(t, p.nowHHMM, p.today, nextId, back));
  }

  const title = p.mode.kind === "day" ? `🧭 การเดินทาง · ${thaiDateLabel(p.mode.date)}` : `🧭 ค้น "${p.mode.query}"`;
  const body = compact<FlexNode>([
    strip,
    bodyText(title, { weight: "bold", size: "md", ...(strip ? { margin: "md" } : {}) }),
    metaText(`${p.transports.length} เที่ยว`),
    divider(),
    ...(rows.length > 0 ? rows : [metaText("ยังไม่มีการเดินทาง", { size: "sm", margin: "md" })]),
    remaining > 0 ? metaText(`อีก ${remaining} เที่ยว`, { margin: "md" }) : null,
  ]);

  const footer = actionStack({
    primary: remaining > 0 ? primaryButton(postbackAction("ดูต่อ", { a: "tr_list", d: back.d, q: back.q, n: p.page + 1 })) : null,
    nav:
      p.mode.kind === "day"
        ? [
            p.mode.date > p.mode.start ? linkText(postbackAction("◀ วันก่อน", { a: "tr_list", d: addDays(p.mode.date, -1) })) : null,
            p.mode.date < p.mode.end ? linkText(postbackAction("วันถัดไป ▶", { a: "tr_list", d: addDays(p.mode.date, 1) })) : null,
          ]
        : [],
  });
  return flexMessage(trunc(title, 400), shell({ size: "mega", body, footer }));
}
```
Replace `chipsSection` and `buildTransportDetail` with:

```ts
// L1 of a detail card while viewing its day: the next round and the countdown (or "no rounds left").
function departureStrip(t: Transport, nowHHMM: string, isToday: boolean): FlexNode | null {
  if (!isToday || departureTimes(t).length === 0) return null;
  const dep = effectiveDeparture(t, nowHHMM, true);
  if (dep.exhausted) return panel([bodyText("หมดรอบวันนี้แล้ว", { weight: "bold", color: PALETTE.warningInk })], { tone: "warning" });
  const left = countdown(nowHHMM, dep.time);
  return left ? panel([heroText(`รอบถัดไป ${dep.time} · ${left}`, { size: "lg", color: PALETTE.primaryInk })], { tone: "primary" }) : null;
}

function chipsSection(t: Transport, nowHHMM: string, isToday: boolean): FlexNode | null {
  const times = departureTimes(t);
  if (times.length === 0) return null;
  const dep = effectiveDeparture(t, nowHHMM, isToday);
  const chips = times.map((tm): FlexNode => {
    const past = isToday && tm < nowHHMM;
    const next = isToday && !dep.exhausted && tm === dep.time;
    return chip(tm, next ? "next" : past ? "past" : "idle") ?? { type: "filler" };
  });
  // Flex boxes don't wrap, so lay chips out 4 per row (filler keeps widths even).
  const rows: FlexNode[] = [];
  for (let i = 0; i < chips.length; i += 4) {
    const slice = chips.slice(i, i + 4);
    while (slice.length < 4) slice.push({ type: "filler" });
    rows.push({ type: "box", layout: "horizontal", spacing: "xs", contents: slice });
  }
  return section(compact<FlexNode>([metaText("รอบออก"), ...rows]));
}

export function buildTransportDetail(p: TransportDetailInput): FlexNode {
  const { t } = p;
  const isToday = t.day_date === p.today;
  const dep = effectiveDeparture(t, p.nowHHMM, isToday);
  const arr = arrivalTime(t, dep.time);
  const timeLine = [dep.time ? (arr ? `${dep.time}–${arr}` : dep.time) : "", formatDuration(t.duration_min)]
    .filter(Boolean)
    .join(" · ");

  const pickupPhoto = t.pickup_photo_ids[0];
  const pickupUrl = pickupPhoto ? imageUrl(p.origin, pickupPhoto) : "";
  const pickup =
    t.pickup_point || pickupPhoto
      ? section(
          compact<FlexNode>([
            bodyText(t.pickup_point ? `📍 จุดขึ้นรถ: ${t.pickup_point}` : "📍 จุดขึ้นรถ"),
            pickupPhoto
              ? { type: "image", url: pickupUrl, size: "full", aspectRatio: "4:3", aspectMode: "cover", margin: "sm", action: uriAction("ดูรูปเต็ม", pickupUrl) }
              : null,
            pickupPhoto ? metaText("แตะรูปเพื่อขยาย") : null,
          ]),
        )
      : null;

  const priceText =
    t.price_amount > 0
      ? `💰 ${t.price_amount} ${t.price_currency}` +
        (t.price_thb > 0 && t.price_currency !== "THB" ? ` (~${Math.round(t.price_thb)}฿)` : "") +
        (t.payer ? ` · ${t.payer}จ่าย` : "")
      : null;

  const body = compact<FlexNode>([
    departureStrip(t, p.nowHHMM, isToday),
    metaText(`${modeIcon(t.mode)} ${t.mode || "การเดินทาง"}`),
    heroText(`${t.from || "?"} → ${t.to || "?"}`, { size: "lg" }),
    bodyText(timeLine, { color: PALETTE.muted }),
    chipsSection(t, p.nowHHMM, isToday),
    pickup,
    bodyText(t.alt_option ? `🔀 ทางเลือกสำรอง: ${t.alt_option}` : null, { margin: "md" }),
    bodyText(priceText, { margin: "md" }),
    bodyText(t.notes, { maxLines: 3, margin: "md" }),
    t.notes && needsReadMore(t.notes) ? linkText(postbackAction("อ่านต่อ", { a: "tr_note", id: t.id })) : null,
  ]);

  const maps = t.to ? mapButtons({ query: t.to, directions: { mode: t.mode } }) : [];
  const planAction =
    p.planItems.length === 1
      ? postbackAction("📅 ดูในแพลน", { a: "plan_detail", i: p.planItems[0].id, d: p.planItems[0].day_date })
      : p.planItems.length > 1
        ? postbackAction("📅 ดูในแพลน", { a: "tr_plan", id: t.id })
        : null;
  const backData = p.back.q ? { a: "tr_list", q: p.back.q } : { a: "tr_list", d: p.back.d || t.day_date || undefined };
  const footer = actionStack({
    secondary: maps,
    links: [
      t.pickup_photo_ids.length >= 2 ? linkText(postbackAction(`📷 รูปจุดขึ้นรถ (${t.pickup_photo_ids.length})`, { a: "tr_photos", id: t.id })) : null,
      planAction ? linkText(planAction) : null,
    ],
    nav: [linkText(postbackAction("กลับรายการ", backData))],
  });
  return flexMessage(trunc(`${t.from || "?"} → ${t.to || "?"}`, 400), shell({ size: "mega", body, footer }));
}
```
Keep `buildPlanPicker` unchanged. Remove unused imports to satisfy eslint (`section` is still used; `btn`/`btnRow` are no longer imported).

- [ ] **Step 4: Run VERIFY**

Run: `npm test && npx tsc --noEmit && npx eslint lib/line-transport-messages.ts lib/line-transport-messages.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/line-transport-messages.ts lib/line-transport-messages.test.ts
git commit -m "feat(line): transport cards by visual hierarchy

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 7: Places cards

**Files:**
- Modify: `lib/line-places-messages.ts`
- Test: `lib/line-places-messages.test.ts`

**Interfaces:** public API unchanged (`PLACE_KIND_META`, `buildPlaceBubble`, `buildSinglePlaceMessage`, `buildPlacesCarousel`, `buildPlacesReply`).

- [ ] **Step 1: Update tests** — add `import { expectCardContract } from "./line-card-contract"; import { flexMessage } from "./line-flex";` and a new describe at the end:

```ts
describe("places card contract", () => {
  const many: Place[] = sortPlaces(Array.from({ length: 25 }, (_, i) => r({ id: `r${i}`, name: `R${String(i).padStart(2, "0")}`, area: i % 2 ? "Mong Kok" : "TST" })));
  const base = { origin: ORIGIN, kind: "r" as const, all: many, matched: many, filter: { query: "" } };

  it("bubbles keep one emphasis: ✓ ไปแล้ว is the only primary, ↩ ยังไม่ไป is a link", () => {
    const todo = buildPlaceBubble(ORIGIN, r({ id: "r1", name: "A", photo_ids: ["p1"], must_try: true }));
    const done = buildPlaceBubble(ORIGIN, r({ id: "r2", name: "B", visited: true }));
    expect(JSON.stringify(todo)).toContain('"style":"primary"');
    expect(JSON.stringify(done)).not.toContain('"style":"primary"');
    expectCardContract([flexMessage("alt", todo), flexMessage("alt", done)]);
  });

  it("header, more bubble and carousel satisfy the rules", () => {
    expectCardContract(buildPlacesCarousel({ ...base, page: 1 }));
    expectCardContract(buildPlacesCarousel({ ...base, page: 2 }));
  });
});
```
(`r`, `ORIGIN`, `base` are the existing fixtures in the file; `base` is defined inside the carousel describe — if so, copy its definition into this describe by reading the file top.)

- [ ] **Step 2: Run to verify failure** — `npx vitest run lib/line-places-messages.test.ts` — Expected: FAIL (done bubble contains a primary-less check passes but contract fails on old buttons).

- [ ] **Step 3: Implement** — in `lib/line-places-messages.ts` replace the imports (lines 1-9) with:

```ts
// Pure Flex builders for the LINE restaurants / wishlist view.
import type { Trip } from "@/lib/models/types";
import { compact, postbackAction, flexMessage, textMessage, quickReply, type FlexNode } from "@/lib/line-flex";
import { PALETTE } from "@/lib/line-palette";
import { actionStack, bodyText, heroText, linkText, metaText, primaryButton, secondaryButton, shell } from "@/lib/line-card-kit";
import { mapButtons } from "@/lib/line-maps";
import {
  countPlaces, describePlaceFilter, encodePlaceFilter, filterPlaces, isPlaceFiltered, paginatePlaces, placeMapsQuery,
  sortPlaces, starLabel, topAreas, type Place, type PlaceFilter, type PlaceKind,
} from "@/lib/line-places";
import { appUrl, emptyStateMessage, joinParts, truncate, zoomHero } from "@/lib/line-view-kit";
```
Replace `buildPlaceBubble`, `headerBubble`, `moreBubble` with:

```ts
export function buildPlaceBubble(origin: string, p: Place): FlexNode {
  const photo = p.photoIds[0];
  const badge = joinParts([p.starred ? `⭐ ${starLabel(p.kind)}` : null, p.visited ? "✓ ไปแล้ว" : null]) || undefined;
  const name = !photo && badge ? `${p.name}  ${badge}` : p.name;
  const line = joinParts([p.area ? `📍 ${p.area}` : null, p.kind === "r" && p.priceLevel > 0 ? "฿".repeat(p.priceLevel) : null]);
  const visit = p.visited
    ? postbackAction("↩ ยังไม่ไป", { a: "pl_unvisit", k: p.kind, id: p.id, v: 1 })
    : postbackAction("✓ ไปแล้ว", { a: "pl_visit", k: p.kind, id: p.id, v: 0 });
  return shell({
    size: "kilo",
    image: photo ? zoomHero({ origin, photoId: photo, badge }) : undefined,
    body: [
      heroText(name || "(ไม่มีชื่อ)", { size: "lg", maxLines: 2, color: p.visited ? PALETTE.muted : PALETTE.text }),
      bodyText(line || null, { color: PALETTE.muted }),
      metaText(p.note || null, { maxLines: 3 }),
    ],
    footer: actionStack({
      primary: p.visited ? null : primaryButton(visit),
      secondary: mapButtons({ query: placeMapsQuery(p), mapsLink: p.mapsLink || undefined }),
      links: [
        p.photoIds.length ? linkText(postbackAction(`📷 รูป (${p.photoIds.length})`, { a: "pl_photos", k: p.kind, id: p.id })) : null,
        p.visited ? linkText(visit) : null,
      ],
    }),
  });
}
```
Keep `buildSinglePlaceMessage` as is. Then:

```ts
function headerBubble(kind: PlaceKind, all: Place[], matched: Place[], f: PlaceFilter): FlexNode {
  const meta = PLACE_KIND_META[kind];
  const c = countPlaces(matched);
  const filtered = isPlaceFiltered(f);
  return shell({
    size: "kilo",
    body: [
      heroText(`${meta.icon} ${meta.title} · ${matched.length}`, { size: "lg" }),
      metaText(`${starLabel(kind)} ${c.starred} · ยังไม่ไป ${c.unvisited} · ไปแล้ว ${c.visited}`),
      filtered ? bodyText(`กรอง: ${describePlaceFilter(f, kind)}`, { size: "xs", color: PALETTE.primaryInk }) : null,
    ],
    footer: actionStack({
      primary: filtered ? null : primaryButton(postbackAction(`⭐ เฉพาะ${starLabel(kind)}`, { a: "pl_list", k: kind, f: "s" })),
      secondary: topAreas(all, 4).map((a) => secondaryButton(postbackAction(`${truncate(a.area, 14)} (${a.count})`, { a: "pl_list", k: kind, q: a.area }))),
      links: [filtered ? linkText(postbackAction("ล้างตัวกรอง", { a: "pl_list", k: kind })) : null],
    }),
  });
}

function moreBubble(kind: PlaceKind, f: PlaceFilter, nextPage: number, remaining: number): FlexNode {
  return shell({
    size: "kilo",
    body: [bodyText(`ยังมีอีก ${remaining} รายการ`, { align: "center" })],
    footer: [primaryButton(postbackAction(`ดูต่อ (${remaining})`, { a: "pl_list", ...filterData(kind, f), n: nextPage }))],
  });
}
```
(`compact` is still used in `buildPlacesCarousel`.)

- [ ] **Step 4: Run VERIFY** — `npm test && npx tsc --noEmit && npx eslint lib/line-places-messages.ts lib/line-places-messages.test.ts` — Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/line-places-messages.ts lib/line-places-messages.test.ts
git commit -m "feat(line): places cards by visual hierarchy

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 8: Quick info and notes cards

**Files:**
- Modify: `lib/line-info-messages.ts`
- Test: `lib/line-info-messages.test.ts`

**Interfaces:** public API unchanged (`buildQuickInfoList`, `buildQuickInfoDetail`, `buildBigText`, `buildQuickInfoReply`, `buildNoteList`, `buildNoteDetail`, `buildNoteFullText`, `buildNotesReply`).

- [ ] **Step 1: Update tests** — add `import { expectCardContract } from "./line-card-contract"; import { findNode } from "./line-test-helpers";` (if `./line-view.test-helpers` already exports what the file uses, import `findNode` from `./line-test-helpers` as above). Append:

```ts
describe("info/notes card contract", () => {
  it("quick info detail: the value is L1 (xxl) and copy is the single primary", () => {
    const [card] = buildQuickInfoDetail({ origin: ORIGIN, row: mkQuickInfo({ id: "q1", label: "ฉุกเฉิน", value: "999", pinned: true, photo_ids: ["p1", "p2"] }) });
    expect(findNode(card, (n) => n.text === "999")).toMatchObject({ size: "xxl", weight: "bold" });
    expect(findNode(card, (n) => n.type === "button")?.style).toBe("primary");
    expectCardContract(card);
  });

  it("the value shrinks with its length so a long address still fits", () => {
    const long = "x".repeat(40);
    const huge = "y".repeat(90);
    const [mid] = buildQuickInfoDetail({ origin: ORIGIN, row: mkQuickInfo({ id: "q5", label: "ที่อยู่", value: long }) });
    const [big] = buildQuickInfoDetail({ origin: ORIGIN, row: mkQuickInfo({ id: "q6", label: "ที่อยู่", value: huge }) });
    expect(findNode(mid, (n) => n.text === long)?.size).toBe("xl");
    expect(findNode(big, (n) => n.text === huge)?.size).toBe("lg");
  });

  it("lists, big text, note detail and empty states satisfy the rules", () => {
    const rows = [mkQuickInfo({ id: "q1", label: "wifi", value: "abc12345" }), mkQuickInfo({ id: "q2", label: "tel", value: "999" })];
    expectCardContract([
      buildQuickInfoList({ rows, query: "", page: 1 }),
      buildBigText("999"),
      buildNoteList({ rows: [mkNote({ id: "n1", title: "วีซ่า", content: "a\nb", photo_ids: ["p"] })], query: "", page: 1 }),
      buildNoteDetail({ origin: ORIGIN, note: mkNote({ id: "n3", title: "ยาว", content: "x\n".repeat(30), photo_ids: ["p1", "p2"] }) }),
      buildNoteDetail({ origin: ORIGIN, note: mkNote({ id: "n4", title: "สั้น", content: "ok" }) }),
    ]);
  });
});
```
(`mkQuickInfo`, `mkNote`, `ORIGIN` already exist/are imported in this test file; if `mkQuickInfo`/`mkNote` are not imported, add them to the existing `./line-view.test-helpers` import.)

- [ ] **Step 2: Run to verify failure** — `npx vitest run lib/line-info-messages.test.ts` — Expected: FAIL.

- [ ] **Step 3: Implement** — in `lib/line-info-messages.ts` replace the imports (lines 1-8) and `clip`, `listBubble` with:

```ts
// Pure Flex builders for LINE quick info (ข้อมูลด่วน) and quick notes (โน้ต).
import type { QuickInfo, QuickNote, Trip } from "@/lib/models/types";
import { compact, txt, postbackAction, uriAction, clipboardAction, flexMessage, textMessage, quickReply, type FlexNode } from "@/lib/line-flex";
import { PALETTE } from "@/lib/line-palette";
import {
  actionStack, bodyText, headerBar, heroText, iconButton, linkText, metaText, primaryButton, secondaryButton, shell,
} from "@/lib/line-card-kit";
import { mapButtons } from "@/lib/line-maps";
import { bigTextSize, classifyValue, noteTitle, nonEmptyLines, searchNotes, searchQuickInfo, sortNotes, sortQuickInfo, telUri } from "@/lib/line-info";
import { appUrl, emptyStateMessage, exceedsLines, longTextMessages, pageSlice, truncate, zoomHero } from "@/lib/line-view-kit";

const clip = (v: string) => truncate(v, 1000);

function listBubble(title: string, rows: FlexNode[], more: FlexNode | null): FlexNode {
  return shell({ size: "mega", header: headerBar(title), body: [...rows, more] });
}
```
Replace `rowButton`, `qiRow` with:

```ts
function rowButton(r: QuickInfo): FlexNode | null {
  const v = r.value.trim();
  if (!v) return null;
  const kind = classifyValue(r.label, v);
  const action = kind === "phone" ? uriAction("📞", telUri(v)) : kind === "url" ? uriAction("🔗", v) : clipboardAction("📋", clip(v));
  return iconButton(action);
}

function qiRow(r: QuickInfo): FlexNode {
  return {
    type: "box",
    layout: "horizontal",
    spacing: "sm",
    paddingAll: "8px",
    cornerRadius: "12px",
    backgroundColor: PALETTE.bg,
    action: postbackAction("ดูรายละเอียด", { a: "qi_detail", id: r.id }),
    contents: compact<FlexNode>([
      {
        type: "box",
        layout: "vertical",
        flex: 1,
        contents: compact<FlexNode>([metaText(qiLabel(r, true)), bodyText(r.value || null, { maxLines: 2, weight: "bold" })]),
      },
      rowButton(r),
    ]),
  };
}
```
(`qiLabel` stays as is.) In `buildQuickInfoList` replace the `more` line with `const more = hasMore ? linkText(postbackAction("ดูต่อ", { a: "qi_list", q: p.query || undefined, n: page + 1 })) : null;`. Replace `typeButtons` and `buildQuickInfoDetail` with:

```ts
function typeButtons(r: QuickInfo): FlexNode[] {
  const v = r.value.trim();
  if (!v) return [];
  switch (classifyValue(r.label, v)) {
    case "phone": return [secondaryButton(uriAction("📞 โทร", telUri(v)))];
    case "url": return [secondaryButton(uriAction("🔗 เปิดลิงก์", v))];
    case "address": return mapButtons({ query: v });
    default: return [];
  }
}

// L1 is the value: as big as it fits (a short phone number xxl, a long address smaller).
function valueSize(v: string): "xxl" | "xl" | "lg" {
  const n = Array.from(v).length;
  return n <= 24 ? "xxl" : n <= 60 ? "xl" : "lg";
}

export function buildQuickInfoDetail(p: { origin: string; row: QuickInfo }): FlexNode[] {
  const r = p.row;
  const photo = r.photo_ids[0];
  const footer = actionStack({
    primary: r.value ? primaryButton(clipboardAction("📋 คัดลอก", clip(r.value))) : null,
    secondary: [...typeButtons(r), r.value ? secondaryButton(postbackAction("🔍 โชว์ตัวใหญ่", { a: "qi_big", id: r.id })) : null],
    links: [r.photo_ids.length > 1 ? linkText(postbackAction(`📷 รูป (${r.photo_ids.length})`, { a: "qi_photos", id: r.id })) : null],
  });
  const card = flexMessage(
    truncate(`${r.label}: ${r.value}`, 400),
    shell({
      size: "mega",
      image: photo ? zoomHero({ origin: p.origin, photoId: photo }) : undefined,
      body: [metaText(qiLabel(r, false)), heroText(r.value || "(ว่าง)", { size: valueSize(r.value) })],
      footer,
    }),
  );
  return compact([card, r.value ? textMessage(truncate(r.value, 5000)) : null]);
}
```
(`buildBigText` unchanged.) Replace `noteRow`'s text nodes and the two note builders:

```ts
function noteRow(n: QuickNote, query: string): FlexNode {
  const lines = nonEmptyLines(n.content);
  const preview = n.title.trim() ? lines[0] : lines[1];
  return {
    type: "box",
    layout: "horizontal",
    spacing: "sm",
    paddingAll: "8px",
    cornerRadius: "12px",
    backgroundColor: PALETTE.bg,
    action: postbackAction("อ่านโน้ต", { a: "qn_detail", id: n.id, q: query || undefined }),
    contents: compact<FlexNode>([
      {
        type: "box",
        layout: "vertical",
        flex: 1,
        contents: compact<FlexNode>([
          bodyText(noteTitle(n), { weight: "bold", maxLines: 1 }),
          metaText(preview || null, { maxLines: 1 }),
        ]),
      },
      txt(n.photo_ids.length ? "📷" : "›", { flex: 0, gravity: "center", color: PALETTE.muted }),
    ]),
  };
}
```
In `buildNoteList` replace the `more` line with `const more = hasMore ? linkText(postbackAction("ดูต่อ", { a: "qn_list", q: p.query || undefined, n: page + 1 })) : null;`. Replace `buildNoteDetail`'s return with:

```ts
  return flexMessage(
    truncate(`📒 ${title}`, 400),
    shell({
      size: "mega",
      image: photo ? zoomHero({ origin: p.origin, photoId: photo }) : undefined,
      body: [heroText(title, { size: "lg" }), bodyText(body.trim() ? body : null, { maxLines: 12 })],
      footer: actionStack({
        primary: exceedsLines(body, 12) ? primaryButton(postbackAction("📄 อ่านเต็ม", { a: "qn_full", id: n.id })) : null,
        links: [n.photo_ids.length ? linkText(postbackAction(`📷 รูป (${n.photo_ids.length})`, { a: "qn_photos", id: n.id })) : null],
        nav: [linkText(postbackAction("กลับรายการ", { a: "qn_list", q: p.query || undefined }))],
      }),
    }),
  );
```
Remove `btn` and `CLAY` from the imports/uses; fix any unused-import lint.

- [ ] **Step 4: Run VERIFY** — `npm test && npx tsc --noEmit && npx eslint lib/line-info-messages.ts lib/line-info-messages.test.ts` — Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/line-info-messages.ts lib/line-info-messages.test.ts
git commit -m "feat(line): quick info and note cards by visual hierarchy

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 9: Guide, menu and ambiguity prompt

**Files:**
- Modify: `lib/line-guide.ts`, `lib/line-menu.ts`, `lib/line-dispatch.ts`
- Test: `lib/line-menu.test.ts`, `lib/line-guide.test.ts`, `lib/line-dispatch.test.ts`

**Interfaces:** `buildGuideMessage(topic)`, `buildMenuMessage()` keep their signatures; `buildAmbiguityMessage(target, text, now?: Date)` gains an optional clock: when given, both postbacks carry `ts` (the send time in base36 ms) and `lib/line-dispatch.ts` answers an `amb_expense` / `amb_go` tap older than 10 minutes with the short stale line `ปุ่มนี้หมดอายุแล้ว` instead of starting a surprise draft from an old card (a card without `ts` never expires, so cards already in chats keep working); `buildAmbiguityMessage` now returns a Flex card (`type: "flex"`) with two postbacks (`amb_expense` primary, `amb_go` secondary); the question text is unchanged.

- [ ] **Step 1: Update tests**

`lib/line-menu.test.ts`: add `import { actions, texts } from "./line-test-helpers"; import { expectCardContract } from "./line-card-contract"; import { actionsOf } from "./line-view.test-helpers";`. Replace the two tests `"bubble 1 has the คู่มือการใช้งาน button…"` and `"bubble 2 has one menu_go postback button per shortcut"` with:

```ts
  it("bubble 1 has the คู่มือการใช้งาน button (menu_go → guide)", () => {
    const bubble1 = (carousel.contents as FlexNode[])[0];
    const acts = actions(bubble1.footer);
    expect(acts).toHaveLength(1);
    expect(acts[0].label).toBe("📖 คู่มือการใช้งาน");
    expect(acts[0].data).toEqual({ a: "menu_go", t: "guide" });
  });

  it("bubble 2 has one menu_go postback button per shortcut, two per row", () => {
    const bubble2 = (carousel.contents as FlexNode[])[1];
    const acts = actions(bubble2);
    expect(acts).toHaveLength(8);
    expect(acts.every((a) => a.data.a === "menu_go")).toBe(true);
    expect(acts.map((a) => a.data.t)).toEqual(["plan", "plan", "booking", "places", "places", "info", "notes", "transport"]);
    expect(JSON.stringify(bubble2)).not.toContain('"style":"primary"');
  });

  it("meets the card contract", () => {
    expectCardContract(msg);
  });
```
Replace the whole `describe("buildAmbiguityMessage")` with:

```ts
describe("buildAmbiguityMessage", () => {
  it("is a card asking expense-or-command: expense is primary, the command is secondary", () => {
    const msg = buildAmbiguityMessage("booking", "ตั๋วรถ 50");
    expect(msg.type).toBe("flex");
    expect(texts(msg)).toContain("บันทึกค่าใช้จ่าย หรือ ค้นการจอง?");
    const acts = actions(msg);
    expect(acts).toHaveLength(2);
    expect(acts[0].data).toEqual({ a: "amb_expense", q: "ตั๋วรถ 50" });
    expect(acts[1].data).toEqual({ a: "amb_go", t: "booking", q: "ตั๋วรถ 50" });
    expect(acts[0].label).toBe("💸 บันทึกค่าใช้จ่าย");
    expect(JSON.stringify(msg).match(/"style":"primary"/g)).toHaveLength(1);
    expectCardContract(msg);
  });

  it("words the question per target", () => {
    expect(texts(buildAmbiguityMessage("places", "กินข้าว 120"))).toContain("บันทึกค่าใช้จ่าย หรือ ค้นร้าน/ที่เที่ยว?");
    expect(texts(buildAmbiguityMessage("transport", "เดินทาง 2 ทุ่ม"))).toContain("บันทึกค่าใช้จ่าย หรือ ดูการเดินทาง?");
  });

  it("keeps postback data within 300 chars for long messages", () => {
    const msg = buildAmbiguityMessage("booking", "ตั๋วรถไฟความเร็วสูง 50 ".repeat(20));
    for (const a of actionsOf(msg)) expect(String(a.data).length).toBeLessThanOrEqual(300);
    expectCardContract(msg);
  });
});
```
Also in `lib/line-menu.test.ts`, inside the `describe("buildAmbiguityMessage")` above, add:

```ts
  it("stamps both postbacks with the send time when given a clock, and nothing otherwise", () => {
    const now = new Date("2026-11-21T03:00:00Z");
    const stamped = actions(buildAmbiguityMessage("booking", "ตั๋วรถ 50", now));
    expect(stamped.map((a) => a.data.ts)).toEqual([now.getTime().toString(36), now.getTime().toString(36)]);
    expect(actions(buildAmbiguityMessage("booking", "ตั๋วรถ 50")).every((a) => a.data.ts === undefined)).toBe(true);
  });
```

`lib/line-guide.test.ts`: add `import { expectCardContract } from "./line-card-contract";` and append:

```ts
describe("guide card contract", () => {
  it("every topic bubble and the carousel satisfy the rules; the first try/copy button is the only primary", () => {
    expectCardContract(buildGuideMessage(null));
    for (const t of GUIDE_TOPICS) expectCardContract(buildGuideMessage(t.id));
    const plan = JSON.stringify(buildGuideMessage("plan"));
    expect(plan.match(/"style":"primary"/g)).toHaveLength(1);
  });
});
```
`lib/line-dispatch.test.ts`: add `import { actionsOf } from "./line-view.test-helpers";` and replace the ambiguity test body's two expects with:

```ts
    expect(msgs[0].type).toBe("flex");
    expect(actionsOf(msgs[0]).filter((a) => a.type === "postback")).toHaveLength(2);
```

- [ ] **Step 2: Run to verify failure** — `npx vitest run lib/line-menu.test.ts lib/line-guide.test.ts lib/line-dispatch.test.ts` — Expected: FAIL.

- [ ] **Step 3: Implement** `lib/line-menu.ts`

Replace the import line and the card builders (everything from the first import through `buildMenuMessage`) with:

```ts
import { txt, compact, flexMessage, postbackAction, type FlexNode } from "@/lib/line-flex";
import { actionStack, bodyText, headerBar, heroText, metaText, primaryButton, secondaryButton, shell } from "@/lib/line-card-kit";
import type { Route } from "@/lib/line-router";
import { topicFromId } from "@/lib/line-guide";

// Menu / how-to card plus the bot's shared one-line replies. Pure.

export const HINT_TEXT = "ไม่เข้าใจ ลองพิมพ์ เช่น 120 บาท ข้าว หรือพิมพ์ คู่มือการใช้งาน";
export const NO_TRIP_TEXT = 'ยังไม่มีทริปที่สถานะ "กำลังเที่ยว" อยู่ตอนนี้ เปลี่ยนสถานะทริปในแอปก่อนนะ';
export const WIP_TEXT = "ฟีเจอร์นี้กำลังพัฒนา";

export const MENU_SHORTCUTS: { label: string; data: Record<string, string> }[] = [
  { label: "📅 แพลนวันนี้", data: { a: "menu_go", t: "plan" } },
  { label: "⏭ ต่อไป", data: { a: "menu_go", t: "plan", q: "ต่อไป" } },
  { label: "🎫 การจอง", data: { a: "menu_go", t: "booking" } },
  { label: "🍜 ร้าน", data: { a: "menu_go", t: "places", k: "r" } },
  { label: "📍 ที่เที่ยว", data: { a: "menu_go", t: "places", k: "w" } },
  { label: "ℹ️ ข้อมูลด่วน", data: { a: "menu_go", t: "info" } },
  { label: "📝 โน้ต", data: { a: "menu_go", t: "notes" } },
  { label: "🚌 การเดินทาง", data: { a: "menu_go", t: "transport" } },
];

function expenseBubble(): FlexNode {
  return shell({
    size: "kilo",
    header: headerBar("💸 บันทึกค่าใช้จ่าย"),
    body: [
      metaText("พิมพ์ยอด + รายละเอียด เช่น"),
      heroText("120 บาท ข้าว หาร", { size: "md" }),
      heroText("500 บาท เซเว่น ฝาก 20", { size: "md" }),
      bodyText("📸 หรือส่งรูปสลิปมาได้เลย", { margin: "md" }),
      metaText("คำสั่ง: ทำต่อ · แก้ล่าสุด · ยกเลิก", { margin: "md" }),
    ],
    footer: actionStack({ secondary: [secondaryButton(postbackAction("📖 คู่มือการใช้งาน", { a: "menu_go", t: "guide" }))] }),
  });
}

function viewBubble(): FlexNode {
  return shell({
    size: "kilo",
    header: headerBar("🔎 ดูข้อมูล"),
    body: actionStack({ secondary: MENU_SHORTCUTS.map((s) => secondaryButton(postbackAction(s.label, s.data, s.label))) }),
  });
}

export function buildMenuMessage(): FlexNode {
  return flexMessage("เมนู TravelAss", { type: "carousel", contents: [expenseBubble(), viewBubble()] });
}
```
(`txt` and `compact` may be unused now — remove them from the import if eslint reports.)

`lib/line-dispatch.ts`: the ambiguity reply passes the clock, and an old tap is refused. Replace `await ctx.reply([buildAmbiguityMessage(route.target, route.text)]);` with `await ctx.reply([buildAmbiguityMessage(route.target, route.text, ctx.now)]);`. Add above `dispatchPostback`:

```ts
const AMB_TTL_MS = 10 * 60 * 1000;

// An ambiguity card can be tapped long after it was sent; an old one must not start a surprise draft.
// A card without ts (sent before this change) never expires. Double taps inside the window are
// already safe: the second expense tap finds the draft pending and becomes the conflict prompt.
function ambExpired(data: PostbackData, now: Date): boolean {
  const ts = parseInt(data.ts ?? "", 36);
  return Number.isFinite(ts) && now.getTime() - ts > AMB_TTL_MS;
}
```
and make the first line of both the `if (a === "amb_expense") {` and `if (a === "amb_go") {` blocks:

```ts
    if (ambExpired(data, base.now)) {
      await base.reply([textMessage("ปุ่มนี้หมดอายุแล้ว")]);
      return;
    }
```
(`textMessage`, `PostbackData` and `base.now` already exist in that file.) Dispatch tests to add next to the existing amb tests (`NOW` is the file's fixed clock):

```ts
  it("an amb_expense / amb_go tap older than 10 minutes is refused with the stale line", async () => {
    const old = (NOW.getTime() - 11 * 60 * 1000).toString(36);
    const a = ctxFor(postbackEvent({ a: "amb_expense", ts: old, q: "ตั๋วรถ 50" }));
    await dispatchEvent(a);
    expect(expense.handleRoute).not.toHaveBeenCalled();
    expect(a.reply).toHaveBeenCalledWith([textMessage("ปุ่มนี้หมดอายุแล้ว")]);
    const b = ctxFor(postbackEvent({ a: "amb_go", t: "booking", ts: old, q: "ตั๋วรถ 50" }));
    await dispatchEvent(b);
    expect(booking.handleRoute).not.toHaveBeenCalled();
  });

  it("a fresh stamped tap still works", async () => {
    const fresh = (NOW.getTime() - 60 * 1000).toString(36);
    const ctx = ctxFor(postbackEvent({ a: "amb_expense", ts: fresh, q: "ตั๋วรถ 50" }));
    await dispatchEvent(ctx);
    expect(expense.handleRoute).toHaveBeenCalledWith(ctx, { kind: "expense_new", text: "ตั๋วรถ 50" });
  });
```
(import `textMessage` from `./line-flex` in that test file if it is not already imported — it is used by the existing no-trip test.) Keep `menuGoRoute` and the two `AMBIGUITY_*` constants unchanged, and replace `buildAmbiguityMessage` with:

```ts
export function buildAmbiguityMessage(target: "booking" | "places" | "transport", text: string, now?: Date): FlexNode {
  const question = `บันทึกค่าใช้จ่าย หรือ ${AMBIGUITY_QUESTION[target]}?`;
  const ts = now ? now.getTime().toString(36) : undefined; // lets dispatch expire an old card
  const expense = postbackAction("💸 บันทึกค่าใช้จ่าย", { a: "amb_expense", ts, q: text }, "💸 บันทึกค่าใช้จ่าย");
  const go = postbackAction(AMBIGUITY_BUTTON[target], { a: "amb_go", t: target, ts, q: text }, AMBIGUITY_BUTTON[target]);
  return flexMessage(
    question,
    shell({
      size: "kilo",
      body: [heroText(question, { size: "md" })],
      footer: actionStack({ primary: primaryButton(expense), secondary: [secondaryButton(go)] }),
    }),
  );
}
```
(Remove `textMessage`, `quickReply` imports if unused — they are not in the new import line.)

`lib/line-guide.ts`: replace the import line with:

```ts
import { clipboardAction, compact, flexMessage, messageAction, postbackAction, type FlexNode } from "@/lib/line-flex";
import { actionStack, bodyText, headerBar, linkText, metaText, primaryButton, secondaryButton, shell } from "@/lib/line-card-kit";
import { PALETTE } from "@/lib/line-palette";
```
Delete `header`, `button`, `commandRow`, `topicBubble`, `contentsBubble` and replace them (keep `buildGuideMessage` below) with:

```ts
function commandRow(cmd: string, does: string): FlexNode {
  return {
    type: "box",
    layout: "horizontal",
    spacing: "sm",
    contents: compact<FlexNode>([bodyText(cmd, { weight: "bold", flex: 5 }), bodyText(does, { color: PALETTE.muted, flex: 5 })]),
  };
}

function topicBubble(t: GuideTopicData, withContentsButton: boolean): FlexNode {
  // The first try (or the copy button for the expense topic) is the one primary action.
  const ctas = compact<FlexNode>([
    ...t.tries.map((x) => messageAction(x.label, x.text)),
    t.copy ? clipboardAction("คัดลอกตัวอย่าง", t.copy) : null,
  ]);
  return shell({
    size: "kilo",
    header: headerBar(t.title),
    body: [
      metaText("พิมพ์ → ได้อะไร"),
      ...t.commands.map((c) => commandRow(c.cmd, c.does)),
      metaText("ตัวอย่าง", { margin: "md" }),
      ...t.examples.map((x) => bodyText(x)),
    ],
    footer: actionStack({
      primary: ctas[0] ? primaryButton(ctas[0]) : null,
      secondary: ctas.slice(1).map(secondaryButton),
      links: [withContentsButton ? linkText(postbackAction("📖 สารบัญคู่มือ", { a: "menu_go", t: "guide" })) : null],
    }),
  });
}

function contentsBubble(): FlexNode {
  return shell({
    size: "kilo",
    header: headerBar("📖 คู่มือการใช้งาน"),
    body: [
      metaText("เลือกหัวข้อ หรือเลื่อนดูทีละใบ →"),
      ...GUIDE_TOPICS.map((t) => secondaryButton(postbackAction(t.title, { a: "menu_go", t: "guide", q: t.id }))),
    ],
  });
}
```
Remove `txt` from imports (already removed above) and any unused import.

- [ ] **Step 4: Run VERIFY** — `npm test && npx tsc --noEmit && npx eslint lib/line-menu.ts lib/line-menu.test.ts lib/line-guide.ts lib/line-guide.test.ts lib/line-dispatch.test.ts` — Expected: PASS. Then sweep: `grep -rn "CLAY" lib --include=*.ts` — only `lib/line-palette.ts`, `lib/line-flex.ts`, `lib/line-card-kit.test.ts` (and the CLAY-asserting test in `line-flex.test.ts` if any) may remain. If another builder still references CLAY (or a Flex builder was missed: `grep -rn "type: \"bubble\"" lib --include=*.ts | grep -v test`), migrate it with the same kit helpers, adding a contract assertion in its test, before committing.

- [ ] **Step 5: Commit**

```bash
git add lib/line-menu.ts lib/line-menu.test.ts lib/line-guide.ts lib/line-guide.test.ts lib/line-dispatch.ts lib/line-dispatch.test.ts
git commit -m "feat(line): guide, menu and ambiguity cards by visual hierarchy

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 10: Reply economy for the other features: one message per action

Merge every "text + card" reply into ONE card with a banner, and drop the plain-text follow-up of the quick-info card. Deliberately still multi-message (the user asked for them): photo albums, `qn_full` / `plan_note` / `tr_note` / `bk_note` full text, long notes split into parts.

**Files:**
- Modify: `lib/line-plan-messages.ts`, `lib/line-places-messages.ts`, `lib/line-transport-messages.ts`, `lib/line-info-messages.ts`, `lib/line-handlers/plan.ts`, `lib/line-handlers/places.ts`, `lib/line-handlers/transport.ts`
- Test: `lib/line-plan-messages.test.ts`, `lib/line-places-messages.test.ts`, `lib/line-transport-messages.test.ts`, `lib/line-info-messages.test.ts`, `lib/line-handlers/plan.test.ts`, `lib/line-handlers/places.test.ts`, `lib/line-handlers/transport.test.ts`, `lib/line-handlers/info.test.ts`

**Interfaces:**
- Produces: `OverviewInput.notice?: string`; `buildPlaceBubble(origin, p, notice?)`, `buildSinglePlaceMessage(origin, p, notice?)`; `TransportListInput.notice?: string`; `buildQuickInfoDetail(...)` now returns `[card]` (one message). A notice is a primarySoft banner panel as the first node of the card body.

- [ ] **Step 1: Write the failing tests**

`lib/line-plan-messages.test.ts` (inside `describe("buildPlanOverview")`):

```ts
  it("a notice is a banner on top of the card (one message)", () => {
    const msg = buildPlanOverview({ ...BASE, items: ITEMS, notice: "วันนี้มี 4 รายการ" });
    const t = texts(msg);
    expect(t[0]).toBe("วันนี้มี 4 รายการ");
    expect(t).toContain("แผนหลัก · 4 รายการ");
    expectCardContract(msg);
    expect(texts(buildPlanOverview({ ...BASE, items: ITEMS })).includes("วันนี้มี 4 รายการ")).toBe(false);
  });
```
`lib/line-places-messages.test.ts` (inside `describe("buildPlaceBubble")`; `r` and `ORIGIN` are the file's existing fixtures; import `buildSinglePlaceMessage`, `countBubbles`, `allText` and `expectCardContract` if not yet imported):

```ts
  it("a notice is a banner inside the bubble", () => {
    const msg = buildSinglePlaceMessage(ORIGIN, r({ id: "r1", name: "A" }), "สถานะเปลี่ยนไปแล้ว นี่คือข้อมูลล่าสุด");
    expect(allText(msg)).toContain("สถานะเปลี่ยนไปแล้ว นี่คือข้อมูลล่าสุด");
    expect(countBubbles(msg)).toBe(1);
    expectCardContract(msg);
  });
```

`lib/line-transport-messages.test.ts` (inside `describe("buildTransportList")`):

```ts
  it("a notice is a banner above the list", () => {
    const msg = list({ notice: "วันนี้ไม่มีการเดินทางรอบถัดไปแล้ว" });
    expect(texts(msg)[0]).toBe("วันนี้ไม่มีการเดินทางรอบถัดไปแล้ว");
    expectCardContract(msg);
  });
```
`lib/line-info-messages.test.ts`: replace the test `"returns the card followed by the plain value text"`'s first lines so it reads:

```ts
  it("returns ONE card (no plain-text follow-up); copy and big-text buttons carry the value", () => {
    const msgs = buildQuickInfoDetail({ origin: ORIGIN, row: phone });
    expect(msgs).toHaveLength(1);
    expect(msgs[0].type).toBe("flex");
```
(keep the remaining expects but delete `expect(msgs[1]).toMatchObject({ type: "text", text: "999" });` and change `msgs[0]` references to stay on index 0), and in the reply test `"one match from a command → detail (card + text)"` change `.toHaveLength(2)` to `.toHaveLength(1)` and the title to `"one match from a command → detail (one card)"`.

Handler tests:
- `lib/line-handlers/plan.test.ts` `"index past the end → count message + overview"`: rename to `"index past the end → one overview with the count banner"` and replace the body expects with `expect(msgs).toHaveLength(1); expect(texts(msgs[0])).toContain("วันนี้มี 2 รายการ"); expect(texts(msgs[0])).toContain("Peak");`. `"a deleted item → message + that day's overview"`: replace the last three lines with `expect(msgs).toHaveLength(1); expect(texts(msgs[0])).toContain("รายการนี้ถูกลบไปแล้ว"); expect(texts(msgs[0])).toContain("Disney");`.
- `lib/line-handlers/transport.test.ts` `"รอบต่อไป after the last departure → message + today's list"`: expect `msgs` `toHaveLength(1)` and `texts(msgs[0])` to contain `"วันนี้ไม่มีการเดินทางรอบถัดไปแล้ว"` (replace the two old expects).
- `lib/line-handlers/places.test.ts` in the stale-visit test add `expect(msgs).toHaveLength(1);` after `const msgs = repliedMessages(ctx);`.
- `lib/line-handlers/info.test.ts`: `"ข้อมูล wifi 5G → single detail + plain text …"`: rename to `"… → one detail card"`, expect `msgs` `toHaveLength(1)` and delete the `msgs[1]` expect. In `"qi_detail / qi_big / qi_photos"` replace `expect(repliedMessages(c1)[1]).toMatchObject({ text: "999" });` with `expect(repliedMessages(c1)).toHaveLength(1);`. Leave the `qn_full` test (2 text parts) unchanged. Afterwards `grep -n "\[1\]" lib/line-handlers/info.test.ts lib/line-info-messages.test.ts` must show no leftover reference to the removed follow-up text.

- [ ] **Step 2: Run to verify failure**

Run: `npx vitest run lib/line-plan-messages.test.ts lib/line-places-messages.test.ts lib/line-transport-messages.test.ts lib/line-info-messages.test.ts lib/line-handlers`
Expected: FAIL.

- [ ] **Step 3: Implement the builders**

`lib/line-plan-messages.ts`: in `OverviewInput` add `notice?: string;                              // banner text (one message instead of text + card)`. In `buildPlanOverview` the `body` array starts with `strip,` — change that line to:

```ts
    p.notice ? panel([bodyText(p.notice, { color: PALETTE.primaryInk })], { tone: "primary" }) : null,
    strip,
```
`lib/line-places-messages.ts`: change `buildPlaceBubble(origin: string, p: Place)` to `buildPlaceBubble(origin: string, p: Place, notice?: string)`; in its `body: [` array add as the first element `notice ? panel([bodyText(notice, { color: PALETTE.primaryInk })], { tone: "primary" }) : null,`; import `panel` from `@/lib/line-card-kit`. Change `buildSinglePlaceMessage` to:

```ts
export function buildSinglePlaceMessage(origin: string, p: Place, notice?: string): FlexNode {
  return flexMessage(truncate(p.name || PLACE_KIND_META[p.kind].title, 400), { type: "carousel", contents: [buildPlaceBubble(origin, p, notice)] });
}
```
`lib/line-transport-messages.ts`: add `notice?: string;` to `TransportListInput`; in `buildTransportList`'s `body` array put as first element `p.notice ? panel([bodyText(p.notice, { color: PALETTE.primaryInk })], { tone: "primary" }) : null,` (before `strip`).
`lib/line-info-messages.ts`: in `buildQuickInfoDetail` change the last line to `return [card];` and the return type stays `FlexNode[]`; remove the now-unused `textMessage` import only if nothing else in the file uses it (it is still used by `buildQuickInfoReply`'s no-match reply).

- [ ] **Step 4: Implement the handlers**

`lib/line-handlers/plan.ts`: change `overviewMessage` to take a trailing `notice?: string` and pass `notice` into `buildPlanOverview({... notice, })`; signature: `function overviewMessage(ctx: HandlerCtx, L: Loaded, date: string, planId: string | undefined, page: number, notice?: string): FlexNode`. Then:
- replace `await ctx.reply([textMessage(\`${head}มี ${items.length} รายการ\`), overview]);` and its surrounding `overview` constant so the `items.length > 0` branch is `await ctx.reply([overviewMessage(ctx, L, date, planId, 1, \`${head}มี ${items.length} รายการ\`)]);` (the empty branch keeps `await ctx.reply([overview]);` — build `overview` without a notice there);
- replace the `idx === null` reply with `await ctx.reply([overviewMessage(ctx, L, L.today, undefined, 1, items.length > 0 ? "วันนี้ไม่มีรายการถัดไปแล้ว" : "วันนี้ยังไม่มีแพลน")]);`
- replace the deleted-item reply with `return ctx.reply([overviewMessage(ctx, L, dayOr(data.d), undefined, 1, "รายการนี้ถูกลบไปแล้ว")]);`.
`lib/line-handlers/places.ts`: the stale visit reply becomes `return ctx.reply([buildSinglePlaceMessage(ctx.origin, normalizePlace(row, kind), "สถานะเปลี่ยนไปแล้ว นี่คือข้อมูลล่าสุด")]);`.
`lib/line-handlers/transport.ts`: give `dayList` a fourth parameter `notice?: string` passed as `notice` into `buildTransportList({... page, notice })`, and replace the "no next round" block with:

```ts
  if (!next) {
    const none = "วันนี้ไม่มีการเดินทางรอบถัดไปแล้ว";
    return ctx.reply([todays.length > 0 ? dayList(L, L.today, 1, none) : textMessage(none)]);
  }
```
Remove imports that became unused (`textMessage` stays in transport.ts for the no-trips case; remove it from `plan.ts` only if no other use remains — it is still used for `NO_TRIP_TEXT`).

- [ ] **Step 5: Run VERIFY**

Run: `npm test && npx tsc --noEmit && npx eslint lib/line-plan-messages.ts lib/line-places-messages.ts lib/line-transport-messages.ts lib/line-info-messages.ts lib/line-handlers/plan.ts lib/line-handlers/places.ts lib/line-handlers/transport.ts lib/line-plan-messages.test.ts lib/line-places-messages.test.ts lib/line-transport-messages.test.ts lib/line-info-messages.test.ts lib/line-handlers/plan.test.ts lib/line-handlers/places.test.ts lib/line-handlers/transport.test.ts lib/line-handlers/info.test.ts`
Expected: PASS. Then audit once more for any single-action reply still returning two messages that the user did not ask for: `grep -n "reply(\[[^]]*,[^]]*\])" lib/line-handlers/*.ts lib/line-dispatch.ts | grep -v test` — each remaining hit must be an album, a full-text part list, or `[lead text, saved card]` from the rare park/drop path in `expense.ts` (which keeps its lead text because the next message is the final saved card).

- [ ] **Step 6: Commit**

```bash
git add lib
git commit -m "feat(line): merge text+card replies into one card and drop the quick-info text follow-up

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 11: Remove the CLAY alias and update the how-to

**Files:**
- Modify: `lib/line-palette.ts`, `lib/line-flex.ts`, `lib/line-flex.test.ts`, `lib/line-card-kit.test.ts`, `docs/line-bot-how-to.md`, `lib/line-plan-messages.ts` / `lib/line-view-kit.ts` (dead wrappers if unused)

- [ ] **Step 1: Confirm nothing uses it**

Run: `grep -rn "CLAY" lib app components --include=*.ts --include=*.tsx`
Expected: only the definition in `lib/line-palette.ts`, the re-export in `lib/line-flex.ts`, the alias test in `lib/line-card-kit.test.ts`, and `lib/line-flex.test.ts` (imports `CLAY` and uses `CLAY.ink`). `lib/line-plan-messages.test.ts` and `lib/line-transport-messages.test.ts` were already switched to `PALETTE` in Tasks 4 and 6. If anything else appears (grep tests too), migrate that file to `PALETTE` first.

- [ ] **Step 2: Remove it**

In `lib/line-palette.ts` delete the whole `CLAY` constant and its `@deprecated` doc comment. In `lib/line-flex.ts` delete the `import { CLAY } from "@/lib/line-palette";` and `export { CLAY };` lines and replace the header comment's second line with `// Colors live in lib/line-palette.ts (web app "Pastel Pop").`. In `lib/line-card-kit.test.ts` remove `CLAY` from the palette import and delete the test `"the deprecated CLAY alias points at palette values"`. In `lib/line-flex.test.ts` remove `CLAY,` from the `./line-flex` import list, add `import { PALETTE } from "./line-palette";` and change line ~29 to `expect(txt("สวัสดี", { size: "sm", color: PALETTE.text })).toEqual({ type: "text", text: "สวัสดี", wrap: true, size: "sm", color: "#302a3d" });`.

Dead wrappers: run `grep -rn "btnRow\|section(" lib --include=*.ts | grep -v test`. If `btnRow` has no caller outside its own file, delete it from `lib/line-plan-messages.ts` (keep `section`, still used by transport). Keep `export { btn }` re-exports only if something imports them (`grep -rn "{[^}]*\bbtn\b[^}]*} from" lib`); delete the unused ones.

- [ ] **Step 3: Update `docs/line-bot-how-to.md`** (card wording only)

1. Replace the section "การ์ดถามที่ขาด (ใบเดียว)" (its code block and its bullet list) with:
```
@เก่ง
120 HKD
ข้าวมันไก่
สกุลเงิน      [HKD] [THB]
หาร           [ไม่หาร] [หารเท่า] [หารไม่เท่า]
ถ้าเลือกหารไม่เท่า พิมพ์ ฝาก 20 ได้เลย

พิมพ์ตอบทีเดียวก็ได้ เช่น "HKD เก่ง หารเท่า"
ยกเลิก
```
- การ์ดนี้ส่ง **ครั้งเดียว** ไม่อัปเดตตามที่ตอบ: **กดปุ่ม** ได้ทีละข้อ (ข้อความของคุณเองขึ้นในแชทเป็นตัวเลือกที่กด เช่น "เก่ง") บอท **เงียบ** จนครบแล้วส่งการ์ด "✓ บันทึกแล้ว" — กดเปลี่ยนคำตอบได้ เอาครั้งหลังสุด
- **พิมพ์ครั้งเดียวหลายข้อ** เช่น `HKD เก่ง หารเท่า` · `ฝาก 20` · `120` ถ้าครบ บันทึกเลย ถ้ายังไม่ครบ บอทตอบบรรทัดเดียว `ยังต้อง: …` พร้อมปุ่มของที่เหลือ
- พิมพ์ไม่เข้าใจ หรือพิมพ์ `ทำต่อ` → บอทส่งการ์ดเดิมให้ใหม่ (พร้อมแถบแจ้ง)
- ถ้าการกดทำให้ต้องตอบเพิ่มที่การ์ดไม่เคยแสดง (เช่น ทริป 3 คน เลือกหาร → ต้องเลือก "หารกับใคร") บอทตอบบรรทัดเดียวพร้อมปุ่ม
- กดปุ่มบนการ์ดเก่าหลังบันทึก/หมดอายุ → "ปุ่มนี้หมดอายุแล้ว"
- เริ่มรายการใหม่ทั้งที่อันเก่าค้าง → บอทถาม ทำต่ออันเก่า / เก็บไว้ก่อน / ทิ้งอันเก่า
- ข้อความแจ้ง (เช่น "แนบรูปเข้ารายการที่ค้างแล้ว") อยู่ในแถบบนการ์ดใบเดียวกัน ไม่ส่งแยก

2. In "ส่งรูปสลิป" change `การ์ด "รับสลิปแล้ว 📸"` to `การ์ด "📸 รับสลิปแล้ว"`.
3. Replace the heading `### การ์ด "✅ บันทึกแล้ว"` with `### การ์ด "✓ บันทึกแล้ว"` and its code block with:
```
✓ บันทึกแล้ว
120 HKD
≈ 540฿ · ข้าวมันไก่
คนจ่าย        เก่ง
หาร           หารเท่า
โอคืน         270฿
● อาหาร       ทริป HKG กวางโจว
[แก้ไข]
ลบรายการ · เปิดในแอป
```
4. Replace `**✏️ แก้** →` with `**แก้ไข** →` and `**🗑 ลบ** →` with `**ลบรายการ** →`; in the table row for `แก้ล่าสุด` replace `(กด แก้ / ลบ ต่อได้)` with `(กด แก้ไข / ลบรายการ ต่อได้)`; replace `ถ้ามีรายการค้างอยู่แล้วกด ✏️ แก้ บนรายการเก่า` with `ถ้ามีรายการค้างอยู่แล้วกด แก้ไข บนรายการเก่า`.
5. Replace the plan overview line `สี: เขียว = เสร็จ, ฟ้า = ถัดไป, เทาขีดฆ่า = ข้าม` with `ถ้าดูวันนี้ มีแถบ "ต่อไป · อีก N นาที" ด้านบน · สี: ม่วงอ่อน = ถัดไป, เทาขีดฆ่า + ✓ เขียว = เสร็จ/ข้าม`.
6. In the booking detail line change `**เลขจองตัวใหญ่**` to `**เลขจองตัวใหญ่ในกล่องกลางการ์ด**` (rest unchanged).

- [ ] **Step 4: Run VERIFY**

Run: `npm test && npx tsc --noEmit && npx eslint lib/line-palette.ts lib/line-flex.ts lib/line-flex.test.ts lib/line-card-kit.test.ts lib/line-plan-messages.ts lib/line-view-kit.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib docs/line-bot-how-to.md
git commit -m "chore(line): drop the CLAY alias and update the how-to for the new cards

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

## Self-Review

**Spec coverage:** goals/levels/palette -> Task 1 (+ contrast test); static question card, banner notices, displayText, progress line, saved card, decision/ambiguity cards (expense) -> Task 2 (ambiguity in Task 9); silent taps, `shown`/coverage, typed-partial progress line, self-heal, stale line, race mitigation (retry + fresh completion check), merged lead notices -> Task 3 with the reply-count, idempotency, lost-update and stale tests; plan -> Task 4; booking -> Task 5; transport -> Task 6; places -> Task 7; quick info/notes -> Task 8; guide/menu/ambiguity -> Task 9; one-message-per-action merges incl. the quick-info text removal -> Task 10; alias removal + how-to (new flow wording) -> Task 11. "At most one primary per bubble across every builder" is enforced by `expectCardContract` on fixtures in each group (Tasks 2 and 4-9). Flex limits are in the contract helper.

**Placeholder scan:** no TBD/TODO; each code step contains the code. Steps that say "check fixture names" (Tasks 5, 6, 7, 8) name the exact `grep` to resolve file-local fixture scope, because those fixtures already exist in the test files and are not redefined here. Task 3 step 1.5 tells the executor how to adapt remaining old handler tests by explicit rules.

**Type consistency:** kit names used later (`heroText`, `bodyText`, `metaText`, `badge`, `badgeRow`, `metaRow`, `chip`, `panel`, `divider`, `categoryDot`, `iconButton`, `primaryButton`, `secondaryButton`, `linkText`, `buttonRow`, `actionStack` with `{primary, secondary, links, nav}`, `shell` with `{size, image, header, body, footer, action}`, `headerBar`) match Task 1 definitions; `progressMessage(st, env, notice?)` (Task 2) is used by the handler in Task 3; `coveredFields`/`bundleApplied`/`FlowData.shown` (Task 3) are used only by the handler and the economy test; `OverviewInput.nowHHMM` (Task 4) is passed by the handler in the same task and `OverviewInput.notice` (Task 10) by the handler in Task 10; `section`/`btnRow`/`btn` wrappers keep transport (Task 6) compiling between Tasks 4 and 6; Task 6 stops importing `btn`/`btnRow`.
