import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AssistantStreamEvent } from "@/modules/community/domain/assistant";
import { AssistantLauncher } from "@/modules/community/ui/assistant/assistant-launcher";
import { assistantMessages } from "@/modules/community/ui/assistant/messages";
import { findEnglishLeft } from "@/modules/community/ui/i18n.fixture";
import { LocaleProvider } from "@/shared/i18n/locale-provider";

const fetchMock = vi.fn<typeof fetch>();
const SIGN_IN = "/login?callbackUrl=%2Fdiscover";

const encoder = new TextEncoder();
const line = (event: AssistantStreamEvent) => `${JSON.stringify(event)}\n`;

function ndjsonResponse(...events: AssistantStreamEvent[]): Response {
  return new Response(events.map(line).join(""), {
    status: 200,
    headers: { "content-type": "application/x-ndjson" },
  });
}

/** A reply the test feeds by hand; aborting the request errors the stream like a browser does. */
function liveReply() {
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({
    start(started) {
      controller = started;
    },
  });
  let signal: AbortSignal | undefined;
  fetchMock.mockImplementationOnce(async (_input, init) => {
    signal = init?.signal ?? undefined;
    signal?.addEventListener("abort", () => {
      controller.error(new DOMException("The operation was aborted.", "AbortError"));
    });
    return new Response(body, { status: 200, headers: { "content-type": "application/x-ndjson" } });
  });
  return {
    push: (event: AssistantStreamEvent) => controller.enqueue(encoder.encode(line(event))),
    end: () => controller.close(),
    signal: () => signal,
  };
}

