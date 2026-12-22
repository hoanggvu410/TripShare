import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { PollDto } from "@/modules/trips/domain/poll";
import { TripPolls } from "@/modules/trips/ui/polls/trip-polls";
import { LocaleProvider } from "@/shared/i18n/locale-provider";

const members = [
  { userId: "me", name: "An" },
  { userId: "other", name: "Bình" },
];

// Tạo bình chọn mẫu.
function poll(overrides: Partial<PollDto> = {}): PollDto {
  return {
    id: "p1",
    question: "Which weekend?",
    multiple: false,
    closed: false,
    createdBy: "other",
    createdAt: "2026-12-22T00:00:00.000Z",
    options: [
      { id: "o1", label: "10–11 May", voterIds: ["other"] },
      { id: "o2", label: "17–18 May", voterIds: [] },
    ],
    myOptionIds: [],
    ...overrides,
  };
}

// Giả lập fetch trả về một JSON.
function respondWith(body: unknown, status = 200) {
  const mock = vi.fn(async () => ({
    ok: status < 400,
    status,
    json: async () => body,
  }));
  vi.stubGlobal("fetch", mock);
  return mock;
}

afterEach(() => vi.unstubAllGlobals());

describe("TripPolls", () => {
  it("votes for an option and shows the new counts", async () => {
    const voted = poll({
      options: [
        { id: "o1", label: "10–11 May", voterIds: ["other"] },
        { id: "o2", label: "17–18 May", voterIds: ["me"] },
      ],
      myOptionIds: ["o2"],
    });
    const fetchMock = respondWith(voted);
    render(
      <TripPolls
        tripId="t1"
        currentUserId="me"
        isOwner={false}
        members={members}
        initialPolls={[poll()]}
      />,
    );
    expect(screen.getByText(/Started by Bình · Pick one · 1 person voted/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Close poll" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /17–18 May/ }));
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/trips/t1/polls/p1/vote",
      expect.objectContaining({ method: "PUT", body: JSON.stringify({ optionIds: ["o2"] }) }),
    );
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /17–18 May/ })).toHaveAttribute(
        "aria-pressed",
        "true",
      ),
    );
    expect(screen.getByText(/2 people voted/)).toBeInTheDocument();
  });

  it("creates a poll with the filled options only", async () => {
    const fetchMock = respondWith(
      poll({ id: "p2", question: "Where to eat?", createdBy: "me" }),
      201,
    );
    render(
      <TripPolls
        tripId="t1"
        currentUserId="me"
        isOwner={false}
        members={members}
        initialPolls={[]}
      />,
    );
    expect(screen.getByText("No polls yet.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Start a poll" }));
    await userEvent.type(screen.getByLabelText("Question"), "Where to eat?");
    await userEvent.type(screen.getByLabelText("Option 1"), "Phở");
    await userEvent.type(screen.getByLabelText("Option 2"), "Bún chả");
    await userEvent.click(screen.getByRole("button", { name: "Add option" }));
    await userEvent.click(screen.getByLabelText("People may pick more than one"));
    await userEvent.click(screen.getByRole("button", { name: "Create poll" }));
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/trips/t1/polls",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          question: "Where to eat?",
          options: ["Phở", "Bún chả"],
          multiple: true,
        }),
      }),
    );
    expect(await screen.findByRole("heading", { name: "Where to eat?" })).toBeInTheDocument();
  });

  it("lets the owner close a poll, which then refuses votes", async () => {
    respondWith(poll({ closed: true }));
    render(
      <TripPolls
        tripId="t1"
        currentUserId="me"
        isOwner
        members={members}
        initialPolls={[poll()]}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Close poll" }));
    expect(await screen.findByText("Closed")).toBeInTheDocument();
    const options = within(screen.getByRole("list", { name: "Which weekend?" }));
    expect(options.getByRole("button", { name: /10–11 May/ })).toBeDisabled();
    expect(options.getByText("Leading")).toBeInTheDocument();
  });

  it("shows the server's refusal in Vietnamese", async () => {
    respondWith({ error: { code: "POLL_CLOSED", message: "This poll is closed." } }, 409);
    render(
      <LocaleProvider locale="vi">
        <TripPolls
          tripId="t1"
          currentUserId="me"
          isOwner={false}
          members={members}
          initialPolls={[poll()]}
        />
      </LocaleProvider>,
    );
    await userEvent.click(screen.getByRole("button", { name: /10–11 May/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Bình chọn này đã đóng.");
  });
});
