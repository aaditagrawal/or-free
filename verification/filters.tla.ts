import { applyExplorerFilters } from "../src/lib/filterSort";
import { selectActiveModels } from "../src/lib/models";
import { createDefaultExplorerState } from "../src/lib/urlState";
import type { ExpiryMode, ModeratedFilter } from "../src/types/explorer";
import { model } from "./fixture";

const today = "2026-02-09";
const catalog = Array.from(
  ["2026-02-08", today, "2026-03-11", "2026-03-12", null],
  (expiration_date, i) => ({
    ...model,
    expiration_date,
    id: `model/${i}`,
    context_length: 100 + i,
    top_provider: { context_length: 100 + i, is_moderated: i % 2 === 0 },
  }),
);
const active = selectActiveModels(catalog, "strict", "free", today);
let expiryMode: ExpiryMode = "all";
let moderated: ModeratedFilter = "all";
let minimum = 0;

export function setExpiry(value: ExpiryMode) {
  expiryMode = value;
}

export function setModeration(value: ModeratedFilter) {
  moderated = value;
}

export function setMinimum(value: 0 | 101 | 102 | 103 | 104 | 105) {
  minimum = value;
}

export function filtersIntersect() {
  const state = {
    ...createDefaultExplorerState("strict"),
    expiryMode,
    moderated,
    minContextLength: minimum,
  };
  const result = applyExplorerFilters(active, state, today);
  // Today and day 30 are included. Yesterday is never active, day 31 is not soon.
  const byExpiry = expiryMode === "all" ? [1, 2, 3, 4] : expiryMode === "no-expiry" ? [4] : [1, 2];
  const byModeration = moderated === "all" ? [1, 2, 3, 4] : moderated === "true" ? [2, 4] : [1, 3];
  const expected = byExpiry.filter((i) => byModeration.includes(i) && i >= minimum - 100);
  return (
    result.length === expected.length &&
    expected.every((i) => result.some((m) => m.id === `model/${i}`))
  );
}
