import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { useModels } from "./useModels";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

it("ignores ORCA snapshots saved before provider conflicts were retained", () => {
  window.localStorage.setItem(
    "or-free:models-cache:orca:v1",
    JSON.stringify({ savedAt: Date.now(), payload: { data: [{ id: "old/model" }] } }),
  );
  const client = new QueryClient({ defaultOptions: { queries: { enabled: false } } });
  function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  }
  const { result } = renderHook(() => useModels(), { wrapper: Wrapper });
  expect(result.current.data).toBeUndefined();
  client.clear();
});

it("keeps loading when the primary fails and fallback remains pending", async () => {
  window.localStorage.clear();
  let finishFallback: (value: Response) => void = () => {};
  function fetchSource(input: RequestInfo | URL): Promise<Response> {
    const url = String(input);
    if (url.includes("openrouter.ai")) return Promise.reject(new Error("primary unavailable"));
    if (url.includes("models.dev"))
      return Promise.resolve(Response.json({ openrouter: { models: {} } }));
    return new Promise((resolve) => {
      finishFallback = resolve;
    });
  }
  vi.stubGlobal("fetch", fetchSource);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  }
  const { result } = renderHook(() => useModels(), { wrapper: Wrapper });
  await waitFor(() => expect(client.getQueryState(["models", "or"])?.status).toBe("error"));
  expect(result.current.isLoading).toBe(true);
  await act(async () => finishFallback(Response.json({ data: [] })));
  await waitFor(() => expect(result.current.isLoading).toBe(false));
  client.clear();
});

it.each(["input", "timeout"])(
  "releases partial results on %s while a peer hangs and retires only obsolete keys",
  async (trigger) => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    function Wrapper({ children }: { children: ReactNode }) {
      return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    }
    window.localStorage.setItem("or-free:models-cache:models-dev:v1", "obsolete");
    window.localStorage.setItem("theme", "light");
    vi.stubGlobal("fetch", (input: RequestInfo | URL) =>
      String(input).includes("openrouter.ai")
        ? Promise.resolve(Response.json({ data: [{ id: "primary" }] }))
        : new Promise(() => {}),
    );
    const { result } = renderHook(() => useModels(), { wrapper: Wrapper });
    await waitFor(() => expect(client.getQueryState(["models", "or"])?.status).toBe("success"));
    expect(result.current.isLoading).toBe(true);
    if (trigger === "input")
      act(() => {
        window.dispatchEvent(new Event("input"));
      });
    await waitFor(() => expect(result.current.data?.data[0].id).toBe("primary"), { timeout: 700 });
    expect(window.localStorage.getItem("or-free:models-cache:models-dev:v1")).toBeNull();
    expect(window.localStorage.getItem("theme")).toBe("light");
    client.clear();
  },
);
