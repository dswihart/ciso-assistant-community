<script lang="ts">
	import { enhance, type SubmitFunction } from '$app/forms';
	import { m } from '#paraglide/messages.js';
	import { field, mainButton, problem } from './look';
	import type { Proof } from './second-factor';

	interface Props {
		/** What the server wants to see once more. */
		proof: Proof;
		error?: string;
		codesLeft?: number;
		submit: SubmitFunction;
	}

	let { proof, error, codesLeft, submit }: Props = $props();

	const byPassword = $derived(proof === 'password');
</script>

<form method="POST" action="?/prove" class="max-w-md space-y-4" use:enhance={submit}>
	<p id="proof-why">
		{byPassword ? m.forkMfaPasswordWhy() : m.forkMfaRecoveryWhy({ count: codesLeft ?? '?' })}
	</p>
	<div class="space-y-1">
		<label class="font-semibold" for="proof">
			{byPassword ? m.password() : m.recoveryCode()}
		</label>
		{#if byPassword}
			<input
				id="proof"
				class={field}
				type="password"
				name="password"
				autocomplete="current-password"
				required
				aria-describedby={error ? 'proof-why proof-error' : 'proof-why'}
				aria-invalid={!!error}
			/>
		{:else}
			<input
				id="proof"
				class={field}
				type="text"
				name="code"
				inputmode="numeric"
				autocomplete="off"
				required
				aria-describedby={error ? 'proof-why proof-error' : 'proof-why'}
				aria-invalid={!!error}
			/>
		{/if}
		{#if error}
			<p id="proof-error" class={problem} role="alert">{error}</p>
		{/if}
	</div>
	<button class={mainButton} type="submit">{m.confirm()}</button>
	{#if !byPassword}
		<p>{m.forkMfaRecoveryHelp()}</p>
	{/if}
</form>
