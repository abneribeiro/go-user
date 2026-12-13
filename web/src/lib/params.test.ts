import { describe, expect, it } from "vitest";
import { parseIntParam } from "./params";

describe("parseIntParam", () => {
  it.each([
    ["0", 0, undefined, 0],
    ["20", 1, 100, 20],
    ["100", 1, 100, 100],
    ["007", 1, undefined, 7],
    ["9007199254740991", 1, undefined, 9007199254740991],
  ])("reads %s", (raw, min, max, want) => {
    expect(parseIntParam(raw, min, max)).toBe(want);
  });

  it.each([
    [null, 0, undefined],
    [undefined, 1, undefined],
    ["", 0, undefined],
    ["abc", 1, undefined],
    ["0", 1, undefined],
    ["-1", 0, undefined],
    ["1.5", 1, undefined],
    ["1e3", 1, undefined],
    ["0x10", 1, undefined],
    [" 1", 1, undefined],
    ["+1", 1, undefined],
    ["101", 1, 100],
    ["9007199254740993", 1, undefined],
  ])("rejects %s", (raw, min, max) => {
    expect(parseIntParam(raw, min, max)).toBeNull();
  });
});