function errorResponse(status: number, code: string, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify({ error: { code, message: `${code} from the server.` } }), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

function sentMessages(call = 0): Array<{ role: string; content: string }> {
  return JSON.parse(String(fetchMock.mock.calls[call]?.[1]?.body)).messages;
}

async function openPanel(user: ReturnType<typeof userEvent.setup>) {
  render(<AssistantLauncher signedIn signInHref={SIGN_IN} />);
  await user.click(screen.getByRole("button", { name: "Ask TripShare" }));
  return screen.findByRole("dialog", { name: "TripShare assistant" });
}

// The trip list the panel loads on open (F2); `fetchMock` sees only the other requests.
let trips: unknown = [];
const tripsRequests = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  tripsRequests.mockReset();
  trips = [];
  vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input) === "/api/v1/trips") {
      tripsRequests();
      return Promise.resolve(
        trips instanceof Response ? trips : new Response(JSON.stringify(trips), { status: 200 }),
      );
    }
    return fetchMock(input, init);
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("AssistantLauncher", () => {
  it("sends signed-out visitors to sign-in", () => {
    render(<AssistantLauncher signedIn={false} signInHref={SIGN_IN} />);

    expect(screen.getByRole("link", { name: "Ask TripShare" })).toHaveAttribute("href", SIGN_IN);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("opens a panel with the notice and suggested questions", async () => {
    const dialog = await openPanel(userEvent.setup());

    expect(
      within(dialog).getByText(
        "AI can make mistakes. Check opening hours and prices before you go.",
      ),
    ).toBeVisible();
    expect(within(dialog).getByRole("list", { name: "Suggested questions" })).toBeVisible();
    expect(within(dialog).getByRole("button", { name: "New chat" })).toBeVisible();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("AssistantPanel conversation", () => {
  it("sends a suggested question and shows the reply as it streams, hiding half-written markers", async () => {
    const user = userEvent.setup();
    const reply = liveReply();
    const dialog = await openPanel(user);

    await user.click(within(dialog).getByRole("button", { name: "What should I eat in Hội An?" }));

    expect(sentMessages()).toEqual([{ role: "user", content: "What should I eat in Hội An?" }]);
    expect(within(dialog).getByRole("status", { name: "Assistant is typing" })).toBeVisible();

    reply.push({ type: "delta", text: "Try cao lầu, then visit [[Chợ H" });
    await waitFor(() => expect(within(dialog).getByText(/Try cao lầu, then visit/)).toBeVisible());
    expect(within(dialog).queryByText(/\[\[/)).not.toBeInTheDocument();
    expect(within(dialog).queryByText(/Chợ H/)).not.toBeInTheDocument();

    reply.push({ type: "delta", text: "ội An|Hội An]] today." });
    await waitFor(() =>
      expect(within(dialog).getByText("Try cao lầu, then visit Chợ Hội An today.")).toBeVisible(),
    );
    reply.push({
      type: "places",
      places: [
        {
          name: "Chợ Hội An",
          address: "Trần Phú, Hội An",
          latitude: 15.88,
          longitude: 108.33,
          category: "market",
          mapUrl:
            "https://www.openstreetmap.org/?mlat=15.880000&mlon=108.330000#map=17/15.880000/108.330000",
        },
      ],
    });
    reply.push({ type: "done" });
    reply.end();

    const places = await within(dialog).findByRole("list", { name: "Places mentioned" });
    expect(within(places).getByText("Chợ Hội An")).toBeVisible();
    expect(within(places).getByText("Trần Phú, Hội An")).toBeVisible();
    const link = within(places).getByRole("link", { name: "Open Chợ Hội An on the map" });
    expect(link).toHaveAttribute("href", expect.stringContaining("openstreetmap.org"));
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    // Wave E (plan 34 E-D9): attribution under the cards.
    expect(within(dialog).getByText(/© OpenStreetMap contributors/)).toBeVisible();
    expect(within(dialog).getByRole("link", { name: "LocationIQ.com" })).toHaveAttribute(
      "href",
      "https://locationiq.com",
    );
    await waitFor(() =>
      expect(within(dialog).queryByRole("status", { name: "Assistant is typing" })).toBeNull(),
    );
  });

  it("sends with Enter, breaks the line with Shift+Enter and ignores Enter while composing", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(ndjsonResponse({ type: "done" }));
    const dialog = await openPanel(user);
    const box = within(dialog).getByRole("textbox", { name: "Message" });

    await user.type(box, "Hi{Shift>}{Enter}{/Shift}there");
    expect(box).toHaveValue("Hi\nthere");
    fireEvent.keyDown(box, { key: "Enter", isComposing: true });
    expect(fetchMock).not.toHaveBeenCalled();

    await user.keyboard("{Enter}");

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(sentMessages()).toEqual([{ role: "user", content: "Hi\nthere" }]);
    expect(box).toHaveValue("");
  });

  it("does not send an empty message and shows a counter near the limit", async () => {
    const user = userEvent.setup();
    const dialog = await openPanel(user);
    const send = within(dialog).getByRole("button", { name: "Send" });
    expect(send).toBeDisabled();

    fireEvent.change(within(dialog).getByRole("textbox", { name: "Message" }), {
      target: { value: "x".repeat(950) },
    });

    expect(within(dialog).getByText("950/1000")).toBeVisible();
    expect(send).toBeEnabled();
  });

  it("sends at most the last ten messages", async () => {
    const user = userEvent.setup();
    fetchMock.mockImplementation(async () =>
      ndjsonResponse({ type: "delta", text: "ok" }, { type: "done" }),
    );
    const dialog = await openPanel(user);
    const box = within(dialog).getByRole("textbox", { name: "Message" });

    for (let turn = 1; turn <= 7; turn += 1) {
      await user.type(box, `question ${turn}{Enter}`);
      await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(turn));
      await waitFor(() => expect(within(dialog).getAllByText("ok")).toHaveLength(turn));
    }

    const last = sentMessages(6);
    expect(last).toHaveLength(10);
    expect(last.at(-1)).toEqual({ role: "user", content: "question 7" });
  });

  it("Stop keeps what arrived and marks it stopped", async () => {
    const user = userEvent.setup();
    const reply = liveReply();
    const dialog = await openPanel(user);
    await user.type(within(dialog).getByRole("textbox", { name: "Message" }), "Tell me{Enter}");
    reply.push({ type: "delta", text: "Partial answer" });
    await within(dialog).findByText("Partial answer");

    await user.click(within(dialog).getByRole("button", { name: "Stop" }));

    expect(reply.signal()?.aborted).toBe(true);
    expect(await within(dialog).findByText("Stopped")).toBeVisible();
    expect(within(dialog).getByText("Partial answer")).toBeVisible();
    expect(within(dialog).getByRole("button", { name: "Send" })).toBeVisible();
  });

  it("New chat clears the conversation and cancels a running reply", async () => {
    const user = userEvent.setup();
    const reply = liveReply();
    const dialog = await openPanel(user);
    await user.type(within(dialog).getByRole("textbox", { name: "Message" }), "First{Enter}");
    reply.push({ type: "delta", text: "Answer" });
    await within(dialog).findByText("Answer");

    await user.click(within(dialog).getByRole("button", { name: "New chat" }));

    expect(reply.signal()?.aborted).toBe(true);
    expect(within(dialog).queryByText("Answer")).not.toBeInTheDocument();
    expect(within(dialog).queryByText("First")).not.toBeInTheDocument();
    expect(within(dialog).getByRole("list", { name: "Suggested questions" })).toBeVisible();
  });

  it("closing the panel throws the conversation away; reopening starts empty", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(
      ndjsonResponse({ type: "delta", text: "Hello!" }, { type: "done" }),
    );
    const dialog = await openPanel(user);
    await user.type(within(dialog).getByRole("textbox", { name: "Message" }), "Hi{Enter}");
    await within(dialog).findByText("Hello!");

    await user.click(within(dialog).getByRole("button", { name: "Close panel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await user.click(screen.getByRole("button", { name: "Ask TripShare" }));

    const reopened = await screen.findByRole("dialog", { name: "TripShare assistant" });
    expect(within(reopened).queryByText("Hello!")).not.toBeInTheDocument();
    expect(within(reopened).getByRole("list", { name: "Suggested questions" })).toBeVisible();
  });

  it("keeps nothing in the browser storage", async () => {
    const user = userEvent.setup();
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    fetchMock.mockResolvedValue(
      ndjsonResponse({ type: "delta", text: "Hello!" }, { type: "done" }),
    );
    const dialog = await openPanel(user);
    await user.type(within(dialog).getByRole("textbox", { name: "Message" }), "Hi{Enter}");
    await within(dialog).findByText("Hello!");

    expect(setItem).not.toHaveBeenCalled();
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
  });
});

describe("AssistantPanel errors", () => {
  it("explains a rate limit with the wait in minutes, and retries the same question", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(errorResponse(429, "RATE_LIMITED", { "retry-after": "1200" }));
    fetchMock.mockResolvedValueOnce(
      ndjsonResponse({ type: "delta", text: "Now it works." }, { type: "done" }),
    );
    const dialog = await openPanel(user);
    await user.type(
      within(dialog).getByRole("textbox", { name: "Message" }),
      "Where to go?{Enter}",
    );

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "You've reached the assistant limit. Try again in 20 minutes.",
    );
    await user.click(within(dialog).getByRole("button", { name: "Retry" }));

    expect(await within(dialog).findByText("Now it works.")).toBeVisible();
    expect(sentMessages(1)).toEqual([{ role: "user", content: "Where to go?" }]);
    expect(within(dialog).queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows the unavailable and signed-out messages", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(errorResponse(503, "AI_UNAVAILABLE"));
    fetchMock.mockResolvedValueOnce(errorResponse(401, "AUTH_REQUIRED"));
    const dialog = await openPanel(user);
    const box = within(dialog).getByRole("textbox", { name: "Message" });

    await user.type(box, "One{Enter}");
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "The assistant is unavailable right now. Try again later.",
    );
    await user.click(within(dialog).getByRole("button", { name: "New chat" }));

    await user.type(box, "Two{Enter}");
    const alert = await within(dialog).findByRole("alert");
    expect(alert).toHaveTextContent("Your session has ended. Sign in again.");
    expect(within(alert).getByRole("link", { name: "Sign in" })).toHaveAttribute("href", SIGN_IN);
  });

  it("keeps the part of the answer that arrived before an error event", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(
      ndjsonResponse(
        { type: "delta", text: "Half an answ" },
        {
          type: "error",
          code: "AI_UNAVAILABLE",
          message: "The assistant stopped unexpectedly. Try again.",
        },
      ),
    );
    const dialog = await openPanel(user);
    await user.type(within(dialog).getByRole("textbox", { name: "Message" }), "Hi{Enter}");

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "The assistant stopped unexpectedly. Try again.",
    );
    expect(within(dialog).getByText("Half an answ")).toBeVisible();
    expect(within(dialog).getByRole("button", { name: "Retry" })).toBeEnabled();
  });

  it("explains a network failure", async () => {
    const user = userEvent.setup();
    fetchMock.mockRejectedValue(new TypeError("offline"));
    const dialog = await openPanel(user);
    await user.type(within(dialog).getByRole("textbox", { name: "Message" }), "Hi{Enter}");

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Something went wrong. Try again.",
    );
  });
});

describe("AssistantPanel with a trip", () => {
  const TRIPS = [
    { id: "t1", name: "Hội An weekend", destination: "Hội An", role: "OWNER", planMode: "EDIT" },
    { id: "t2", name: "Sa Pa", destination: "Lào Cai", role: "MEMBER", planMode: "VIEW" },
  ];
  const PLACE = {
    name: "Chợ Hội An",
    address: "Trần Phú",
    latitude: 15.88,
    longitude: 108.33,
    category: "market",
    mapUrl: "https://www.openstreetmap.org/?mlat=15.88&mlon=108.33#map=17/15.88/108.33",
  };

  it("loads the trips once per opening and starts with no trip", async () => {
    trips = TRIPS;
    const user = userEvent.setup();
    const dialog = await openPanel(user);

    const select = await within(dialog).findByRole("combobox", { name: "Trip" });
    expect(select).toHaveValue("");
    expect(tripsRequests).toHaveBeenCalledTimes(1);

    await user.click(within(dialog).getByRole("button", { name: "Close panel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await user.click(screen.getByRole("button", { name: "Ask TripShare" }));
    await screen.findByRole("combobox", { name: "Trip" });
    expect(tripsRequests).toHaveBeenCalledTimes(2);
  });

  it("keeps chatting when the trip list fails", async () => {
    trips = new Response("{}", { status: 500 });
    fetchMock.mockResolvedValue(
      ndjsonResponse({ type: "delta", text: "Hello!" }, { type: "done" }),
    );
    const user = userEvent.setup();
    const dialog = await openPanel(user);

    expect(await within(dialog).findByText("Couldn't load your trips.")).toBeVisible();
    await user.type(within(dialog).getByRole("textbox", { name: "Message" }), "Hi{Enter}");
    expect(await within(dialog).findByText("Hello!")).toBeVisible();
    expect(sentMessages()).toEqual([{ role: "user", content: "Hi" }]);
  });

  it("sends the picked trip's id and clears the conversation when the trip changes", async () => {
    trips = TRIPS;
    fetchMock.mockResolvedValue(
      ndjsonResponse({ type: "delta", text: "Answer" }, { type: "done" }),
    );
    const user = userEvent.setup();
    const dialog = await openPanel(user);
    const select = await within(dialog).findByRole("combobox", { name: "Trip" });

    await user.selectOptions(select, "t1");
    await user.type(
      within(dialog).getByRole("textbox", { name: "Message" }),
      "Review my plan{Enter}",
    );
    await within(dialog).findByText("Answer");
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toEqual({
      tripId: "t1",
      messages: [{ role: "user", content: "Review my plan" }],
    });

    await user.selectOptions(select, "t2");

    expect(within(dialog).queryByText("Answer")).not.toBeInTheDocument();
    expect(within(dialog).getByRole("list", { name: "Suggested questions" })).toBeVisible();
    await user.type(within(dialog).getByRole("textbox", { name: "Message" }), "Again{Enter}");
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(JSON.parse(String(fetchMock.mock.calls[1]?.[1]?.body)).tripId).toBe("t2");

    await user.selectOptions(select, "");
    await user.type(within(dialog).getByRole("textbox", { name: "Message" }), "General{Enter}");
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    expect(JSON.parse(String(fetchMock.mock.calls[2]?.[1]?.body))).not.toHaveProperty("tripId");
  });

  it("offers Add to trip for an editable trip, and a view-only note for the other", async () => {
    trips = TRIPS;
    fetchMock.mockImplementation(async () =>
      ndjsonResponse(
        { type: "delta", text: "See it." },
        { type: "places", places: [PLACE] },
        { type: "done" },
      ),
    );
    const user = userEvent.setup();
    const dialog = await openPanel(user);
    const select = await within(dialog).findByRole("combobox", { name: "Trip" });

    await user.selectOptions(select, "t1");
    await user.type(within(dialog).getByRole("textbox", { name: "Message" }), "Where?{Enter}");
    expect(
      await within(dialog).findByRole("button", { name: "Add Chợ Hội An to Hội An weekend" }),
    ).toBeVisible();

    await user.selectOptions(select, "t2");
    await user.type(within(dialog).getByRole("textbox", { name: "Message" }), "Where?{Enter}");
    expect(
      await within(dialog).findByText("View-only: ask the trip owner to add it."),
    ).toBeVisible();
  });

  it("adds a place to the picked trip and shows Added", async () => {
    trips = TRIPS;
    fetchMock.mockImplementation(async (input) =>
      String(input).endsWith("/places")
        ? new Response("{}", { status: 201 })
        : ndjsonResponse(
            { type: "delta", text: "See it." },
            { type: "places", places: [PLACE] },
            { type: "done" },
          ),
    );
    const user = userEvent.setup();
    const dialog = await openPanel(user);
    await user.selectOptions(await within(dialog).findByRole("combobox", { name: "Trip" }), "t1");
    await user.type(within(dialog).getByRole("textbox", { name: "Message" }), "Where?{Enter}");

    await user.click(
      await within(dialog).findByRole("button", { name: "Add Chợ Hội An to Hội An weekend" }),
    );

    expect(await within(dialog).findByText("Added")).toBeVisible();
    expect(fetchMock.mock.calls.some(([url]) => String(url) === "/api/v1/trips/t1/places")).toBe(
      true,
    );
  });
});

describe("AssistantLauncher in Vietnamese (Wave J)", () => {
  it("translates the bubble, the panel chrome and API errors; replies stay as sent", async () => {
    const user = userEvent.setup();
    render(
      <LocaleProvider locale="vi">
        <AssistantLauncher signedIn signInHref={SIGN_IN} />
      </LocaleProvider>,
    );
    await user.click(screen.getByRole("button", { name: "Hỏi TripShare" }));
    const dialog = await screen.findByRole("dialog", { name: "Trợ lý TripShare" });

    expect(within(dialog).getByRole("heading", { name: "Trợ lý TripShare" })).toBeVisible();
    expect(within(dialog).getByRole("button", { name: "Cuộc trò chuyện mới" })).toBeVisible();
    expect(within(dialog).getByRole("button", { name: "Đóng bảng" })).toBeVisible();
    expect(within(dialog).getByRole("list", { name: "Câu hỏi gợi ý" })).toBeVisible();
    expect(within(dialog).getByRole("button", { name: "Đến Hội An nên ăn gì?" })).toBeVisible();
    expect(within(dialog).getByLabelText("Tin nhắn")).toHaveAttribute(
      "placeholder",
      "Hỏi về du lịch hoặc TripShare",
    );
    expect(findEnglishLeft(dialog, [assistantMessages])).toEqual([]);

    fetchMock.mockResolvedValueOnce(
      ndjsonResponse(
        { type: "delta", text: "Try cao lầu." },
        { type: "error", code: "AI_UNAVAILABLE", message: "The AI is busy." },
      ),
    );
    await user.type(within(dialog).getByLabelText("Tin nhắn"), "Ăn gì?{Enter}");
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "AI đang bận. Hãy thử lại sau ít phút.",
    );
    expect(within(dialog).getByText("Try cao lầu.")).toBeVisible();
    expect(within(dialog).getByRole("button", { name: "Thử lại" })).toBeVisible();
  });

  it("names the signed-out link in Vietnamese", () => {
    render(
      <LocaleProvider locale="vi">
        <AssistantLauncher signedIn={false} signInHref={SIGN_IN} />
      </LocaleProvider>,
    );
    expect(screen.getByRole("link", { name: "Hỏi TripShare" })).toHaveAttribute("href", SIGN_IN);
  });
});
