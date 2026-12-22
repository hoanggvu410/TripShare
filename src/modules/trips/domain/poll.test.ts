import { describe, expect, it } from "vitest";

import {
  createPollSchema,
  leadingOptionIds,
  pollVoterCount,
  validPollChoice,
  votePollSchema,
} from "@/modules/trips/domain/poll";

describe("trip polls", () => {
  it("validates a new poll", () => {
    expect(
      createPollSchema.parse({ question: " Which weekend? ", options: ["10–11 May", "17–18 May"] }),
    ).toEqual({ question: "Which weekend?", options: ["10–11 May", "17–18 May"], multiple: false });
    expect(createPollSchema.safeParse({ question: "Q", options: ["Only one"] }).success).toBe(
      false,
    );
    expect(createPollSchema.safeParse({ question: "Q", options: ["Same", "same"] }).success).toBe(
      false,
    );
    expect(
      createPollSchema.safeParse({ question: "Q", options: Array.from({ length: 11 }, String) })
        .success,
    ).toBe(false);
    expect(votePollSchema.safeParse({ optionIds: [] }).success).toBe(true);
  });

  it("accepts only options of the poll, one unless several are allowed", () => {
    const ids = ["a", "b", "c"];
    expect(validPollChoice(["a"], ids, false)).toBe(true);
    expect(validPollChoice([], ids, false)).toBe(true);
    expect(validPollChoice(["a", "b"], ids, false)).toBe(false);
    expect(validPollChoice(["a", "b"], ids, true)).toBe(true);
    expect(validPollChoice(["a", "a"], ids, true)).toBe(false);
    expect(validPollChoice(["z"], ids, true)).toBe(false);
  });

  it("counts voters once and finds the leaders", () => {
    const poll = {
      options: [
        { id: "a", label: "A", voterIds: ["u1", "u2"] },
        { id: "b", label: "B", voterIds: ["u1", "u3"] },
        { id: "c", label: "C", voterIds: [] },
      ],
    };
    expect(pollVoterCount(poll)).toBe(3);
    expect(leadingOptionIds(poll)).toEqual(["a", "b"]);
    expect(leadingOptionIds({ options: [{ id: "a", label: "A", voterIds: [] }] })).toEqual([]);
  });
});
