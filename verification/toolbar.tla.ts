import { Toolbar } from "../src/components/Toolbar";
import { createDefaultExplorerState, VALID_SORT_KEYS } from "../src/lib/urlState";
import type { SortKey } from "../src/types/explorer";
import { Children, isValidElement, type ReactNode } from "react";

// Inspect each stateless render once, outside the search, so React's internal
// bookkeeping doesn't become part of the explorer state.
const displayed = new Set(VALID_SORT_KEYS.filter(renderToolbar));
let sort: SortKey = "created";

export function sortBy(key: SortKey) {
  sort = key;
}

function hasSortOption(node: ReactNode, key: SortKey): boolean {
  if (!isValidElement<{ "aria-label"?: string; children?: ReactNode; value?: string }>(node)) {
    return false;
  }
  const children = Children.toArray(node.props.children);
  if (node.type === "select" && node.props["aria-label"] === "Sort by") {
    return (
      node.props.value === key &&
      children.some(
        (child) => isValidElement<{ value: string }>(child) && child.props.value === key,
      )
    );
  }
  return children.some((child) => hasSortOption(child, key));
}

function renderToolbar(key: SortKey): boolean {
  const state = createDefaultExplorerState();
  state.sortKey = key;
  const toolbar = Toolbar({
    state,
    facets: state,
    onUpdate() {},
    onToggleListFilter() {},
    onOpenPalette() {},
    onClearFilters() {},
    onProviderModeChange() {},
  });
  return hasSortOption(toolbar, key);
}

export function toolbarCanDisplaySort() {
  return displayed.has(sort);
}
