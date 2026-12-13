// A small History API router: three routes do not need a library. The go
// server answers any of these paths with index.html.
//
// URL and URLSearchParams below are throwaway values read once, never state:
// reactivity lives in the two $state fields of Location.
/* eslint-disable svelte/prefer-svelte-reactivity */

type Route =
  | { name: "list" }
  | { name: "new" }
  | { name: "detail"; id: string }
  | { name: "not-found" };

export function match(pathname: string): Route {
  const path = pathname.replace(/\/+$/, "") || "/";
  if (path === "/") return { name: "list" };
  if (path === "/users/new") return { name: "new" };
  const m = /^\/users\/([^/]+)$/.exec(path);
  // Not decoded: an id is digits only, and a malformed escape would throw.
  if (m?.[1]) return { name: "detail", id: m[1] };
  return { name: "not-found" };
}

class Location {
  pathname = $state(window.location.pathname);
  search = $state(window.location.search);

  readonly route = $derived(match(this.pathname));
  readonly query = $derived(new URLSearchParams(this.search));

  sync() {
    this.pathname = window.location.pathname;
    this.search = window.location.search;
  }
}

export const location = new Location();

export function navigate(to: string, opts: { replace?: boolean } = {}) {
  const url = new URL(to, window.location.href);
  if (url.pathname + url.search === window.location.pathname + window.location.search) return;
  if (opts.replace) history.replaceState(null, "", url);
  else history.pushState(null, "", url);
  location.sync();
  if (!opts.replace) window.scrollTo(0, 0);
}

/** Replaces the query string, keeping the path. `null` removes a key. */
export function setQuery(params: Record<string, string | null>, opts: { replace?: boolean } = {}) {
  const q = new URLSearchParams(location.search);
  for (const [k, v] of Object.entries(params)) {
    if (v === null) q.delete(k);
    else q.set(k, v);
  }
  const s = q.toString();
  navigate(location.pathname + (s ? `?${s}` : ""), opts);
}

/** Wires back/forward and same-origin link clicks. Returns a cleanup. */
export function startRouter(): () => void {
  const onPop = () => location.sync();
  const onClick = (e: MouseEvent) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = (e.target as Element | null)?.closest?.("a");
    if (!a || a.target || a.hasAttribute("download")) return;
    const url = new URL(a.href, window.location.href);
    if (url.origin !== window.location.origin) return;
    // Paths the app does not own (/docs, /swagger, the api) load from the server.
    if (match(url.pathname).name === "not-found") return;
    // Same page, new hash: the browser scrolls to it, and navigate would not.
    if (url.hash && url.pathname === window.location.pathname && url.search === window.location.search) return;
    e.preventDefault();
    navigate(url.pathname + url.search + url.hash);
  };
  window.addEventListener("popstate", onPop);
  document.addEventListener("click", onClick);
  return () => {
    window.removeEventListener("popstate", onPop);
    document.removeEventListener("click", onClick);
  };
}
