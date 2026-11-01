import { render } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ViewTracker } from "@/modules/community/ui/engagement/view-tracker";

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("ViewTracker", () => {
  it("posts exactly one view even when Strict Mode runs the effect twice", () => {
    const { container } = render(
      <StrictMode>
        <ViewTracker publicPlanId="plan/1" />
      </StrictMode>,
    );

    expect(container).toBeEmptyDOMElement();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/public-plans/plan%2F1/views", {
      method: "POST",
      keepalive: true,
    });
  });

  it("ignores network failures", () => {
    fetchMock.mockRejectedValue(new TypeError("offline"));
    expect(() => render(<ViewTracker publicPlanId="plan-1" />)).not.toThrow();
  });
});
