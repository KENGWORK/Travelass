// lib/line-expense-messages.ts
import type { Category, Expense } from "@/lib/models/types";
import { CATS } from "@/lib/categories";
import { NO_TRIP_TEXT } from "@/lib/line-menu";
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
import {
  fmtNum,
  missingFields,
  otherMembers,
  partnerFor,
  round2,
  type EditField,
  type Field,
  type FlowData,
  type FlowEnv,
  type FlowState,
  type FlowStep,
  type SplitMode,
} from "@/lib/line-expense-flow";

// What the cards need besides the flow state: where images live and which trip this is.
export interface CardCtx {
  origin: string;
  tripName: string;
}

export const MSG = {
  noTrip: NO_TRIP_TEXT,
  goneExpense: "รายการนี้ถูกลบไปแล้ว",
  expiredButton: "ปุ่มนี้หมดอายุแล้ว พิมพ์ ทำต่อ เพื่อกรอกรายการที่ค้าง",
  staleButton: "ปุ่มนี้หมดอายุแล้ว",
  deleted: "ลบรายการแล้ว 🗑",
  kept: 'เก็บไว้ในคิว "รอกรอก" ในแอปแล้ว พิมพ์ ทำต่อ เพื่อกรอกต่อ',
  parked: 'เก็บอันเก่าไว้ในคิว "รอกรอก" แล้ว เริ่มอันใหม่เลย',
  dropped: "ทิ้งอันเก่าแล้ว เริ่มอันใหม่เลย",
  droppedEdit: "ยกเลิกการแก้ไขแล้ว รายการเดิมยังอยู่ เริ่มอันใหม่เลย",
  keptConfirmed: "ไม่ลบ รายการยังอยู่เหมือนเดิม",
  reask: "ไม่เข้าใจ ลองกดปุ่ม หรือพิมพ์ เช่น HKD เก่ง หารเท่า",
  reaskPrompt: "ยังรอคำตอบข้อนี้อยู่นะ",
  busy: "มีรายการอื่นค้างอยู่ ตอบหรือ ยกเลิก อันนั้นก่อนนะ",
  photoAttached: "แนบรูปเข้ารายการที่ค้างแล้ว 📎",
  nothingPending: "ไม่มีรายการค้าง",
  noLatest: "ยังไม่มีรายการที่บันทึกในชื่อเรา",
  unknownMember: "ชื่อ LINE ไม่ตรงกับสมาชิกในทริป ตั้งชื่อสมาชิกในแอปให้ตรงก่อนนะ",
} as const;

// The card is the question for a draft; every other step is a prompt.
export const reaskFor = (step: FlowStep): string => (step === "missing" ? MSG.reask : MSG.reaskPrompt);

export const CATEGORY_EMOJI: Record<Category, string> = {
  "อาหาร": "🍜", "เดินทาง": "🚕", "ที่พัก": "🏨", "ช้อป": "🛍️", "ตั๋ว": "🎫", "อื่นๆ": "📦",
};

type Data = Record<string, string | number | undefined>;
type Item = { label: string; data?: Data; text?: string };

const EDIT_BUTTONS: [string, EditField][] = [
  ["ยอด", "amount"], ["สกุลเงิน", "currency"], ["คนจ่าย", "payer"], ["หาร", "split"], ["หมวด", "category"], ["โน้ต", "note"],
];

const SPLIT_LABEL: Record<SplitMode, string> = { none: "ไม่หาร", equal: "หารเท่า", unequal: "หารไม่เท่า" };

// Every card button carries the expense id and the revision it was drawn for.
function pb(st: FlowState, a: string, extra: Data = {}): Data {
  return { a, e: st.expense.id, v: st.data.rev ?? 0, ...extra };
}
const setPb = (st: FlowState, f: Field | "category", w: string | number): Data => pb(st, "x_set", { f, w });

export function amountLine(e: Expense): string {
  if (e.currency === "THB") return `${fmtNum(e.amount)}฿`;
  return `${fmtNum(e.amount)} ${e.currency} (~${fmtNum(e.amount_thb)}฿)`;
}

export function splitLine(e: Expense, d: FlowData): string {
  if (d.lockedSplits) return "⚖️ หารหลายคน (แก้ในแอป)";
  if (!d.splitMode || d.splitMode === "none") return "⚖️ ไม่หาร";
  const partner = e.splits[0]?.name ?? "อีกคน";
  const owedThb = e.splits[0]?.amount_thb ?? 0;
  if (d.splitMode === "equal") return `⚖️ หารเท่า: ${partner}คืน ${fmtNum(owedThb)}฿`;
  const owed = d.owedAmount ?? 0;
  return `⚖️ หารไม่เท่า: ${e.payer} ${fmtNum(round2(e.amount - owed))} · ${partner} ${fmtNum(owed)} → ${partner}คืน ${fmtNum(owedThb)}฿`;
}

// ---------------------------------------------------------------------------
// One question at a time: only for editing a saved expense and the two prompts
// ---------------------------------------------------------------------------

