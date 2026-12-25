import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AssistantLauncher } from "@/modules/community/ui/assistant/assistant-launcher";
import { assistantMessages } from "@/modules/community/ui/assistant/messages";
import { findEnglishLeft } from "@/modules/community/ui/i18n.fixture";
import { LocaleProvider } from "@/shared/i18n/locale-provider";

const summaries = [
  { id: "c1", title: "What to eat in Hội An?", updatedAt: "2026-12-26T08:00:00.000Z" },
  { id: "c2", title: "Sa Pa in winter", updatedAt: "2026-12-25T08:00:00.000Z" },
];
const saved = {
  ...summaries[0],
  tripId: "trip-1",
  messages: [
    { role: "user", content: "What to eat in Hội An?", places: [] },
    { role: "assistant", content: "Try cao lầu.", places: [] },
  ],
};

const requests = vi.fn<(method: string, url: string, body?: unknown) => void>();
let fail: string | null;

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

beforeEach(() => {
  requests.mockReset();
  fail = null;
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    if (url === "/api/v1/trips") {
      return json([
        { id: "trip-1", name: "Hội An", destination: "Hội An", role: "OWNER", planMode: "EDIT" },
      ]);
    }
    requests(method, url, init?.body ? JSON.parse(String(init.body)) : undefined);
    if (fail === `${method} ${url}`) return json({ error: { code: "X", message: "x" } }, 500);
    if (method === "DELETE") return new Response(null, { status: 204 });
    if (url === "/api/v1/assistant/conversations") return json({ conversations: summaries });
    if (url === "/api/v1/assistant/conversations/c1") return json(saved);
    return new Response(
      [
        { type: "delta", text: "Also bánh mì." },
        { type: "saved", conversationId: "c1" },
        { type: "done" },
      ]
        .map((event) => `${JSON.stringify(event)}\n`)
        .join(""),
    );
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

async function openHistory(locale: "en" | "vi" = "en") {
  const user = userEvent.setup();
  render(
    <LocaleProvider locale={locale}>
      <AssistantLauncher signedIn signInHref="/login" />
    </LocaleProvider>,
  );
  await user.click(
    screen.getByRole("button", { name: locale === "en" ? "Ask TripShare" : "Hỏi TripShare" }),
  );
  await user.click(
    screen.getByRole("button", { name: locale === "en" ? "Chat history" : "Lịch sử trò chuyện" }),
  );
  return user;
}

describe("assistant history (plan 41 L24)", () => {
  it("opens a saved chat with its trip and continues the same conversation", async () => {
    const user = await openHistory();
    await screen.findByRole("list", { name: "Chat history" });
    expect(screen.queryByRole("textbox", { name: "Message" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^What to eat in Hội An\?/ }));

    expect(await screen.findByText("Try cao lầu.")).toBeVisible();
    expect(screen.getByRole("combobox", { name: "Trip" })).toHaveValue("trip-1");

    await user.type(screen.getByRole("textbox", { name: "Message" }), "And for breakfast?{Enter}");
    expect(await screen.findByText("Also bánh mì.")).toBeVisible();
    expect(requests).toHaveBeenLastCalledWith("POST", "/api/v1/assistant/chat", {
      tripId: "trip-1",
      conversationId: "c1",
      messages: [
        { role: "user", content: "What to eat in Hội An?" },
        { role: "assistant", content: "Try cao lầu." },
        { role: "user", content: "And for breakfast?" },
      ],
    });
  });

  it("starts without an id, continues with the id it was given, and forgets it on New chat", async () => {
    const user = userEvent.setup();
    render(<AssistantLauncher signedIn signInHref="/login" />);
    await user.click(screen.getByRole("button", { name: "Ask TripShare" }));
    const box = () => screen.getByRole("textbox", { name: "Message" });
    const lastBody = () => requests.mock.lastCall?.[2] as { conversationId?: string };

    await user.type(box(), "One{Enter}");
    await screen.findByText("Also bánh mì.");
    expect(lastBody()).not.toHaveProperty("conversationId");
    await user.type(box(), "Two{Enter}");
    await waitFor(() => expect(screen.getAllByText("Also bánh mì.")).toHaveLength(2));
    expect(lastBody().conversationId).toBe("c1");
    await user.click(screen.getByRole("button", { name: "New chat" }));
    await user.type(box(), "Three{Enter}");
    await screen.findByText("Also bánh mì.");
    expect(lastBody()).not.toHaveProperty("conversationId");
  });

  it("deletes one chat, then all of them after a confirmation", async () => {
    const user = await openHistory();
    const list = await screen.findByRole("list", { name: "Chat history" });

    await user.click(within(list).getByRole("button", { name: "Delete chat: Sa Pa in winter" }));
    await waitFor(() => expect(screen.queryByText("Sa Pa in winter")).not.toBeInTheDocument());
    expect(requests).toHaveBeenLastCalledWith(
      "DELETE",
      "/api/v1/assistant/conversations/c2",
      undefined,
    );

    await user.click(screen.getByRole("button", { name: "Delete all chats" }));
    const confirm = screen.getByRole("group", { name: /Delete all your saved chats/ });
    await user.click(within(confirm).getByRole("button", { name: "Delete all chats" }));
    expect(await screen.findByText("No saved chats yet.")).toBeVisible();
    expect(requests).toHaveBeenLastCalledWith(
      "DELETE",
      "/api/v1/assistant/conversations",
      undefined,
    );
  });

  it("keeps the chat in the list and says so when deleting or opening fails", async () => {
    fail = "DELETE /api/v1/assistant/conversations/c1";
    const user = await openHistory();
    const list = await screen.findByRole("list", { name: "Chat history" });

    await user.click(within(list).getByRole("button", { name: /^Delete chat: What to/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't delete. Try again.");
    expect(within(list).getAllByRole("listitem")).toHaveLength(2);

    fail = "GET /api/v1/assistant/conversations/c1";
    await user.click(screen.getByRole("button", { name: "Back to the chat" }));
    await user.click(screen.getByRole("button", { name: "Chat history" }));
    await user.click(await screen.findByRole("button", { name: /^What to eat/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't open this chat.");
  });

  it("is in Vietnamese on a Vietnamese page", async () => {
    await openHistory("vi");
    await screen.findByRole("list", { name: "Lịch sử trò chuyện" });

    expect(findEnglishLeft(screen.getByRole("dialog"), [assistantMessages])).toEqual([]);
  });
});
