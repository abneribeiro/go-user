import type { CreateUserInput, Page, Problem, UpdateUserInput, User, Versioned } from "./types";

/** Every failure from the api, the network or a timeout comes out as this. */
export class ApiError extends Error {
  readonly status: number;
  readonly title: string;
  readonly detail: string | undefined;
  readonly requestId: string | undefined;

  constructor(status: number, title: string, detail?: string, requestId?: string) {
    super(detail ?? title);
    this.name = "ApiError";
    this.status = status;
    this.title = title;
    this.detail = detail;
    this.requestId = requestId;
  }
}

export function isApiError(err: unknown, status?: number): err is ApiError {
  return err instanceof ApiError && (status === undefined || err.status === status);
}

// The api accepts a client id of [A-Za-z0-9._-]{1,64} and echoes it back,
// so a failure in the ui can be found in the server log.
function newRequestId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}

interface RequestOptions {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  body?: unknown;
  ifMatch?: string;
  signal?: AbortSignal;
}

interface RawResponse<T> {
  data: T;
  headers: Headers;
}

async function request<T>(path: string, opts: RequestOptions = {}): Promise<RawResponse<T>> {
  const requestId = newRequestId();
  const headers: Record<string, string> = { Accept: "application/json", "X-Request-ID": requestId };
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";
  if (opts.ifMatch !== undefined) headers["If-Match"] = opts.ifMatch;

  let res: Response;
  try {
    res = await fetch(path, {
      method: opts.method ?? "GET",
      headers,
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
      signal: opts.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    throw new ApiError(0, "Network error", "Could not reach the API. Check that it is running.", requestId);
  }

  const id = res.headers.get("X-Request-ID") ?? requestId;
  if (!res.ok) throw await toApiError(res, id);
  if (res.status === 204) return { data: undefined as T, headers: res.headers };
  return { data: (await res.json()) as T, headers: res.headers };
}

// Problem bodies come as application/problem+json, except the handler
// timeout, which net/http sends as text/plain with the same json inside.
async function toApiError(res: Response, requestId: string): Promise<ApiError> {
  const text = await res.text().catch(() => "");
  try {
    const p = JSON.parse(text) as Partial<Problem>;
    if (typeof p.title === "string") {
      return new ApiError(res.status, p.title, p.detail, requestId);
    }
  } catch {
    // not json: fall through to the status line
  }
  return new ApiError(res.status, res.statusText || `HTTP ${res.status}`, text.trim() || undefined, requestId);
}

function etagOf(headers: Headers, user: User): string {
  // A compressing proxy may weaken the tag to W/"3", and If-Match takes only a
  // strong one; the fallback keeps the same strong format.
  return headers.get("ETag")?.replace(/^W\//, "") ?? `"${user.version}"`;
}

const usersPath = "/v1/users";
const userPath = (id: number) => `${usersPath}/${id}`;

export interface ListParams {
  limit: number;
  offset: number;
}

export async function listUsers(p: ListParams, signal?: AbortSignal): Promise<Page<User>> {
  const q = new URLSearchParams({ limit: String(p.limit), offset: String(p.offset) });
  return (await request<Page<User>>(`${usersPath}?${q}`, { signal })).data;
}

export async function getUser(id: number, signal?: AbortSignal): Promise<Versioned<User>> {
  const { data, headers } = await request<User>(userPath(id), { signal });
  return { data, etag: etagOf(headers, data) };
}

export async function createUser(input: CreateUserInput): Promise<Versioned<User>> {
  const { data, headers } = await request<User>(usersPath, { method: "POST", body: input });
  return { data, etag: etagOf(headers, data) };
}

/** Conditional update: a 412 means someone saved since `etag` was read. */
export async function updateUser(id: number, patch: UpdateUserInput, etag: string): Promise<Versioned<User>> {
  const { data, headers } = await request<User>(userPath(id), { method: "PATCH", body: patch, ifMatch: etag });
  return { data, etag: etagOf(headers, data) };
}

export async function deleteUser(id: number): Promise<void> {
  await request<void>(userPath(id), { method: "DELETE" });
}

/** true when the api and its database answer. */
export async function checkReady(signal?: AbortSignal): Promise<boolean> {
  try {
    await request<{ status: string }>("/readyz", { signal });
    return true;
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    return false;
  }
}
