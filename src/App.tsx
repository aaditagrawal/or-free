import { useMemo, useState, useEffect } from "react";
import { CommandPalette } from "./components/CommandPalette";
import { ConfigGenerator } from "./components/ConfigGenerator";
import { EmptyState } from "./components/EmptyState";
import { ErrorState } from "./components/ErrorState";
import { Header } from "./components/Header";
import { MetricsStrip } from "./components/MetricsStrip";
import { ModelsTable } from "./components/ModelsTable";
import { Toolbar } from "./components/Toolbar";
import { useHashRouter } from "./hooks/useHashRouter";
import { COMPACT_LAYOUT_QUERY, useMediaQuery } from "./hooks/useMediaQuery";
import { useModels } from "./hooks/useModels";
import { useTheme } from "./hooks/useTheme";
import { applyExplorerFilters } from "./lib/filterSort";
import { deriveModels, getFacets, getUtcDateStamp, selectActiveModels } from "./lib/models";
import { useExplorerState } from "./state/useExplorerState";

function formatUpdatedAt(timestamp: number): string {
  if (!timestamp) {
    return "Not yet loaded";
  }

  const d = new Date(timestamp);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function App() {
  const todayUtc = getUtcDateStamp();
  const { route, search, navigate } = useHashRouter();
  const [isPaletteOpen, setPaletteOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const { state, update, toggleListFilter, clearFilters, setProviderMode, setSort } =
    useExplorerState(search);
  const { theme, toggleTheme } = useTheme();
  const isCompactLayout = useMediaQuery(COMPACT_LAYOUT_QUERY);

  const modelsQuery = useModels();
  const models = useMemo(() => modelsQuery.data?.data ?? [], [modelsQuery.data]);

  const derived = useMemo(() => deriveModels(models, todayUtc), [models, todayUtc]);
  const freeAndUnexpired = useMemo(
    () => derived.filter((model) => model.isFree && model.isUnexpired),
    [derived],
  );

  const activeModels = useMemo(
    () => selectActiveModels(models, state.providerMode, state.pricingFilter, todayUtc),
    [models, state.providerMode, state.pricingFilter, todayUtc],
  );

  const filteredModels = useMemo(
    () => applyExplorerFilters(activeModels, state, todayUtc),
    [activeModels, state, todayUtc],
  );

  const facetSource = useMemo(
    () =>
      state.pricingFilter === "free" ? freeAndUnexpired : derived.filter((m) => m.isUnexpired),
    [state.pricingFilter, freeAndUnexpired, derived],
  );
  const facets = useMemo(() => getFacets(facetSource), [facetSource]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen((prev) => !prev);
      }

      if (event.key === "Escape") {
        setPaletteOpen(false);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const handleCopyShareUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setNotice("Share URL copied to clipboard");
      window.setTimeout(() => setNotice(null), 1800);
    } catch {
      setNotice("Clipboard access failed");
      window.setTimeout(() => setNotice(null), 1800);
    }
  };

  if (route === "config") {
    return (
      <div className="app-shell">
        <main className="app-layout">
          {modelsQuery.isLoading ? (
            <section className="panel state-panel">
              <h2>Loading models...</h2>
            </section>
          ) : modelsQuery.isError ? (
            <section className="panel state-panel">
              <h2>Unable to load models</h2>
              <p>
                {modelsQuery.error instanceof Error
                  ? modelsQuery.error.message
                  : "Model sources are unavailable"}
              </p>
            </section>
          ) : (
            <ConfigGenerator models={freeAndUnexpired} onBack={() => navigate("explorer")} />
          )}
        </main>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <main className="app-layout">
        <Header
          totalCount={models.length}
          freeCount={freeAndUnexpired.length}
          visibleCount={filteredModels.length}
          pricingFilter={state.pricingFilter}
          lastUpdatedText={formatUpdatedAt(modelsQuery.dataUpdatedAt)}
          onRefresh={() => void modelsQuery.refetch()}
          theme={theme}
          onToggleTheme={toggleTheme}
          onNavigateConfig={() => navigate("config")}
        />

        {isCompactLayout ? null : <MetricsStrip derivedAll={derived} visible={filteredModels} />}

        <Toolbar
          state={state}
          facets={facets}
          onUpdate={update}
          onToggleListFilter={toggleListFilter}
          onOpenPalette={() => setPaletteOpen(true)}
          onClearFilters={clearFilters}
          onProviderModeChange={setProviderMode}
        />

        {/* On narrow screens the four overview charts would push every result
            below the fold, so search comes first and the charts collapse. */}
        {isCompactLayout ? (
          <details className="overview-collapsible">
            <summary>
              Overview
              <span className="overview-collapsible-meta">
                {filteredModels.length} shown · {freeAndUnexpired.length} free
              </span>
            </summary>
            <MetricsStrip derivedAll={derived} visible={filteredModels} />
          </details>
        ) : null}

        {notice ? <p className="notice-banner">{notice}</p> : null}

        {modelsQuery.isLoading ? (
          <section className="panel state-panel">
            <h2 role="status">Loading models...</h2>
          </section>
        ) : null}

        {modelsQuery.isError ? (
          <ErrorState
            message={
              modelsQuery.error instanceof Error
                ? modelsQuery.error.message
                : "Unknown request error"
            }
            onRetry={() => void modelsQuery.refetch()}
          />
        ) : null}

        {!modelsQuery.isLoading && !modelsQuery.isError && filteredModels.length === 0 ? (
          <EmptyState hasModels={freeAndUnexpired.length > 0} />
        ) : null}

        {!modelsQuery.isLoading && !modelsQuery.isError && filteredModels.length > 0 ? (
          <ModelsTable
            models={filteredModels}
            providerMode={state.providerMode}
            pricingFilter={state.pricingFilter}
            sortKey={state.sortKey}
            sortDirection={state.sortDirection}
            onSortChange={setSort}
          />
        ) : null}
      </main>

      <CommandPalette
        open={isPaletteOpen}
        onOpenChange={setPaletteOpen}
        state={state}
        models={activeModels}
        providerFacets={facets.providers}
        onUpdate={update}
        onToggleProvider={(provider) => toggleListFilter("providers", provider)}
        onProviderModeChange={setProviderMode}
        onSortChange={setSort}
        onClearFilters={clearFilters}
        onRefresh={() => void modelsQuery.refetch()}
        onCopyShareUrl={handleCopyShareUrl}
        theme={theme}
        onToggleTheme={toggleTheme}
      />
    </div>
  );
}

export default App;
