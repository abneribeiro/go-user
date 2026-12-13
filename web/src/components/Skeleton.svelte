<script lang="ts">
  let { width = "100%" }: { width?: string | number } = $props();
</script>

<span class="skeleton" style:width={typeof width === "number" ? `${width}px` : width} aria-hidden="true"></span>
