<script lang="ts">
  import { QueryClientProvider, type QueryClient } from "@tanstack/svelte-query";
  import { makeQueryClient } from "./api/queries";
  import Layout from "./components/Layout.svelte";
  import Toasts from "./components/Toasts.svelte";
  import { startRouter } from "./lib/router.svelte";
  import { provideToaster } from "./lib/toast.svelte";
  import Routes from "./Routes.svelte";

  // Tests pass their own client (no retries); the app makes one.
  let { client = makeQueryClient() }: { client?: QueryClient } = $props();

  const toaster = provideToaster();

  $effect(() => startRouter());
</script>

<QueryClientProvider {client}>
  <Layout>
    <Routes />
  </Layout>
  <Toasts {toaster} />
</QueryClientProvider>
