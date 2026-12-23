import { expect, test } from "@playwright/test";
import { ago, day, money, sum, textLink } from "../../lib/format";

test("money formats dollars, including negatives and empty values", () => {
  expect(money(1234.5)).toBe("$1,234.50");
  expect(money("99")).toBe("$99.00");
  expect(money(null)).toBe("$0.00");
  expect(money(-20)).toBe("-$20.00");
});

test("sum adds amounts from database rows (numbers or strings)", () => {
  expect(sum([{ amount: 10.1 }, { amount: "5.2" }, { amount: -0.3 }])).toBeCloseTo(15);
  expect(sum([])).toBe(0);
  expect(sum(null)).toBe(0);
});

test("day and ago read sensibly", () => {
  expect(day("2026-12-07")).toMatch(/Dec 7/);
  expect(day(null)).toBe("");
  expect(ago(new Date(Date.now() - 5 * 60_000).toISOString())).toMatch(/5 min/);
});

test("text links open with a greeting that uses the first name", () => {
  const body = (name: string | null) => decodeURIComponent(textLink("8015550100", name).split("body=")[1]);
  expect(textLink("8015550100", "Larry Morales")).toBe("sms:8015550100?&body=Hey%20Larry!%20");
  expect(body("  bryan camp")).toBe("Hey Bryan! ");
  expect(body("A&B Barns")).toBe("Hey A&B! ");
  expect(body(null)).toBe("Hey! ");
});
