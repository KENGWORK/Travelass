import { describe, it, expect } from "vitest";
import {
  HINT_TEXT,
  NO_TRIP_TEXT,
  WIP_TEXT,
  MENU_SHORTCUTS,
  buildMenuMessage,
  menuGoRoute,
  buildAmbiguityMessage,
} from "./line-menu";
import { type FlexNode } from "./line-flex";
import { actions, texts } from "./line-test-helpers";
import { expectCardContract } from "./line-card-contract";
import { actionsOf } from "./line-view.test-helpers";

describe("copy", () => {
  it("uses the exact spec wording", () => {
    expect(HINT_TEXT).toBe("ไม่เข้าใจ ลองพิมพ์ เช่น 120 บาท ข้าว หรือพิมพ์ คู่มือการใช้งาน");
    expect(NO_TRIP_TEXT).toBe('ยังไม่มีทริปที่สถานะ "กำลังเที่ยว" อยู่ตอนนี้ เปลี่ยนสถานะทริปในแอปก่อนนะ');
    expect(WIP_TEXT).toBe("ฟีเจอร์นี้กำลังพัฒนา");
  });
});

describe("buildMenuMessage", () => {
  const msg = buildMenuMessage();
  const json = JSON.stringify(msg);
  const carousel = msg.contents as FlexNode;

  it("is a flex carousel with 2 bubbles", () => {
    expect(msg.type).toBe("flex");
    expect(carousel.type).toBe("carousel");
    expect((carousel.contents as FlexNode[]).length).toBe(2);
  });

  it("bubble 1 teaches expense capture", () => {
    for (const s of ["บันทึกค่าใช้จ่าย", "120 บาท ข้าว หาร", "500 บาท เซเว่น ฝาก 20", "สลิป", "ทำต่อ", "แก้ล่าสุด", "ยกเลิก"]) {
      expect(json).toContain(s);
    }
  });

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

  it("has no empty text nodes", () => {
    expect(json).not.toContain('"text":""');
  });
});

describe("menuGoRoute", () => {
  it("maps the guide, with or without a topic", () => {
    expect(menuGoRoute({ a: "menu_go", t: "guide" })).toEqual({ kind: "guide", topic: null });
    expect(menuGoRoute({ a: "menu_go", t: "guide", q: "plan" })).toEqual({ kind: "guide", topic: "plan" });
    expect(menuGoRoute({ a: "menu_go", t: "guide", q: "bogus" })).toEqual({ kind: "guide", topic: null });
  });

  it("maps every shortcut to a route", () => {
    expect(MENU_SHORTCUTS.map((s) => menuGoRoute(s.data))).toEqual([
      { kind: "plan", rest: "" },
      { kind: "plan", rest: "ต่อไป" },
      { kind: "booking", rest: "" },
      { kind: "places", placeKind: "r", rest: "" },
      { kind: "places", placeKind: "w", rest: "" },
      { kind: "info", rest: "" },
      { kind: "notes", rest: "" },
      { kind: "transport", rest: "", next: false },
    ]);
  });

  it("returns null for an unknown target", () => {
    expect(menuGoRoute({ a: "menu_go", t: "nope" })).toBeNull();
    expect(menuGoRoute({ a: "menu_go" })).toBeNull();
  });
});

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

  it("stamps both postbacks with the send time when given a clock, and nothing otherwise", () => {
    const now = new Date("2026-11-21T03:00:00Z");
    const stamped = actions(buildAmbiguityMessage("booking", "ตั๋วรถ 50", now));
    expect(stamped.map((a) => a.data.ts)).toEqual([now.getTime().toString(36), now.getTime().toString(36)]);
    expect(actions(buildAmbiguityMessage("booking", "ตั๋วรถ 50")).every((a) => a.data.ts === undefined)).toBe(true);
  });
});
