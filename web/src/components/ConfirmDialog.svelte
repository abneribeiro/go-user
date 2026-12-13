<script lang="ts">
  import type { Snippet } from "svelte";
  import Button from "./Button.svelte";

  interface Props {
    open: boolean;
    title: string;
    confirmLabel: string;
    pending?: boolean;
    onconfirm: () => void;
    oncancel: () => void;
    children?: Snippet;
  }

  let { open, title, confirmLabel, pending = false, onconfirm, oncancel, children }: Props = $props();

  let dialog: HTMLDialogElement | undefined = $state();
  const titleId = $props.id();

  // Native <dialog>: focus trap, escape and backdrop come from the browser.
  $effect(() => {
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  });
</script>

<dialog
  bind:this={dialog}
  class="dialog"
  aria-labelledby={titleId}
  oncancel={(e) => {
    e.preventDefault();
    if (!pending) oncancel();
  }}
  onclose={() => {
    // Chrome closes a modal without a cancelable cancel event on a second
    // Escape: follow it, or the parent still thinks the dialog is open.
    if (open) oncancel();
  }}
>
  <h2 id={titleId}>{title}</h2>
  {@render children?.()}
  <div class="form-actions">
    <Button onclick={oncancel} disabled={pending} autofocus>Cancel</Button>
    <Button variant="danger-solid" onclick={onconfirm} {pending}>{confirmLabel}</Button>
  </div>
</dialog>
