import { describe, expect, it } from "vitest";
import {
  addDays,
  addMonths,
  dayToLocalDate,
  daysInclusive,
  endOfMonth,
  financialYearStart,
  fmtISTDate,
  formatRange,
  isDay,
  isDayBefore,
  istDayOf,
  localDateToDay,
  msUntilNextISTMidnight,
  startOfMonth,
  todayIST,
} from "./ist-date";
import {
  ALL_DATES,
  normaliseRange,
  resolvePreset,
  stateFromParams,
  toQueryString,
  writeParams,
} from "./date-range";

const zone = process.env.TZ ?? "unset";

describe(`IST days (process TZ=${zone})`, () => {
  it("today is the IST day, not the UTC day", () => {
    // 01:30 IST on 15 Nov is still 14 Nov in UTC.
    expect(todayIST(Date.parse("2026-11-14T20:00:00Z"))).toBe("2026-11-15");
    expect(todayIST(Date.parse("2026-11-14T18:29:59.999Z"))).toBe("2026-11-14");
    expect(todayIST(Date.parse("2026-11-14T18:30:00Z"))).toBe("2026-11-15");
  });

  it("places stored dates on their IST day", () => {
    // Picked in a form: stored as 00:00 UTC, which is 05:30 IST the same day.
    expect(istDayOf("2026-11-15T00:00:00.000Z")).toBe("2026-11-15");
    // Stamped at 01:30 IST.
    expect(istDayOf("2026-11-14T20:00:00.000Z")).toBe("2026-11-15");
    // 23:59 IST.
    expect(istDayOf("2026-11-15T18:29:00.000Z")).toBe("2026-11-15");
    // A bare day is already a day.
    expect(istDayOf("2026-11-15")).toBe("2026-11-15");
    expect(istDayOf(new Date("2026-11-14T20:00:00.000Z"))).toBe("2026-11-15");
    expect(istDayOf(undefined)).toBe("");
    expect(istDayOf("not a date")).toBe("");
    expect(istDayOf("2026-02-30")).toBe("");
  });

  it("compares stored dates by IST day", () => {
    expect(isDayBefore("2026-11-14", "2026-11-14T20:00:00.000Z")).toBe(true);
    expect(isDayBefore("2026-11-15", "2026-11-14T20:00:00.000Z")).toBe(false);
    expect(isDayBefore("2026-11-15T00:00:00.000Z", "2026-11-15")).toBe(false);
    expect(isDayBefore(undefined, "2026-11-15")).toBe(false);
  });

  it("formats on the IST day whatever the computer's zone", () => {
    expect(fmtISTDate("2026-11-14T20:00:00.000Z")).toBe("15/11/2026");
    expect(fmtISTDate("2026-11-15T00:00:00.000Z")).toBe("15/11/2026");
    expect(fmtISTDate(null)).toBe("—");
  });

  it("does day arithmetic across month, year and leap days", () => {
    expect(addDays("2026-11-30", 1)).toBe("2026-12-01");
    expect(addDays("2026-01-01", -1)).toBe("2025-12-31");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addMonths("2026-03-31", -1)).toBe("2026-02-28");
    expect(addMonths("2026-01-15", -1)).toBe("2025-12-15");
    expect(startOfMonth("2026-11-23")).toBe("2026-11-01");
    expect(endOfMonth("2028-02-10")).toBe("2028-02-29");
    expect(daysInclusive("2026-11-17", "2026-11-23")).toBe(7);
    expect(isDay("2028-02-29")).toBe(true);
    expect(isDay("2026-02-29")).toBe(false);
  });

  it("knows the Indian financial year", () => {
    expect(financialYearStart("2026-11-23")).toBe("2026-04-01");
    expect(financialYearStart("2027-03-31")).toBe("2026-04-01");
    expect(financialYearStart("2026-04-01")).toBe("2026-04-01");
  });

  it("counts down to IST midnight", () => {
    expect(msUntilNextISTMidnight(Date.parse("2026-11-14T18:29:00Z"))).toBe(60_000);
    expect(msUntilNextISTMidnight(Date.parse("2026-11-14T18:30:00Z"))).toBe(24 * 60 * 60 * 1000);
  });

  it("round-trips days through calendar Date objects", () => {
    for (const d of ["2026-11-15", "2026-03-29", "2026-10-25", "2028-02-29"]) {
      expect(localDateToDay(dayToLocalDate(d))).toBe(d);
    }
  });

  it("labels ranges compactly", () => {
    expect(formatRange("2026-11-01", "2026-11-15")).toBe("1 – 15 Nov 2026");
    expect(formatRange("2026-10-28", "2026-11-03")).toBe("28 Oct – 3 Nov 2026");
    expect(formatRange("2025-12-28", "2026-01-03")).toBe("28 Dec 2025 – 3 Jan 2026");
    expect(formatRange("2026-11-15", "2026-11-15")).toBe("15 Nov 2026");
  });
});

