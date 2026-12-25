import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DestinationSuggestionDto } from "@/modules/planning/domain/dto";
import {
  DESTINATION_SUGGEST_DEBOUNCE_MS,
  DESTINATION_SUGGEST_MESSAGES,
  DestinationCombobox,
} from "@/modules/planning/ui/destination-combobox";

// Fixtures in the frozen DestinationSuggestionDto shape (wave A O1); the route itself is WA-A2.
const haGiang: DestinationSuggestionDto = {
  name: "Hà Giang",
  label: "Hà Giang · Tuyên Quang, Việt Nam",
  countryCode: "VN",
  latitude: 22.8233,
  longitude: 104.9836,
  extent: { west: 104.5, south: 22.4, east: 105.6, north: 23.4 },
  kind: "region",
};
const haNoi: DestinationSuggestionDto = {
  name: "Hà Nội",
  label: "Hà Nội · Việt Nam",
  countryCode: "VN",
  latitude: 21.0285,
  longitude: 105.8542,
  extent: null,
  kind: "city",
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

function type(input: HTMLElement, value: string) {
  fireEvent.change(input, { target: { value } });
}

function renderCombobox(props: Partial<React.ComponentProps<typeof DestinationCombobox>> = {}) {
  const onValueChange = vi.fn();
  render(
    <>
      <label htmlFor="destination">Destination</label>
      <DestinationCombobox
        id="destination"
        name="destination"
        onValueChange={onValueChange}
        {...props}
      />
    </>,
  );
  return { input: screen.getByRole("combobox", { name: "Destination" }), onValueChange };
}

describe("DestinationCombobox", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("does not ask for suggestions below 2 characters", async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ results: [haGiang] }));
    vi.stubGlobal("fetch", fetchMock);
    const { input } = renderCombobox();

    type(input, " H ");
    await advance(DESTINATION_SUGGEST_DEBOUNCE_MS * 3);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("debounces typing into one request and lists each suggestion's label", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => jsonResponse({ results: [haGiang, haNoi] }));
    vi.stubGlobal("fetch", fetchMock);
    const { input } = renderCombobox();

    type(input, "Hà");
    await advance(100);
    type(input, "Hà G");
    await advance(DESTINATION_SUGGEST_DEBOUNCE_MS - 1);
    expect(fetchMock).not.toHaveBeenCalled();
    await advance(1);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const url = new URL(String(fetchMock.mock.calls[0][0]), "http://localhost");
    expect(url.pathname).toBe("/api/v1/destinations/suggest");
    expect(url.searchParams.get("q")).toBe("Hà G");
    expect(screen.getByRole("listbox", { name: "Suggestions" })).toBeInTheDocument();
    const options = screen.getAllByRole("option");
    expect(options.map((option) => option.textContent)).toEqual([haGiang.label, haNoi.label]);
    expect(input).toHaveAttribute("aria-expanded", "true");
    expect(
      screen.getByRole("link", { name: "LocationIQ.com", hidden: true }).parentElement,
    ).toHaveTextContent("Search by Photon and LocationIQ.com · © OpenStreetMap contributors");
  });

  it("aborts the earlier request when the text changes and ignores its late answer", async () => {
    const signals: AbortSignal[] = [];
    let resolveFirst: (response: Response) => void = () => {};
    const fetchMock = vi.fn((_url: string, init?: RequestInit) => {
      signals.push(init!.signal!);
      if (signals.length === 1) {
        return new Promise<Response>((resolve) => {
          resolveFirst = resolve;
        });
      }
      return Promise.resolve(jsonResponse({ results: [haNoi] }));
    });
    vi.stubGlobal("fetch", fetchMock);
    const { input } = renderCombobox();

    type(input, "Hà Giang");
    await advance(DESTINATION_SUGGEST_DEBOUNCE_MS);
    expect(screen.getByRole("status")).toHaveTextContent(DESTINATION_SUGGEST_MESSAGES.searching);
    type(input, "Hà Nội");
    expect(signals[0].aborted).toBe(true);

    await advance(DESTINATION_SUGGEST_DEBOUNCE_MS);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(signals[1].aborted).toBe(false);
    await act(async () => {
      resolveFirst(jsonResponse({ results: [haGiang] }));
    });

    const options = screen.getAllByRole("option");
    expect(options).toHaveLength(1);
    expect(options[0]).toHaveTextContent("Hà Nội");
  });

  it("picks a suggestion with the arrow keys and Enter, showing its name, without submitting", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ results: [haGiang, haNoi] })),
    );
    const onSubmit = vi.fn((event: React.FormEvent) => event.preventDefault());
    const onValueChange = vi.fn();
    render(
      <form onSubmit={onSubmit}>
        <label htmlFor="destination">Destination</label>
        <DestinationCombobox id="destination" onValueChange={onValueChange} />
      </form>,
    );
    const input = screen.getByRole("combobox", { name: "Destination" });

    type(input, "Hà");
    await advance(DESTINATION_SUGGEST_DEBOUNCE_MS);
    expect(input).toHaveAttribute("aria-controls", screen.getByRole("listbox").id);
    expect(input).not.toHaveAttribute("aria-activedescendant");

    fireEvent.keyDown(input, { key: "ArrowDown" });
    const [first, second] = screen.getAllByRole("option");
    expect(input).toHaveAttribute("aria-activedescendant", first.id);
    expect(first).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(input).toHaveAttribute("aria-activedescendant", second.id);
    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(input).toHaveAttribute("aria-activedescendant", first.id);
    fireEvent.keyDown(input, { key: "ArrowUp" });
    expect(input).toHaveAttribute("aria-activedescendant", second.id);
    fireEvent.keyDown(input, { key: "Enter" });

    expect(onValueChange).toHaveBeenLastCalledWith("Hà Nội", haNoi);
    expect(onSubmit).not.toHaveBeenCalled();
    expect(input).toHaveValue("Hà Nội");
    expect(input).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByRole("status")).toHaveTextContent(`Selected ${haNoi.label}.`);
    // Picking does not search again for the picked name.
    await advance(DESTINATION_SUGGEST_DEBOUNCE_MS * 2);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("picks a suggestion by click and closes with Escape", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ results: [haGiang] })),
    );
    const { input, onValueChange } = renderCombobox();

    type(input, "Hà Gi");
    await advance(DESTINATION_SUGGEST_DEBOUNCE_MS);
    fireEvent.keyDown(input, { key: "Escape" });
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(screen.getByRole("listbox")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("option", { name: /Hà Giang/ }));
    expect(onValueChange).toHaveBeenLastCalledWith("Hà Giang", haGiang);
  });

  it("keeps free text: typing reports no suggestion and Enter still submits the form", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ results: [haGiang] })),
    );
    const onSubmit = vi.fn((event: React.FormEvent) => event.preventDefault());
    const onValueChange = vi.fn();
    render(
      <form onSubmit={onSubmit}>
        <label htmlFor="destination">Destination</label>
        <DestinationCombobox id="destination" name="destination" onValueChange={onValueChange} />
        <button type="submit">Go</button>
      </form>,
    );
    const input = screen.getByRole("combobox", { name: "Destination" });

    type(input, "Hà Giang loop");
    await advance(DESTINATION_SUGGEST_DEBOUNCE_MS);
    expect(onValueChange).toHaveBeenLastCalledWith("Hà Giang loop", null);
    expect(screen.getByRole("listbox")).toBeInTheDocument();
    // No option is highlighted, so Enter is left to the form (not default-prevented).
    expect(fireEvent.keyDown(input, { key: "Enter" })).toBe(true);
    fireEvent.submit(input.closest("form")!);
    expect(onSubmit).toHaveBeenCalledOnce();
    expect(new FormData(input.closest("form")!).get("destination")).toBe("Hà Giang loop");
  });

  it("shows a quiet hint when suggestions are unavailable (503) and typing keeps working", async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({ error: { code: "GEOCODING_UNAVAILABLE", message: "Unavailable" } }, 503),
    );
    vi.stubGlobal("fetch", fetchMock);
    const { input, onValueChange } = renderCombobox();

    type(input, "Hội An");
    await advance(DESTINATION_SUGGEST_DEBOUNCE_MS);

    const status = screen.getByRole("status");
    expect(status).toHaveTextContent(DESTINATION_SUGGEST_MESSAGES.unavailable);
    expect(status.textContent).toMatch(/^Suggestions unavailable/);
    expect(status).toHaveClass("text-muted-foreground");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(input).not.toHaveAttribute("aria-invalid");

    type(input, "Hội An cổ");
    expect(input).toHaveValue("Hội An cổ");
    expect(onValueChange).toHaveBeenLastCalledWith("Hội An cổ", null);
  });

  it("treats a network failure like unavailable suggestions", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("Failed to fetch");
      }),
    );
    const { input } = renderCombobox();

    type(input, "Huế");
    await advance(DESTINATION_SUGGEST_DEBOUNCE_MS);

    expect(screen.getByRole("status")).toHaveTextContent(DESTINATION_SUGGEST_MESSAGES.unavailable);
  });

  it("does not ask for text longer than the route accepts (80 characters)", async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ results: [] }));
    vi.stubGlobal("fetch", fetchMock);
    const { input } = renderCombobox();

    type(input, "a".repeat(81));
    await advance(DESTINATION_SUGGEST_DEBOUNCE_MS * 2);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("works uncontrolled from a default value and as a controlled input", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ results: [] })),
    );
    const { unmount } = render(<DestinationCombobox defaultValue="Đà Lạt" />);
    const own = screen.getByRole("combobox");
    expect(own).toHaveValue("Đà Lạt");
    type(own, "Đà Nẵng");
    expect(own).toHaveValue("Đà Nẵng");
    unmount();

    render(<DestinationCombobox value="Huế" onValueChange={vi.fn()} />);
    const controlled = screen.getByRole("combobox");
    type(controlled, "Hue city");
    // The parent did not update `value`, so the text stays.
    expect(controlled).toHaveValue("Huế");
  });
});
