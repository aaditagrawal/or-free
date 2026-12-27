import { afterEach, expect, it, vi } from "vitest";
import worker from "./index";
import { ORCA_URL } from "./catalogue";

const origin = "https://or.coolstuff.work";
const env = { ASSETS: { fetch: vi.fn() } };
const context = { waitUntil: vi.fn() };

function setup(response: Response) {
  const upstream = vi.fn().mockResolvedValue(response);
  const cache = {
    match: vi.fn().mockResolvedValue(undefined),
    put: vi.fn().mockResolvedValue(undefined),
  };
  vi.stubGlobal("fetch", upstream);
  vi.stubGlobal("caches", { default: cache });
  return { upstream, cache };
}

afterEach(() => vi.unstubAllGlobals());

it("projects only OpenRouter models and isolates public cache entries", async () => {
  const models = { example: { id: "example", reasoning: true } };
  const { upstream, cache } = setup(
    Response.json(
      { other: {}, openrouter: { models, env: ["unused"] } },
      { headers: { "Set-Cookie": "unexpected" } },
    ),
  );
  const url = origin + "/api/catalogue/models.dev";
  const response = await worker.fetch(
    new Request(url + "?ignored=1", {
      headers: { Cookie: "private", Authorization: "private" },
    }),
    env,
    context,
  );
  expect(upstream).toHaveBeenCalledWith("https://models.dev/api.json", {
    headers: { Accept: "application/json" },
    redirect: "manual",
    signal: expect.anything(),
  });
  expect(response.headers.has("Set-Cookie")).toBe(false);
  expect(response.headers.get("Cache-Control")).toBe("public, max-age=60");
  expect(await response.json()).toEqual({ openrouter: { id: "openrouter", models } });
  const [key, cached] = cache.put.mock.calls[0];
  expect(key.url).toBe(url);
  expect([...key.headers]).toEqual([]);
  cache.match.mockResolvedValue(cached);
  const head = await worker.fetch(new Request(url, { method: "HEAD" }), env, context);
  expect(head.body).toBeNull();
  expect(upstream).toHaveBeenCalledTimes(1);
});

it("keeps the old raw endpoint and adapts all provider charges on the new endpoint", async () => {
  const provider = {
    limits: {},
    supported_parameters: [],
    pricing: { text_input: "0", text_output: "0" },
  };
  const raw = {
    models: [
      {
        id: "x:free",
        input_modalities: ["text"],
        output_modalities: ["text"],
        providers: [provider, { ...provider, pricing: { per_request: "1" } }],
      },
    ],
  };
  const { upstream } = setup(Response.json(raw));
  const legacy = await worker.fetch(new Request(origin + "/api/models"), env, context);
  expect(await legacy.json()).toEqual(raw);
  expect(legacy.headers.get("Access-Control-Allow-Origin")).toBe("*");
  upstream.mockResolvedValue(Response.json(raw));
  const result = await worker.fetch(new Request(origin + "/api/catalogue/orca"), env, context);
  expect(upstream).toHaveBeenLastCalledWith(ORCA_URL, expect.anything());
  expect(await result.json()).toMatchObject({ data: [{ id: "x:free", orcaReportsCharge: true }] });
});

it.each(["orca", "models.dev"])("never caches errors or empty %s snapshots", async (name) => {
  const { upstream, cache } = setup(Response.json({ models: [], openrouter: { models: {} } }));
  const url = origin + "/api/catalogue/" + name;
  expect((await worker.fetch(new Request(url, { method: "POST" }), env, context)).status).toBe(405);
  expect(upstream).not.toHaveBeenCalled();
  const result = await worker.fetch(new Request(url), env, context);
  expect(result.status).toBe(502);
  expect(result.headers.get("Cache-Control")).toBe("no-store");
  upstream.mockRejectedValue(new Error("private details"));
  expect(await (await worker.fetch(new Request(url), env, context)).text()).toBe(
    "Catalogue unavailable",
  );
  expect(cache.put).not.toHaveBeenCalled();
});

it.each(["orca", "models.dev"])(
  "rejects %s redirects without following or caching them",
  async (name) => {
    const { upstream, cache } = setup(Response.redirect("https://example.invalid/private", 302));
    const response = await worker.fetch(
      new Request(origin + "/api/catalogue/" + name),
      env,
      context,
    );
    expect(upstream).toHaveBeenCalledTimes(1);
    expect(upstream).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ redirect: "manual" }),
    );
    expect(response.status).toBe(502);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.has("Location")).toBe(false);
    expect(cache.put).not.toHaveBeenCalled();
  },
);

it.each(["orca", "models.dev"])(
  "caps the browser TTL on %s edge hits and rejects expired hits",
  async (name) => {
    const { cache, upstream } = setup(new Response(null, { status: 503 }));
    const url = origin + "/api/catalogue/" + name;
    const hit = (age: string) =>
      Response.json(
        { sample: true },
        {
          headers: { "Cache-Control": "public, max-age=14400", Age: age, "CF-Cache-Status": "HIT" },
        },
      );
    for (const method of ["GET", "HEAD"]) {
      cache.match.mockResolvedValueOnce(hit("8"));
      const response = await worker.fetch(new Request(url, { method }), env, context);
      expect(response.status).toBe(200);
      expect(response.headers.get("Cache-Control")).toBe("public, max-age=60");
      expect(response.headers.get("Age")).toBe("8");
      expect(await response.text()).toBe(method === "GET" ? '{"sample":true}' : "");
    }
    expect(upstream).not.toHaveBeenCalled();
    cache.match.mockResolvedValueOnce(hit("60"));
    const expired = await worker.fetch(new Request(url), env, context);
    expect(upstream).toHaveBeenCalledTimes(1);
    expect(expired.status).toBe(502);
    expect(expired.headers.get("Cache-Control")).toBe("no-store");
  },
);
