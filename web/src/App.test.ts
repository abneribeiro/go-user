import { screen } from "@testing-library/svelte";
import { describe, expect, it } from "vitest";
import { mockFetch, problem, renderApp } from "./test/render";

describe("app shell", () => {
  it("shows the api as being checked until it answers", async () => {
    mockFetch({ "GET /readyz": () => new Promise<Response>(() => {}) });
    renderApp("/");
    expect(await screen.findByText("Checking API")).toBeInTheDocument();
  });

  it("shows the api as ready", async () => {
    mockFetch({});
    renderApp("/");
    expect(await screen.findByText("API ready")).toBeInTheDocument();
  });

  it("shows the api as unavailable", async () => {
    mockFetch({ "GET /readyz": () => problem(503, "Service Unavailable", "database unavailable") });
    renderApp("/");
    expect(await screen.findByText("API unavailable")).toBeInTheDocument();
  });

  it("renders the not-found page for unknown paths", async () => {
    mockFetch({});
    renderApp("/nope");
    expect(await screen.findByText("This page does not exist.")).toBeInTheDocument();
  });

  it("shows a malformed user path as a missing user, without a request", async () => {
    const { calls } = mockFetch({});
    renderApp("/users/%E0%A4%A");
    expect(await screen.findByText("This user does not exist.")).toBeInTheDocument();
    expect(calls).toHaveLength(0);
  });
});
