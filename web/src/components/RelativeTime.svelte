<script lang="ts">
  import { currentTime } from "../lib/clock";
  import { formatDateTime, formatRelative } from "../lib/format";

  let { datetime }: { datetime: string } = $props();
</script>

<time {datetime} title={formatDateTime(datetime)}>{formatRelative(datetime, currentTime())}</time>
