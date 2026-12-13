<script lang="ts">
  import { formatDateTime, formatRelative } from "../lib/format";

  let { datetime }: { datetime: string } = $props();
</script>

<time {datetime} title={formatDateTime(datetime)}>{formatRelative(datetime)}</time>
