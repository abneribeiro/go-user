import { describe, expect, it } from "vitest";
import { match, startRouter } from "./router.svelte";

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

describe("link clicks", () => {
  function click(href: string) {
    const a = document.createElement("a");
    a.href = href;
    document.body.append(a);
    const e = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 });
    a.dispatchEvent(e);
    a.remove();
    return e.defaultPrevented;
  }

  it("routes a link to another page and leaves a hash on this one to the browser", () => {
    window.history.replaceState(null, "", "/users/1");
    const stop = startRouter();
    try {
      expect(click("/users/1#edit")).toBe(false);
      expect(click("/users/new")).toBe(true);
    } finally {
      stop();
    }
  });
});
