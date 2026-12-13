// Plan 40 K2 (K-D3, K-D4): one "like" per member per saved place. Votes are read through their own
// API, so `PlaceDto` and the realtime plan room stay unchanged.

export interface PlaceVoteSummary {
  placeId: string;
  count: number;
  /** True when the viewer has voted for this place. */
  mine: boolean;
  /** Current members who voted, oldest vote first. */
  voterIds: string[];
}

/** Votes per place id; places without a vote are absent. */
export type PlaceVotesDto = Record<string, PlaceVoteSummary>;

/** Tổng hợp phiếu bầu theo địa điểm từ danh sách phiếu (đã sắp theo thời gian). */
export function summarizePlaceVotes(
  votes: ReadonlyArray<{ placeId: string; userId: string }>,
  viewerId: string,
): PlaceVotesDto {
  const summary: PlaceVotesDto = {};
  for (const vote of votes) {
    const entry = (summary[vote.placeId] ??= {
      placeId: vote.placeId,
      count: 0,
      mine: false,
      voterIds: [],
    });
    entry.count += 1;
    entry.voterIds.push(vote.userId);
    if (vote.userId === viewerId) entry.mine = true;
  }
  return summary;
}

/** Phiếu bầu của một địa điểm, không có thì là 0. */
export function placeVoteSummary(votes: PlaceVotesDto, placeId: string): PlaceVoteSummary {
  return votes[placeId] ?? { placeId, count: 0, mine: false, voterIds: [] };
}

/** Sắp địa điểm theo số phiếu giảm dần, giữ nguyên thứ tự cũ khi bằng phiếu. */
export function sortPlacesByVotes<T extends { id: string }>(
  places: readonly T[],
  votes: PlaceVotesDto,
): T[] {
  return places
    .map((place, index) => ({ place, index, count: votes[place.id]?.count ?? 0 }))
    .sort((a, b) => b.count - a.count || a.index - b.index)
    .map(({ place }) => place);
}

/** Thêm hoặc bỏ phiếu của người xem trên bản tóm tắt (cập nhật lạc quan ở giao diện). */
export function togglePlaceVote(
  votes: PlaceVotesDto,
  placeId: string,
  viewerId: string,
  vote: boolean,
): PlaceVotesDto {
  const current = placeVoteSummary(votes, placeId);
  if (current.mine === vote) return votes;
  const voterIds = vote
    ? [...current.voterIds, viewerId]
    : current.voterIds.filter((id) => id !== viewerId);
  const next = { ...votes };
  if (voterIds.length === 0) delete next[placeId];
  else next[placeId] = { placeId, count: voterIds.length, mine: vote, voterIds };
  return next;
}
