import { readStored, writeStored } from "../lib/storage";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import {
  fetchModelsDev,
  fetchOpenRouterModels,
  fetchOrcaModels,
  mergeModelSources,
} from "../lib/openrouter";
import type { ModelsDevResponse, OpenRouterModelsResponse } from "../types/openrouter";

const REFRESH_INTERVAL_MS = 5 * 60 * 1000;
const CACHE_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const MAX_CACHE_UNITS = 1_500_000;

type Source = "or" | "orca" | "models-dev";
type Cached<TPayload> = { payload: TPayload; savedAt: number };

function cacheKey(source: Source) {
  // ORCA v1 stored only the representative provider's rates.
  return `or-free:models-cache:${source}:${source === "or" ? "v1" : "v2"}`;
}

// The cached JSON is only as trustworthy as whatever last wrote it, so each
// decoder re-checks the one structural invariant the readers actually rely on
// and rejects the entry outright when it no longer holds.
function decodeOpenRouterModelsResponse(
  value: OpenRouterModelsResponse | null,
): OpenRouterModelsResponse | null {
  return Array.isArray(value?.data) ? value : null;
}

function decodeModelsDevResponse(value: ModelsDevResponse | null): ModelsDevResponse | null {
  return value?.openrouter?.models ? value : null;
}

function readCache<TPayload>(
  source: Source,
  decodePayload: (value: TPayload | null) => TPayload | null,
): Cached<TPayload> | null {
  if (!globalThis.window) return null;
  try {
    const raw = readStored(cacheKey(source));
    if (!raw || raw.length > MAX_CACHE_UNITS) return null;
    const parsed: Cached<TPayload> | null = JSON.parse(raw);
    if (!parsed) return null;
    const payload = decodePayload(parsed.payload ?? null);
    if (!payload) return null;
    // Number.isFinite does not coerce, so a corrupted non-numeric savedAt fails here too.
    if (!Number.isFinite(parsed.savedAt) || parsed.savedAt < 0 || parsed.savedAt > Date.now())
      return null;
    if (Date.now() - parsed.savedAt > CACHE_MAX_AGE_MS) return null;
    return { payload, savedAt: parsed.savedAt };
  } catch {
    return null;
  }
}

function writeCache<TPayload>(source: Source, payload: TPayload): void {
  const raw = JSON.stringify({ payload, savedAt: Date.now() } satisfies Cached<TPayload>);
  // Leave room for preferences and the other two feeds under a 5 MiB quota.
  if (raw.length <= MAX_CACHE_UNITS) writeStored(cacheKey(source), raw);
}

function withDeadline(signal: AbortSignal) {
  return AbortSignal.any([signal, AbortSignal.timeout(12_000)]);
}

async function fetchAndCacheOpenRouter(signal?: AbortSignal) {
  const payload = await fetchOpenRouterModels(signal);
  writeCache("or", payload);
  return payload;
}

async function fetchAndCacheOrca(signal?: AbortSignal) {
  const payload = await fetchOrcaModels(signal);
  writeCache("orca", payload);
  return payload;
}

async function fetchAndCacheModelsDev(signal?: AbortSignal) {
  const payload = await fetchModelsDev(signal);
  writeCache("models-dev", payload);
  return payload;
}

