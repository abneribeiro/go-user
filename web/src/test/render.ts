import { QueryClient } from "@tanstack/svelte-query";
import { render } from "@testing-library/svelte";
import App from "../App.svelte";
import { location } from "../lib/router.svelte";

/** Renders the whole app at `path` with a fresh query client and no retries. */
export function renderApp(path: string) {
  window.history.replaceState(null, "", path);
  location.sync();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return { client, ...render(App, { props: { client } }) };
}

/** The current path and query string, for asserting navigation. */
export const currentUrl = () => window.location.pathname + window.location.search;

/** A fetch stub: route handlers keyed by "METHOD /path" (query string ignored). */
export type Handler = (req: Request) => Response | Promise<Response>;

export function mockFetch(handlers: Record<string, Handler>) {
  const calls: Request[] = [];
  const withReady: Record<string, Handler> = { "GET /readyz": () => json({ status: "ok" }), ...handlers };
  const fn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = new Request(new URL(String(input), "http://localhost"), init);
    const key = `${req.method} ${new URL(req.url).pathname}`;
    if (key !== "GET /readyz") calls.push(req);
    const h = withReady[key];
    if (!h) return problem(404, "Not Found", `no mock for ${key}`);
    return h(req);
  });
  vi.stubGlobal("fetch", fn);
  return { fn, calls };
}

export function json(body: unknown, status = 200, type = "application/json", headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": type, ...headers } });
}

export function problem(status: number, title: string, detail?: string) {
  return json({ type: "about:blank", title, status, detail }, status, "application/problem+json");
}
