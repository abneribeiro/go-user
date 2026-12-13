import type { Page, Route } from "@playwright/test";

// An in-memory stand-in for the go api with the same contract: ordering,
// envelope, ETag/If-Match (428, 412), duplicates (409), problem+json errors.
// Only used when no real api is given (see playwright.config.ts).

interface User {
  id: number;
  name: string;
  email: string;
  version: number;
  created_at: string;
  updated_at: string;
}

export class FakeApi {
  users = new Map<number, User>();
  #next = 1;

  seed(n: number) {
    for (let i = 0; i < n; i++) this.add(`User ${this.#next}`, `user${this.#next}@example.com`);
    return this;
  }

  add(name: string, email: string): User {
    const now = new Date().toISOString();
    const u = { id: this.#next++, name, email, version: 1, created_at: now, updated_at: now };
    this.users.set(u.id, u);
    return u;
  }

  /** Simulates someone else saving: bumps the version behind the ui's back. */
  touch(id: number, patch: Partial<Pick<User, "name" | "email">>) {
    const u = this.users.get(id)!;
    Object.assign(u, patch, { version: u.version + 1, updated_at: new Date().toISOString() });
  }

  async install(page: Page) {
    await page.route("**/readyz", (r) => r.fulfill({ json: { status: "ok" } }));
    await page.route(/\/v1\//, (r) => this.#handle(r));
  }

  #problem(r: Route, status: number, title: string, detail: string) {
    return r.fulfill({ status, contentType: "application/problem+json", body: JSON.stringify({ type: "about:blank", title, status, detail }) });
  }

  #user(r: Route, u: User, status = 200) {
    return r.fulfill({ status, contentType: "application/json", headers: { ETag: `"${u.version}"` }, body: JSON.stringify(u) });
  }

  #duplicate(email: string, except?: number) {
    return [...this.users.values()].some((u) => u.email === email && u.id !== except);
  }

  async #handle(r: Route) {
    const req = r.request();
    const url = new URL(req.url());
    const m = /^\/v1\/users(?:\/(\d+))?$/.exec(url.pathname);
    if (!m) return this.#problem(r, 404, "Not Found", "no api route matches this path");
    const id = m[1] ? Number(m[1]) : null;

    if (id === null && req.method() === "GET") {
      const limit = Number(url.searchParams.get("limit") ?? 20);
      const offset = Number(url.searchParams.get("offset") ?? 0);
      const all = [...this.users.values()].sort((a, b) => b.id - a.id);
      return r.fulfill({ json: { items: all.slice(offset, offset + limit), total: all.length, limit, offset } });
    }
    if (id === null && req.method() === "POST") {
      const body = req.postDataJSON() as { name: string; email: string };
      const name = body.name.trim();
      const email = body.email.trim().toLowerCase();
      if (this.#duplicate(email)) return this.#problem(r, 409, "Conflict", "user already exists");
      return this.#user(r, this.add(name, email), 201);
    }

    const u = id === null ? undefined : this.users.get(id);
    if (!u) return this.#problem(r, 404, "Not Found", "user not found");

    switch (req.method()) {
      case "GET":
        return this.#user(r, u);
      case "DELETE":
        this.users.delete(u.id);
        return r.fulfill({ status: 204 });
      case "PATCH": {
        const ifMatch = req.headers()["if-match"];
        if (!ifMatch) return this.#problem(r, 428, "Precondition Required", "If-Match is required");
        if (ifMatch !== `"${u.version}"`) {
          return this.#problem(r, 412, "Precondition Failed", "the user changed since you read it: GET it again and retry with the new ETag");
        }
        const body = req.postDataJSON() as { name?: string; email?: string };
        const email = body.email?.trim().toLowerCase();
        if (email && this.#duplicate(email, u.id)) return this.#problem(r, 409, "Conflict", "user already exists");
        this.touch(u.id, { ...(body.name !== undefined && { name: body.name.trim() }), ...(email && { email }) });
        return this.#user(r, u);
      }
    }
    return this.#problem(r, 405, "Method Not Allowed", "");
  }
}
