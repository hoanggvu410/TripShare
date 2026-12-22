// Trip checklist (2026-12-13): things to prepare or bring, shared by every member of the Trip.
import { z } from "zod";

export const CHECKLIST_TEXT_MAX = 200;
/** Most items one Trip may hold. */
export const CHECKLIST_MAX_ITEMS = 100;

export interface ChecklistItemDto {
  id: string;
  text: string;
  /** A current member, or null (never assigned, or the assignee left the Trip). */
  assigneeId: string | null;
  done: boolean;
  createdBy: string;
  createdAt: string;
}

export const CHECKLIST_ERRORS = {
  CHECKLIST_ITEM_NOT_FOUND: {
    code: "CHECKLIST_ITEM_NOT_FOUND",
    message: "This checklist item no longer exists.",
    status: 404,
  },
  CHECKLIST_FULL: {
    code: "CHECKLIST_FULL",
    message: `A trip checklist holds at most ${CHECKLIST_MAX_ITEMS} items.`,
    status: 422,
  },
  INVALID_ASSIGNEE: {
    code: "INVALID_ASSIGNEE",
    message: "Assign the item to a member of this trip.",
    status: 422,
  },
  NOT_RESOURCE_OWNER: {
    code: "NOT_RESOURCE_OWNER",
    message:
      "Only the person who added this item or the trip owner can change its text or delete it.",
    status: 403,
  },
} as const;

const text = z.string().trim().min(1).max(CHECKLIST_TEXT_MAX);
const assigneeId = z.string().min(1).max(64).nullable();

export const createChecklistItemSchema = z.strictObject({
  text,
  assigneeId: assigneeId.optional(),
});

export const updateChecklistItemSchema = z
  .strictObject({
    text: text.optional(),
    assigneeId: assigneeId.optional(),
    done: z.boolean().optional(),
  })
  .refine(
    (input) => Object.values(input).some((value) => value !== undefined),
    "Change at least one field.",
  );

/** Plan 41 L9: add several items at once (a template). */
export const CHECKLIST_BULK_MAX = 30;
export const createChecklistItemsSchema = z.strictObject({
  texts: z.array(text).min(1).max(CHECKLIST_BULK_MAX),
});

export type CreateChecklistItemInput = z.output<typeof createChecklistItemSchema>;
export type CreateChecklistItemsInput = z.output<typeof createChecklistItemsSchema>;

/** Bỏ các mục trùng nhau và trùng với danh sách sẵn có (không phân biệt hoa thường, khoảng trắng). */
export function newChecklistTexts(existing: readonly string[], texts: readonly string[]): string[] {
  const key = (value: string) => value.replace(/\s+/g, " ").trim().toLocaleLowerCase();
  const seen = new Set(existing.map(key));
  const result: string[] = [];
  for (const value of texts) {
    const k = key(value);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    result.push(value.trim());
  }
  return result;
}
export type UpdateChecklistItemInput = z.output<typeof updateChecklistItemSchema>;

/** Đếm số việc đã xong trong danh sách. */
export function checklistProgress(items: ReadonlyArray<Pick<ChecklistItemDto, "done">>) {
  return { done: items.filter((item) => item.done).length, total: items.length };
}
