import { adaptOrcaResponse } from "../src/lib/orca";
import { mergeModelSources } from "../src/lib/openrouter";
import { deriveModels } from "../src/lib/models";
import { generateOpencodeConfig } from "../src/lib/opencode";
import { model } from "./fixture";

let primary = false;
let first = "0";
let second = "0";
let selected = false;

export function loadPrimary() {
  primary = true;
}

export function refreshProviders(a: "0" | "1" | "-1", b: "0" | "1" | "-1") {
  first = a;
  second = b;
}

export function toggleModel() {
  if (!eligibleModels().length) return;
  selected = !selected;
}

function provider(id: string, fee: string) {
  return {
    provider_id: id,
    provider_name: id,
    provider_region: null,
    context_length: 8192,
    supported_parameters: [],
    moderated: false,
    chat_completions: true,
    completions: false,
    limits: {
      text_output_tokens: 1024,
      text_input_tokens: null,
      image_input_tokens: null,
      images_per_input: null,
      requests_per_day: null,
      requests_per_minute: null,
    },
    pricing: {
      text_input: "0",
      text_output: "0",
      per_request: fee,
      tiers: null,
      audio_cache_write: null,
      audio_input: null,
      image_input: null,
      image_output: null,
      reasoning_output: null,
      text_cache_read: null,
      text_cache_write: null,
    },
  };
}

function eligibleModels() {
  const orca = adaptOrcaResponse({
    models: [
      {
        id: model.id,
        name: model.name,
        author_name: "Provider",
        created_at: "2026-01-01T00:00:00Z",
        input_modalities: ["text"],
        output_modalities: ["text"],
        providers: [provider("A", first), provider("B", second)],
      },
    ],
  });
  const merged = mergeModelSources(primary ? { data: [model] } : undefined, orca);
  if (merged?.data.length !== 1) throw new Error("Expected one merged model");
  // App passes freeAndUnexpired to ConfigGenerator, which intersects it with selected IDs.
  return deriveModels(merged.data, "2026-02-09").filter((m) => m.isFree && m.isUnexpired);
}

export function configContainsOnlyFreeSelections() {
  const eligible = eligibleModels();
  const config = generateOpencodeConfig(selected ? eligible : []);
  const free = first === "0" && second === "0";
  return (
    eligible.length === (free ? 1 : 0) &&
    Object.keys(config.provider.openrouter.models).length === (selected && free ? 1 : 0) &&
    config.model === (selected && free ? `openrouter/${model.id}` : undefined)
  );
}
