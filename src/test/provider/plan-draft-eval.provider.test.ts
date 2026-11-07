// AI-01 E1 (plan 29 §5.5): 13 fixed requests against the real provider and Photon, one model at a
// time, sequentially and paced under the free-tier RPM. Writes per-model JSON to .tripshare/ai-eval
// and prints a summary table. Not part of any gate; see vitest.ai-eval.config.mts for usage.
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import type { PlanDraftDto, PlanDraftRequestInput } from "@/modules/community/domain/plan-draft";
import { planDraftRequestSchema } from "@/modules/community/domain/plan-draft";
import { generatePlanDraft } from "@/modules/community/server";
import { AppError } from "@/shared/http/errors";

const REQUESTS: PlanDraftRequestInput[] = [
  {
    destination: "Hà Nội",
    days: 3,
    interests: ["history", "food"],
    pace: "balanced",
    budget: "moderate",
    group: "friends",
  },
  {
    destination: "Hội An",
    days: 2,
    interests: ["culture", "food", "photography"],
    pace: "relaxed",
    budget: "budget",
    group: "couple",
  },
  {
    destination: "Đà Lạt",
    days: 3,
    interests: ["cafe", "nature"],
    pace: "balanced",
    budget: "moderate",
    group: "friends",
  },
  {
    destination: "Phú Quốc",
    days: 3,
    interests: ["beach", "nature"],
    pace: "relaxed",
    budget: "premium",
    group: "family",
    note: "Đi cùng con nhỏ 5 tuổi",
  },
  {
    destination: "Sa Pa",
    days: 2,
    interests: ["nature", "adventure", "photography"],
    pace: "balanced",
    budget: "budget",
    group: "friends",
  },
  {
    destination: "Huế",
    days: 2,
    interests: ["history", "culture", "food"],
    pace: "balanced",
    budget: "budget",
    group: "solo",
  },
  {
    destination: "Cần Thơ",
    days: 2,
    interests: ["food", "culture"],
    pace: "packed",
    budget: "budget",
    group: "friends",
  },
  {
    destination: "Hà Giang",
    days: 3,
    interests: ["adventure", "nature", "photography"],
    pace: "balanced",
    budget: "budget",
    group: "friends",
  },
  {
    destination: "Tokyo",
    days: 4,
    interests: ["food", "culture", "shopping"],
    pace: "balanced",
    budget: "moderate",
    group: "couple",
  },
  {
    destination: "Seoul",
    days: 3,
    interests: ["shopping", "food", "nightlife"],
    pace: "packed",
    budget: "moderate",
    group: "friends",
  },
  {
    destination: "Bangkok",
    days: 3,
    interests: ["food", "nightlife", "shopping"],
    pace: "balanced",
    budget: "budget",
    group: "friends",
    note: "Không ăn cay",
  },
  {
    destination: "Paris",
    days: 3,
    interests: ["history", "culture", "photography"],
    pace: "relaxed",
    budget: "premium",
    group: "couple",
  },
  {
    destination: "Đà Nẵng",
    days: 7,
    interests: ["beach", "food", "nature", "history"],
    pace: "packed",
    budget: "moderate",
    group: "family",
  },
];

/** AI_EVAL_CASES=1,2,9 runs only those cases (1-based), to spend less of the free quota. */
const selectedCases = (process.env.AI_EVAL_CASES ?? "")
  .split(",")
  .map((value) => Number(value.trim()))
  .filter((value) => Number.isInteger(value) && value >= 1 && value <= REQUESTS.length);
const CASES = selectedCases.length
  ? selectedCases.map((number) => ({ number, raw: REQUESTS[number - 1]! }))
  : REQUESTS.map((raw, index) => ({ number: index + 1, raw }));

/** Minimum gap between draft starts: at most 2 AI calls per draft keeps us under RPM 15. */
const DRAFT_INTERVAL_MS = Number(process.env.AI_EVAL_INTERVAL_MS ?? 9_000);
const models = (process.env.AI_EVAL_MODELS ?? process.env.AI_MODEL ?? "gemini-3.5-flash-lite")
  .split(",")
  .map((model) => model.trim())
  .filter(Boolean);
