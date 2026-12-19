import { mergeModelSources } from "../src/lib/openrouter";
import { assessPricing } from "../src/lib/pricing";
import { model } from "./fixture";

let primary = "pending";
let alternate = "pending";
let metadata = "pending";

export function openRouter(output: "text" | "audio") {
  primary = output;
}

export function orca(tier: "zero" | "variable-first" | "paid-first") {
  alternate = tier;
}

export function modelsDev(output: "text" | "audio") {
  metadata = output;
}

function status() {
  const zero = { prompt: "0" };
  const variable = { prompt: "-1" };
  const paid = { prompt: "1" };
  const overrides =
    alternate === "zero"
      ? [zero]
      : alternate === "variable-first"
        ? [variable, paid]
        : [paid, variable];
  const merged = mergeModelSources(
    primary === "pending"
      ? undefined
      : { data: [{ ...model, architecture: { output_modalities: [primary] } }] },
    alternate === "pending"
      ? undefined
      : { data: [{ ...model, pricing: { ...model.pricing, overrides } }] },
    metadata === "pending"
      ? undefined
      : {
          openrouter: {
            id: "openrouter",
            models: {
              [model.id]: { id: model.id, modalities: { output: [metadata] } },
            },
          },
        },
  );
  return merged ? assessPricing(merged.data[0]).status : "absent";
}

export function paidTierIsDecisive() {
  if (alternate === "pending" || alternate === "zero") return true;
  return status() === (primary === "pending" ? "paid" : "unverified");
}

export function mediaNeedsEvidence() {
  return (primary !== "audio" && metadata !== "audio") || status() !== "free";
}

export function zeroTextIsFree() {
  if (primary === "pending" && alternate === "pending") return status() === "absent";
  if (primary === "audio" || metadata === "audio") return true;
  return (status() === "free") === (alternate === "pending" || alternate === "zero");
}
