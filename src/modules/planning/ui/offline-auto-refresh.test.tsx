import { render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const sync = vi.hoisted(() => ({ refreshOfflineCopy: vi.fn() }));
vi.mock("@/modules/planning/ui/offline-sync", () => sync);

import { OfflineAutoRefresh } from "@/modules/planning/ui/offline-auto-refresh";

afterEach(() => vi.clearAllMocks());

describe("OfflineAutoRefresh", () => {
  it("refreshes the trip's offline copy once per trip and renders nothing", () => {
    sync.refreshOfflineCopy.mockResolvedValue("skipped");
    const { container, rerender } = render(<OfflineAutoRefresh tripId="t1" />);
    expect(container).toBeEmptyDOMElement();
    rerender(<OfflineAutoRefresh tripId="t1" />);
    expect(sync.refreshOfflineCopy).toHaveBeenCalledTimes(1);
    rerender(<OfflineAutoRefresh tripId="t2" />);
    expect(sync.refreshOfflineCopy).toHaveBeenLastCalledWith("t2");
  });
});
