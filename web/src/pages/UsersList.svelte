<script lang="ts" module>
  import { MAX_LIMIT } from "../api/types";
  import { formatCount } from "../lib/format";

  const PAGE_SIZES = [10, 20, 50, 100];
  const SKELETON_ROWS = 8;
  const skeletonWidths = ["62%", "48%", "70%", "55%"];

  /** A non-negative integer from a querystring value, or null when it is not one. */
  function parseIntParam(raw: string | null): number | null {
    if (raw === null || !/^\d{1,9}$/.test(raw)) return null;
    return Number(raw);
  }

  function parseLimit(raw: string | null): number | null {
    const n = parseIntParam(raw);
    return n !== null && n >= 1 && n <= MAX_LIMIT ? n : null;
  }

  function rangeLabel(offset: number, limit: number, total: number): string {
    if (total === 0) return "0 of 0";
    const start = Math.min(offset + 1, total);
    const end = Math.min(offset + limit, total);
    return `${formatCount(start)}–${formatCount(end)} of ${formatCount(total)}`;
  }
</script>

<script lang="ts">
  import { tick } from "svelte";
  import { isApiError } from "../api/client";
  import { useDeleteUser, useUsers } from "../api/queries";
  import { DEFAULT_LIMIT, type User } from "../api/types";
  import Button from "../components/Button.svelte";
  import ConfirmDialog from "../components/ConfirmDialog.svelte";
  import EmptyState from "../components/EmptyState.svelte";
  import ErrorAlert from "../components/ErrorAlert.svelte";
  import Monogram from "../components/Monogram.svelte";
  import Rev from "../components/Rev.svelte";
  import Skeleton from "../components/Skeleton.svelte";
  import { formatDateTime, formatRelative } from "../lib/format";
  import { location, setQuery } from "../lib/router.svelte";
  import { useToast } from "../lib/toast.svelte";
  import "../styles/users-list.css";

  // Pagination comes from ?limit=&offset=; anything the api would reject falls back to the default.
  const rawLimit = $derived(location.query.get("limit"));
  const rawOffset = $derived(location.query.get("offset"));
  const limit = $derived(parseLimit(rawLimit) ?? DEFAULT_LIMIT);
  const offset = $derived(parseIntParam(rawOffset) ?? 0);
  const limitBad = $derived(rawLimit !== null && parseLimit(rawLimit) === null);
  const offsetBad = $derived(rawOffset !== null && parseIntParam(rawOffset) === null);

  // Clean the address bar too, so a bad link is not shared on.
  $effect(() => {
    if (!limitBad && !offsetBad) return;
    const drop: Record<string, null> = {};
    if (limitBad) drop.limit = null;
    if (offsetBad) drop.offset = null;
    setQuery(drop, { replace: true });
  });

  function go(nextLimit: number, nextOffset: number, replace = false) {
    setQuery(
      {
        limit: nextLimit === DEFAULT_LIMIT ? null : String(nextLimit),
        offset: nextOffset === 0 ? null : String(nextOffset),
      },
      { replace },
    );
  }

  const users = useUsers(() => ({ limit, offset }));
  const del = useDeleteUser();
  const toast = useToast();

  let heading: HTMLHeadingElement | undefined = $state();
  let target: User | null = $state(null);

  const data = $derived(users.data);
  const total = $derived(data?.total);
  const fresh = $derived(data !== undefined && !users.isPlaceholderData);
  const empty = $derived(fresh && data?.total === 0);

  // A stale link or the last rows of a page deleted: go to the last page that exists.
  $effect(() => {
    if (!fresh || total === undefined || total === 0 || offset < total) return;
    go(limit, Math.floor((total - 1) / limit) * limit, true);
  });

  const hasPrev = $derived(offset > 0);
  const hasNext = $derived(total !== undefined && offset + limit < total);
  const sizes = $derived(PAGE_SIZES.includes(limit) ? PAGE_SIZES : [...PAGE_SIZES, limit].sort((a, b) => a - b));

  function confirmDelete() {
    if (!target) return;
    del.mutate(target.id, {
      onSuccess: () => toast("User deleted"),
      onError: (err) => {
        if (isApiError(err, 404)) toast("This user was already deleted");
        else toast(isApiError(err) ? (err.detail ?? err.title) : "Could not delete the user. Try again.", "error");
      },
      onSettled: async (_d, err) => {
        const refocus = !err || isApiError(err, 404);
        target = null;
        // The deleted row's button is gone, so focus goes back to the top of the page,
        // once the dialog has closed.
        await tick();
        if (refocus) heading?.focus();
      },
    });
  }
