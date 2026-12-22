// Plan 41 L4: polls inside a trip ("Which weekend?", "Which hotel?"). Every member may start one
// and vote; the person who started it or the OWNER closes, reopens or deletes it.
import { z } from "zod";

export const POLL_QUESTION_MAX = 200;
export const POLL_OPTION_MAX = 120;
export const POLL_MIN_OPTIONS = 2;
export const POLL_MAX_OPTIONS = 10;
/** Most polls one trip may hold. */
export const POLL_MAX_PER_TRIP = 50;

export interface PollOptionDto {
  id: string;
  label: string;
  /** Current members who chose this option (votes of people who left are not counted). */
  voterIds: string[];
}

export interface PollDto {
  id: string;
  question: string;
  /** True: a member may pick several options. */
  multiple: boolean;
  closed: boolean;
  createdBy: string;
  createdAt: string;
  options: PollOptionDto[];
  /** Options the viewer chose. */
  myOptionIds: string[];
}

export const POLL_ERRORS = {
  POLL_NOT_FOUND: { code: "POLL_NOT_FOUND", message: "This poll no longer exists.", status: 404 },
  POLLS_FULL: {
    code: "POLLS_FULL",
    message: `A trip holds at most ${POLL_MAX_PER_TRIP} polls.`,
    status: 422,
  },
  POLL_CLOSED: { code: "POLL_CLOSED", message: "This poll is closed.", status: 409 },
  INVALID_POLL_OPTION: {
    code: "INVALID_POLL_OPTION",
    message: "Choose options of this poll (one, unless it allows several).",
    status: 422,
  },
  NOT_POLL_OWNER: {
    code: "NOT_POLL_OWNER",
    message: "Only the person who started this poll or the trip owner can change or delete it.",
    status: 403,
  },
} as const;

const optionLabel = z.string().trim().min(1).max(POLL_OPTION_MAX);

export const createPollSchema = z.strictObject({
  question: z.string().trim().min(1).max(POLL_QUESTION_MAX),
  options: z
    .array(optionLabel)
    .min(POLL_MIN_OPTIONS)
    .max(POLL_MAX_OPTIONS)
    .refine(
      (labels) => new Set(labels.map((label) => label.toLocaleLowerCase())).size === labels.length,
      "Options must be different.",
    ),
  multiple: z.boolean().default(false),
});
export type CreatePollInput = z.infer<typeof createPollSchema>;

/** Body of PUT .../polls/[pollId]/vote: the full set of the viewer's choices; [] withdraws. */
export const votePollSchema = z.strictObject({
  optionIds: z.array(z.string().min(1).max(64)).max(POLL_MAX_OPTIONS),
});

export const updatePollSchema = z.strictObject({ closed: z.boolean() });

/** Kiểm tra lựa chọn hợp lệ: thuộc bình chọn, không trùng, chỉ một nếu không cho chọn nhiều. */
export function validPollChoice(
  optionIds: string[],
  pollOptionIds: readonly string[],
  multiple: boolean,
): boolean {
  const unique = new Set(optionIds);
  if (unique.size !== optionIds.length) return false;
  if (!multiple && optionIds.length > 1) return false;
  return optionIds.every((optionId) => pollOptionIds.includes(optionId));
}

/** Tổng số người đã bình chọn (mỗi người tính một lần). */
export function pollVoterCount(poll: Pick<PollDto, "options">): number {
  return new Set(poll.options.flatMap((option) => option.voterIds)).size;
}

/** Các lựa chọn dẫn đầu (nhiều phiếu nhất, ít nhất một phiếu). */
export function leadingOptionIds(poll: Pick<PollDto, "options">): string[] {
  const top = Math.max(0, ...poll.options.map((option) => option.voterIds.length));
  if (top === 0) return [];
  return poll.options.filter((option) => option.voterIds.length === top).map((option) => option.id);
}
