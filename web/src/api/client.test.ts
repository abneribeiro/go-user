import { describe, expect, it } from "vitest";
import { ana } from "../test/fixtures";
import { json, mockFetch, problem, versioned } from "../test/render";
import { ApiError, checkReady, createUser, deleteUser, getUser, listUsers, updateUser } from "./client";

describe("api client", () => {
  it("lists with limit and offset", async () => {
    const { calls } = mockFetch({ "GET /v1/users": () => json({ items: [ana], total: 1, limit: 20, offset: 40 }) });
    const page = await listUsers({ limit: 20, offset: 40 });
    expect(page.items).toHaveLength(1);
    expect(new URL(calls[0]!.url).search).toBe("?limit=20&offset=40");
  });

  it("reads the ETag on get", async () => {
    mockFetch({ "GET /v1/users/1": () => versioned(ana) });
    expect(await getUser(1)).toEqual({ data: ana, etag: '"3"' });
  });

  it("keeps the ETag strong when a proxy weakened it", async () => {
    mockFetch({ "GET /v1/users/1": () => json(ana, 200, { ETag: 'W/"3"' }) });
    expect((await getUser(1)).etag).toBe('"3"');
  });

  it("sends a json body on create", async () => {
    const { calls } = mockFetch({ "POST /v1/users": () => versioned(ana, 201) });
    await createUser({ name: "Ana", email: "ana@example.com" });
    expect(calls[0]!.headers.get("Content-Type")).toBe("application/json");
    expect(await calls[0]!.json()).toEqual({ name: "Ana", email: "ana@example.com" });
  });

  it("sends If-Match on update and returns the new ETag", async () => {
    const { calls } = mockFetch({ "PATCH /v1/users/1": () => versioned({ ...ana, version: 4 }) });
    const res = await updateUser(1, { name: "Al" }, '"3"');
    expect(calls[0]!.headers.get("If-Match")).toBe('"3"');
    expect(await calls[0]!.json()).toEqual({ name: "Al" });
    expect(res.etag).toBe('"4"');
  });

  it("turns problem+json into ApiError", async () => {
    mockFetch({ "PATCH /v1/users/1": () => problem(412, "Precondition Failed", "the user changed since you read it") });
    const err = await updateUser(1, { name: "x" }, '"1"').catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 412, title: "Precondition Failed", detail: "the user changed since you read it" });
  });

  it("reads the text/plain timeout body as a problem", async () => {
    mockFetch({
      "GET /v1/users/1": () =>
        new Response('{"type":"about:blank","title":"Service Unavailable","status":503,"detail":"the request took too long"}', {
          status: 503,
          headers: { "Content-Type": "text/plain; charset=utf-8" },
        }),
    });
    await expect(getUser(1)).rejects.toMatchObject({ status: 503, detail: "the request took too long" });
  });

  it("maps a network failure to status 0", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    await expect(listUsers({ limit: 20, offset: 0 })).rejects.toMatchObject({
      status: 0,
      title: "Network error",
      detail: "Could not reach the API. Check that it is running.",
    });
  });

  it("sends a valid request id", async () => {
    const { calls } = mockFetch({ "DELETE /v1/users/1": () => new Response(null, { status: 204 }) });
    await deleteUser(1);
    expect(calls[0]!.headers.get("X-Request-ID")).toMatch(/^[A-Za-z0-9._-]{1,64}$/);
  });

  it("reports readiness", async () => {
    mockFetch({ "GET /readyz": () => problem(503, "Service Unavailable", "database unavailable") });
    expect(await checkReady()).toBe(false);
  });
});
