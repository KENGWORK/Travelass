import { flexMessage, postbackAction, type FlexNode } from "@/lib/line-flex";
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

// Postback `a=menu_go&t=<route kind>[&k=r|w][&q=<rest>]` -> Route.
export function menuGoRoute(data: Record<string, string>): Route | null {
  const q = data.q ?? "";
  switch (data.t) {
    case "plan": return { kind: "plan", rest: q };
    case "booking": return { kind: "booking", rest: q };
    case "places": return { kind: "places", placeKind: data.k === "w" ? "w" : "r", rest: q };
    case "info": return { kind: "info", rest: q };
    case "notes": return { kind: "notes", rest: q };
    case "transport": return { kind: "transport", rest: q, next: false };
    case "guide": return { kind: "guide", topic: topicFromId(q) };
    default: return null;
  }
}

const AMBIGUITY_QUESTION = { booking: "ค้นการจอง", places: "ค้นร้าน/ที่เที่ยว", transport: "ดูการเดินทาง" } as const;
const AMBIGUITY_BUTTON = { booking: "🎫 ค้นการจอง", places: "🍜 ค้นร้าน/ที่เที่ยว", transport: "🚌 ดูการเดินทาง" } as const;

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
