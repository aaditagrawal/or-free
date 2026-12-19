import type { DerivedModel, PricingFilter, ProviderMode } from "../types/explorer";
import type { NumericLike, OpenRouterModel } from "../types/openrouter";
import { assessPricing } from "./pricing";

export const MS_PER_DAY = 24 * 60 * 60 * 1000;
export const MODELS_DEV_LOGO_BASE_URL = "https://models.dev/logos";

export function toNumber(value: NumericLike | null | undefined): number {
  if (value == null) {
    return Number.NaN;
  }

  // Numbers round-trip exactly through String(), so the string path covers
  // both representations: "" / "abc" / "Infinity" all fall out as NaN.
  const trimmed = String(value).trim();
  if (trimmed.length === 0) {
    return Number.NaN;
  }

  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : Number.NaN;
}

export function getUtcDateStamp(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

function unixToMs(unixMaybeSeconds: number): number {
  if (!Number.isFinite(unixMaybeSeconds)) {
    return Date.now();
  }

  // OpenRouter currently returns second-based unix timestamps.
  return unixMaybeSeconds > 1e12 ? unixMaybeSeconds : unixMaybeSeconds * 1000;
}

export function getProviderId(modelId: string): string | null {
  const providerId = modelId.split("/")[0]?.replace(/^~+/, "").trim();

  return providerId ? providerId : null;
}

export function getProviderLogoUrl(providerId: string | null): string | null {
  if (!providerId) {
    return null;
  }

  return `${MODELS_DEV_LOGO_BASE_URL}/${encodeURIComponent(providerId)}.svg`;
}

// Zero token prices alone are not enough: non-token charges, tiered pricing,
// conflicting sources or a price quoted in the description all disqualify a
// model. See assessPricing for the full rule set.
export function isFree(model: OpenRouterModel): boolean {
  return assessPricing(model).status === "free";
}

export function isUnexpired(model: OpenRouterModel, todayUtc = getUtcDateStamp()): boolean {
  const expirationDate = model.expiration_date;
  if (!expirationDate) {
    return true;
  }

  return expirationDate >= todayUtc;
}

export function isProviderReady(model: OpenRouterModel): boolean {
  // Context length is the load-bearing field. max_completion_tokens is nice
  // to have but many upstream providers omit it; don't penalize the model
  // for that alone.
  const context = toNumber(model.top_provider?.context_length);
  return Number.isSafeInteger(context) && context > 0;
}

export function toDerivedModel(model: OpenRouterModel, todayUtc = getUtcDateStamp()): DerivedModel {
  const createdMs = unixToMs(model.created);
  const contextLength = model.context_length == null ? null : toNumber(model.context_length);
  const maxCompletionTokens =
    model.top_provider?.max_completion_tokens == null
      ? null
      : toNumber(model.top_provider.max_completion_tokens);
  const providerId = getProviderId(model.id);
  const pricing = assessPricing(model);

  return {
    raw: model,
    id: model.id,
    canonicalSlug: model.canonical_slug,
    providerId,
    providerLogoUrl: getProviderLogoUrl(providerId),
    name: model.name,
    description: model.description ?? "",
    createdMs,
    createdIso: new Date(createdMs).toISOString(),
    promptPrice: toNumber(model.pricing.prompt),
    completionPrice: toNumber(model.pricing.completion),
    contextLength: Number.isNaN(contextLength) ? null : contextLength,
    maxCompletionTokens:
      maxCompletionTokens == null || Number.isNaN(maxCompletionTokens) ? null : maxCompletionTokens,
    tokenizer: model.architecture.tokenizer ?? "Unknown",
    instructType: model.architecture.instruct_type ?? null,
    modality: model.architecture.modality ?? null,
    inputModalities: model.architecture.input_modalities ?? [],
    outputModalities: model.architecture.output_modalities ?? [],
    family: model.models_dev?.family ?? null,
    knowledge: model.models_dev?.knowledge ?? null,
    releaseDate: model.models_dev?.release_date ?? null,
    lastUpdated: model.models_dev?.last_updated ?? null,
    attachment: model.models_dev?.attachment ?? null,
    reasoning: model.models_dev?.reasoning ?? null,
    toolCall: model.models_dev?.tool_call ?? null,
    structuredOutput: model.models_dev?.structured_output ?? null,
    temperature: model.models_dev?.temperature ?? null,
    openWeights: model.models_dev?.open_weights ?? null,
    supportedParameters: model.supported_parameters ?? [],
    expirationDate: model.expiration_date ?? null,
    moderated: Boolean(model.top_provider?.is_moderated),
    isFree: pricing.status === "free",
    pricingStatus: pricing.status,
    pricingNotes: pricing.notes,
    isUnexpired: isUnexpired(model, todayUtc),
    isProviderReady: isProviderReady(model),
  };
}

export function deriveModels(
  models: OpenRouterModel[],
  todayUtc = getUtcDateStamp(),
): DerivedModel[] {
  return models.map((model) => toDerivedModel(model, todayUtc));
}

export function selectActiveModels(
  models: OpenRouterModel[],
  providerMode: ProviderMode,
  pricingFilter: PricingFilter,
  todayUtc = getUtcDateStamp(),
): DerivedModel[] {
  const derived = deriveModels(models, todayUtc);

  return derived.filter((model) => {
    if (pricingFilter === "free" && !model.isFree) {
      return false;
    }

    if (!model.isUnexpired) {
      return false;
    }

    if (providerMode === "strict") {
      return model.isProviderReady;
    }

    return true;
  });
}

export function daysUntilExpiration(
  expirationDate: string | null,
  todayUtc = getUtcDateStamp(),
): number | null {
  if (!expirationDate) {
    return null;
  }

  const start = new Date(`${todayUtc}T00:00:00.000Z`).getTime();
  const end = new Date(`${expirationDate}T00:00:00.000Z`).getTime();

  if (!Number.isFinite(start) || !Number.isFinite(end)) {
    return null;
  }

  return Math.floor((end - start) / MS_PER_DAY);
}

export function isExpiringSoon(
  expirationDate: string | null,
  todayUtc = getUtcDateStamp(),
): boolean {
  const days = daysUntilExpiration(expirationDate, todayUtc);
  if (days == null) {
    return false;
  }

  return days >= 0 && days <= 30;
}

export function getFacets(models: DerivedModel[]) {
  const providers = new Set<string>();
  const inputModalities = new Set<string>();
  const outputModalities = new Set<string>();
  const instructTypes = new Set<string>();
  const supportedParameters = new Set<string>();

  for (const model of models) {
    providers.add(model.tokenizer);

    for (const modality of model.inputModalities) {
      inputModalities.add(modality);
    }

    for (const modality of model.outputModalities) {
      outputModalities.add(modality);
    }

    instructTypes.add(model.instructType ?? "null");

    for (const parameter of model.supportedParameters) {
      supportedParameters.add(parameter);
    }
  }

  return {
    providers: [...providers].sort((a, b) => a.localeCompare(b)),
    inputModalities: [...inputModalities].sort((a, b) => a.localeCompare(b)),
    outputModalities: [...outputModalities].sort((a, b) => a.localeCompare(b)),
    instructTypes: [...instructTypes].sort((a, b) => a.localeCompare(b)),
    supportedParameters: [...supportedParameters].sort((a, b) => a.localeCompare(b)),
  };
}
