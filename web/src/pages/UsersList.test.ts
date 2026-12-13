import { screen, waitFor, within } from "@testing-library/svelte";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import type { User } from "../api/types";
import { formatDateTime } from "../lib/format";
import { json, mockFetch, problem, renderApp } from "../test/render";

afterEach(() => vi.unstubAllGlobals());

function makeUsers(n: number): User[] {
  // Newest first, the way the api orders them (id DESC).
  return Array.from({ length: n }, (_, i) => {
    const id = n - i;
    return {
      id,
      name: id === n ? "Ana Souza" : `User ${id}`,
      email: id === n ? "ana@example.com" : `user${id}@example.com`,
      version: 1 + (id % 3),
      created_at: "2026-01-01T10:00:00Z",
      updated_at: "2026-12-01T10:00:00Z",
    };
  });
}

/** A list endpoint backed by `db` that honours limit and offset. */
function listFrom(db: { users: User[] }) {
  return (req: Request) => {
    const q = new URL(req.url).searchParams;
    const limit = Number(q.get("limit"));
    const offset = Number(q.get("offset"));
    return json({ items: db.users.slice(offset, offset + limit), total: db.users.length, limit, offset });
  };
}

const listCalls = (calls: Request[]) =>
  calls
    .filter((r) => r.method === "GET" && new URL(r.url).pathname === "/v1/users")
    .map((r) => new URL(r.url).searchParams.toString());

const dataRows = () => screen.getAllByRole("row").slice(1);
const search = () => window.location.search;

