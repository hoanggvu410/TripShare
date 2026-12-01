import { describe, expect, it } from "vitest";

import {
  formatPlanTimeInput,
  parsePlanTime,
  PLAN_TIME_PATTERN,
} from "@/modules/planning/domain/plan-time";

describe("parsePlanTime", () => {
  it.each([
    ["7", "07:00"],
    ["07", "07:00"],
    ["19", "19:00"],
    ["730", "07:30"],
    ["7:5", "07:05"],
    ["7:", "07:00"],
    ["1930", "19:30"],
    ["19:30", "19:30"],
    ["19.30", "19:30"],
    [" 0:00 ", "00:00"],
    ["2359", "23:59"],
  ])("reads %j as %s", (input, time) => {
    expect(parsePlanTime(input)).toEqual({ ok: true, time });
    expect(time).toMatch(PLAN_TIME_PATTERN);
  });

  it.each(["", "   "])("treats %j as no time", (input) => {
    expect(parsePlanTime(input)).toEqual({ ok: true, time: null });
  });

  it.each(["2400", "24", "24:00", "7:60", "7:75", "12345", ":30", "ab", "7pm", "1:2:3", "-1"])(
    "rejects %j",
    (input) => {
      expect(parsePlanTime(input)).toEqual({ ok: false });
    },
  );
});

describe("formatPlanTimeInput", () => {
  it("inserts a colon before the last two digits as digits are typed", () => {
    const typed = ["1", "19", "193", "1930"].map((value) => formatPlanTimeInput(value));
    expect(typed).toEqual(["1", "19", "1:93", "19:30"]);
    // The next keystroke lands after the inserted colon and is re-flowed.
    expect(formatPlanTimeInput("1:930")).toBe("19:30");
    expect(formatPlanTimeInput("730")).toBe("7:30");
  });

  it("keeps a colon the person typed and drops other characters", () => {
    expect(formatPlanTimeInput("7:5")).toBe("7:5");
    expect(formatPlanTimeInput("7.5")).toBe("7:5");
    expect(formatPlanTimeInput("09:30")).toBe("09:30");
    expect(formatPlanTimeInput("9h30")).toBe("9:30");
    expect(formatPlanTimeInput("19:300")).toBe("19:30");
    expect(formatPlanTimeInput("")).toBe("");
  });
});