const outDir = path.resolve(process.cwd(), ".tripshare/ai-eval");

type LogLine = Record<string, unknown> & { event?: string };
let captured: LogLine[] = [];

function capture(...args: unknown[]) {
  for (const arg of args) {
    if (typeof arg !== "string") continue;
    try {
      const line = JSON.parse(arg) as LogLine;
      if (line.event) captured.push(line);
    } catch {
      // not a structured line
    }
  }
}

beforeAll(() => {
  vi.spyOn(console, "info").mockImplementation(capture);
  vi.spyOn(console, "warn").mockImplementation(capture);
});

afterAll(() => {
  vi.restoreAllMocks();
});

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe.skipIf(!process.env.AI_API_KEY)("AI-01 E1 prompt evaluation", () => {
  for (const model of models) {
    it(`evaluates ${model}`, async () => {
      process.env.AI_MODEL = model;
      const rows: Record<string, unknown>[] = [];
      for (const [index, { number, raw }] of CASES.entries()) {
        const started = Date.now();
        captured = [];
        const request = planDraftRequestSchema.parse(raw);
        let draft: PlanDraftDto | null = null;
        let errorCode: string | null = null;
        try {
          draft = await generatePlanDraft("eval", request);
        } catch (error) {
          errorCode = error instanceof AppError ? error.code : String(error);
        }
        const summary = captured.find((line) => line.event === "plan_draft") ?? {};
        const completions = captured.filter((line) => line.event === "ai_completion");
        const uncovered = draft
          ? Object.entries(draft.interestCoverage)
              .filter(([, count]) => count === 0)
              .map(([name]) => name)
          : null;
        rows.push({
          case: number,
          destination: request.destination,
          days: request.days,
          pace: request.pace,
          outcome: errorCode ?? "OK",
          calls: summary.calls ?? completions.length,
          finishReasons: completions.map((line) => line.finishReason),
          dayCountOk: draft ? draft.durationDays === request.days : null,
          proposed: summary.proposedItems ?? null,
          kept: summary.keptItems ?? null,
          notFound: summary.droppedNotFound ?? null,
          tooFar: summary.droppedTooFar ?? null,
          emptyDays: summary.emptyDays ?? null,
          extent: summary.destinationHasExtent ?? null,
          uncovered,
          promptTokens: completions.reduce((sum, line) => sum + Number(line.promptTokens ?? 0), 0),
          completionTokens: completions.reduce(
            (sum, line) => sum + Number(line.completionTokens ?? 0),
            0,
          ),
          durationMs: Date.now() - started,
          destinationMs: summary.destinationMs ?? null,
          aiMs: summary.aiMs ?? null,
          geocodeMs: summary.geocodeMs ?? null,
          // Wave E: which geocoder answered and which model OpenRouter used.
          geocodeSources: summary.geocodeSources ?? null,
          servedModels: completions.map((line) => line.servedModel ?? null),
          dropped: draft?.dropped ?? null,
          draft,
          unavailable: captured.filter((line) => line.event === "ai_provider_unavailable"),
        });
        const wait = DRAFT_INTERVAL_MS - (Date.now() - started);
        if (index < CASES.length - 1 && wait > 0) await sleep(wait);
      }

      await mkdir(outDir, { recursive: true });
      const stamp = new Date().toISOString().replace(/[:.]/g, "-");
      await writeFile(
        path.join(outDir, `${model.replace(/[^\w.-]+/g, "_")}-${stamp}.json`),
        JSON.stringify(rows, null, 2),
      );
      process.stdout.write(
        `\n=== ${model} ===\n` +
          rows
            .map((row) =>
              JSON.stringify(
                Object.fromEntries(
                  Object.entries(row).filter(
                    ([key]) => !["draft", "dropped", "unavailable"].includes(key),
                  ),
                ),
              ),
            )
            .join("\n") +
          "\n",
      );
      expect(rows).toHaveLength(CASES.length);
    });
  }
});
