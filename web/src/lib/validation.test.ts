import { describe, expect, it } from "vitest";
import { diff, normalize, validate } from "./validation";

describe("validate", () => {
  it("accepts a plain address", () => {
    expect(validate({ name: "Ana", email: "ana@example.com" })).toEqual({});
  });

  it.each([
    ["Victim <attacker@evil.com>"],
    ["no-at-sign"],
    ["a b@example.com"],
    ["@example.com"],
    ["a@"],
  ])("rejects %s", (email) => {
    expect(validate({ name: "Ana", email }).email).toBeDefined();
  });

  it("requires both fields after trimming", () => {
    expect(validate({ name: "  ", email: " " })).toEqual({ name: "Enter a name.", email: "Enter an email address." });
  });

  it("counts code points like go counts runes", () => {
    expect(validate({ name: "😀".repeat(50), email: "a@b.c" }).name).toBeUndefined();
    expect(validate({ name: "😀".repeat(51), email: "a@b.c" }).name).toBeDefined();
  });
});

describe("normalize and diff", () => {
  it("lowercases and trims the email", () => {
    expect(normalize({ name: " Ana ", email: " Ana@Example.COM " })).toEqual({ name: "Ana", email: "ana@example.com" });
  });

  it("sends only the fields that changed", () => {
    const stored = { name: "Ana", email: "ana@example.com" };
    expect(diff(stored, { name: "Ana", email: "ANA@example.com" })).toEqual({});
    expect(diff(stored, { name: "Ana B", email: "ana@example.com" })).toEqual({ name: "Ana B" });
  });
});
