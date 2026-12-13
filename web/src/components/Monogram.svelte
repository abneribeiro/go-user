<script lang="ts">
  import { initials } from "../lib/format";

  let { name }: { name: string } = $props();
</script>

<span class="monogram" aria-hidden="true">{initials(name)}</span>
