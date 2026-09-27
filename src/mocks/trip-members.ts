export type TripMemberRole = "OWNER" | "MEMBER";
export type TripPlanMode = "VIEW" | "EDIT";
export type MemberAvatarTone = "primary" | "yellow" | "coral" | "neutral";

export interface TripMemberRecordMock {
  userId: string;
  name: string;
  nickname: string | null;
  role: TripMemberRole;
  joinedAt: string;
  avatarTone: MemberAvatarTone;
}

export interface TripMembersMock {
  currentUserId: string;
  currentUserRole: TripMemberRole;
  planMode: TripPlanMode;
  members: TripMemberRecordMock[];
}

export const tripMembersMock: TripMembersMock = {
  currentUserId: "hoang",
  currentUserRole: "OWNER",
  planMode: "EDIT",
  members: [
    {
      userId: "hoang",
      name: "Hoang Nguyen",
      nickname: "Hoang",
      role: "OWNER",
      joinedAt: "2027-01-14T09:00:00.000Z",
      avatarTone: "primary",
    },
    {
      userId: "minh",
      name: "Minh Tran",
      nickname: "Minh",
      role: "MEMBER",
      joinedAt: "2027-02-02T10:30:00.000Z",
      avatarTone: "yellow",
    },
    {
      userId: "lan",
      name: "Lan Pham",
      nickname: "Lan",
      role: "MEMBER",
      joinedAt: "2027-02-04T12:15:00.000Z",
      avatarTone: "coral",
    },
    {
      userId: "duc",
      name: "Duc Le",
      nickname: "Duc",
      role: "MEMBER",
      joinedAt: "2027-02-10T08:45:00.000Z",
      avatarTone: "neutral",
    },
    {
      userId: "mai",
      name: "Mai Nguyen",
      nickname: "Mai",
      role: "MEMBER",
      joinedAt: "2027-02-12T15:20:00.000Z",
      avatarTone: "primary",
    },
  ],
};
