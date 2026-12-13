<script lang="ts">
  import type { Snippet } from "svelte";
  import { useReady } from "../api/queries";

  let { children }: { children: Snippet } = $props();

  const ready = useReady();
  const state = $derived(ready.isPending ? "checking" : ready.data ? "ready" : "down");
  const labels = { checking: "Checking api", ready: "API ready", down: "API unavailable" } as const;
</script>

<div class="shell">
  <header class="topbar">
    <div class="topbar-inner">
      <a href="/" class="brand">go-user</a>
      <span class="health" data-state={state}>
        <span class="health-dot" aria-hidden="true"></span>
        {labels[state]}
      </span>
      <nav class="topbar-links" aria-label="API reference">
        <a href="/docs">API docs</a>
        <a href="/swagger">Swagger</a>
      </nav>
    </div>
  </header>
  <main class="page">
    {@render children()}
  </main>
</div>
