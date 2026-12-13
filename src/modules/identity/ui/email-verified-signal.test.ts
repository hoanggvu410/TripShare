import { afterEach, describe, expect, it, vi } from "vitest";

import { announceEmailVerified, onEmailVerified } from "./email-verified-signal";

afterEach(() => {
  window.localStorage.clear();
});

describe("email verified signal", () => {
  it("reaches a listener in another tab through BroadcastChannel", async () => {
    const callback = vi.fn();
    const stop = onEmailVerified(callback);

    announceEmailVerified();

    await vi.waitFor(() => expect(callback).toHaveBeenCalled());
    stop();
  });

  it("stops listening after the returned cleanup runs", () => {
    const callback = vi.fn();
    const stop = onEmailVerified(callback);
    stop();

    window.dispatchEvent(
      new StorageEvent("storage", { key: "tripshare-email-verified-at", newValue: "1" }),
    );

    expect(callback).not.toHaveBeenCalled();
  });
});
