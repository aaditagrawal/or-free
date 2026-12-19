import { assessPricing } from "../src/lib/pricing";
import { model } from "./fixture";

let prompt: string | null = "0";
let request = "0";
let cost = 0;
let description = "$0";

export function tokenPrice(value: "0" | "1" | "-1" | "" | null) {
  prompt = value;
}

export function requestFee(value: "0" | "0.01" | "unknown") {
  request = value;
}

export function externalCost(value: 0 | 1 | -1) {
  cost = value;
}

export function describePrice(value: "$0" | "$0.08" | "$.08" | "1 USD") {
  description = value;
}

export function onlyConfirmedZeroIsFree() {
  const { status } = assessPricing({
    ...model,
    description,
    pricing: { prompt, completion: "0", request },
    models_dev: { id: model.id, cost: { output: cost } },
  });
  if (prompt === "1" || request === "0.01") return status === "paid";
  const free = prompt === "0" && request === "0" && cost === 0 && description === "$0";
  return status === (free ? "free" : "unverified");
}
