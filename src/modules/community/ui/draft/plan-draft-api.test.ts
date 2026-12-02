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

function ndjsonResponse(lines: unknown[], cut = false) {
  const body = lines.map((line) => JSON.stringify(line)).join("\n") + (cut ? "" : "\n");
  const bytes = new TextEncoder().encode(body);
  // Split mid-line to check that partial lines are buffered.
  const middle = Math.floor(bytes.length / 2);
  return new Response(
    new ReadableStream({
      start(controller) {
        controller.enqueue(bytes.slice(0, middle));
        controller.enqueue(bytes.slice(middle));
        controller.close();
      },
    }),
    { status: 200, headers: { "content-type": "application/x-ndjson; charset=utf-8" } },
  );
}

describe("requestPlanDraft with progress (plan 36 G4)", () => {
  it("asks for the stream, reports each step and resolves with the draft", async () => {
    fetchMock.mockResolvedValueOnce(
      ndjsonResponse([
        { type: "destination" },
        { type: "ai", stops: 3 },
        { type: "places", checked: 1, total: 3 },
        { type: "done", draft: planDraftFixture },
      ]),
    );
    const progress: unknown[] = [];
    const draft = await requestPlanDraft(planDraftRequestFixture, undefined, (event) =>
      progress.push(event),
    );
    expect(draft).toEqual(planDraftFixture);
    expect(progress).toEqual([
      { type: "destination" },
      { type: "ai", stops: 3 },
      { type: "places", checked: 1, total: 3 },
    ]);
    const init = fetchMock.mock.calls[0]?.[1];
    expect(new Headers(init?.headers).get("accept")).toContain("application/x-ndjson");
  });

  it("rejects with the streamed error's status and code", async () => {
    fetchMock.mockResolvedValueOnce(
      ndjsonResponse([
        { type: "destination" },
        { type: "error", status: 503, code: "GEOCODING_UNAVAILABLE", message: "Map down." },
      ]),
    );
    await expect(
      requestPlanDraft(planDraftRequestFixture, undefined, () => undefined),
    ).rejects.toMatchObject({ status: 503, code: "GEOCODING_UNAVAILABLE" });
  });

  it("rejects a stream that ends without the draft, or with a malformed one", async () => {
    fetchMock.mockResolvedValueOnce(ndjsonResponse([{ type: "destination" }], true));
    await expect(
      requestPlanDraft(planDraftRequestFixture, undefined, () => undefined),
    ).rejects.toMatchObject({ status: 502, code: "INVALID_RESPONSE" });

    fetchMock.mockResolvedValueOnce(ndjsonResponse([{ type: "done", draft: { title: "x" } }]));
    await expect(
      requestPlanDraft(planDraftRequestFixture, undefined, () => undefined),
    ).rejects.toMatchObject({ status: 502, code: "INVALID_RESPONSE" });
  });

  it("still reads JSON answers: errors before the stream (429 with Retry-After) and old servers", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ error: { code: "RATE_LIMITED", message: "Slow down." } }, 429, {
        "retry-after": "120",
      }),
    );
    await expect(
      requestPlanDraft(planDraftRequestFixture, undefined, () => undefined),
    ).rejects.toMatchObject({ status: 429, code: "RATE_LIMITED", retryAfterSeconds: 120 });

    fetchMock.mockResolvedValueOnce(jsonResponse(planDraftFixture));
    await expect(
      requestPlanDraft(planDraftRequestFixture, undefined, () => undefined),
    ).resolves.toEqual(planDraftFixture);
  });
});

describe("plan draft errors in Vietnamese (Wave J)", () => {
  it("describes each error in Vietnamese and keeps English unchanged", () => {
    expect(formatRetryAfter(720, "vi")).toBe("sau khoảng 12 phút");
    expect(formatRetryAfter(null, "vi")).toBe("sau");
    expect(
      describePlanDraftError(new PlanDraftApiError(429, "RATE_LIMITED", "x", 720), "vi"),
    ).toEqual({
      kind: "form",
      message: "Bạn đã dùng hết lượt tạo lịch trình bằng AI. Hãy thử lại sau khoảng 12 phút.",
    });
    expect(
      describePlanDraftError(new PlanDraftApiError(503, "AI_UNAVAILABLE", "x", null), "vi"),
    ).toEqual({
      kind: "failed",
      title: "AI lên lịch trình đang bận",
      message: "AI đang bận hoặc đã hết lượt miễn phí. Hãy thử lại sau ít phút.",
    });
    expect(
      describePlanDraftError(
        new PlanDraftApiError(403, "ACCOUNT_DISABLED", "Disabled.", null),
        "vi",
      ),
    ).toEqual({ kind: "form", message: "Tài khoản này đã bị khóa." });
    expect(
      describePlanDraftError(new PlanDraftApiError(403, "NEW_CODE", "Server text.", null), "vi"),
    ).toEqual({ kind: "form", message: "Server text." });
    expect(
      describeCreateTripError(new PlanDraftApiError(0, "NETWORK_ERROR", "x", null), "vi"),
    ).toBe("Không kết nối được TripShare. Kiểm tra mạng rồi thử lại.");
    expect(
      describePlanDraftError(new PlanDraftApiError(403, "ACCOUNT_DISABLED", "Disabled.", null)),
    ).toEqual({ kind: "form", message: "Disabled." });
  });
});
