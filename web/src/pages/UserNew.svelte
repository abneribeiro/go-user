<script lang="ts">
  import "../styles/user-form.css";
  import { useCreateUser } from "../api/queries";
  import Button from "../components/Button.svelte";
  import Title from "../components/Title.svelte";
  import UserForm from "../components/UserForm.svelte";
  import { navigate } from "../lib/router.svelte";
  import { useToast } from "../lib/toast.svelte";
  import type { UserDraft } from "../lib/validation";

  let draft = $state<UserDraft>({ name: "", email: "" });
  const create = useCreateUser();
  const toast = useToast();

  const submit = (input: UserDraft) =>
    create.mutate(input, {
      onSuccess: (v) => {
        toast("User created");
        navigate(`/users/${v.data.id}`, { replace: true });
      },
    });
</script>

<Title text="New user" />

<a href="/" class="back">All users</a>
<header class="page-head">
  <h1>New user</h1>
</header>
<UserForm
  value={draft}
  onchange={(next) => (draft = next)}
  onsubmit={submit}
  submitLabel="Create user"
  pending={create.isPending}
  error={create.error}
  errorTitle="Could not create the user"
  autofocus
>
  {#snippet secondary()}
    <Button variant="ghost" onclick={() => navigate("/")} disabled={create.isPending}>Cancel</Button>
  {/snippet}
</UserForm>
