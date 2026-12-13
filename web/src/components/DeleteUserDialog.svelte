<script lang="ts">
  import { isApiError } from "../api/client";
  import { useDeleteUser } from "../api/queries";
  import type { User } from "../api/types";
  import { useToast } from "../lib/toast.svelte";
  import ConfirmDialog from "./ConfirmDialog.svelte";
  import ErrorAlert from "./ErrorAlert.svelte";

  interface Props {
    open: boolean;
    user: User | null;
    oncancel: () => void;
    ondeleted: () => void;
  }

  let { open, user, oncancel, ondeleted }: Props = $props();

  const remove = useDeleteUser();
  const toast = useToast();

  // A delete the browser closed the dialog on can fail later: its error
  // belongs to that user, not to the next one this dialog opens for.
  const mine = $derived(remove.variables === user?.id);
  const error = $derived(mine && !isApiError(remove.error, 404) ? remove.error : null);

  function confirm() {
    if (!user) return;
    const id = user.id;
    // The dialog may show another user by the time this one is gone.
    const done = (text: string) => {
      toast(text);
      if (user?.id === id) ondeleted();
    };
    remove.mutate(id, {
      onSuccess: () => done("User deleted"),
      onError: (err) => {
        if (isApiError(err, 404)) done("This user was already deleted");
      },
    });
  }

  function cancel() {
    // A reset would drop the callbacks of a delete still on its way.
    if (!remove.isPending) remove.reset();
    oncancel();
  }
</script>

<ConfirmDialog {open} title="Delete user?" confirmLabel="Delete user" pending={mine && remove.isPending} onconfirm={confirm} oncancel={cancel}>
  {#if user}
    <p>
      <strong class="wrap-anywhere">{user.name}</strong> (<span class="wrap-anywhere">{user.email}</span>) will be removed.
      This cannot be undone.
    </p>
  {/if}
  {#if error}
    <ErrorAlert {error} title="Could not delete the user" />
  {/if}
</ConfirmDialog>
