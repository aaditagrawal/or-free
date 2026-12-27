import { adaptOrcaResponse } from "../lib/orca.ts";
import type { ModelsDevResponse } from "../types/openrouter.ts";

export const CATALOGUE_TTL = 60;
export const CATALOGUE_CACHE_CONTROL = `public, max-age=${CATALOGUE_TTL}`;
export const ORCA_URL = "https://orca.orb.town/api/preview/v2/models";
const MODELS_DEV_URL = "https://models.dev/api.json";

export function catalogueSource(path: string) {
  if (path === "/api/catalogue/models.dev") return MODELS_DEV_URL;
  if (path === "/api/catalogue/orca") return ORCA_URL;
  return null;
}

// Only fixed public feeds. Never forward client headers, credentials, query
// parameters, redirects, upstream cookies or error bodies into a shared cache.
export async function projectCatalogue(source: NonNullable<ReturnType<typeof catalogueSource>>) {
  const signal = AbortSignal.timeout(8000);
  try {
    const upstream = await fetch(source, {
      headers: { Accept: "application/json" },
      // This compatibility date supports manual redirects. Reject all 3xx below.
      redirect: "manual",
      signal,
    });
    if (upstream.status !== 200) throw new Error("Unavailable feed");
    const headers = {
      "Cache-Control": CATALOGUE_CACHE_CONTROL,
      "X-Content-Type-Options": "nosniff",
    };
    if (source === MODELS_DEV_URL) {
      const payload: ModelsDevResponse = JSON.parse(await upstream.text());
      const models = payload?.openrouter?.models;
      if (
        !models ||
        Array.isArray(models) ||
        !Object.keys(models).length ||
        !Object.values(models).every((model) => model?.id)
      )
        throw new Error("Invalid model map");
      return Response.json({ openrouter: { id: "openrouter", models } }, { headers });
    }

    const raw: Parameters<typeof adaptOrcaResponse>[0] = JSON.parse(await upstream.text());
    if (!Array.isArray(raw?.models)) throw new Error("Invalid ORCA feed");
    const adapted = adaptOrcaResponse(raw);
    if (
      !adapted.data.length ||
      !adapted.data.every((model) => model.id && Array.isArray(model.supported_parameters))
    )
      throw new Error("Invalid ORCA models");
    return Response.json(adapted, { headers });
  } catch {
    return new Response("Catalogue unavailable", {
      status: signal.aborted ? 504 : 502,
      headers: { "Cache-Control": "no-store" },
    });
  }
}