describe("quick picks", () => {
  const today = "2026-11-23";
  it.each([
    ["today", "2026-11-23", "2026-11-23"],
    ["yesterday", "2026-11-22", "2026-11-22"],
    ["last7", "2026-11-17", "2026-11-23"],
    ["last30", "2026-10-25", "2026-11-23"],
    ["last90", "2026-08-26", "2026-11-23"],
    ["thisMonth", "2026-11-01", "2026-11-23"],
    ["lastMonth", "2026-10-01", "2026-10-31"],
    ["thisFY", "2026-04-01", "2026-11-23"],
    ["lastFY", "2025-04-01", "2026-03-31"],
  ] as const)("%s covers %s to %s", (key, from, to) => {
    expect(resolvePreset(key, today)).toEqual({ from, to });
  });

  it("last month from January is December of the year before", () => {
    expect(resolvePreset("lastMonth", "2026-01-10")).toEqual({ from: "2025-12-01", to: "2025-12-31" });
  });

  it("this month on the 1st is just today", () => {
    expect(resolvePreset("thisMonth", "2026-12-01")).toEqual({ from: "2026-12-01", to: "2026-12-01" });
  });
});

describe("filter in the URL", () => {
  it("round-trips and keeps other parameters", () => {
    const base = new URLSearchParams("lotId=abc&range=last30");
    const written = writeParams(base, { choice: { kind: "custom", from: "2026-11-01", to: "2026-11-15" }, field: "createdAt" });
    expect(written.get("lotId")).toBe("abc");
    expect(written.get("range")).toBeNull();
    expect(stateFromParams(written)).toEqual({
      choice: { kind: "custom", from: "2026-11-01", to: "2026-11-15" },
      field: "createdAt",
    });
    const cleared = writeParams(written, ALL_DATES);
    expect(cleared.toString()).toBe("lotId=abc");
  });

  it("reads nothing when the URL says nothing about dates", () => {
    expect(stateFromParams(new URLSearchParams("lotId=abc"))).toBeNull();
  });

  it("reads a broken link as all dates instead of failing", () => {
    expect(stateFromParams(new URLSearchParams("from=2026-02-30&to=2026-03-01"))?.choice).toEqual({ kind: "all" });
    expect(stateFromParams(new URLSearchParams("range=lastYear"))?.choice).toEqual({ kind: "all" });
  });

  it("orders a backwards custom range", () => {
    expect(stateFromParams(new URLSearchParams("from=2026-11-15&to=2026-11-01"))?.choice).toEqual({
      kind: "custom",
      from: "2026-11-01",
      to: "2026-11-15",
    });
    expect(normaliseRange("2026-11-15", "2026-11-01")).toEqual({ from: "2026-11-01", to: "2026-11-15" });
  });

  it("builds the API query", () => {
    expect(toQueryString({ from: "2026-11-01", to: "2026-11-15", date_field: "date" })).toBe(
      "from=2026-11-01&to=2026-11-15&date_field=date"
    );
    expect(toQueryString(null)).toBe("");
  });
});

describe("typed day input", () => {
  it("shows and reads days as dd/mm/yyyy, never month first", async () => {
    const { formatDayInput, parseDayInput, maskDayInput } = await import("./ist-date");
    expect(formatDayInput("2026-09-07")).toBe("07/09/2026");
    expect(formatDayInput("")).toBe("");
    expect(parseDayInput("07/09/2026")).toBe("2026-09-07");
    expect(parseDayInput("7-9-2026")).toBe("2026-09-07");
    expect(parseDayInput("07.09.2026")).toBe("2026-09-07");
    expect(parseDayInput("07092026")).toBe("2026-09-07");
    expect(parseDayInput("2026-09-07")).toBe("2026-09-07");
    expect(parseDayInput("31/02/2026")).toBeNull();
    expect(parseDayInput("13/13/2026")).toBeNull();
    expect(parseDayInput("07/09")).toBeNull();
    expect(maskDayInput("2511")).toBe("25/11");
    expect(maskDayInput("25112026")).toBe("25/11/2026");
    expect(maskDayInput("25/11/2026x9")).toBe("25/11/2026");
  });
});
