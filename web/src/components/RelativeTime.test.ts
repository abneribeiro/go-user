import { render, screen } from "@testing-library/svelte";
import { afterEach, expect, it, vi } from "vitest";
import RelativeTime from "./RelativeTime.svelte";

afterEach(() => vi.useRealTimers());

it("moves on as time passes", async () => {
  vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
  render(RelativeTime, { props: { datetime: new Date().toISOString() } });
  expect(screen.getByText("just now")).toBeInTheDocument();

  await vi.advanceTimersByTimeAsync(2 * 60_000);
  expect(screen.queryByText("just now")).not.toBeInTheDocument();
});
