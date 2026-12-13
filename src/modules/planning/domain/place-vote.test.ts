import { describe, expect, it } from "vitest";

import {
  placeVoteSummary,
  sortPlacesByVotes,
  summarizePlaceVotes,
  togglePlaceVote,
} from "@/modules/planning/domain/place-vote";

describe("place votes", () => {
  it("counts votes per place and marks the viewer's own", () => {
    const votes = summarizePlaceVotes(
      [
        { placeId: "p1", userId: "u1" },
        { placeId: "p1", userId: "u2" },
        { placeId: "p2", userId: "u2" },
      ],
      "u1",
    );
    expect(votes.p1).toEqual({ placeId: "p1", count: 2, mine: true, voterIds: ["u1", "u2"] });
    expect(votes.p2).toEqual({ placeId: "p2", count: 1, mine: false, voterIds: ["u2"] });
    expect(placeVoteSummary(votes, "p3")).toEqual({
      placeId: "p3",
      count: 0,
      mine: false,
      voterIds: [],
    });
  });

  it("sorts by votes, keeping the original order on a tie", () => {
    const places = [{ id: "a" }, { id: "b" }, { id: "c" }, { id: "d" }];
    const votes = summarizePlaceVotes(
      [
        { placeId: "c", userId: "u1" },
        { placeId: "c", userId: "u2" },
        { placeId: "b", userId: "u1" },
        { placeId: "d", userId: "u1" },
      ],
      "u1",
    );
    expect(sortPlacesByVotes(places, votes).map((place) => place.id)).toEqual(["c", "b", "d", "a"]);
  });

  it("toggles the viewer's vote and drops a place that has no votes left", () => {
    const start = summarizePlaceVotes([{ placeId: "p1", userId: "u2" }], "u1");
    const voted = togglePlaceVote(start, "p1", "u1", true);
    expect(voted.p1).toEqual({ placeId: "p1", count: 2, mine: true, voterIds: ["u2", "u1"] });
    expect(togglePlaceVote(voted, "p1", "u1", true)).toBe(voted);
    const unvoted = togglePlaceVote(voted, "p1", "u1", false);
    expect(unvoted.p1).toEqual({ placeId: "p1", count: 1, mine: false, voterIds: ["u2"] });
    expect(togglePlaceVote(togglePlaceVote({}, "p9", "u1", true), "p9", "u1", false)).toEqual({});
  });
});
