import type { PlanItemDraft, PlanItemEditorFocus } from "@/modules/planning/ui/plan-item-editor";

/** Key of the trip-wide notes among the note drafts; every other key is a day id. */
export const TRIP_NOTES_KEY = "trip";

/** A note being typed. It reaches the shared plan when the field loses focus. */
export interface NoteDraft {
  /** The saved note when typing started, to notice that someone else changed it meanwhile. */
  base: string;
  text: string;
}

export type NoteDrafts = Readonly<Record<string, NoteDraft>>;

export interface EditorState {
  itemId: string;
  focus: PlanItemEditorFocus;
  /** The stop when Edit opened; Save writes only what differs from it. */
  original: {
    placeId: string;
    startTime: string | null;
    notes: string | null;
    dayId: string;
    index: number;
  };
  draft: PlanItemDraft;
  error: string | null;
}

export interface PlanSessionState {
  selectedDayId: string | undefined;
  editor: EditorState | null;
  noteDrafts: NoteDrafts;
  /** Text typed for a day that was gone when the plan came back; shown so it can be copied. */
  orphanedNote: string | null;
}

/**
 * What one person has open and typed but not saved. The live plan unmounts whenever the room
 * reconnects (a network drop, or a date change that recreates the room), so this outlives it.
 */
export interface PlanSession {
  read: () => PlanSessionState;
  update: (change: Partial<PlanSessionState>) => void;
  subscribe: (listener: () => void) => () => void;
}

/** Tạo nơi giữ phần đang gõ dở qua các lần kết nối lại. */
export function createPlanSession(): PlanSession {
  let state: PlanSessionState = {
    selectedDayId: undefined,
    editor: null,
    noteDrafts: {},
    orphanedNote: null,
  };
  const listeners = new Set<() => void>();
  return {
    read: () => state,
    update: (change) => {
      state = { ...state, ...change };
      listeners.forEach((listener) => listener());
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/** Gộp ghi chú đang gõ với bản đã lưu, để không mất chữ của ai khi hai người cùng sửa. */
export function mergeNote({ base, text }: NoteDraft, saved: string): string {
  const mine = text.trim();
  if (saved === base || saved === mine || !saved) return mine;
  if (mine === base) return saved;
  // Both added to the same note: keep the saved one and append only what was typed here.
  const added = base && mine.startsWith(base) ? mine.slice(base.length).trim() : mine;
  return added ? `${saved}\n${added}` : saved;
}
