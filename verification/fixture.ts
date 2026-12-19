import type { OpenRouterModel } from "../src/types/openrouter";

export const model: OpenRouterModel = {
  id: "provider/model",
  canonical_slug: "provider/model",
  name: "Model",
  created: 1700000000,
  pricing: { prompt: "0", completion: "0" },
  context_length: 8192,
  architecture: { output_modalities: ["text"] },
  top_provider: { context_length: 8192 },
  supported_parameters: [],
};
