<script module lang="ts">
  import type { User, Versioned } from "../api/types";

  export interface Conflict {
    /** The revision the draft was based on. */
    from: number;
    theirs: Versioned<User>;
  }
</script>

<script lang="ts">
  import type { UserDraft } from "../lib/validation";
  import Button from "./Button.svelte";
  import Rev from "./Rev.svelte";

  interface Props {
    conflict: Conflict;
    /** The stored values the draft started from. */
    base: UserDraft;
    /** What this operator changed on top of `base`. */
    changes: Partial<UserDraft>;
    pending: boolean;
    onkeep: () => void;
    ontaketheirs: () => void;
  }

  let { conflict, base, changes, pending, onkeep, ontaketheirs }: Props = $props();

  const fields = [
    ["name", "Name"],
    ["email", "Email"],
  ] as const;

  const titleId = $props.id();
  let panel: HTMLElement | undefined = $state();

  const theirs = $derived(conflict.theirs.data);

  // Move focus to the panel so it is read out, and again if a new conflict replaces this one.
  $effect(() => {
    void conflict;
    panel?.focus();
  });

  const rows = $derived(
    fields.flatMap(([key, label]) => {
      const mine = changes[key];
      if (mine !== undefined && mine !== theirs[key]) return [{ key, label, theirs: theirs[key], yours: mine, kept: false }];
      if (mine === undefined && base[key] !== theirs[key]) return [{ key, label, theirs: theirs[key], yours: base[key], kept: true }];
      return [];
    }),
  );
</script>

<section bind:this={panel} class="conflict" role="alert" aria-labelledby={titleId} tabindex="-1">
  <h3 id={titleId}>Someone else saved this user</h3>
  <p>
    It moved from <Rev version={conflict.from} /> to <Rev version={theirs.version} /> while you were editing. Your changes
    are not saved yet: keep them on top of their version, or take theirs.
  </p>
  {#if rows.length > 0}
    <dl class="conflict-rows">
      {#each rows as r (r.key)}
        <div class="conflict-row" data-field={r.key}>
          <dt>{r.label}</dt>
          <dd class="conflict-theirs">
            <span class="conflict-label">Theirs</span>
            <span class="wrap-anywhere">{r.theirs}</span>
          </dd>
          <dd class="conflict-yours">
            <span class="conflict-label">{r.kept ? "Yours (not edited, theirs is kept)" : "Your draft"}</span>
            <span class="wrap-anywhere">{r.yours}</span>
          </dd>
        </div>
      {/each}
    </dl>
  {:else}
    <p class="muted">Their version already matches your draft.</p>
  {/if}
  <div class="form-actions">
    <Button variant="primary" onclick={onkeep} {pending}>Keep my changes</Button>
    <Button onclick={ontaketheirs} disabled={pending}>Use their version</Button>
  </div>
</section>
