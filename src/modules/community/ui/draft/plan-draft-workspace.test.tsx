import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  loadStoredPlanDraft,
  PLAN_DRAFT_STORAGE_KEY,
} from "@/modules/community/ui/draft/plan-draft-storage";
import { PlanDraftWorkspace } from "@/modules/community/ui/draft/plan-draft-workspace";
import {
  planDraftFixture,
  planDraftRequestFixture,
} from "@/modules/community/ui/draft/plan-draft.fixture";

const { pushMock } = vi.hoisted(() => ({ pushMock: vi.fn() }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock, refresh: vi.fn() }),
}));

const fetchMock = vi.fn<typeof fetch>();

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

function errorResponse(status: number, code: string, headers: Record<string, string> = {}) {
  return jsonResponse({ error: { code, message: `${code} from the server.` } }, status, headers);
}

/** A request that never settles until its signal aborts. */
function pendingUntilAborted() {
  let signal: AbortSignal | undefined;
  fetchMock.mockImplementationOnce((_input, init) => {
    signal = init?.signal ?? undefined;
    return new Promise<Response>((_resolve, reject) => {
      signal?.addEventListener("abort", () =>
        reject(new DOMException("The operation was aborted.", "AbortError")),
      );
    });
  });
  return () => signal;
}

const expectedBody = JSON.stringify({
  destination: "Hội An",
  days: 2,
  interests: ["food", "history"],
  pace: "balanced",
  budget: "moderate",
  group: "friends",
});

async function fillAndSubmit(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText("Destination"), "Hội An");
  await user.click(screen.getByRole("button", { name: "Fewer days" }));
  await user.click(screen.getByRole("checkbox", { name: "Food" }));
  await user.click(screen.getByRole("checkbox", { name: "History" }));
  await user.click(screen.getByRole("button", { name: "Draft my trip" }));
}

