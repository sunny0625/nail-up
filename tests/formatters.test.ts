import { describe, expect, it } from "vitest";
import * as awaitingModule from "@/lib/formatting/awaiting-confirmation";
import * as durationModule from "@/lib/formatting/duration";
import * as priceModule from "@/lib/formatting/price";

/*
 * Example tests for the Feature Spec 03 formatters (task 5.2; Requirements
 * 3.3 to 3.6, 3.8, 3.9 and 13.3). Expected strings are literals, not values
 * recomputed with the code under test, so a regression cannot hide behind the
 * same logic.
 */

const { AWAITING_CONFIRMATION_TEXT } = awaitingModule;
const { formatDurationMinutes, selectDurationDisplay } = durationModule;
const { PRICE_ENQUIRY_MESSAGE, formatPriceCents, selectPriceDisplay } = priceModule;

describe("formatPriceCents (CAD cents, en-CA)", () => {
  it.each([
    [0, "$0.00"],
    [1, "$0.01"],
    [9999, "$99.99"],
    [12500, "$125.00"],
    [100000000, "$1,000,000.00"],
  ])("formats %i cents as %s", (cents, expected) => {
    expect(formatPriceCents(cents)).toBe(expected);
  });

  it("matches Intl.NumberFormat en-CA CAD for the same amount", () => {
    const reference = new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD" });
    expect(formatPriceCents(4550)).toBe(reference.format(45.5));
  });

  it.each([-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])("rejects %s cents", (cents) => {
    expect(() => formatPriceCents(cents)).toThrow(RangeError);
  });
});

describe("selectPriceDisplay", () => {
  it("selects the formatted price when a price is present, including zero", () => {
    expect(selectPriceDisplay(12500)).toEqual({ kind: "price", text: "$125.00" });
    expect(selectPriceDisplay(0)).toEqual({ kind: "price", text: "$0.00" });
  });

  it("selects the Price_Enquiry_Message when the price is absent", () => {
    expect(selectPriceDisplay(undefined)).toEqual({ kind: "enquiry", text: PRICE_ENQUIRY_MESSAGE });
  });
});

describe("PRICE_ENQUIRY_MESSAGE", () => {
  it("is the agreed wording", () => {
    expect(PRICE_ENQUIRY_MESSAGE).toBe("Contact Nail Up for pricing.");
  });

  it("tells the visitor to contact Nail Up and contains no price, figure or currency symbol", () => {
    expect(PRICE_ENQUIRY_MESSAGE.length).toBeGreaterThan(0);
    expect(PRICE_ENQUIRY_MESSAGE.toLowerCase()).toContain("contact");
    expect(PRICE_ENQUIRY_MESSAGE).not.toMatch(/\d/);
    expect(PRICE_ENQUIRY_MESSAGE).not.toMatch(/\p{Sc}/u);
  });
});

describe("formatDurationMinutes", () => {
  it.each([
    [30, "30 min"],
    [60, "1 h"],
    [90, "1 h 30 min"],
    [125, "2 h 5 min"],
    [1, "1 min"],
    [59, "59 min"],
    [120, "2 h"],
    [61, "1 h 1 min"],
  ])("formats %i minutes as %s", (minutes, expected) => {
    expect(formatDurationMinutes(minutes)).toBe(expected);
  });

  it.each([0, -30, 1.5, Number.NaN])("rejects %s minutes", (minutes) => {
    expect(() => formatDurationMinutes(minutes)).toThrow(RangeError);
  });
});

describe("selectDurationDisplay", () => {
  it("selects the formatted duration when a duration is present", () => {
    expect(selectDurationDisplay(90)).toEqual({ kind: "duration", text: "1 h 30 min" });
  });

  it("selects the shared awaiting-confirmation wording when the duration is absent", () => {
    expect(selectDurationDisplay(undefined)).toEqual({
      kind: "awaiting-confirmation",
      text: "Awaiting business confirmation",
    });
  });
});

describe("AWAITING_CONFIRMATION_TEXT", () => {
  it("is exactly the agreed wording", () => {
    expect(AWAITING_CONFIRMATION_TEXT).toBe("Awaiting business confirmation");
  });
});

describe("formatting modules hold no route or link", () => {
  it.each([
    ["price", priceModule],
    ["duration", durationModule],
    ["awaiting-confirmation", awaitingModule],
  ])("the %s module exports no route, href or path string", (_name, moduleExports) => {
    for (const [exportName, value] of Object.entries(moduleExports)) {
      expect(exportName.toLowerCase()).not.toMatch(/route|href|path|url/);
      if (typeof value === "string") {
        expect(value).not.toMatch(/\//);
      }
    }
  });
});
