import { describe, expect, it } from "vitest";
import { formatRelative, initials } from "./format";

const now = Date.parse("2026-06-15T12:00:00Z");
const at = (secsFromNow: number) => new Date(now + secsFromNow * 1000).toISOString();
// The words depend on the locale, so the expected text comes from Intl too.
const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });

describe("formatRelative", () => {
  it.each([-59, 0, 30])("says just now %ss from now", (secs) => {
    expect(formatRelative(at(secs), now)).toBe("just now");
  });

  it.each<[number, number, Intl.RelativeTimeFormatUnit]>([
    [-60, -1, "minute"],
    [-45 * 60, -45, "minute"],
    [-3 * 3600, -3, "hour"],
    [-2 * 86_400, -2, "day"],
    [-90 * 86_400, -3, "month"],
    [-400 * 86_400, -1, "year"],
    [-(59 * 60 + 40), -1, "hour"],
    [-(23 * 3600 + 50 * 60), -1, "day"],
    [2 * 3600, 2, "hour"],
  ])("puts %ss in the largest unit it fills", (secs, value, unit) => {
    expect(formatRelative(at(secs), now)).toBe(rtf.format(value, unit));
  });
});

describe("initials", () => {
  it.each([
    ["Ana Souza", "AS"],
    ["ana", "A"],
    ["  ana  maria   souza ", "AS"],
    ["élodie durand", "ÉD"],
    ["😀 Smile", "😀S"],
    ["Carla (theirs)", "CT"],
    ["- Ana -", "A"],
    ["", "?"],
    ["   ", "?"],
  ])("%j → %j", (name, want) => {
    expect(initials(name)).toBe(want);
  });
});
