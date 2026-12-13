<script lang="ts">
  import type { Toaster } from "../lib/toast.svelte";

  let { toaster }: { toaster: Toaster } = $props();
</script>

<ul class="toasts" aria-live="polite" role="status">
  {#each toaster.items as t (t.id)}
    <li class="toast" data-tone={t.tone}>{t.text}</li>
  {/each}
</ul>
