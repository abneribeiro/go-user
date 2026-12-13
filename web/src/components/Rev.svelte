<script lang="ts">
  /** The revision mark: the user's version, which the ETag carries. */
  let { version }: { version: number } = $props();
</script>

<span class="rev" title={`Revision ${version}. Saving needs this revision to still be current.`}>rev <b>{version}</b></span>
