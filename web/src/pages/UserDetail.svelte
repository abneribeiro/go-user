<script lang="ts">
  import { tick } from "svelte";
  import "../styles/user-form.css";
  import { isApiError } from "../api/client";
  import { useUpdateUser, useUser } from "../api/queries";
  import type { User, Versioned } from "../api/types";
  import Button from "../components/Button.svelte";
  import ConflictPanel, { type Conflict } from "../components/ConflictPanel.svelte";
  import DeleteUserDialog from "../components/DeleteUserDialog.svelte";
  import EmptyState from "../components/EmptyState.svelte";
  import ErrorAlert from "../components/ErrorAlert.svelte";
  import Monogram from "../components/Monogram.svelte";
  import RelativeTime from "../components/RelativeTime.svelte";
  import Rev from "../components/Rev.svelte";
  import Skeleton from "../components/Skeleton.svelte";
  import Title from "../components/Title.svelte";
  import UserForm from "../components/UserForm.svelte";
  import { formatDateTime } from "../lib/format";
  import { parseIntParam } from "../lib/params";
  import { navigate } from "../lib/router.svelte";
  import { useToast } from "../lib/toast.svelte";
  import { diff, type UserDraft } from "../lib/validation";

  // Routes re-creates this page per id, so no draft or conflict carries over.
  let { id: raw }: { id: string } = $props();

  const id = $derived(parseIntParam(raw, 1));

  const q = useUser(() => id);
  const update = useUpdateUser();
  const toast = useToast();
  const editTitleId = $props.id();

  interface Edit {
    /** The server state the draft started from: its ETag goes in If-Match. */
    base: Versioned<User>;
    draft: UserDraft;
  }

  const toDraft = (u: User): UserDraft => ({ name: u.name, email: u.email });

  // null while the form shows the cached user untouched, so a background
  // refetch flows straight into it; once edited, the draft keeps its base.
  let edit = $state.raw<Edit | null>(null);
  let conflict = $state.raw<Conflict | null>(null);
  let resolving = $state(false);
  let resolveError = $state.raw<unknown>(null);
  let confirming = $state(false);
  let editHeading: HTMLHeadingElement | undefined = $state();

  const base = $derived(edit?.base ?? q.data);
  const draft = $derived(edit?.draft ?? (q.data ? toDraft(q.data.data) : { name: "", email: "" }));
  const changes = $derived(base ? diff(toDraft(base.data), draft) : {});
  const dirty = $derived(Object.keys(changes).length > 0);
  const formError = $derived(resolveError ?? (isApiError(update.error, 412) ? null : update.error));
  const title = $derived(q.data ? q.data.data.name : id === null || isApiError(q.error, 404) ? "User not found" : "User");

  function save(userId: number, patch: Partial<UserDraft>, from: Versioned<User>) {
    resolveError = null;
    update.mutate(
      { id: userId, patch, etag: from.etag },
      {
        onSuccess: (saved) => {
          // The hook wrote the saved user and its new ETag to the cache. What
          // was typed while the save ran stays, on top of the saved version.
          const typed = edit?.draft;
          edit = typed && Object.keys(diff(toDraft(saved.data), typed)).length > 0 ? { base: saved, draft: typed } : null;
          toast("Changes saved");
        },
        onError: (err) => {
          if (isApiError(err, 412)) void showConflict(from.data.version);
        },
      },
    );
  }

  // Someone saved since `from`: read their version, keep the draft, let the
  // operator choose. Nothing is resent without a click, so no etag loop.
  async function showConflict(from: number) {
    resolving = true;
    const r = await q.refetch();
    resolving = false;
    if (r.isError || !r.data) resolveError = r.error;
    else conflict = { from, theirs: r.data };
  }

  function keepMine() {
    if (!conflict) return;
    const theirs = conflict.theirs;
    // Only what this operator changed goes on top of their version.
    const merged = { ...toDraft(theirs.data), ...changes };
    const patch = diff(toDraft(theirs.data), merged);
    conflict = null;
    update.reset();
    void refocus();
    if (Object.keys(patch).length === 0) {
      edit = null;
      toast("Their version already has your changes");
      return;
    }
    edit = { base: theirs, draft: merged };
    save(theirs.data.id, patch, theirs);
  }

  function takeTheirs() {
    conflict = null;
    edit = null;
    update.reset();
    void refocus();
  }

  function discard() {
    edit = null;
    update.reset();
    resolveError = null;
    void refocus();
  }

  // The button just pressed is gone: keep focus in the form, not on <body>.
  async function refocus() {
    await tick();
    editHeading?.focus();
  }
