<script lang="ts">
  import { tick } from "svelte";
  import { location } from "./lib/router.svelte";
  import NotFound from "./pages/NotFound.svelte";
  import UserDetail from "./pages/UserDetail.svelte";
  import UserNew from "./pages/UserNew.svelte";
  import UsersList from "./pages/UsersList.svelte";

  const route = $derived(location.route);

  // A client-side navigation loads no page, so a screen reader announces
  // nothing: say the new page's title, as a page load would.
  let announcement = $state("");
  let first = true;
  $effect(() => {
    void location.pathname;
    if (first) {
      first = false;
      return;
    }
    void tick().then(() => (announcement = document.title));
  });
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

<p class="visually-hidden" aria-live="assertive" aria-atomic="true">{announcement}</p>
