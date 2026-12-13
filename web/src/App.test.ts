import { screen, waitFor } from "@testing-library/svelte";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { json, mockFetch, problem, renderApp } from "./test/render";

const noUsers = () => json({ items: [], total: 0, limit: 20, offset: 0 });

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

  it.each([
    ["/", "Users – go-user"],
    ["/users/new", "New user – go-user"],
    ["/users/abc", "User not found – go-user"],
    ["/nope", "Page not found – go-user"],
  ])("titles %s", async (path, title) => {
    mockFetch({ "GET /v1/users": noUsers });
    renderApp(path);
    await waitFor(() => expect(document.title).toBe(title));
  });

  it("announces the page after a client-side navigation, not on the first load", async () => {
    mockFetch({ "GET /v1/users": noUsers });
    renderApp("/");
    await screen.findByText("No users yet.");
    const link = screen.getByRole("link", { name: "New user" });
    const region = document.querySelector('[aria-live="assertive"]');
    expect(region?.textContent).toBe("");

    await userEvent.setup().click(link);
    await waitFor(() => expect(region).toHaveTextContent("New user – go-user"));
  });
});
