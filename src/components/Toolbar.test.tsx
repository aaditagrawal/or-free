import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { createDefaultExplorerState } from "../lib/urlState";
import type { ExplorerState } from "../types/explorer";
import { Toolbar } from "./Toolbar";

const FACETS = {
  providers: [],
  inputModalities: [],
  outputModalities: [],
  instructTypes: [],
  supportedParameters: [],
};

function renderToolbar(state: ExplorerState) {
  const onProviderModeChange = vi.fn();
  render(
    <Toolbar
      state={state}
      facets={FACETS}
      onUpdate={vi.fn()}
      onToggleListFilter={vi.fn()}
      onOpenPalette={vi.fn()}
      onClearFilters={vi.fn()}
      onProviderModeChange={onProviderModeChange}
    />,
  );
  return onProviderModeChange;
}

describe("Toolbar", () => {
  it("shows prompt price when a shared URL or the palette selects it", () => {
    renderToolbar({ ...createDefaultExplorerState(), sortKey: "prompt_price" });
    expect(screen.getByRole("combobox", { name: "Sort by" })).toHaveProperty(
      "value",
      "prompt_price",
    );
  });

  it("replaces the Strict/Incomplete selector with a context length checkbox", async () => {
    const user = userEvent.setup();
    const onProviderModeChange = renderToolbar(createDefaultExplorerState("include_incomplete"));

    expect(screen.queryByRole("combobox", { name: "Provider mode" })).toBeNull();

    const checkbox = screen.getByRole("checkbox", {
      name: "Require provider-reported context length",
    });
    expect(checkbox).toHaveProperty("checked", false);

    await user.click(checkbox);
    expect(onProviderModeChange).toHaveBeenCalledWith("strict");
  });

  it("reflects strict mode as a checked box and unchecks back to include_incomplete", async () => {
    const user = userEvent.setup();
    const onProviderModeChange = renderToolbar(createDefaultExplorerState("strict"));

    const checkbox = screen.getByRole("checkbox", {
      name: "Require provider-reported context length",
    });
    expect(checkbox).toHaveProperty("checked", true);

    await user.click(checkbox);
    expect(onProviderModeChange).toHaveBeenCalledWith("include_incomplete");
  });
});
