import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  createTripFromDraft,
  describeCreateTripError,
  describePlanDraftError,
  formatRetryAfter,
  isPlanDraftDto,
  parseRetryAfter,
  PlanDraftApiError,
  requestPlanDraft,
} from "@/modules/community/ui/draft/plan-draft-api";
import {
  loadStoredPlanDraft,
  PLAN_DRAFT_STORAGE_KEY,
  storePlanDraft,
} from "@/modules/community/ui/draft/plan-draft-storage";
import {
  planDraftFixture,
  planDraftRequestFixture,
} from "@/modules/community/ui/draft/plan-draft.fixture";

const fetchMock = vi.fn<typeof fetch>();

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  window.sessionStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("plan draft API adapter", () => {
  it("posts the validated request to the draft route and returns the DTO", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(planDraftFixture));
    const controller = new AbortController();

    await expect(requestPlanDraft(planDraftRequestFixture, controller.signal)).resolves.toEqual(
      planDraftFixture,
    );
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/plan-drafts", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(planDraftRequestFixture),
      signal: controller.signal,
    });
  });

  it("maps the error envelope, status and Retry-After", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ error: { code: "RATE_LIMITED", message: "Too many requests." } }, 429, {
        "retry-after": "720",
      }),
    );

    const error = await requestPlanDraft(planDraftRequestFixture).catch((cause) => cause);
    expect(error).toBeInstanceOf(PlanDraftApiError);
    expect(error).toMatchObject({ status: 429, code: "RATE_LIMITED", retryAfterSeconds: 720 });
  });

  it("treats a network failure as status 0 and an incomplete body as 502", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await expect(requestPlanDraft(planDraftRequestFixture)).rejects.toMatchObject({
      status: 0,
      code: "NETWORK_ERROR",
    });

    fetchMock.mockResolvedValueOnce(jsonResponse({ title: "Missing everything" }));
    await expect(requestPlanDraft(planDraftRequestFixture)).rejects.toMatchObject({
      status: 502,
    });
  });

  it("rethrows the abort instead of reporting a network error", async () => {
    const controller = new AbortController();
    fetchMock.mockImplementationOnce(() => {
      controller.abort();
      return Promise.reject(new DOMException("Aborted", "AbortError"));
    });

    const error = await requestPlanDraft(planDraftRequestFixture, controller.signal).catch(
      (cause) => cause,
    );
    expect(error).not.toBeInstanceOf(PlanDraftApiError);
    expect((error as DOMException).name).toBe("AbortError");
  });

  it("creates a Trip through the second route and returns its id", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ id: "trip-1" }, 201));
    const body = {
      title: planDraftFixture.title,
      destination: planDraftFixture.destination,
      snapshot: planDraftFixture.snapshot,
      startDate: "2027-01-02",
      currency: "VND",
    };

    await expect(createTripFromDraft(body)).resolves.toBe("trip-1");
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/plan-drafts/trips", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: undefined,
    });
  });

  it("parses and words the Retry-After wait", () => {
    expect(parseRetryAfter(null)).toBeNull();
    expect(parseRetryAfter("90")).toBe(90);
    expect(parseRetryAfter("soon")).toBeNull();
    const now = Date.parse("2026-10-25T08:00:00Z");
    expect(parseRetryAfter("Sun, 25 Oct 2026 08:10:00 GMT", now)).toBe(600);

    expect(formatRetryAfter(null)).toBe("later");
    expect(formatRetryAfter(30)).toBe("in about a minute");
    expect(formatRetryAfter(720)).toBe("in about 12 minutes");
    expect(formatRetryAfter(3600)).toBe("in about 1 hour");
    expect(formatRetryAfter(5 * 3600 + 1)).toBe("in about 6 hours");
  });

  it("routes each frozen error code to the right place on the page", () => {
    const error = (status: number, code: string, retryAfterSeconds: number | null = null) =>
      new PlanDraftApiError(status, code, "Server message.", retryAfterSeconds);

    expect(describePlanDraftError(error(422, "DESTINATION_NOT_FOUND")).kind).toBe("destination");
    expect(describePlanDraftError(error(429, "RATE_LIMITED", 120))).toEqual({
      kind: "form",
      message: "You've used all your AI drafts for now. Try again in about 2 minutes.",
    });
    expect(describePlanDraftError(error(401, "AUTH_REQUIRED"))).toMatchObject({
      kind: "form",
      signIn: true,
    });
    expect(describePlanDraftError(error(403, "ACCOUNT_DISABLED"))).toEqual({
      kind: "form",
      message: "Server message.",
    });
    expect(describePlanDraftError(error(502, "AI_DRAFT_FAILED"))).toMatchObject({
      kind: "failed",
      title: "This draft didn't work out",
    });
    expect(describePlanDraftError(error(503, "AI_UNAVAILABLE"))).toMatchObject({
      kind: "failed",
      title: "The AI planner is unavailable",
    });
    expect(describePlanDraftError(error(503, "GEOCODING_UNAVAILABLE"))).toMatchObject({
      kind: "failed",
      title: "Map search is unavailable",
    });
    expect(describePlanDraftError(new Error("boom")).kind).toBe("failed");
    expect(describeCreateTripError(error(429, "RATE_LIMITED", 1800))).toContain(
      "in about 30 minutes",
    );
  });

  it("recognises the frozen DTO shape", () => {
    expect(isPlanDraftDto(planDraftFixture)).toBe(true);
    expect(isPlanDraftDto({ ...planDraftFixture, dropped: [{ reason: "OTHER" }] })).toBe(false);
    expect(isPlanDraftDto(null)).toBe(false);
  });
});

describe("plan draft storage", () => {
  it("round-trips the request and draft through sessionStorage", () => {
    storePlanDraft({ request: planDraftRequestFixture, draft: planDraftFixture });
    expect(loadStoredPlanDraft()).toEqual({
      request: planDraftRequestFixture,
      draft: planDraftFixture,
    });
  });

  it("drops invalid or tampered values", () => {
    window.sessionStorage.setItem(PLAN_DRAFT_STORAGE_KEY, "{not json");
    expect(loadStoredPlanDraft()).toBeNull();

    window.sessionStorage.setItem(
      PLAN_DRAFT_STORAGE_KEY,
      JSON.stringify({ request: { ...planDraftRequestFixture, days: 9 }, draft: null }),
    );
    expect(loadStoredPlanDraft()).toBeNull();

    window.sessionStorage.setItem(
      PLAN_DRAFT_STORAGE_KEY,
      JSON.stringify({ request: planDraftRequestFixture, draft: { title: "broken" } }),
    );
    expect(loadStoredPlanDraft()).toEqual({ request: planDraftRequestFixture, draft: null });
  });

  it("never throws when storage is unavailable", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("denied");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });

    expect(() =>
      storePlanDraft({ request: planDraftRequestFixture, draft: planDraftFixture }),
    ).not.toThrow();
    expect(loadStoredPlanDraft()).toBeNull();
  });
});
