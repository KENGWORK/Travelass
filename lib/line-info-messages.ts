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

// ---------- quick info ----------

function rowButton(r: QuickInfo): FlexNode | null {
  const v = r.value.trim();
  if (!v) return null;
  const kind = classifyValue(r.label, v);
  const action = kind === "phone" ? uriAction("📞", telUri(v)) : kind === "url" ? uriAction("🔗", v) : clipboardAction("📋", clip(v));
  return iconButton(action);
}

function qiLabel(r: QuickInfo, withPhotoIcon: boolean): string {
  return `${r.pinned ? "📌 " : ""}${r.label || "ข้อมูล"}${withPhotoIcon && r.photo_ids.length ? " 📷" : ""}`;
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

export function buildQuickInfoList(p: { rows: QuickInfo[]; query: string; page: number }): FlexNode {
  const { items, hasMore } = pageSlice(p.rows, p.page);
  const page = Math.max(1, Math.floor(p.page) || 1);
  const title = `ℹ️ ข้อมูลด่วน · ${p.rows.length}${p.query ? ` · กรอง "${p.query}"` : ""}`;
  const more = hasMore ? linkText(postbackAction("ดูต่อ", { a: "qi_list", q: p.query || undefined, n: page + 1 })) : null;
  return flexMessage(truncate(title, 400), listBubble(title, items.map(qiRow), more));
}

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

export function buildBigText(value: string): FlexNode {
  return flexMessage(truncate(value, 400), {
    type: "bubble",
    size: "giga",
    body: {
      type: "box",
      layout: "vertical",
      justifyContent: "center",
      backgroundColor: "#FFFFFF",
      paddingAll: "24px",
      contents: compact([txt(value, { size: bigTextSize(value), weight: "bold", wrap: true, align: "center", color: "#000000" })]),
    },
  });
}

export function buildQuickInfoReply(p: { trip: Trip; origin: string; rows: QuickInfo[]; query: string; page: number; autoDetail: boolean }): FlexNode[] {
  if (p.rows.length === 0) return [emptyStateMessage("ยังไม่มีข้อมูลด่วนในทริปนี้", appUrl(p.origin, p.trip.id, "info?tab=quickinfo"))];
  const sorted = sortQuickInfo(p.rows);
  const matched = searchQuickInfo(sorted, p.query);
  if (matched.length === 0) {
    return [textMessage(`ไม่เจอ '${p.query}'`, quickReply(sorted.slice(0, 13).map((r) => ({ label: r.label || r.value || "ข้อมูล", data: { a: "qi_detail", id: r.id } }))))];
  }
  if (p.autoDetail && matched.length === 1) return buildQuickInfoDetail({ origin: p.origin, row: matched[0] });
  return [buildQuickInfoList({ rows: matched, query: p.query, page: p.page })];
}

// ---------- quick notes ----------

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

export function buildNoteList(p: { rows: QuickNote[]; query: string; page: number }): FlexNode {
  const { items, hasMore } = pageSlice(p.rows, p.page);
  const page = Math.max(1, Math.floor(p.page) || 1);
  const title = `📒 โน้ต · ${p.rows.length}${p.query ? ` · กรอง "${p.query}"` : ""}`;
  const more = hasMore ? linkText(postbackAction("ดูต่อ", { a: "qn_list", q: p.query || undefined, n: page + 1 })) : null;
  return flexMessage(truncate(title, 400), listBubble(title, items.map((n) => noteRow(n, p.query)), more));
}

export function buildNoteDetail(p: { origin: string; note: QuickNote; query?: string }): FlexNode {
  const n = p.note;
  const photo = n.photo_ids[0];
  const title = noteTitle(n);
  // Title empty → the first line already became the title; don't repeat it in the body.
  const body = n.title.trim() ? n.content : n.content.replace(/^\s*[^\n]*\n?/, "");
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
}

export function buildNoteFullText(note: QuickNote, appLink: string): FlexNode[] {
  return longTextMessages(note.content, appLink, "โน้ตนี้ไม่มีเนื้อหา");
}

export function buildNotesReply(p: { trip: Trip; origin: string; rows: QuickNote[]; query: string; page: number; autoDetail: boolean }): FlexNode[] {
  if (p.rows.length === 0) return [emptyStateMessage("ยังไม่มีโน้ตในทริปนี้", appUrl(p.origin, p.trip.id, "info?tab=quicknotes"))];
  const sorted = sortNotes(p.rows);
  const matched = searchNotes(sorted, p.query);
  if (matched.length === 0) {
    return [textMessage(`ไม่เจอ '${p.query}'`, quickReply(sorted.slice(0, 13).map((n) => ({ label: noteTitle(n), data: { a: "qn_detail", id: n.id } }))))];
  }
  if (p.autoDetail && matched.length === 1) return [buildNoteDetail({ origin: p.origin, note: matched[0], query: p.query })];
  return [buildNoteList({ rows: matched, query: p.query, page: p.page })];
}