beforeEach(() => {
  fetchMock.mockReset();
  pushMock.mockReset();
  // Destination suggestions (wave A) answer empty here, so `fetchMock` sees only the draft API.
  vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) =>
    String(input).startsWith("/api/v1/destinations/suggest")
      ? Promise.resolve(jsonResponse({ results: [] }))
      : fetchMock(input, init),
  );
  window.sessionStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("PlanDraftWorkspace", () => {
  it("waits with a skeleton, then shows the preview and keeps it for a reload", async () => {
    const user = userEvent.setup();
    let resolveRequest!: (response: Response) => void;
    fetchMock.mockImplementationOnce(
      () =>
        new Promise<Response>((resolve) => {
          resolveRequest = resolve;
        }),
    );
    render(<PlanDraftWorkspace />);

    await fillAndSubmit(user);

    expect(screen.getByText("Usually takes under a minute")).toBeVisible();
    expect(
      screen.getByRole("heading", { level: 1, name: "Drafting 2 days in Hội An…" }),
    ).toHaveFocus();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeEnabled();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/plan-drafts",
      expect.objectContaining({ method: "POST", body: expectedBody }),
    );

    resolveRequest(jsonResponse(planDraftFixture));

    const title = await screen.findByRole("heading", { level: 1, name: planDraftFixture.title });
    expect(title).toHaveFocus();
    expect(screen.getByText("Removed 2 places we couldn't find on the map")).toBeVisible();
    expect(loadStoredPlanDraft()).toEqual({
      request: JSON.parse(expectedBody),
      draft: planDraftFixture,
    });
  });

  it("cancels with the AbortController and keeps the answers", async () => {
    const user = userEvent.setup();
    const signal = pendingUntilAborted();
    render(<PlanDraftWorkspace />);

    await fillAndSubmit(user);
    await user.click(screen.getByRole("button", { name: "Cancel" }));

    expect(signal()?.aborted).toBe(true);
    expect(screen.getByText("Cancelled. Your answers are still here.")).toHaveAttribute(
      "role",
      "status",
    );
    expect(screen.getByLabelText("Destination")).toHaveValue("Hội An");
    expect(screen.getByRole("checkbox", { name: "History" })).toBeChecked();
    expect(screen.queryByText("Usually takes under a minute")).not.toBeInTheDocument();
  });

  it("marks the destination field on 422 DESTINATION_NOT_FOUND", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(errorResponse(422, "DESTINATION_NOT_FOUND"));
    render(<PlanDraftWorkspace />);

    await fillAndSubmit(user);

    const destination = await screen.findByLabelText("Destination");
    await waitFor(() => expect(destination).toHaveAttribute("aria-invalid", "true"));
    expect(destination).toHaveFocus();
    expect(destination).toHaveAccessibleDescription(
      "We couldn't find this place on the map. Try a city or province name.",
    );
  });

  it("shows the wait from Retry-After on 429", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(errorResponse(429, "RATE_LIMITED", { "retry-after": "2700" }));
    render(<PlanDraftWorkspace />);

    await fillAndSubmit(user);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      "You've used all your AI drafts for now. Try again in about 45 minutes.",
    );
    expect(alert).toHaveFocus();
    expect(screen.getByLabelText("Destination")).toHaveValue("Hội An");
  });

  it("offers Try again on 502 and sends the same request again", async () => {
    const user = userEvent.setup();
    fetchMock
      .mockResolvedValueOnce(errorResponse(502, "AI_DRAFT_FAILED"))
      .mockResolvedValueOnce(jsonResponse(planDraftFixture));
    render(<PlanDraftWorkspace />);

    await fillAndSubmit(user);

    expect(
      await screen.findByRole("heading", { level: 1, name: "This draft didn't work out" }),
    ).toHaveFocus();
    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(
      await screen.findByRole("heading", { level: 1, name: planDraftFixture.title }),
    ).toBeVisible();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1]?.[1]?.body).toBe(expectedBody);
  });

  it("explains 503 AI_UNAVAILABLE and returns to the filled form on Edit request", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(errorResponse(503, "AI_UNAVAILABLE"));
    render(<PlanDraftWorkspace />);

    await fillAndSubmit(user);

    expect(
      await screen.findByRole("heading", { level: 1, name: "The AI planner is unavailable" }),
    ).toBeVisible();
    expect(screen.getByText(/Try again in a few minutes/)).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Edit request" }));
    expect(screen.getByLabelText("Destination")).toHaveValue("Hội An");
    expect(screen.getByRole("heading", { level: 1, name: "Plan with AI" })).toHaveFocus();
  });

  it("explains 503 GEOCODING_UNAVAILABLE", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(errorResponse(503, "GEOCODING_UNAVAILABLE"));
    render(<PlanDraftWorkspace />);

    await fillAndSubmit(user);

    expect(
      await screen.findByRole("heading", { level: 1, name: "Map search is unavailable" }),
    ).toBeVisible();
  });

  it("restores a stored draft after a reload, edits the request and goes back to it", async () => {
    const user = userEvent.setup();
    window.sessionStorage.setItem(
      PLAN_DRAFT_STORAGE_KEY,
      JSON.stringify({ request: planDraftRequestFixture, draft: planDraftFixture }),
    );
    render(<PlanDraftWorkspace />);

    const title = await screen.findByRole("heading", { level: 1, name: planDraftFixture.title });
    expect(title).not.toHaveFocus();

    await user.click(screen.getByRole("button", { name: "Edit request" }));
    expect(screen.getByLabelText("Destination")).toHaveValue("Hội An");
    expect(screen.getByRole("checkbox", { name: "Beaches" })).toBeChecked();

    await user.click(screen.getByRole("button", { name: "Back to your draft" }));
    expect(screen.getByRole("heading", { level: 1, name: planDraftFixture.title })).toHaveFocus();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns to the draft when a regeneration is cancelled", async () => {
    const user = userEvent.setup();
    window.sessionStorage.setItem(
      PLAN_DRAFT_STORAGE_KEY,
      JSON.stringify({ request: planDraftRequestFixture, draft: planDraftFixture }),
    );
    const signal = pendingUntilAborted();
    render(<PlanDraftWorkspace />);

    await user.click(await screen.findByRole("button", { name: "Generate again" }));
    expect(screen.getByText("Usually takes under a minute")).toBeVisible();
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toEqual(planDraftRequestFixture);
    await user.click(screen.getByRole("button", { name: "Cancel" }));

    expect(signal()?.aborted).toBe(true);
    expect(screen.getByRole("heading", { level: 1, name: planDraftFixture.title })).toBeVisible();
  });

  it("works without sessionStorage", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("denied");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("denied");
    });
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(jsonResponse(planDraftFixture));
    render(<PlanDraftWorkspace />);

    await fillAndSubmit(user);

    expect(
      await screen.findByRole("heading", { level: 1, name: planDraftFixture.title }),
    ).toBeVisible();
  });

  it("clears the stored draft once the Trip is created", async () => {
    const user = userEvent.setup();
    window.sessionStorage.setItem(
      PLAN_DRAFT_STORAGE_KEY,
      JSON.stringify({ request: planDraftRequestFixture, draft: planDraftFixture }),
    );
    fetchMock.mockResolvedValueOnce(jsonResponse({ id: "trip-7" }, 201));
    render(<PlanDraftWorkspace />);

    await user.click(await screen.findByRole("button", { name: "Create trip" }));
    await user.type(screen.getByLabelText("Departure date"), "2027-03-14");
    await user.click(screen.getByRole("button", { name: "Create private trip" }));

    await waitFor(() => expect(pushMock).toHaveBeenCalledWith("/trips/trip-7/plan"));
    expect(window.sessionStorage.getItem(PLAN_DRAFT_STORAGE_KEY)).toBeNull();
    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/v1/plan-drafts/trips");
  });
});
