import { describe, expect, it } from "vitest";
import { match } from "./router.svelte";

describe("match", () => {
  it.each([
    ["/", { name: "list" }],
    ["/users/new", { name: "new" }],
    ["/users/42", { name: "detail", id: "42" }],
    ["/users/42/", { name: "detail", id: "42" }],
    ["/users/abc", { name: "detail", id: "abc" }],
    ["/users/%", { name: "detail", id: "%" }],
    ["/users/%E0%A4%A", { name: "detail", id: "%E0%A4%A" }],
    ["/nope", { name: "not-found" }],
    ["/docs", { name: "not-found" }],
  ])("%s", (path, route) => {
    expect(match(path)).toEqual(route);
  });
});
