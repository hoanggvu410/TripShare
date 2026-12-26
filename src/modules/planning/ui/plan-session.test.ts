import { describe, expect, it } from "vitest";

import { mergeNote } from "@/modules/planning/ui/plan-session";

describe("mergeNote", () => {
  it.each([
    ["nobody else changed it", "a", "a b", "a", "a b"],
    ["clearing an unchanged note", "a", "", "a", ""],
    ["someone else wrote in an empty note", "", "mine", "theirs", "theirs\nmine"],
    ["both added to the same note", "a", "a mine", "a theirs", "a theirs\nmine"],
    ["both rewrote the note", "a", "mine", "theirs", "theirs\nmine"],
    ["both wrote the same", "", "same", "same", "same"],
    ["only the other person changed it", "a", "a", "theirs", "theirs"],
    ["the other person cleared it", "a", "a mine", "", "a mine"],
    ["I cleared it while someone else changed it", "a", "", "theirs", "theirs"],
  ])("%s", (_name, base, text, saved, expected) => {
    expect(mergeNote({ base, text }, saved)).toBe(expected);
  });
});
