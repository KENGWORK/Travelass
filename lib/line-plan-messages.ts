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

export const PAGE_SIZE = 15;
export const MAIN_PLAN_NAME = "แผนหลัก";

// "2026-11-21" -> "21/11"
export function dm(iso: string): string {
  const [, m, d] = iso.split("-");
  return `${Number(d)}/${Number(m)}`;
}

export function trunc(s: string, n: number): string {
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}

export function btnRow(buttons: FlexNode[]): FlexNode | null {
  return buttonRow(buttons);
}

// A tinted sub-card inside a bubble body; optionally tappable as a whole.
export function section(contents: FlexNode[], action?: FlexNode): FlexNode {
  const node = panel(contents, { action, margin: "md" });
  if (!node) throw new Error("section needs contents");
  return node;
}

// Notes are shown with maxLines 3; offer "อ่านต่อ" when that likely cut them.
export function needsReadMore(notes: string): boolean {
  return notes.length > 120 || notes.split("\n").length > 3;
}

export function tripRangeText(start: string, end: string): string {
  return `ทริปอยู่ระหว่าง ${thaiDateLabel(start)}–${thaiDateLabel(end)}`;
}

// Foundation buildPhotoAlbum returns the bare carousel; wrap it into a
// sendable flex message (left tolerant of an already-wrapped message).
export function albumMessage(p: { origin: string; photoIds: string[]; title: string; moreUrl: string }): FlexNode {
  const album = buildPhotoAlbum(p);
  return album.type === "flex" ? album : flexMessage(trunc(`รูป · ${p.title}`, 400), album);
}

export function buildDayPicker(
  text: string,
  dates: string[],
  start: string,
  action: string,
  lead: { label: string; date: string }[] = [],
): FlexNode {
  const items = [
    ...lead.map((l) => ({ label: l.label, data: { a: action, d: l.date } })),
    ...dates.map((d) => ({ label: `วันที่ ${tripDayIndex(d, start)} · ${dm(d)}`, data: { a: action, d } })),
  ].slice(0, 13);
  return items.length > 0 ? textMessage(text, quickReply(items)) : textMessage(text);
}

export function buildAltPicker(date: string, plans: DayPlan[]): FlexNode {
  if (plans.length === 0) return textMessage("วันนี้มีแพลนเดียว");
  return textMessage(
    `เลือกแพลน ${thaiDateLabel(date)}`,
    quickReply(
      plans.slice(0, 13).map((p) => ({
        label: p.is_active ? `${p.name || MAIN_PLAN_NAME} (หลัก)` : p.name || "แพลน",
        data: { a: "plan_overview", d: date, p: p.is_active ? undefined : p.id },
      })),
    ),
  );
}

export interface OverviewInput {
  appUrl: string;                              // app itinerary page for this day
  date: string;
  start: string;
  end: string;
  planId: string | null;                       // alt plan being viewed; null = the day's active/only plan
  planName: string;
  isAlt: boolean;
  otherPlans: { id: string; name: string }[];  // the day's other plans (not the one shown)
  items: ItineraryItem[];                      // already sorted (itemsForDay)
  nextIndex: number | null;                    // 0-based "ถัดไป" row, only when viewing today
  finished: boolean;                           // viewing today and every item is behind us
  page: number;                                // 1-based
  notice?: string;                             // banner text (one message instead of text + card)
  nowHHMM?: string;                            // viewing today: clock for the "ต่อไป" countdown
}

function rowIcon(it: ItineraryItem): string {
  if (it.status === "done") return "✓";
  if (it.status === "skipped") return "⏭";
  if (it.status === "moved") return "➡️";
  if (it.linked_booking_id) return "🎫";
  if (it.linked_transport_id) return "🚇";
  if (it.photo_ids.length > 0) return "📷";
  return "";
}

function rowSuffix(it: ItineraryItem, isNext: boolean): string {
  if (isNext) return "ต่อไป";
  if (it.status === "skipped") return "ข้าม";
  if (it.status === "moved") return it.moved_to_date ? `ย้ายไป ${dm(it.moved_to_date)}` : "ย้ายแล้ว";
  return "";
}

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

// A stale "ดูต่อ" (rows deleted since the card was drawn) lands on the last page.
export function clampPage(page: number, total: number): number {
  return Math.min(Math.max(1, page), Math.max(1, Math.ceil(total / PAGE_SIZE)));
}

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
    p.notice ? panel([bodyText(p.notice, { color: PALETTE.primaryInk })], { tone: "primary" }) : null,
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

export interface DetailInput {
  origin: string;
  item: ItineraryItem;
  index: number;               // 1-based position within its day plan
  prevId: string | null;
  nextId: string | null;
  overviewPlanId?: string;     // set when the item belongs to a non-active (alt) plan
  transport: Transport | null; // linked row, null when unlinked or deleted
  booking: Booking | null;
}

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

// Hero = the photo itself; tapping it opens the full-size image, with a small
// "แตะเพื่อขยาย" chip overlaid bottom-right.
export function heroImage(origin: string, photoId: string): FlexNode {
  const url = imageUrl(origin, photoId);
  return {
    type: "box",
    layout: "vertical",
    paddingAll: "0px",
    action: uriAction("ดูรูปเต็ม", url),
    contents: [
      { type: "image", url, size: "full", aspectRatio: "20:13", aspectMode: "cover" },
      {
        type: "box",
        layout: "vertical",
        position: "absolute",
        offsetBottom: "8px",
        offsetEnd: "8px",
        paddingAll: "4px",
        cornerRadius: "8px",
        backgroundColor: EXTRA_COLORS.scrimDark,
        contents: [{ type: "text", text: "แตะเพื่อขยาย", size: "xxs", color: EXTRA_COLORS.white }],
      },
    ],
  };
}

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
