import { act, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  readSignedInHint,
  resetViewerSession,
  SIGNED_IN_HINT_COOKIE,
  useViewer,
  ViewerSwitch,
  writeSignedInHint,
} from "@/modules/identity/ui/viewer";

const fetchMock = vi.fn<typeof fetch>();

function sessionResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function clearHint() {
  document.cookie = `${SIGNED_IN_HINT_COOKIE}=; Path=/; Max-Age=0`;
}

function Probe() {
  const viewer = useViewer();
  return (
    <p>
      {viewer.signedIn ? "in" : "out"}|{viewer.confirmed ? "confirmed" : "guess"}|
      {viewer.user?.name ?? "-"}
    </p>
  );
}

beforeEach(() => {
  clearHint();
  resetViewerSession();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  fetchMock.mockReset();
  clearHint();
});

describe("signed-in hint cookie (plan 36 G-D5)", () => {
  it("is written, read and cleared, and holds no secret", () => {
    expect(readSignedInHint()).toBe(false);
    writeSignedInHint(true);
    expect(readSignedInHint()).toBe(true);
    expect(document.cookie).toContain(`${SIGNED_IN_HINT_COOKIE}=1`);
    writeSignedInHint(false);
    expect(readSignedInHint()).toBe(false);
  });
});

describe("useViewer", () => {
  it("shows the signed-in state from the hint on the first paint, then the session's name", async () => {
    writeSignedInHint(true);
    let resolve: (response: Response) => void = () => undefined;
    fetchMock.mockReturnValue(new Promise((done) => (resolve = done)));
    render(<Probe />);
    // Before the session answers: signed in from the hint alone.
    expect(screen.getByText("in|guess|-")).toBeInTheDocument();
    await act(async () =>
      resolve(sessionResponse({ user: { id: "u1", name: "Lan", image: null } })),
    );
    expect(await screen.findByText("in|confirmed|Lan")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith("/api/auth/session", expect.anything());
  });

  it("corrects a stale hint when the session has no user, and clears the hint", async () => {
    writeSignedInHint(true);
    fetchMock.mockResolvedValue(sessionResponse({}));
    render(<Probe />);
    expect(await screen.findByText("out|confirmed|-")).toBeInTheDocument();
    expect(readSignedInHint()).toBe(false);
  });

  it("sets the hint when the session has a user but the hint was missing (Google sign-in)", async () => {
    fetchMock.mockResolvedValue(sessionResponse({ user: { id: "u1", name: "Lan" } }));
    render(<Probe />);
    expect(screen.getByText("out|guess|-")).toBeInTheDocument();
    expect(await screen.findByText("in|confirmed|Lan")).toBeInTheDocument();
    expect(readSignedInHint()).toBe(true);
  });

  it("asks for the session once per page, however many components ask", async () => {
    fetchMock.mockResolvedValue(sessionResponse({ user: { id: "u1", name: "Lan" } }));
    render(
      <>
        <Probe />
        <Probe />
        <ViewerSwitch signedIn={<span>mine</span>} signedOut={<span>guest</span>} />
      </>,
    );
    await waitFor(() => expect(screen.getAllByText("in|confirmed|Lan")).toHaveLength(2));
    expect(screen.getByText("mine")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("keeps the hint's answer when the session request fails", async () => {
    writeSignedInHint(true);
    fetchMock.mockRejectedValue(new TypeError("offline"));
    render(<Probe />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(screen.getByText("in|guess|-")).toBeInTheDocument();
    expect(readSignedInHint()).toBe(true);
  });
});