// Runs the sources in parallel. OR is the fast primary (~120ms, has
// expiration_date/description/etc). ORCA fills in any models OR doesn't list.
// models.dev enriches matching OpenRouter IDs with modalities, limits, and
// capability metadata. Either OR or ORCA arriving is enough to render the UI;
// the other sources merge in progressively when they land.
export function useModels() {
  useEffect(() => {
    try {
      // Retire oversized provider dumps and pre-conflict snapshots only.
      window.localStorage.removeItem("or-free:models-cache:models-dev:v1");
      window.localStorage.removeItem("or-free:models-cache:orca:v1");
    } catch {
      // Storage can be disabled.
    }
  }, []);
  const [initialCaches] = useState(() => ({
    or: readCache("or", decodeOpenRouterModelsResponse),
    orca: readCache("orca", decodeOpenRouterModelsResponse),
    modelsDev: readCache("models-dev", decodeModelsDevResponse),
  }));

  const orInitial = initialCaches.or;
  const orcaInitial = initialCaches.orca;
  const modelsDevInitial = initialCaches.modelsDev;

  const orQuery = useQuery({
    queryKey: ["models", "or"],
    queryFn: ({ signal }) => fetchAndCacheOpenRouter(withDeadline(signal)),
    staleTime: REFRESH_INTERVAL_MS,
    refetchInterval: REFRESH_INTERVAL_MS,
    refetchOnWindowFocus: false,
    initialData: orInitial?.payload,
    initialDataUpdatedAt: orInitial?.savedAt,
  });

  const orcaQuery = useQuery({
    queryKey: ["models", "orca"],
    queryFn: ({ signal }) => fetchAndCacheOrca(withDeadline(signal)),
    staleTime: REFRESH_INTERVAL_MS,
    refetchInterval: REFRESH_INTERVAL_MS,
    refetchOnWindowFocus: false,
    initialData: orcaInitial?.payload,
    initialDataUpdatedAt: orcaInitial?.savedAt,
  });

  const modelsDevQuery = useQuery({
    queryKey: ["models", "models-dev"],
    queryFn: ({ signal }) => fetchAndCacheModelsDev(withDeadline(signal)),
    staleTime: REFRESH_INTERVAL_MS,
    refetchInterval: REFRESH_INTERVAL_MS,
    refetchOnWindowFocus: false,
    initialData: modelsDevInitial?.payload,
    initialDataUpdatedAt: modelsDevInitial?.savedAt,
  });

  // A late ORCA feed can insert several newer rows above the first visible
  // result. Give it one short window after the first result on an untouched cold
  // view. Any input, failure or cache hit releases available results now.
  const [showPartial, setShowPartial] = useState(Boolean(orInitial || orcaInitial));
  const coldStart =
    !showPartial &&
    !orQuery.isError &&
    !orcaQuery.isError &&
    ((orQuery.isSuccess && orcaQuery.isPending) || (orcaQuery.isSuccess && orQuery.isPending)) &&
    !orQuery.failureCount &&
    !orcaQuery.failureCount;
  useEffect(() => {
    if (showPartial || (!orQuery.isPending && !orcaQuery.isPending)) return;
    const release = () => setShowPartial(true);
    const timer = coldStart ? window.setTimeout(release, 180) : undefined;
    const events = ["pointerdown", "keydown", "input"];
    for (const event of events) window.addEventListener(event, release, true);
    return () => {
      window.clearTimeout(timer);
      for (const event of events) window.removeEventListener(event, release, true);
    };
  }, [coldStart, showPartial, orQuery.isPending, orcaQuery.isPending]);

  const merged = useMemo(
    () =>
      coldStart ? undefined : mergeModelSources(orQuery.data, orcaQuery.data, modelsDevQuery.data),
    [coldStart, orQuery.data, orcaQuery.data, modelsDevQuery.data],
  );

  // A failed source does not finish loading while the fallback is still pending.
  const hasData = (merged?.data.length ?? 0) > 0;
  const isLoading = !hasData && (orQuery.isPending || orcaQuery.isPending);

  // Error only when both fail — a single-source failure is survivable.
  const isError = !hasData && orQuery.isError && orcaQuery.isError;
  const error = isError ? (orQuery.error ?? orcaQuery.error) : null;

  const dataUpdatedAt = Math.max(
    orQuery.dataUpdatedAt ?? 0,
    orcaQuery.dataUpdatedAt ?? 0,
    modelsDevQuery.dataUpdatedAt ?? 0,
  );

  return {
    data: merged,
    isLoading,
    isError,
    error,
    dataUpdatedAt,
    refetch: async () => {
      const [or, orca, modelsDev] = await Promise.all([
        orQuery.refetch(),
        orcaQuery.refetch(),
        modelsDevQuery.refetch(),
      ]);
      return { or, orca, modelsDev };
    },
  };
}
