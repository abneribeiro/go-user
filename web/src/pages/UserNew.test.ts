import { screen, waitFor } from "@testing-library/svelte";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { ana, makeUsers } from "../test/fixtures";
import { currentUrl, listFrom, mockFetch, problem, renderApp, versioned } from "../test/render";

const created = { ...ana, id: 7, name: "Ana Lima", version: 1 };

async function fill(name: string, email: string) {
  const user = userEvent.setup();
  if (name) await user.type(screen.getByLabelText("Name"), name);
  if (email) await user.type(screen.getByLabelText("Email"), email);
  return user;
}

describe("new user", () => {
  it("creates a user with a normalized body and opens it", async () => {
    const { sent } = mockFetch({
      "POST /v1/users": () => versioned(created, 201),
      "GET /v1/users/7": () => versioned(created),
    });
    renderApp("/users/new");

    const user = await fill("  Ana Lima ", " Ana@Example.COM ");
    await user.click(screen.getByRole("button", { name: "Create user" }));

    await waitFor(() => expect(currentUrl()).toBe("/users/7"));
    expect(await sent("POST", "/v1/users")[0]!.json()).toEqual({ name: "Ana Lima", email: "ana@example.com" });
    expect(await screen.findByText("User created")).toBeInTheDocument();
    expect(await screen.findByRole("heading", { level: 1, name: "Ana Lima" })).toBeInTheDocument();
  });

  it("shows the new user in the list it came from", async () => {
    const db = { users: makeUsers(2) };
    mockFetch({
      "GET /v1/users": listFrom(db),
      "POST /v1/users": () => {
        db.users.unshift(created);
        return versioned(created, 201);
      },
      "GET /v1/users/7": () => versioned(created),
    });
    const { client } = renderApp("/");
    // As with the app's stale time, a list read moments ago is reused unless marked stale.
    client.setDefaultOptions({ queries: { retry: false, staleTime: Infinity } });
    const user = userEvent.setup();
    await user.click(await screen.findByRole("link", { name: "New user" }));

    await fill("Ana Lima", "ana@example.com");
    await user.click(screen.getByRole("button", { name: "Create user" }));
    await waitFor(() => expect(currentUrl()).toBe("/users/7"));
    await user.click(screen.getByRole("link", { name: "All users" }));

    expect(await screen.findByRole("link", { name: "Ana Lima" })).toBeInTheDocument();
  });

  it("submits with enter", async () => {
    const { sent } = mockFetch({ "POST /v1/users": () => versioned(created, 201) });
    renderApp("/users/new");
    const user = await fill("Ana Lima", "ana@example.com");
    await user.keyboard("{Enter}");
    await waitFor(() => expect(sent("POST", "/v1/users")).toHaveLength(1));
  });

  it("blocks an invalid draft without a request and focuses the first bad field", async () => {
    const { calls } = mockFetch({});
    renderApp("/users/new");

    const user = await fill("", "Victim <attacker@evil.com>");
    await user.click(screen.getByRole("button", { name: "Create user" }));

    expect(screen.getByText("Enter a name.")).toBeInTheDocument();
    expect(screen.getByText("Use a plain address like name@example.com.")).toBeInTheDocument();
    expect(screen.getByLabelText("Name")).toHaveFocus();
    expect(screen.getByLabelText("Name")).toHaveAttribute("aria-invalid", "true");
    expect(calls).toHaveLength(0);

    // Errors follow the draft live after the first attempt.
    await user.type(screen.getByLabelText("Name"), "Ana");
    expect(screen.queryByText("Enter a name.")).not.toBeInTheDocument();
  });

  it("counts characters like the api once a value gets close to the limit", async () => {
    mockFetch({});
    renderApp("/users/new");
    const user = userEvent.setup();
    const name = screen.getByLabelText("Name");

    await user.click(name);
    await user.paste("😀".repeat(39));
    expect(name).not.toHaveAccessibleDescription();
    await user.paste("😀");
    expect(name).toHaveAccessibleDescription("40 of 50 characters");
  });

  it("puts a 409 on the email field", async () => {
    mockFetch({ "POST /v1/users": () => problem(409, "Conflict", "user already exists") });
    renderApp("/users/new");

    const user = await fill("Ana", "ana@example.com");
    await user.click(screen.getByRole("button", { name: "Create user" }));

    expect(await screen.findByText("Another user already uses this email.")).toBeInTheDocument();
    expect(screen.getByLabelText("Email")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText("Email")).toHaveFocus();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("puts a 422 detail on the field it names", async () => {
    mockFetch({
      "POST /v1/users": () => problem(422, "Unprocessable Entity", "invalid user: expected a plain address like name@example.com"),
    });
    renderApp("/users/new");

    const user = await fill("Ana", "ana@example");
    await user.click(screen.getByRole("button", { name: "Create user" }));

    expect(await screen.findByText("Expected a plain address like name@example.com.")).toBeInTheDocument();
    expect(screen.getByLabelText("Email")).toHaveAttribute("aria-invalid", "true");
  });

  it("shows a 422 that names no single field as a form alert", async () => {
    mockFetch({
      "POST /v1/users": () => problem(422, "Unprocessable Entity", "invalid user: name and email are required"),
    });
    renderApp("/users/new");

    const user = await fill("Ana", "ana@example.com");
    await user.click(screen.getByRole("button", { name: "Create user" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Could not create the user");
    expect(alert).toHaveTextContent("invalid user: name and email are required");
    expect(alert).toHaveTextContent(/Request ID: /);
  });

  it("cancel goes back to the list", async () => {
    mockFetch({ "GET /v1/users": listFrom({ users: [] }) });
    renderApp("/users/new");
    await userEvent.setup().click(screen.getByRole("button", { name: "Cancel" }));
    expect(currentUrl()).toBe("/");
  });
});
