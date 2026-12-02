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

export type TransportListMode =
  | { kind: "day"; date: string; start: string; end: string }
  | { kind: "search"; query: string };

export interface TransportListInput {
  mode: TransportListMode;
  transports: Transport[]; // already ordered (sortTransports for a day, searchTransports for a search)
  nowHHMM: string;
  today: string;
  page: number;            // 1-based
  notice?: string;         // banner text (one message instead of text + card)
}

type Back = { d?: string; q?: string };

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

export function buildTransportList(input: TransportListInput): FlexNode {
  const p = { ...input, page: clampPage(input.page, input.transports.length) };
  const pageStart = (p.page - 1) * PAGE_SIZE;
  const shown = p.transports.slice(pageStart, pageStart + PAGE_SIZE);
  const remaining = p.transports.length - pageStart - shown.length;
  const nextId = nextTransport(p.transports.filter((t) => t.day_date === p.today), p.nowHHMM)?.id ?? null;
  const back: Back = p.mode.kind === "day" ? { d: p.mode.date } : { q: p.mode.query };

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
    p.notice ? panel([bodyText(p.notice, { color: PALETTE.primaryInk })], { tone: "primary" }) : null,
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

export interface TransportDetailInput {
  origin: string;
  t: Transport;
  nowHHMM: string;
  today: string;
  planItems: ItineraryItem[]; // itinerary rows whose linked_transport_id === t.id
  back: Back;                 // where "กลับรายการ" goes
}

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
  return section(compact<FlexNode>([metaText("🕒 รอบออก"), ...rows]));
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

export function buildPlanPicker(items: ItineraryItem[]): FlexNode {
  return textMessage(
    "เลือกรายการในแพลน",
    quickReply(
      items.slice(0, 13).map((it) => ({
        label: `${dm(it.day_date)} ${it.title || "รายการ"}`,
        data: { a: "plan_detail", i: it.id, d: it.day_date },
      })),
    ),
  );
}
