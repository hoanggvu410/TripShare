// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";

const { revalidatePath } = vi.hoisted(() => ({ revalidatePath: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath }));

import { revalidatePublicPlanPage } from "@/shared/cache/public-plan-page";

afterEach(() => {
  vi.restoreAllMocks();
  revalidatePath.mockReset();
});

describe("revalidatePublicPlanPage (plan 36 G-D6)", () => {
  it("clears the plan's static page in both locales (plan 39 J-D3)", () => {
    revalidatePublicPlanPage("sample-da-lat-public");
    expect(revalidatePath).toHaveBeenCalledTimes(2);
    expect(revalidatePath).toHaveBeenCalledWith("/en/plans/sample-da-lat-public");
    expect(revalidatePath).toHaveBeenCalledWith("/vi/plans/sample-da-lat-public");
  });

  it("logs instead of throwing outside a Next.js request, without the plan id", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    revalidatePath.mockImplementation(() => {
      throw new Error("Invariant: static generation store missing");
    });
    expect(() => revalidatePublicPlanPage("secret-plan-id")).not.toThrow();
    expect(warn).toHaveBeenCalledOnce();
    expect(String(warn.mock.calls[0]?.[0])).toContain("revalidate_public_plan_failed");
    expect(String(warn.mock.calls[0]?.[0])).not.toContain("secret-plan-id");
  });
});
