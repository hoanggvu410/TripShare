// @vitest-environment node
import { createHash } from "node:crypto";

import { describe, expect, it } from "vitest";

import {
  aiPlanDraftJsonSchema,
  aiPlanDraftSchema,
  parseAiPlanDraft,
  planDraftRequestSchema,
} from "@/modules/community/domain/plan-draft";
import {
  buildPlanDraftRetryMessage,
  buildPlanDraftUserMessage,
  PLAN_DRAFT_EXAMPLE_REQUEST,
  planDraftBudgetText,
  PLAN_DRAFT_EXAMPLE_RESPONSE,
  PLAN_DRAFT_EXAMPLE_RESPONSE_EN,
  planDraftJsonSchema,
  planDraftSystemPrompt,
} from "@/modules/community/server/plan-draft-prompt";

// Update on purpose after a prompt change (and re-run E1).
// Wave A O1: packed pace 5–6 → 4–5 (plan 30 A-D4).
// Wave A A2: budgetPerPersonPerDay described in the request and rule 5; the example request is
// now the real user message (plan 30 A-D2).
const SYSTEM_PROMPT_SHA256 = "dd7f4856cc0d8d95acdb2c2eeaff2f5a8ae6faa7a21953cdeac8ce5e5a97691f";

describe("plan draft system prompt (plan 29 §5.3)", () => {
  it("is a fixed text: identical on every call and pinned by hash", () => {
    const first = planDraftSystemPrompt();
    expect(planDraftSystemPrompt()).toBe(first);
    // Snapshot: a prompt change must update this hash on purpose (and be re-measured in E1).
    expect(createHash("sha256").update(first).digest("hex")).toBe(SYSTEM_PROMPT_SHA256);
  });

  it("holds no date, time or id", () => {
    const prompt = planDraftSystemPrompt();
    expect(prompt).not.toMatch(/\d{4}-\d{2}-\d{2}/);
    expect(prompt).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/i);
  });

  it("states the JSON-only rule and contains the word json", () => {
    const prompt = planDraftSystemPrompt();
    expect(prompt).toContain(
      "Return only one json object: no Markdown, no code fence, no text before or after it.",
    );
    expect(prompt).toMatch(/\bjson\b/);
  });

  it("describes every schema field in words", () => {
    const prompt = planDraftSystemPrompt();
    for (const field of [
      "title",
      "summary",
      "days",
      "dayIndex",
      "theme",
      "items",
      "name",
      "searchQuery",
      "category",
      "startTime",
      "durationMinutes",
      "reason",
      "interests",
      "tips",
    ]) {
      expect(prompt).toContain(`"${field}"`);
    }
    expect(prompt).toContain('"relaxed" = 2–3 stops per day');
    expect(prompt).toContain('"packed" = 4–5 stops per day');
  });

  it("includes the few-shot example, which is a valid request and passes aiPlanDraftSchema", () => {
    const prompt = planDraftSystemPrompt();
    expect(prompt).toContain(buildPlanDraftUserMessage(PLAN_DRAFT_EXAMPLE_REQUEST));
    expect(buildPlanDraftUserMessage(PLAN_DRAFT_EXAMPLE_REQUEST)).toContain(
      '"budgetPerPersonPerDay":"500,000–2,000,000 VND per person per day, flights excluded"',
    );
    expect(prompt).toContain(JSON.stringify(PLAN_DRAFT_EXAMPLE_RESPONSE));

    const request = planDraftRequestSchema.parse(PLAN_DRAFT_EXAMPLE_REQUEST);
    // Round-trip through JSON, as the model sees it.
    const example = JSON.parse(JSON.stringify(PLAN_DRAFT_EXAMPLE_RESPONSE)) as unknown;
    expect(aiPlanDraftSchema.safeParse(example).success).toBe(true);
    const parsed = parseAiPlanDraft(example, request);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    // Nothing had to be repaired: the example follows every rule it teaches.
    expect(parsed.draft.days).toHaveLength(request.days);
    for (const day of parsed.draft.days) {
      expect(day.items.length).toBeGreaterThanOrEqual(3);
      expect(day.items.length).toBeLessThanOrEqual(4);
    }
    const covered = new Set(
      parsed.draft.days.flatMap((day) => day.items.flatMap((i) => i.interests)),
    );
    expect([...covered].sort()).toEqual([...request.interests].sort());
    expect(parsed.draft.days.flatMap((day) => day.items.map((item) => item.startTime))).toEqual(
      PLAN_DRAFT_EXAMPLE_RESPONSE.days.flatMap((day) => day.items.map((item) => item.startTime)),
    );
  });

  it("asks for English on an English page, with the same rules and places", () => {
    const vi = planDraftSystemPrompt("vi");
    const en = planDraftSystemPrompt("en");

    expect(vi).toBe(planDraftSystemPrompt());
    expect(en).toContain("You write itineraries in English.");
    expect(en).toContain("7. Write title, summary, theme, reason and tips in English.");
    expect(en).not.toContain("in Vietnamese");
    expect(en).toContain(JSON.stringify(PLAN_DRAFT_EXAMPLE_RESPONSE_EN));
    // Only the language differs: line for line, the other rules and fields are the same.
    const changed = en.split("\n").filter((line, index) => line !== vi.split("\n")[index]);
    expect(en.split("\n")).toHaveLength(vi.split("\n").length);
    expect(changed).toHaveLength(5);

    const request = planDraftRequestSchema.parse(PLAN_DRAFT_EXAMPLE_REQUEST);
    expect(parseAiPlanDraft(PLAN_DRAFT_EXAMPLE_RESPONSE_EN, request).ok).toBe(true);
    /** The parts a translation must not touch. */
    const fixed = (draft: typeof PLAN_DRAFT_EXAMPLE_RESPONSE) =>
      draft.days.map((day) => day.items.map((item) => ({ ...item, reason: "" })));
    expect(fixed(PLAN_DRAFT_EXAMPLE_RESPONSE_EN)).toEqual(fixed(PLAN_DRAFT_EXAMPLE_RESPONSE));
    // Every text was really translated: no Vietnamese sentence is left.
    const texts = [
      ...PLAN_DRAFT_EXAMPLE_RESPONSE.tips,
      ...PLAN_DRAFT_EXAMPLE_RESPONSE.days.flatMap((day) => day.items.map((item) => item.reason)),
    ];
    for (const text of texts) expect(en).not.toContain(text);
  });

  it("sends the domain JSON Schema under the frozen name", () => {
    expect(planDraftJsonSchema()).toEqual({ name: "plan_draft", schema: aiPlanDraftJsonSchema() });
  });
});

