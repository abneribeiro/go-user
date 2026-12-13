<script lang="ts">
  import type { HTMLInputAttributes } from "svelte/elements";

  interface Props extends Omit<HTMLInputAttributes, "id"> {
    label: string;
    error?: string;
    hint?: string;
    value?: string;
    /** The <input>, for focusing it from a form. */
    input?: HTMLInputElement;
  }

  let { label, error, hint, value = $bindable(""), input = $bindable(), ...rest }: Props = $props();

  const id = $props.id();
  const hintId = $derived(hint ? `${id}-hint` : undefined);
  const errorId = $derived(error ? `${id}-error` : undefined);
  const describedBy = $derived([hintId, errorId].filter(Boolean).join(" ") || undefined);
</script>

<div class="field">
  <label for={id}>{label}</label>
  {#if hint}<span id={hintId} class="hint">{hint}</span>{/if}
  <input {id} bind:this={input} bind:value aria-invalid={error ? true : undefined} aria-describedby={describedBy} {...rest} />
  {#if error}<span id={errorId} class="error">{error}</span>{/if}
</div>
