import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { LocaleProvider } from "@/shared/i18n/locale-provider";

const { resolveCurrentUser, redirect } = vi.hoisted(() => ({
  resolveCurrentUser: vi.fn(),
  redirect: vi.fn(),
}));

vi.mock("@/modules/identity/session", () => ({ resolveCurrentUser }));
vi.mock("@/modules/trips/ui/members/invite-accept", () => ({
  InviteAccept: () => <p>invite card</p>,
}));
vi.mock("next/navigation", () => ({ redirect, usePathname: () => "/invites/accept" }));

import AcceptInvitePage, { generateMetadata } from "@/app/[lang]/invites/accept/page";

const user = { id: "user-1", name: "Linh", email: "linh@example.com", image: null };

describe("AcceptInvitePage", () => {
  it("explains an incomplete link in Vietnamese (plan 39 §4.4, WJ-J2)", async () => {
    resolveCurrentUser.mockResolvedValue(user);
    const params = Promise.resolve({ lang: "vi" });

    expect((await generateMetadata({ params })).title).toBe("Tham gia chuyến đi · TripShare");
    render(
      <LocaleProvider locale="vi">
        {await AcceptInvitePage({ params, searchParams: Promise.resolve({}) })}
      </LocaleProvider>,
    );

    const main = screen.getByRole("main");
    expect(within(main).getByRole("heading", { level: 1 })).toHaveTextContent(
      "Link mời này chưa đầy đủ",
    );
    expect(within(main).getByText("Hãy nhờ chủ chuyến đi gửi lại link đầy đủ.")).toBeVisible();
    expect(within(main).getByRole("link", { name: "Quay lại chuyến đi của bạn" })).toHaveAttribute(
      "href",
      "/trips",
    );
    expect(main.textContent).not.toMatch(/\b(This|invitation|Ask|owner|Back|your|trips)\b/);
  });

  it("keeps English and the invite card under en", async () => {
    resolveCurrentUser.mockResolvedValue(user);
    const params = Promise.resolve({ lang: "en" });

    expect((await generateMetadata({ params })).title).toBe("Join a trip · TripShare");
    render(await AcceptInvitePage({ params, searchParams: Promise.resolve({ token: "abc" }) }));
    expect(screen.getByText("invite card")).toBeInTheDocument();
  });

  it("sends a signed-out visitor to sign in with the invite as the return path", async () => {
    resolveCurrentUser.mockResolvedValue(null);
    redirect.mockImplementation(() => {
      throw new Error("NEXT_REDIRECT");
    });
    await expect(
      AcceptInvitePage({
        params: Promise.resolve({ lang: "vi" }),
        searchParams: Promise.resolve({ token: "abc" }),
      }),
    ).rejects.toThrow("NEXT_REDIRECT");
    expect(redirect).toHaveBeenCalledWith("/login?callbackUrl=%2Finvites%2Faccept%3Ftoken%3Dabc");
  });
});
