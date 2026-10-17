import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { InviteLinkButton } from "@/components/members/member-actions";
import {
  InviteMemberDialog,
  MemberCard,
  MembersToolbar,
} from "@/components/members/member-management";
import { tripMembersMock } from "@/mocks/trip-members";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

afterEach(() => vi.unstubAllGlobals());

describe("Member management", () => {
  it("opens the frontend-only invite flow and keeps link generation disabled", async () => {
    const user = userEvent.setup();
    render(<InviteMemberDialog tripName="Japan Spring 2027" />);

    await user.click(screen.getByRole("button", { name: "Invite members" }));

    expect(screen.getByRole("dialog", { name: "Invite companions" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Create invitation link" })).toBeDisabled();
  });

  it("never exposes a remove action for the owner", () => {
    render(
      <MemberCard
        member={tripMembersMock.members[0]}
        currentUserId={tripMembersMock.currentUserId}
        viewerRole="OWNER"
        planMode="EDIT"
      />,
    );

    expect(screen.queryByRole("button", { name: /Remove Hoang Nguyen/ })).not.toBeInTheDocument();
    expect(screen.getByLabelText("Cannot remove the owner")).toBeInTheDocument();
  });

  it("marks the current member role filter without relying on color", () => {
    render(
      <MembersToolbar
        action="/trips/japan-spring-2027/members"
        query=""
        activeFilter="member"
        options={[
          { value: "all", label: "All", count: 5, href: "/members" },
          { value: "member", label: "Members", count: 4, href: "/members?role=member" },
        ]}
      />,
    );

    expect(screen.getByRole("link", { name: "Members (4)" })).toHaveAttribute(
      "aria-current",
      "true",
    );
    expect(screen.getByRole("link", { name: "All (5)" })).not.toHaveAttribute("aria-current");
  });

  it("creates a real reusable invite link through the trip API", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(
        JSON.stringify({ inviteUrl: "https://tripshare.test/invites/accept?token=abc" }),
        {
          status: 201,
          headers: { "content-type": "application/json" },
        },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    render(<InviteLinkButton tripId="trip-1" />);
    await user.click(screen.getByRole("button", { name: "Create invitation link" }));

    expect(await screen.findByRole("textbox", { name: "Trip invitation link" })).toHaveValue(
      "https://tripshare.test/invites/accept?token=abc",
    );
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/trips/trip-1/invites", { method: "POST" });
    expect(screen.getByRole("button", { name: "Copy" })).toBeEnabled();
  });
});