function questionText(st: FlowState, env: FlowEnv): string {
  const e = st.expense;
  const d = st.data;
  switch (st.step) {
    case "missing": return "เหลือบางอย่างที่ต้องกรอก";
    case "payer": return "ใครจ่าย?";
    case "amount": return d.amountCandidates?.length ? "ยอดคือ?" : "ยอดเท่าไหร่? พิมพ์ตัวเลขมาได้เลย";
    case "currency": return `${fmtNum(e.amount)} สกุลเงินอะไร?`;
    case "split": return otherMembers(e.payer, env.members).length > 0 ? "หารไหม?" : "หารไหม? (ทริปนี้มีสมาชิกคนเดียว)";
    case "partner": return "หารกับใคร?";
    case "owed": {
      if (d.owedZero) return "ฝากจ่าย 0 — เปลี่ยนเป็นไม่หารไหม?";
      const who = partnerFor(e.payer, d, env.members) ?? "อีกคน";
      const q = `${who} ฝากจ่ายเท่าไหร่? (เป็น ${e.currency} จากยอด ${fmtNum(e.amount)})`;
      return d.owedAmount != null && d.owedAmount > e.amount
        ? `ฝากจ่าย ${fmtNum(d.owedAmount)} เกินยอดรวม ${fmtNum(e.amount)} ใส่ใหม่นะ\n${q}`
        : q;
    }
    case "category": return `หมวดอะไร? (ตอนนี้: ${e.category})`;
    case "note": return `โน้ตใหม่? พิมพ์มาได้เลย (ตอนนี้: ${e.description || "-"})`;
    case "edit": return "แก้ข้อไหน?";
    case "confirm_cancel":
      return e.pending ? "ลบรายการนี้ทิ้ง หรือเก็บไว้กรอกทีหลัง?" : "รายการนี้บันทึกแล้ว ลบทิ้งจริงไหม?";
    case "conflict": {
      // The currency is only shown once chosen. A draft's currency is just the trip default until then.
      const cur = d.currencyConfirmed ? ` ${e.currency}` : "";
      const what = e.amount > 0
        ? `${fmtNum(e.amount)}${cur}${e.description ? ` ${e.description}` : ""}`
        : e.description || "ยังไม่มียอด";
      return e.pending ? `มีรายการค้างอยู่ (${what}) จะทำยังไงดี?` : `กำลังแก้รายการ (${what}) อยู่ จะทำยังไงดี?`;
    }
  }
}

function questionItems(st: FlowState, env: FlowEnv): Item[] {
  const e = st.expense;
  const d = st.data;
  const others = otherMembers(e.payer, env.members);
  switch (st.step) {
    case "missing":
      return [];
    case "payer":
      return env.members.slice(0, 12).map((m) => ({ label: m, data: setPb(st, "payer", m) }));
    case "amount":
      return (d.amountCandidates ?? []).slice(0, 4).map((n) => ({ label: fmtNum(n), data: setPb(st, "amount", n) }));
    case "currency":
      return [...new Set([env.tripCurrency, env.homeCurrency].filter(Boolean))].map((c) => ({ label: c, data: setPb(st, "currency", c) }));
    case "split":
      return (others.length > 0 ? (["none", "equal", "unequal"] as SplitMode[]) : (["none"] as SplitMode[]))
        .map((m) => ({ label: SPLIT_LABEL[m], data: setPb(st, "split", m) }));
    case "partner":
      return others.slice(0, 12).map((m) => ({ label: m, data: setPb(st, "partner", m) }));
    case "owed":
      return d.owedZero
        ? [
            { label: "เปลี่ยนเป็นไม่หาร", data: pb(st, "x_owed_zero", { w: "none" }) },
            { label: "↩ ใส่ใหม่", data: pb(st, "x_owed_zero", { w: "retry" }) },
          ]
        : [];
    case "category":
      return CATS.map((c) => ({ label: c.name, data: setPb(st, "category", c.name) }));
    case "note":
      return [{ label: "ไม่มีโน้ต", text: "-" }];
    case "edit":
      return EDIT_BUTTONS.map(([label, field]) => ({ label, data: pb(st, "x_editfield", { w: field }) }));
    case "confirm_cancel":
      return e.pending
        ? [
            { label: "ลบทิ้ง", data: pb(st, "x_cancel_delete") },
            { label: "เก็บไว้กรอกทีหลัง", data: pb(st, "x_cancel_keep") },
          ]
        : [
            { label: "ลบรายการนี้", data: pb(st, "x_cancel_delete") },
            { label: "ไม่ลบ", data: pb(st, "x_cancel_keep") },
          ];
    case "conflict":
      return [
        { label: "ทำต่ออันเก่า", data: pb(st, "x_conflict_resume") },
        { label: "เก็บไว้ เริ่มใหม่", data: pb(st, "x_conflict_park") },
        { label: "ทิ้งอันเก่า", data: pb(st, "x_conflict_drop") },
      ];
  }
}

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
