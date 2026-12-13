import { screen, waitFor, within } from "@testing-library/svelte";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import type { User } from "../api/types";
import { formatDateTime } from "../lib/format";
import { currentUrl, json, mockFetch, problem, renderApp } from "../test/render";

const ana: User = {
  id: 1,
  name: "Ana",
  email: "ana@example.com",
  version: 3,
  created_at: "2026-01-01T10:00:00Z",
  updated_at: "2026-01-02T10:00:00Z",
};

const versioned = (u: User, status = 200) => json(u, status, "application/json", { ETag: `"${u.version}"` });
const userCalls = (calls: Request[], method: string) =>
  calls.filter((c) => c.method === method && new URL(c.url).pathname.startsWith("/v1/users"));

afterEach(() => vi.unstubAllGlobals());

async function loaded() {
  return screen.findByRole("heading", { level: 1 });
}

describe("user detail", () => {
  it("loads the user with its revision and dates", async () => {
    mockFetch({ "GET /v1/users/1": () => versioned(ana) });
    renderApp("/users/1");

    expect(await loaded()).toHaveTextContent("Ana");
    expect(screen.getByText("ana@example.com", { selector: "p" })).toBeInTheDocument();
    expect(document.querySelector(".page-head .rev")).toHaveTextContent("rev 3");
    expect(document.querySelector(`time[datetime="${ana.created_at}"]`)).toBeInTheDocument();
    expect(document.querySelector(`time[datetime="${ana.updated_at}"]`)).toHaveAttribute("title", formatDateTime(ana.updated_at));
    expect(screen.getByLabelText("Name")).toHaveValue("Ana");
    expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled();
    expect(screen.getByText("No changes")).toBeInTheDocument();
  });

  it("sends only the changed fields with the ETag it read, then shows the new revision", async () => {
    const { calls } = mockFetch({
      "GET /v1/users/1": () => versioned(ana),
      "PATCH /v1/users/1": () => versioned({ ...ana, name: "Ana Lima", version: 4 }),
    });
    renderApp("/users/1");
    await loaded();
    const user = userEvent.setup();

    await user.clear(screen.getByLabelText("Name"));
    await user.type(screen.getByLabelText("Name"), "  Ana Lima ");
    // Same email in another case normalizes to the stored one: not sent.
    await user.clear(screen.getByLabelText("Email"));
    await user.type(screen.getByLabelText("Email"), "ANA@example.com");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByText("Changes saved")).toBeInTheDocument();
    const [patch] = userCalls(calls, "PATCH");
    expect(patch!.headers.get("If-Match")).toBe('"3"');
    expect(await patch!.json()).toEqual({ name: "Ana Lima" });

    expect(document.querySelector(".page-head .rev")).toHaveTextContent("rev 4");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Ana Lima");
    expect(screen.getByLabelText("Name")).toHaveValue("Ana Lima");
    expect(screen.getByLabelText("Email")).toHaveValue("ana@example.com");
    expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled();
  });

  describe("on 412", () => {
    // They changed both fields to rev 4 while we were editing the name.
    const theirs: User = { ...ana, name: "Ana Souza", email: "ana.souza@example.com", version: 4 };

    function setup(afterKeep?: (req: Request) => Response) {
      let gets = 0;
      let patches = 0;
      const mock = mockFetch({
        "GET /v1/users/1": () => versioned(gets++ === 0 ? ana : theirs),
        "PATCH /v1/users/1": (req) => {
          patches++;
          if (patches === 1) {
            return problem(412, "Precondition Failed", "the user changed since you read it: GET it again and retry with the new ETag");
          }
          return afterKeep ? afterKeep(req) : versioned({ ...theirs, name: "Ana Lima", version: 5 });
        },
      });
      renderApp("/users/1");
      return mock;
    }

    async function conflict() {
      await loaded();
      const user = userEvent.setup();
      await user.clear(screen.getByLabelText("Name"));
      await user.type(screen.getByLabelText("Name"), "Ana Lima");
      await user.click(screen.getByRole("button", { name: "Save changes" }));
      const panel = await screen.findByRole("alert", { name: "Someone else saved this user" });
      return { user, panel };
    }

    it("keeps the draft and shows their values next to it", async () => {
      setup();
      const { panel } = await conflict();

      expect(panel).toHaveTextContent("rev 3");
      expect(panel).toHaveTextContent("rev 4");
      const name = panel.querySelector('[data-field="name"]') as HTMLElement;
      expect(within(name).getByText("Ana Souza")).toBeInTheDocument();
      expect(within(name).getByText("Ana Lima")).toBeInTheDocument();
      const email = panel.querySelector('[data-field="email"]') as HTMLElement;
      expect(within(email).getByText("ana.souza@example.com")).toBeInTheDocument();

      // The draft survives; the header shows the revision that is current now.
      expect(screen.getByLabelText("Name")).toHaveValue("Ana Lima");
      expect(document.querySelector(".page-head .rev")).toHaveTextContent("rev 4");
      expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled();
    });

    it("keep my changes re-sends only my fields with the new ETag", async () => {
      const { calls } = setup();
      const { user } = await conflict();

      await user.click(screen.getByRole("button", { name: "Keep my changes" }));
      expect(await screen.findByText("Changes saved")).toBeInTheDocument();

      const patches = userCalls(calls, "PATCH");
      expect(patches).toHaveLength(2);
      expect(patches[0]!.headers.get("If-Match")).toBe('"3"');
      expect(patches[1]!.headers.get("If-Match")).toBe('"4"');
      // Their email is kept: only the name this operator edited goes again.
      expect(await patches[1]!.json()).toEqual({ name: "Ana Lima" });
      expect(screen.queryByRole("alert", { name: "Someone else saved this user" })).not.toBeInTheDocument();
      expect(document.querySelector(".page-head .rev")).toHaveTextContent("rev 5");
      expect(screen.getByLabelText("Email")).toHaveValue("ana.souza@example.com");
    });

    it("use their version resets the draft without another request", async () => {
      const { calls } = setup();
      const { user } = await conflict();

      await user.click(screen.getByRole("button", { name: "Use their version" }));

      expect(screen.queryByRole("alert", { name: "Someone else saved this user" })).not.toBeInTheDocument();
      expect(screen.getByLabelText("Name")).toHaveValue("Ana Souza");
      expect(screen.getByLabelText("Email")).toHaveValue("ana.souza@example.com");
      expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled();
      expect(userCalls(calls, "PATCH")).toHaveLength(1);
    });

    it("a second 412 shows the panel again instead of looping", async () => {
      const { calls } = setup(() => problem(412, "Precondition Failed", "the user changed since you read it"));
      const { user } = await conflict();

      await user.click(screen.getByRole("button", { name: "Keep my changes" }));
      expect(await screen.findByRole("alert", { name: "Someone else saved this user" })).toBeInTheDocument();
      expect(userCalls(calls, "PATCH")).toHaveLength(2);
    });
  });

  it("shows an unexpected 428 as an alert", async () => {
    mockFetch({
      "GET /v1/users/1": () => versioned(ana),
      "PATCH /v1/users/1": () => problem(428, "Precondition Required", "send If-Match"),
    });
    renderApp("/users/1");
    await loaded();
    const user = userEvent.setup();
    await user.type(screen.getByLabelText("Name"), " B");
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Could not save changes");
    expect(alert).toHaveTextContent("send If-Match");
  });

  it("deletes after confirming and goes to the list", async () => {
    const { calls } = mockFetch({
      "GET /v1/users/1": () => versioned(ana),
      "DELETE /v1/users/1": () => new Response(null, { status: 204 }),
      "GET /v1/users": () => json({ items: [], total: 0, limit: 20, offset: 0 }),
    });
    renderApp("/users/1");
    await loaded();
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: "Delete user" }));
    const dialog = await screen.findByRole("dialog", { name: "Delete user?" });
    await user.click(within(dialog).getByRole("button", { name: "Delete user" }));

    await waitFor(() => expect(currentUrl()).toBe("/"));
    expect(userCalls(calls, "DELETE")).toHaveLength(1);
    expect(await screen.findByText("User deleted")).toBeInTheDocument();
  });

  it("treats a 404 on delete as already deleted", async () => {
    mockFetch({
      "GET /v1/users/1": () => versioned(ana),
      "DELETE /v1/users/1": () => problem(404, "Not Found", "user not found"),
    });
    renderApp("/users/1");
    await loaded();
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: "Delete user" }));
    const dialog = await screen.findByRole("dialog", { name: "Delete user?" });
    await user.click(within(dialog).getByRole("button", { name: "Delete user" }));

    await waitFor(() => expect(currentUrl()).toBe("/"));
    expect(await screen.findByText("This user was already deleted")).toBeInTheDocument();
  });

  // Chrome closes a modal without a cancelable cancel event on a second
  // Escape; the page must notice, or the next click cannot reopen it.
  it("reopens the dialog after the browser closes it", async () => {
    mockFetch({ "GET /v1/users/1": () => versioned(ana) });
    renderApp("/users/1");
    await loaded();
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: "Delete user" }));
    const dialog = document.querySelector("dialog")!;
    await waitFor(() => expect(dialog).toHaveAttribute("open"));
    dialog.close();
    await waitFor(() => expect(dialog).not.toHaveAttribute("open"));

    await user.click(screen.getByRole("button", { name: "Delete user" }));
    await waitFor(() => expect(dialog).toHaveAttribute("open"));
  });

  it("finishes a delete the browser closed the dialog on", async () => {
    let finish!: (r: Response) => void;
    mockFetch({
      "GET /v1/users/1": () => versioned(ana),
      "DELETE /v1/users/1": () => new Promise<Response>((resolve) => (finish = resolve)),
      "GET /v1/users": () => json({ items: [], total: 0, limit: 20, offset: 0 }),
    });
    renderApp("/users/1");
    await loaded();
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: "Delete user" }));
    const dialog = await screen.findByRole("dialog", { name: "Delete user?" });
    await user.click(within(dialog).getByRole("button", { name: "Delete user" }));
    await waitFor(() => expect(finish).toBeDefined());
    (dialog as HTMLDialogElement).close();
    finish(new Response(null, { status: 204 }));

    await waitFor(() => expect(currentUrl()).toBe("/"));
    expect(await screen.findByText("User deleted")).toBeInTheDocument();
  });

  it("shows the not-found state on 404", async () => {
    mockFetch({ "GET /v1/users/42": () => problem(404, "Not Found", "user not found") });
    renderApp("/users/42");
    expect(await screen.findByRole("heading", { name: "This user does not exist." })).toBeInTheDocument();
  });

  it("offers a retry on other load errors", async () => {
    let n = 0;
    mockFetch({ "GET /v1/users/1": () => (n++ === 0 ? problem(500, "Internal Server Error", "boom") : versioned(ana)) });
    renderApp("/users/1");

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Could not load this user");
    await userEvent.setup().click(within(alert).getByRole("button", { name: "Try again" }));
    expect(await loaded()).toHaveTextContent("Ana");
  });

  it.each(["abc", "0", "-1", "1.5", "9007199254740993"])("makes no request for the id %s", async (id) => {
    const { calls } = mockFetch({});
    renderApp(`/users/${id}`);
    expect(await screen.findByRole("heading", { name: "This user does not exist." })).toBeInTheDocument();
    expect(userCalls(calls, "GET")).toHaveLength(0);
  });
});
