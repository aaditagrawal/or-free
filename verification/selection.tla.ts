import { selectActiveModels } from "../src/lib/models";
import { model } from "./fixture";

let context: string | null = "8192";
let strict = false;
let paid = false;
let freeOnly = true;
let expiration = "2026-02-09";

export function reportContext(value: "8192" | "1" | "0" | "-1" | "" | "unknown" | "1.5" | null) {
  context = value;
}

export function reportExpiration(date: "2026-02-08" | "2026-02-09" | "2026-02-10") {
  expiration = date;
}

export function setPaid(value: boolean) {
  paid = value;
}

export function setStrict(value: boolean) {
  strict = value;
}

export function setFreeOnly(value: boolean) {
  freeOnly = value;
}

export function selectionMatchesPolicy() {
  const result = selectActiveModels(
    [
      {
        ...model,
        top_provider: { context_length: context },
        expiration_date: expiration,
        pricing: { prompt: paid ? "1" : "0", completion: "0" },
      },
    ],
    strict ? "strict" : "include_incomplete",
    freeOnly ? "free" : "all",
    "2026-02-09",
  );
  const expected =
    (!strict || context === "8192" || context === "1") &&
    !(paid && freeOnly) &&
    expiration !== "2026-02-08";
  return result.length === (expected ? 1 : 0);
}
