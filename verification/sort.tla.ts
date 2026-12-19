import { applyExplorerFilters } from "../src/lib/filterSort";
import { toDerivedModel } from "../src/lib/models";
import { createDefaultExplorerState } from "../src/lib/urlState";
import { model } from "./fixture";

let descending = false;
let value = "0";
let position = 0;

export function insertRate(rate: "0" | "1" | "-1" | "" | "unknown", index: 0 | 1 | 2) {
  value = rate;
  position = index;
}

export function reverse() {
  descending = !descending;
}

export function knownPricesFirstAndOrdered() {
  const state = createDefaultExplorerState();
  state.pricingFilter = "all";
  state.sortKey = "prompt_price";
  state.sortDirection = descending ? "desc" : "asc";
  const rates = ["2", "0"];
  rates.splice(position, 0, value);
  const models = rates.map((prompt, i) =>
    toDerivedModel({ ...model, id: String(i), pricing: { prompt, completion: "0" } }, "2026-02-09"),
  );
  const sorted = applyExplorerFilters(models, state, "2026-02-09");
  const known = value === "0" || value === "1";
  const expected = known
    ? descending
      ? ["2", value, "0"]
      : ["0", value, "2"]
    : descending
      ? ["2", "0", value]
      : ["0", "2", value];
  return (
    sorted.length === 3 && sorted.every((entry, i) => entry.raw.pricing.prompt === expected[i])
  );
}
