import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AssistantStreamEvent } from "@/modules/community/domain/assistant";
import { AssistantLauncher } from "@/modules/community/ui/assistant/assistant-launcher";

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

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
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
