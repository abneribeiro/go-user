<script lang="ts">
  import type { Toaster } from "../lib/toast.svelte";

  let { toaster }: { toaster: Toaster } = $props();
</script>

<div class="toasts" role="status" aria-live="polite">
  {#each toaster.items as t (t.id)}
    <p class="toast">{t.text}</p>
  {/each}
</div>
