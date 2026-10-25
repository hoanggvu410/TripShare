// Keeps the request and the latest draft across a reload (plan 29 §6.4, D5: never stored on the
// server). Every storage access is guarded: private mode or a full quota must not break the page.
import {
  planDraftRequestSchema,
  type PlanDraftDto,
  type PlanDraftRequest,
} from "@/modules/community/domain/plan-draft";
import { isPlanDraftDto } from "@/modules/community/ui/draft/plan-draft-api";

export const PLAN_DRAFT_STORAGE_KEY = "tripshare-plan-draft";

export interface StoredPlanDraft {
  request: PlanDraftRequest;
  draft: PlanDraftDto | null;
}

function storage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

/** The saved request and draft, or null when nothing valid is stored. */
export function loadStoredPlanDraft(): StoredPlanDraft | null {
  let raw: string | null = null;
  try {
    raw = storage()?.getItem(PLAN_DRAFT_STORAGE_KEY) ?? null;
  } catch {
    return null;
  }
  if (!raw) return null;

  try {
    const value = JSON.parse(raw) as { request?: unknown; draft?: unknown } | null;
    const request = planDraftRequestSchema.safeParse(value?.request);
    if (!request.success) return null;
    return { request: request.data, draft: isPlanDraftDto(value?.draft) ? value.draft : null };
  } catch {
    return null;
  }
}

export function storePlanDraft(value: StoredPlanDraft): void {
  try {
    storage()?.setItem(PLAN_DRAFT_STORAGE_KEY, JSON.stringify(value));
  } catch {
    // The draft still works for this visit; only the reload copy is lost.
  }
}

export function clearStoredPlanDraft(): void {
  try {
    storage()?.removeItem(PLAN_DRAFT_STORAGE_KEY);
  } catch {
    // Best-effort cleanup only.
  }
}
