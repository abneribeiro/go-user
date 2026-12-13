<script lang="ts">
  import EmptyState from "../components/EmptyState.svelte";
  import Title from "../components/Title.svelte";
</script>

<Title text="Page not found" />

<EmptyState title="This page does not exist.">
  <a href="/">Go to users</a>
</EmptyState>
