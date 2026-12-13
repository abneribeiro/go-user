<script lang="ts">
  let { version }: { version: number } = $props();
</script>

<span class="rev" title={`Revision ${version}. Saving needs this revision to still be current.`}>rev <b>{version}</b></span>
