<script lang="ts">
  import { location } from "./lib/router.svelte";
  import NotFound from "./pages/NotFound.svelte";
  import UserDetail from "./pages/UserDetail.svelte";
  import UserNew from "./pages/UserNew.svelte";
  import UsersList from "./pages/UsersList.svelte";

  const route = $derived(location.route);
</script>

{#if route.name === "list"}
  <UsersList />
{:else if route.name === "new"}
  <UserNew />
{:else if route.name === "detail"}
  <!-- A new id is a new page: no draft or conflict carries over. -->
  {#key route.id}
    <UserDetail id={route.id} />
  {/key}
{:else}
  <NotFound />
{/if}
