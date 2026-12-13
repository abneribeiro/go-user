import { screen, waitFor, within } from "@testing-library/svelte";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { User } from "../api/types";
import { formatDateTime } from "../lib/format";
import { ana } from "../test/fixtures";
import { currentUrl, listFrom, mockFetch, problem, renderApp, versioned } from "../test/render";

async function loaded() {
  return screen.findByRole("heading", { level: 1 });
}

// The toast can show before the save button leaves its pending state.
async function idleSave() {
  const save = screen.getByRole("button", { name: "Save changes" });
  await waitFor(() => expect(save).not.toHaveAttribute("aria-busy"));
  return save;
}

describe("user detail", () => {
  it("loads the user with its revision and dates", async () => {
    mockFetch({ "GET /v1/users/1": () => versioned(ana) });
    renderApp("/users/1");

    expect(await loaded()).toHaveTextContent("Ana");
    expect(document.title).toBe("Ana – go-user");
    expect(screen.getByText("ana@example.com", { selector: "p" })).toBeInTheDocument();
    expect(document.querySelector(".page-head .rev")).toHaveTextContent("rev 3");
    expect(document.querySelector(`time[datetime="${ana.created_at}"]`)).toBeInTheDocument();
    expect(document.querySelector(`time[datetime="${ana.updated_at}"]`)).toHaveAttribute("title", formatDateTime(ana.updated_at));
    expect(screen.getByLabelText("Name")).toHaveValue("Ana");
    expect(await idleSave()).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByText("No changes")).toBeInTheDocument();
  });

  it("sends only the changed fields with the ETag it read, then shows the new revision", async () => {
    const { sent } = mockFetch({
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
    const [patch] = sent("PATCH", "/v1/users/1");
    expect(patch!.headers.get("If-Match")).toBe('"3"');
    expect(await patch!.json()).toEqual({ name: "Ana Lima" });

    expect(document.querySelector(".page-head .rev")).toHaveTextContent("rev 4");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Ana Lima");
    expect(screen.getByLabelText("Name")).toHaveValue("Ana Lima");
    expect(screen.getByLabelText("Email")).toHaveValue("ana@example.com");
    expect(await idleSave()).toHaveAttribute("aria-disabled", "true");
  });

  it("ignores save while nothing changed, and keeps focus on it after saving", async () => {
    const { sent } = mockFetch({
      "GET /v1/users/1": () => versioned(ana),
      "PATCH /v1/users/1": () => versioned({ ...ana, name: "Ana Lima", version: 4 }),
    });
    renderApp("/users/1");
    await loaded();
    const user = userEvent.setup();
    const save = screen.getByRole("button", { name: "Save changes" });

    await user.click(save);
    await user.type(screen.getByLabelText("Email"), "{Enter}");
    expect(sent("PATCH", "/v1/users/1")).toHaveLength(0);

    await user.type(screen.getByLabelText("Name"), " Lima");
    await user.click(save);
    expect(await screen.findByText("Changes saved")).toBeInTheDocument();
    expect(sent("PATCH", "/v1/users/1")).toHaveLength(1);
    expect(await idleSave()).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByText("No changes")).toBeInTheDocument();
    expect(save).toBeEnabled();
    expect(save).toHaveFocus();
  });

  it("keeps what was typed while a save ran", async () => {
    let finish!: (r: Response) => void;
    const { sent } = mockFetch({
      "GET /v1/users/1": () => versioned(ana),
      "PATCH /v1/users/1": () => new Promise<Response>((resolve) => (finish = resolve)),
    });
    renderApp("/users/1");
    await loaded();
    const user = userEvent.setup();

    await user.type(screen.getByLabelText("Name"), " Lima");
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(finish).toBeDefined());
    await user.clear(screen.getByLabelText("Email"));
    await user.type(screen.getByLabelText("Email"), "lima@example.com");
    finish(versioned({ ...ana, name: "Ana Lima", version: 4 }));

    expect(await screen.findByText("Changes saved")).toBeInTheDocument();
    expect(screen.getByLabelText("Name")).toHaveValue("Ana Lima");
    expect(screen.getByLabelText("Email")).toHaveValue("lima@example.com");
    expect(screen.getByRole("button", { name: "Discard changes" })).toBeInTheDocument();
    expect(sent("PATCH", "/v1/users/1")).toHaveLength(1);
  });

  it("follows the server again once the draft is typed back", async () => {
    let current = ana;
    mockFetch({ "GET /v1/users/1": () => versioned(current) });
    const { client } = renderApp("/users/1");
    await loaded();
    const user = userEvent.setup();

    await user.type(screen.getByLabelText("Name"), "x{Backspace}");
    current = { ...ana, name: "Ana Souza", version: 4 };
    await client.invalidateQueries();

    await waitFor(() => expect(screen.getByLabelText("Name")).toHaveValue("Ana Souza"));
  });

  it("discards the draft and keeps focus in the form", async () => {
    mockFetch({ "GET /v1/users/1": () => versioned(ana) });
    renderApp("/users/1");
    await loaded();
    const user = userEvent.setup();

    await user.type(screen.getByLabelText("Name"), " Lima");
    await user.click(screen.getByRole("button", { name: "Discard changes" }));

    expect(screen.getByLabelText("Name")).toHaveValue("Ana");
    expect(screen.queryByRole("button", { name: "Discard changes" })).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("heading", { name: "Edit" })).toHaveFocus());
  });

  it("shows the saved name in the list it came from", async () => {
    const db = { users: [ana] };
    mockFetch({
      "GET /v1/users": listFrom(db),
      "GET /v1/users/1": () => versioned(db.users[0]!),
      "PATCH /v1/users/1": () => {
        db.users = [{ ...ana, name: "Ana Lima", version: 4 }];
        return versioned(db.users[0]!);
      },
    });
    const { client } = renderApp("/");
    // As with the app's stale time, a list read moments ago is reused unless marked stale.
    client.setDefaultOptions({ queries: { retry: false, staleTime: Infinity } });
    const user = userEvent.setup();
    await user.click(await screen.findByRole("link", { name: "Ana" }));
    await loaded();

    await user.clear(screen.getByLabelText("Name"));
    await user.type(screen.getByLabelText("Name"), "Ana Lima");
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    await screen.findByText("Changes saved");
    await user.click(screen.getByRole("link", { name: "All users" }));

    expect(await screen.findByRole("link", { name: "Ana Lima" })).toBeInTheDocument();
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
      expect(await idleSave()).toHaveAttribute("aria-disabled", "true");
    });

    it("keep my changes re-sends only my fields with the new ETag", async () => {
      const { sent } = setup();
      const { user } = await conflict();

      await user.click(screen.getByRole("button", { name: "Keep my changes" }));
      expect(await screen.findByText("Changes saved")).toBeInTheDocument();
      expect(screen.getByRole("heading", { name: "Edit" })).toHaveFocus();

      const patches = sent("PATCH", "/v1/users/1");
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
      const { sent } = setup();
      const { user } = await conflict();

      await user.click(screen.getByRole("button", { name: "Use their version" }));

      expect(screen.queryByRole("alert", { name: "Someone else saved this user" })).not.toBeInTheDocument();
      await waitFor(() => expect(screen.getByRole("heading", { name: "Edit" })).toHaveFocus());
      expect(screen.getByLabelText("Name")).toHaveValue("Ana Souza");
      expect(screen.getByLabelText("Email")).toHaveValue("ana.souza@example.com");
      expect(await idleSave()).toHaveAttribute("aria-disabled", "true");
      expect(sent("PATCH", "/v1/users/1")).toHaveLength(1);
    });

    it("a second 412 shows the panel again instead of looping", async () => {
      const { sent } = setup(() => problem(412, "Precondition Failed", "the user changed since you read it"));
      const { user } = await conflict();

      await user.click(screen.getByRole("button", { name: "Keep my changes" }));
      expect(await screen.findByRole("alert", { name: "Someone else saved this user" })).toBeInTheDocument();
      expect(sent("PATCH", "/v1/users/1")).toHaveLength(2);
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
    const { sent } = mockFetch({
      "GET /v1/users/1": () => versioned(ana),
      "DELETE /v1/users/1": () => new Response(null, { status: 204 }),
      "GET /v1/users": listFrom({ users: [] }),
    });
    renderApp("/users/1");
    await loaded();
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: "Delete user" }));
    const dialog = await screen.findByRole("dialog", { name: "Delete user?" });
    await user.click(within(dialog).getByRole("button", { name: "Delete user" }));

    await waitFor(() => expect(currentUrl()).toBe("/"));
    expect(sent("DELETE", "/v1/users/1")).toHaveLength(1);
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
      "GET /v1/users": listFrom({ users: [] }),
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

  it("keeps focus on the delete button while it runs and ignores another press", async () => {
    let finish!: (r: Response) => void;
    const { sent } = mockFetch({
      "GET /v1/users/1": () => versioned(ana),
      "DELETE /v1/users/1": () => new Promise<Response>((resolve) => (finish = resolve)),
      "GET /v1/users": listFrom({ users: [] }),
    });
    renderApp("/users/1");
    await loaded();
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: "Delete user" }));
    const confirm = within(await screen.findByRole("dialog", { name: "Delete user?" })).getByRole("button", { name: "Delete user" });
    await user.click(confirm);
    await waitFor(() => expect(confirm).toHaveAttribute("aria-busy", "true"));
    expect(confirm).toHaveAttribute("aria-disabled", "true");
    expect(confirm).toBeEnabled();
    expect(confirm).toHaveFocus();

    await user.click(confirm);
    await user.keyboard("{Enter}");
    expect(sent("DELETE", "/v1/users/1")).toHaveLength(1);

    finish(new Response(null, { status: 204 }));
    await waitFor(() => expect(currentUrl()).toBe("/"));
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
    expect(calls).toHaveLength(0);
  });
});
