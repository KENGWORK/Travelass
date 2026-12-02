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