describe("UsersList", () => {
  it("renders the users with their total, revision and links", async () => {
    const db = { users: makeUsers(45) };
    mockFetch({ "GET /v1/users": listFrom(db) });
    renderApp("/");

    expect(await screen.findByRole("link", { name: "Ana Souza" })).toHaveAttribute("href", "/users/45");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Users 45 total");
    expect(dataRows()).toHaveLength(20);
    const first = within(dataRows()[0]!);
    expect(first.getByText("ana@example.com")).toBeInTheDocument();
    expect(first.getByText("rev")).toBeInTheDocument();
    expect(first.getByRole("button", { name: "Delete Ana Souza" })).toBeInTheDocument();
    const updated = first.getByText((_, el) => el?.tagName === "TIME");
    expect(updated).toHaveAttribute("datetime", "2026-12-01T10:00:00Z");
    expect(updated).toHaveAttribute("title", formatDateTime("2026-12-01T10:00:00Z"));
    expect(screen.getByRole("table")).toBeInTheDocument();
    expect(screen.getAllByRole("columnheader").map((h) => h.getAttribute("scope"))).toEqual(Array(5).fill("col"));
    const nav = screen.getByRole("navigation", { name: "Pagination" });
    expect(within(nav).getByText("1–20 of 45")).toBeInTheDocument();
  });

  it("sends limit and offset from the url", async () => {
    const { calls } = mockFetch({ "GET /v1/users": listFrom({ users: makeUsers(45) }) });
    renderApp("/?limit=10&offset=20");

    expect(await screen.findByText("21–30 of 45")).toBeInTheDocument();
    expect(listCalls(calls)).toEqual(["limit=10&offset=20"]);
    expect(dataRows()).toHaveLength(10);
  });

  it("sanitizes a bad url instead of sending a request that would 400", async () => {
    const { calls } = mockFetch({ "GET /v1/users": listFrom({ users: makeUsers(45) }) });
    renderApp("/?limit=500&offset=-3");

    expect(await screen.findByText("1–20 of 45")).toBeInTheDocument();
    expect(listCalls(calls)).toEqual(["limit=20&offset=0"]);
    await waitFor(() => expect(search()).toBe(""));
  });

  it("treats a non-numeric limit as the default", async () => {
    const { calls } = mockFetch({ "GET /v1/users": listFrom({ users: makeUsers(45) }) });
    renderApp("/?limit=abc&offset=10");

    expect(await screen.findByText("11–30 of 45")).toBeInTheDocument();
    expect(listCalls(calls)).toEqual(["limit=20&offset=10"]);
    await waitFor(() => expect(search()).toBe("?offset=10"));
  });

  it("moves between pages with next and previous", async () => {
    const user = userEvent.setup();
    const { calls } = mockFetch({ "GET /v1/users": listFrom({ users: makeUsers(45) }) });
    renderApp("/");

    await screen.findByText("1–20 of 45");
    const prev = screen.getByRole("button", { name: "Previous" });
    const next = screen.getByRole("button", { name: "Next" });
    expect(prev).toHaveAttribute("aria-disabled", "true");
    expect(next).toHaveAttribute("aria-disabled", "false");

    await user.click(next);
    expect(await screen.findByText("21–40 of 45")).toBeInTheDocument();
    expect(await screen.findByRole("link", { name: "User 25" })).toBeInTheDocument();
    expect(search()).toBe("?offset=20");

    await user.click(next);
    expect(await screen.findByText("41–45 of 45")).toBeInTheDocument();
    await waitFor(() => expect(dataRows()).toHaveLength(5));
    expect(next).toHaveAttribute("aria-disabled", "true");
    await user.click(next); // no-op at the end
    expect(search()).toBe("?offset=40");

    await user.click(prev);
    expect(await screen.findByText("21–40 of 45")).toBeInTheDocument();
    // The test client has staleTime 0, so going back refetches the cached page in the background.
    expect(listCalls(calls).slice(0, 3)).toEqual(["limit=20&offset=0", "limit=20&offset=20", "limit=20&offset=40"]);
    expect(listCalls(calls).at(-1)).toBe("limit=20&offset=20");
  });

  it("resets the offset when the page size changes", async () => {
    const user = userEvent.setup();
    const { calls } = mockFetch({ "GET /v1/users": listFrom({ users: makeUsers(45) }) });
    renderApp("/?offset=20");

    await screen.findByText("21–40 of 45");
    await user.selectOptions(screen.getByRole("combobox", { name: "Rows" }), "50");

    expect(await screen.findByText("1–45 of 45")).toBeInTheDocument();
    expect(search()).toBe("?limit=50");
    expect(listCalls(calls).at(-1)).toBe("limit=50&offset=0");
  });

  it("keeps the previous page on screen, busy, while the next one loads", async () => {
    const user = userEvent.setup();
    const db = { users: makeUsers(45) };
    const list = listFrom(db);
    let release: () => void = () => {};
    mockFetch({
      "GET /v1/users": (req) => {
        if (new URL(req.url).searchParams.get("offset") === "0") return list(req);
        return new Promise((resolve) => {
          release = () => resolve(list(req));
        });
      },
    });
    renderApp("/");

    await screen.findByRole("link", { name: "Ana Souza" });
    await user.click(screen.getByRole("button", { name: "Next" }));

    const wrap = screen.getByRole("table").parentElement!;
    await waitFor(() => expect(wrap).toHaveAttribute("aria-busy", "true"));
    expect(wrap).toHaveAttribute("data-stale");
    expect(screen.getByRole("link", { name: "Ana Souza" })).toBeInTheDocument();

    release();
    expect(await screen.findByRole("link", { name: "User 25" })).toBeInTheDocument();
    expect(wrap).not.toHaveAttribute("aria-busy");
    expect(wrap).not.toHaveAttribute("data-stale");
  });

  it("goes to the last page when the offset is past the end", async () => {
    const { calls } = mockFetch({ "GET /v1/users": listFrom({ users: makeUsers(45) }) });
    renderApp("/?offset=100");

    expect(await screen.findByText("41–45 of 45")).toBeInTheDocument();
    expect(search()).toBe("?offset=40");
    expect(listCalls(calls)).toEqual(["limit=20&offset=100", "limit=20&offset=40"]);
  });

  it("shows skeleton rows on the first load", async () => {
    let release: () => void = () => {};
    mockFetch({
      "GET /v1/users": (req) =>
        new Promise((resolve) => {
          release = () => resolve(listFrom({ users: makeUsers(3) })(req));
        }),
    });
    renderApp("/");

    const table = screen.getByRole("table", { hidden: true });
    expect(table.querySelectorAll("tbody tr.skeleton-row")).toHaveLength(8);
    expect(table.parentElement).toHaveAttribute("aria-busy", "true");

    release();
    expect(await screen.findByRole("link", { name: "Ana Souza" })).toBeInTheDocument();
    expect(table.querySelectorAll("tbody tr.skeleton-row")).toHaveLength(0);
  });

  it("shows the empty state", async () => {
    mockFetch({ "GET /v1/users": listFrom({ users: [] }) });
    renderApp("/");

    expect(await screen.findByRole("heading", { name: "No users yet." })).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    // The empty state carries the only "New user": the header one is hidden.
    const links = screen.getAllByRole("link", { name: "New user" });
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAttribute("href", "/users/new");
  });

  it("shows the error and retries", async () => {
    const user = userEvent.setup();
    let fail = true;
    const list = listFrom({ users: makeUsers(3) });
    mockFetch({
      "GET /v1/users": (req) => (fail ? problem(500, "Internal Server Error", "The database is down.") : list(req)),
    });
    renderApp("/");

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Could not load users");
    expect(alert).toHaveTextContent("The database is down.");

    fail = false;
    await user.click(within(alert).getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("link", { name: "Ana Souza" })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("deletes a user after confirming", async () => {
    const user = userEvent.setup();
    const db = { users: makeUsers(3) };
    const { calls } = mockFetch({
      "GET /v1/users": listFrom(db),
      "DELETE /v1/users/3": () => {
        db.users = db.users.filter((u) => u.id !== 3);
        return new Response(null, { status: 204 });
      },
    });
    renderApp("/");

    await user.click(await screen.findByRole("button", { name: "Delete Ana Souza" }));
    const dialog = screen.getByRole("dialog", { name: "Delete user?" });
    expect(dialog).toHaveTextContent("Ana Souza");
    expect(dialog).toHaveTextContent("ana@example.com");

    await user.click(within(dialog).getByRole("button", { name: "Delete user" }));

    const status = screen.getByRole("status");
    expect(status).toHaveAttribute("aria-live", "polite");
    expect(await within(status).findByText("User deleted")).toBeInTheDocument();
    expect(calls.some((r) => r.method === "DELETE" && new URL(r.url).pathname === "/v1/users/3")).toBe(true);
    await waitFor(() => expect(screen.queryByRole("link", { name: "Ana Souza" })).not.toBeInTheDocument());
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveFocus();
  });

  it("cancels without deleting", async () => {
    const user = userEvent.setup();
    const { calls } = mockFetch({ "GET /v1/users": listFrom({ users: makeUsers(3) }) });
    renderApp("/");

    await user.click(await screen.findByRole("button", { name: "Delete Ana Souza" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(calls.some((r) => r.method === "DELETE")).toBe(false);
  });

  it("reopens the dialog after the browser closes it", async () => {
    const user = userEvent.setup();
    mockFetch({ "GET /v1/users": listFrom({ users: makeUsers(3) }) });
    renderApp("/");

    const remove = await screen.findByRole("button", { name: "Delete Ana Souza" });
    await user.click(remove);
    const dialog = document.querySelector("dialog")!;
    await waitFor(() => expect(dialog).toHaveAttribute("open"));
    dialog.close();
    await waitFor(() => expect(dialog).not.toHaveAttribute("open"));

    await user.click(remove);
    await waitFor(() => expect(dialog).toHaveAttribute("open"));
  });

  it("tells the user when it was already deleted", async () => {
    const user = userEvent.setup();
    const db = { users: makeUsers(3) };
    const { calls } = mockFetch({
      "GET /v1/users": listFrom(db),
      "DELETE /v1/users/3": () => {
        db.users = db.users.filter((u) => u.id !== 3);
        return problem(404, "Not Found", "user 3 not found");
      },
    });
    renderApp("/");

    await user.click(await screen.findByRole("button", { name: "Delete Ana Souza" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete user" }));

    expect(await screen.findByText("This user was already deleted")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("link", { name: "Ana Souza" })).not.toBeInTheDocument());
    expect(listCalls(calls).length).toBeGreaterThan(1);
  });

  it("shows the api detail in the dialog when the delete fails", async () => {
    const user = userEvent.setup();
    mockFetch({
      "GET /v1/users": listFrom({ users: makeUsers(3) }),
      "DELETE /v1/users/3": () => problem(500, "Internal Server Error", "The database is down."),
    });
    renderApp("/");

    const remove = await screen.findByRole("button", { name: "Delete Ana Souza" });
    await user.click(remove);
    const dialog = screen.getByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Delete user" }));

    const alert = await within(dialog).findByRole("alert");
    expect(alert).toHaveTextContent("Could not delete the user");
    expect(alert).toHaveTextContent("The database is down.");
    expect(dialog).toHaveAttribute("open");
    expect(screen.getByRole("link", { name: "Ana Souza" })).toBeInTheDocument();

    // Cancelling clears the failure: the next attempt starts clean.
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await user.click(remove);
    await waitFor(() => expect(dialog).toHaveAttribute("open"));
    expect(within(dialog).queryByRole("alert")).not.toBeInTheDocument();
  });

  it("keeps a delete the browser closed the dialog on out of the next user's dialog", async () => {
    const user = userEvent.setup();
    let fail!: () => void;
    mockFetch({
      "GET /v1/users": listFrom({ users: makeUsers(3) }),
      "DELETE /v1/users/3": () =>
        new Promise<Response>((resolve) => (fail = () => resolve(problem(500, "Internal Server Error", "The database is down.")))),
    });
    renderApp("/");

    await user.click(await screen.findByRole("button", { name: "Delete Ana Souza" }));
    const dialog = screen.getByRole("dialog") as HTMLDialogElement;
    await user.click(within(dialog).getByRole("button", { name: "Delete user" }));
    await waitFor(() => expect(fail).toBeDefined());
    dialog.close();
    fail();
    const confirm = within(dialog).getByRole("button", { name: "Delete user", hidden: true });
    await waitFor(() => expect(confirm).not.toHaveAttribute("aria-busy"));

    await user.click(screen.getByRole("button", { name: "Delete User 2" }));
    await waitFor(() => expect(dialog).toHaveAttribute("open"));
    expect(dialog).toHaveTextContent("User 2");
    expect(within(dialog).queryByRole("alert")).not.toBeInTheDocument();
  });
});
