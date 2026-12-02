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