</script>

<div class="page-head">
  <h1 bind:this={heading} tabindex="-1" class="users-title">
    Users
    {#if total !== undefined}
      <span class="users-count num">{formatCount(total)} <span class="visually-hidden">total</span></span>
    {/if}
  </h1>
  {#if !empty}
    <div class="actions">
      <a href="/users/new" class="btn btn-primary">New user</a>
    </div>
  {/if}
</div>

{#if users.isError && !data}
  <ErrorAlert error={users.error} title="Could not load users" onretry={() => void users.refetch()} />
{:else if empty}
  <EmptyState title="No users yet.">
    <a href="/users/new" class="btn btn-primary">New user</a>
  </EmptyState>
{:else}
  <div
    class="users-table-wrap"
    aria-busy={users.isPending || users.isPlaceholderData || undefined}
    data-stale={users.isPlaceholderData || undefined}
  >
    <table class="users-table">
      <caption class="visually-hidden">Users{data ? `, ${rangeLabel(offset, limit, data.total)}` : ""}</caption>
      <colgroup>
        <col class="col-name" />
        <col class="col-email" />
        <col class="col-rev" />
        <col class="col-updated" />
        <col class="col-actions" />
      </colgroup>
      <thead>
        <tr>
          <th scope="col">Name</th>
          <th scope="col">Email</th>
          <th scope="col">Revision</th>
          <th scope="col">Updated</th>
          <th scope="col"><span class="visually-hidden">Actions</span></th>
        </tr>
      </thead>
      <tbody>
        {#if data}
          {#each data.items as u (u.id)}
            <tr>
              <td class="cell-name">
                <span class="user-name">
                  <Monogram name={u.name} />
                  <a href={`/users/${u.id}`} class="wrap-anywhere">{u.name}</a>
                </span>
              </td>
              <td class="cell-email wrap-anywhere">{u.email}</td>
              <td class="cell-rev"><Rev version={u.version} /></td>
              <td class="cell-updated">
                <time datetime={u.updated_at} title={formatDateTime(u.updated_at)}>{formatRelative(u.updated_at)}</time>
              </td>
              <td class="cell-actions">
                <Button variant="danger" size="sm" onclick={() => (target = u)} aria-label={`Delete ${u.name}`}>Delete</Button>
              </td>
            </tr>
          {/each}
        {:else}
          {#each { length: Math.min(limit, SKELETON_ROWS) }, i (i)}
            <tr class="skeleton-row" aria-hidden="true">
              <td class="cell-name">
                <span class="user-name">
                  <span class="monogram skeleton-mono"></span>
                  <Skeleton width={skeletonWidths[i % skeletonWidths.length]} />
                </span>
              </td>
              <td class="cell-email"><Skeleton width="80%" /></td>
              <td class="cell-rev"><Skeleton width={40} /></td>
              <td class="cell-updated"><Skeleton width={72} /></td>
              <td class="cell-actions"></td>
            </tr>
          {/each}
        {/if}
      </tbody>
    </table>
  </div>

  {#if data}
    <nav class="pager" aria-label="Pagination">
      <p class="pager-range num" aria-live="polite">{rangeLabel(offset, limit, data.total)}</p>
      <label class="pager-size">
        Rows
        <select value={limit} onchange={(e) => go(Number(e.currentTarget.value), 0)}>
          {#each sizes as n (n)}
            <option value={n}>{n}</option>
          {/each}
        </select>
      </label>
      <div class="pager-buttons">
        <!-- aria-disabled, not disabled: focus stays on the button when it reaches an end. -->
        <Button size="sm" aria-disabled={!hasPrev} onclick={() => hasPrev && go(limit, Math.max(0, offset - limit))}>Previous</Button>
        <Button size="sm" aria-disabled={!hasNext} onclick={() => hasNext && go(limit, offset + limit)}>Next</Button>
      </div>
    </nav>
  {/if}
{/if}

<ConfirmDialog
  open={target !== null}
  title="Delete user?"
  confirmLabel="Delete user"
  pending={del.isPending}
  onconfirm={confirmDelete}
  oncancel={() => (target = null)}
>
  {#if target}
    <p>
      <strong class="wrap-anywhere">{target.name}</strong> (<span class="wrap-anywhere">{target.email}</span>) will be removed.
      This cannot be undone.
    </p>
  {/if}
</ConfirmDialog>
