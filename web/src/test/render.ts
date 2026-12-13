import { QueryClient } from "@tanstack/svelte-query";
import { render } from "@testing-library/svelte";
import App from "../App.svelte";
import type { User } from "../api/types";
import { location } from "../lib/router.svelte";

/** Renders the whole app at `path` with a fresh query client and no retries. */
export function renderApp(path: string) {
  window.history.replaceState(null, "", path);
  location.sync();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return { client, ...render(App, { props: { client } }) };
}

export const currentUrl = () => window.location.pathname + window.location.search;

type Handler = (req: Request) => Response | Promise<Response>;

/** Stubs fetch with handlers keyed by "METHOD /path", query string ignored. */
export function mockFetch(handlers: Record<string, Handler>) {
  const calls: Request[] = [];
  const routes: Record<string, Handler> = { "GET /readyz": () => json({ status: "ok" }), ...handlers };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const req = new Request(new URL(String(input), "http://localhost"), init);
      const key = `${req.method} ${new URL(req.url).pathname}`;
      if (key !== "GET /readyz") calls.push(req);
      return routes[key]?.(req) ?? problem(404, "Not Found", `no mock for ${key}`);
    }),
  );
  const sent = (method: string, path?: string) =>
    calls.filter((r) => r.method === method && (path === undefined || new URL(r.url).pathname === path));
  return { calls, sent };
}

export const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } });

export const problem = (status: number, title: string, detail?: string) =>
  json({ type: "about:blank", title, status, detail }, status, { "Content-Type": "application/problem+json" });

export const versioned = (u: User, status = 200) => json(u, status, { ETag: `"${u.version}"` });

/** A list endpoint over `db` that honours limit and offset. */
export function listFrom(db: { users: User[] }): Handler {
  return (req) => {
    const q = new URL(req.url).searchParams;
    const limit = Number(q.get("limit"));
    const offset = Number(q.get("offset"));
    return json({ items: db.users.slice(offset, offset + limit), total: db.users.length, limit, offset });
  };
}
