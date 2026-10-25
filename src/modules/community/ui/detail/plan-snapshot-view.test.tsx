import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { PlanSnapshotView } from "@/modules/community/ui/detail/plan-snapshot-view";

const snapshot = {
  schemaVersion: 1 as const,
  places: [],
  days: [{ dayIndex: 1, notes: null, items: [] }],
};

describe("PlanSnapshotView", () => {
  it("uses the public wording for an empty day by default", () => {
    render(<PlanSnapshotView snapshot={snapshot} />);

    expect(screen.getByRole("heading", { name: "Day by day" })).toBeVisible();
    expect(screen.getByText("1 day · 0 stops")).toBeVisible();
    expect(screen.getByText("No places shared")).toBeVisible();
    expect(screen.getByText("No places to show on the map")).toBeVisible();
  });

  it("accepts its own empty-day message", () => {
    render(<PlanSnapshotView snapshot={snapshot} emptyDayMessage="Nothing left here." />);

    expect(screen.getByText("Nothing left here.")).toBeVisible();
    expect(screen.queryByText("No places shared")).not.toBeInTheDocument();
  });
});
