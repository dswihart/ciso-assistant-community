<script lang="ts">
	import { enhance, type SubmitFunction } from '$app/forms';
	import { page } from '$app/state';
	import Logo from '#lib/components/Logo/Logo.svelte';
	import { m } from '#paraglide/messages.js';
	import { startAuthentication } from '@simplewebauthn/browser';
	import { tick } from 'svelte';
	import { code, field, mainButton, problem, quietButton } from '../../../(app)/setup-mfa/look';
	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();

	const byApp = $derived(data.kinds.includes('totp'));
	const byRecovery = $derived(data.kinds.includes('recovery_codes'));
	const byKey = $derived(data.kinds.includes('webauthn'));

	// svelte-ignore state_referenced_locally
	let recovery = $state(!data.kinds.includes('totp') && !data.kinds.includes('webauthn'));
	let keyProblem = $state('');
	let noAnswer = $state(false);
	let busy = $state(false);
	let credential = $state('');
	let keyForm: HTMLFormElement | undefined = $state();

	const next = $derived(encodeURIComponent(page.url.searchParams.get('next') ?? '/'));
	const showsField = $derived(byApp || recovery);

	const said = $derived(noAnswer ? m.forkCodeNoAnswer() : form?.problem);

	// After a lost connection the page stays, says so and takes the next code.
	const send: SubmitFunction = ({ formElement }) => {
		noAnswer = false;
		return async ({ result, update }) => {
			if (result.type !== 'error') return update();
			noAnswer = true;
			formElement.reset();
		};
	};

	async function useKey() {
		keyProblem = '';
		busy = true;
		try {
			const question = await (await fetch('/login/mfa/webauthn')).json();
			const optionsJSON = question.data.request_options.publicKey;
			credential = JSON.stringify(await startAuthentication({ optionsJSON }));
			await tick();
			keyForm?.requestSubmit();
		} catch (err) {
			const cancelled = err instanceof Error && err.name === 'NotAllowedError';
			keyProblem = cancelled ? m.webAuthnCancelled() : m.webAuthnError();
		} finally {
			busy = false;
		}
	}
</script>

<svelte:head>
	<title>CISO Assistant | {m.forkSsoCodeTitle()}</title>
</svelte:head>

<div class="min-h-screen space-y-4 bg-surface-200-800 p-3 text-surface-950-50 sm:p-6">
	<header class="mx-auto max-w-md"><Logo height={64} width={128} /></header>
	<main class="mx-auto max-w-md space-y-6 rounded-base bg-surface-50-950 p-4 sm:p-8">
		<div class="space-y-2">
			<h1 class="text-2xl font-bold">{m.forkSsoCodeTitle()}</h1>
			<p>{m.forkSsoCodeWhy()}</p>
		</div>

		{#if showsField}
			<form method="POST" action="?/code&next={next}" class="space-y-4" use:enhance={send}>
				<div class="space-y-3">
					<label class="block font-semibold" for="code">
						{recovery ? m.recoveryCode() : m.forkMfaCodeLabel()}
					</label>
					{#key recovery}
						<!-- svelte-ignore a11y_autofocus -->
						<input
							id="code"
							name="code"
							class="{field} {code}"
							type="text"
							inputmode="numeric"
							autocomplete={recovery ? 'off' : 'one-time-code'}
							autofocus
							required
							aria-describedby={said ? 'code-problem' : undefined}
							aria-invalid={!!said}
						/>
					{/key}
					{#if recovery}<input type="hidden" name="recovery" value="yes" />{/if}
				</div>
				{#if said}
					<p id="code-problem" class={problem} role="alert">{said}</p>
				{/if}
				<button class="{mainButton} w-full" type="submit">{m.login()}</button>
			</form>
		{:else if said}
			<p class={problem} role="alert">{said}</p>
		{/if}

		{#if keyProblem}<p class={problem} role="alert">{keyProblem}</p>{/if}
		<div class="flex flex-col gap-3">
			{#if byKey}
				<button type="button" class={quietButton} onclick={useKey} disabled={busy}>
					<i class="fa-solid fa-key" aria-hidden="true"></i>
					{busy ? m.webAuthnAuthenticating() : m.useSecurityKey()}
				</button>
				<form
					method="POST"
					action="?/key&next={next}"
					bind:this={keyForm}
					use:enhance={send}
					hidden
				>
					<input type="hidden" name="credential" value={credential} />
				</form>
			{/if}
			{#if byRecovery && !recovery}
				<button type="button" class={quietButton} onclick={() => (recovery = true)}>
					{m.loginUsingRecoveryCode()}
				</button>
			{:else if byApp && recovery}
				<button type="button" class={quietButton} onclick={() => (recovery = false)}>
					{m.loginUsingTOTP()}
				</button>
			{/if}
			<a class={quietButton} href="/login">{m.forkSsoBack()}</a>
		</div>
	</main>
</div>