</script>

{#snippet missing()}
  <EmptyState title="This user does not exist.">
    <p class="muted">It may have been deleted, or the link is wrong.</p>
    <a href="/">Go to users</a>
  </EmptyState>
{/snippet}

<Title text={title} />

<a href="/" class="back">All users</a>
{#if id === null}
  {@render missing()}
{:else if q.data && base}
  {@const user = q.data.data}
  <header class="page-head user-head">
    <Monogram name={user.name} />
    <div class="user-ident">
      <h1 class="wrap-anywhere">{user.name}</h1>
      <p class="muted wrap-anywhere">{user.email}</p>
    </div>
    <Rev version={user.version} />
    <div class="actions">
      <Button variant="danger" onclick={() => (confirming = true)}>Delete user</Button>
    </div>
  </header>

  <dl class="user-meta">
    <div>
      <dt>Created</dt>
      <dd><time datetime={user.created_at}>{formatDateTime(user.created_at)}</time></dd>
    </div>
    <div>
      <dt>Updated</dt>
      <dd><RelativeTime datetime={user.updated_at} /></dd>
    </div>
    <div>
      <dt>ID</dt>
      <dd class="num">{user.id}</dd>
    </div>
  </dl>

  <section class="user-edit" aria-labelledby={editTitleId}>
    <h2 id={editTitleId} bind:this={editHeading} tabindex="-1">Edit</h2>
    <UserForm
      value={draft}
      onchange={(next) => {
        // Typed back to the stored text, it is no draft: refetches reach the form again.
        const same = next.name === base.data.name && next.email === base.data.email;
        edit = same ? null : { base, draft: next };
      }}
      onsubmit={() => {
        if (dirty) save(user.id, changes, base);
      }}
      submitLabel="Save changes"
      pending={update.isPending || resolving}
      canSubmit={dirty && !conflict}
      error={formError}
      errorTitle="Could not save changes"
      status={!dirty && !update.isPending ? "No changes" : null}
    >
      {#snippet secondary()}
        {#if dirty && !conflict}
          <Button variant="ghost" onclick={discard} disabled={update.isPending || resolving}>Discard changes</Button>
        {/if}
      {/snippet}
      {#if conflict}
        <ConflictPanel
          {conflict}
          base={toDraft(base.data)}
          {changes}
          pending={update.isPending}
          onkeep={keepMine}
          ontaketheirs={takeTheirs}
        />
      {/if}
    </UserForm>
  </section>

  <DeleteUserDialog
    open={confirming}
    {user}
    oncancel={() => (confirming = false)}
    ondeleted={() => navigate("/", { replace: true })}
  />
{:else if q.isError}
  {#if isApiError(q.error, 404)}
    {@render missing()}
  {:else}
    <ErrorAlert error={q.error} title="Could not load this user" onretry={() => void q.refetch()} />
  {/if}
{:else}
  <div aria-busy="true" aria-label="Loading user">
    <header class="page-head user-head">
      <span class="monogram skeleton-mono" aria-hidden="true"></span>
      <div class="user-ident">
        <Skeleton width={220} />
        <Skeleton width={180} />
      </div>
    </header>
    <div class="user-meta user-meta-skeleton">
      <Skeleton width={140} />
      <Skeleton width={140} />
      <Skeleton width={60} />
    </div>
    <div class="form user-form">
      <Skeleton width="100%" />
      <Skeleton width="100%" />
    </div>
  </div>
{/if}
