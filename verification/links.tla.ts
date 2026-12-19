import {
  createDefaultExplorerState,
  parseExplorerStateFromSearch,
  serializeExplorerState,
} from "../src/lib/urlState";
import type { SortKey } from "../src/types/explorer";

// JS.tla has no URLSearchParams. Model its lossless ordered key/value transport;
// urlState.test.ts exercises the actual platform encoding and legacy links.
class Params {
  entries: [string, string][];

  constructor(query = "") {
    this.entries = query ? JSON.parse(query) : [];
  }

  get(key: string) {
    return this.entries.find(([name]) => name === key)?.[1] ?? null;
  }

  getAll(key: string) {
    return this.entries.filter(([name]) => name === key).map(([, value]) => value);
  }

  set(key: string, value: string) {
    this.entries = this.entries.filter(([name]) => name !== key);
    this.append(key, value);
  }

  append(key: string, value: string) {
    this.entries.push([key, value]);
  }

  toString() {
    return JSON.stringify(this.entries);
  }
}

Object.assign(globalThis, { URLSearchParams: Params });

let facet = "text";
let sort: SortKey = "created";
let strict = false;
let tools = true;

export function selectFacet(value: "text" | "a,b" | "a+b" | " a ") {
  facet = value;
}

export function toggleTools() {
  tools = !tools;
}

export function sortBy(key: SortKey) {
  sort = key;
}

export function setStrict(value: boolean) {
  strict = value;
}

export function sharePreservesFilters() {
  const state = createDefaultExplorerState(strict ? "strict" : "include_incomplete");
  state.q = "a + b?";
  state.supportedParameters = tools ? [facet, "tools"] : [facet];
  state.sortKey = sort;
  const restored = parseExplorerStateFromSearch(
    serializeExplorerState(state),
    strict ? "include_incomplete" : "strict",
  );
  return (
    restored.providerMode === state.providerMode &&
    restored.q === state.q &&
    restored.sortKey === sort &&
    restored.supportedParameters.length === state.supportedParameters.length &&
    restored.supportedParameters.every((value, index) => value === state.supportedParameters[index])
  );
}
