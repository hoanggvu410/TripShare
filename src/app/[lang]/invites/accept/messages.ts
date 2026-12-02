import { defineMessages } from "@/shared/i18n/messages";

// Plan 39 §4.4–4.5 (WJ-J2): the invite page's own text. The invite card itself
// (`trips/ui/members/invite-accept.tsx`) belongs to the trips module.

export const invitePageMessages = defineMessages(
  {
    metaTitle: "Join a trip · TripShare",
    incompleteTitle: "This invitation link is incomplete",
    incompleteBody: "Ask the owner for the full link.",
    backToTrips: "Back to your trips",
  },
  {
    metaTitle: "Tham gia chuyến đi · TripShare",
    incompleteTitle: "Link mời này chưa đầy đủ",
    incompleteBody: "Hãy nhờ chủ chuyến đi gửi lại link đầy đủ.",
    backToTrips: "Quay lại chuyến đi của bạn",
  },
);
