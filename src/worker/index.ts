import { catalogueSource, ORCA_URL, projectCatalogue } from "./catalogue";

type Context = { waitUntil(task: Promise<void>): void };
declare const caches: { default: Pick<Cache, "match" | "put"> };

type Env = {
  ASSETS: { fetch: (request: Request) => Promise<Response> };
};

export default {
  async fetch(request: Request, env: Env, ctx: Context): Promise<Response> {
    const url = new URL(request.url);
    const source = catalogueSource(url.pathname);
    if (source) {
      if (request.method !== "GET" && request.method !== "HEAD") {
        return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
      }
      const key = new Request(url.origin + url.pathname);
      const cache = caches.default;
      let result = await cache.match(key).catch(() => undefined);
      if (!result) {
        result = await projectCatalogue(source);
        if (result.ok) ctx.waitUntil(cache.put(key, result.clone()).catch(() => {}));
      }
      return request.method === "HEAD" ? new Response(null, result) : result;
    }

    if (url.pathname === "/api/models") {
      return proxyModels(request);
    }

    return env.ASSETS.fetch(request);
  },
};

async function proxyModels(request: Request): Promise<Response> {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response("Method Not Allowed", { status: 405 });
  }

  const upstream = await fetch(ORCA_URL, {
    method: request.method,
    headers: { Accept: "application/json" },
  });

  const headers = new Headers(upstream.headers);
  headers.set("Access-Control-Allow-Origin", "*");
  headers.set("Cache-Control", "public, max-age=60");

  return new Response(upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers,
  });
}
