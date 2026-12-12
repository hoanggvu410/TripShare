import { describe, expect, it } from "vitest";

import {
  checklistProgress,
  createChecklistItemSchema,
  updateChecklistItemSchema,
} from "@/modules/trips/domain/checklist";

describe("checklist validation", () => {
  it("trims text and refuses blank or too long text", () => {
    expect(createChecklistItemSchema.parse({ text: "  Lều  " })).toEqual({ text: "Lều" });
    expect(createChecklistItemSchema.safeParse({ text: "   " }).success).toBe(false);
    expect(createChecklistItemSchema.safeParse({ text: "x".repeat(201) }).success).toBe(false);
    expect(createChecklistItemSchema.safeParse({ text: "x", extra: 1 }).success).toBe(false);
  });

  it("needs at least one change and allows clearing the assignee", () => {
    expect(updateChecklistItemSchema.safeParse({}).success).toBe(false);
    expect(updateChecklistItemSchema.parse({ assigneeId: null })).toEqual({ assigneeId: null });
    expect(updateChecklistItemSchema.parse({ done: true })).toEqual({ done: true });
  });

  it("counts done items", () => {
    expect(checklistProgress([{ done: true }, { done: false }])).toEqual({ done: 1, total: 2 });
  });
});