describe("user messages", () => {
  const request = planDraftRequestSchema.parse({
    destination: "  Hội An ",
    days: 3,
    interests: ["food", "history"],
    pace: "relaxed",
    budget: "budget",
    group: "family",
    note: "Không ăn hải sản",
  });

  it("is the validated request as JSON, note only when present", () => {
    expect(JSON.parse(buildPlanDraftUserMessage(request))).toEqual({
      destination: "Hội An",
      days: 3,
      interests: ["food", "history"],
      pace: "relaxed",
      budget: "budget",
      budgetPerPersonPerDay: "under 500,000 VND per person per day, flights excluded",
      group: "family",
      note: "Không ăn hải sản",
    });
    // Fixed key order: the budget range follows the budget level.
    expect(Object.keys(JSON.parse(buildPlanDraftUserMessage(request)))).toEqual([
      "destination",
      "days",
      "interests",
      "pace",
      "budget",
      "budgetPerPersonPerDay",
      "group",
      "note",
    ]);
    const withoutNote = planDraftRequestSchema.parse({ ...request, note: "  " });
    expect(JSON.parse(buildPlanDraftUserMessage(withoutNote))).not.toHaveProperty("note");
  });

  it("the retry repeats the request and adds the first issue", () => {
    const retry = buildPlanDraftRetryMessage(request, "days: expected exactly 3 days, got 2.");
    expect(retry.startsWith(`${buildPlanDraftUserMessage(request)}\n`)).toBe(true);
    expect(retry).toContain(
      "Your previous answer was rejected: days: expected exactly 3 days, got 2.",
    );
    expect(retry).toContain("json object");
  });
});

describe("budget range in the user message (wave A, A-D2, A-D6)", () => {
  const base = {
    destination: "Somewhere",
    days: 2,
    interests: ["food"],
    pace: "balanced",
    group: "couple",
  } as const;
  const place = {
    name: "Somewhere",
    latitude: 10,
    longitude: 100,
    extent: null,
    kind: "city",
  } as const;

  function sent(budget: "budget" | "moderate" | "premium", countryCode?: string | null): string {
    const request = planDraftRequestSchema.parse({
      ...base,
      budget,
      ...(countryCode === undefined ? {} : { destinationPlace: { ...place, countryCode } }),
    });
    return JSON.parse(buildPlanDraftUserMessage(request)).budgetPerPersonPerDay;
  }

  it("a destination picked in Vietnam (VN) gets the domestic ranges", () => {
    expect(sent("budget", "VN")).toBe("under 500,000 VND per person per day, flights excluded");
    expect(sent("moderate", "VN")).toBe(
      "500,000–2,000,000 VND per person per day, flights excluded",
    );
    expect(sent("premium", "VN")).toBe("over 2,000,000 VND per person per day, flights excluded");
  });

  it("a destination picked abroad (JP) gets the international ranges", () => {
    expect(sent("budget", "JP")).toBe("under 1,500,000 VND per person per day, flights excluded");
    expect(sent("moderate", "JP")).toBe(
      "1,500,000–4,000,000 VND per person per day, flights excluded",
    );
    expect(sent("premium", "JP")).toBe("over 4,000,000 VND per person per day, flights excluded");
  });

  it("free text (no pick) and a pick without a country code stay domestic", () => {
    for (const budget of ["budget", "moderate", "premium"] as const) {
      expect(sent(budget)).toBe(sent(budget, "VN"));
      expect(sent(budget, null)).toBe(sent(budget, "VN"));
    }
  });

  it("the retry message carries the same range", () => {
    const request = planDraftRequestSchema.parse({
      ...base,
      budget: "premium",
      destinationPlace: { ...place, countryCode: "JP" },
    });
    expect(buildPlanDraftRetryMessage(request, "x")).toContain(
      '"budgetPerPersonPerDay":"over 4,000,000 VND per person per day, flights excluded"',
    );
    expect(planDraftBudgetText(request)).toBe(
      "over 4,000,000 VND per person per day, flights excluded",
    );
  });

  it("the picked place itself is not sent to the model", () => {
    const request = planDraftRequestSchema.parse({
      ...base,
      budget: "moderate",
      destinationPlace: { ...place, countryCode: "JP" },
    });
    expect(JSON.parse(buildPlanDraftUserMessage(request))).not.toHaveProperty("destinationPlace");
  });

  it("the system prompt explains the field and asks the model to respect it", () => {
    const prompt = planDraftSystemPrompt();
    expect(prompt).toContain(
      "budgetPerPersonPerDay (the estimated spending for that budget in VND per person per day, flights excluded)",
    );
    expect(prompt).toContain(
      "Choose meals, cafes, tickets and activities whose cost fits budgetPerPersonPerDay.",
    );
  });
});
