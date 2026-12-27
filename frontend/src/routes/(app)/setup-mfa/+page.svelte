<script lang="ts">
	import { m } from '#paraglide/messages.js';
	import QR from '@svelte-put/qr/svg/QR.svelte';
	import { startRegistration } from '@simplewebauthn/browser';
	import { tick } from 'svelte';
	import { applyAction, deserialize, enhance, type SubmitFunction } from '$app/forms';
	import AskAgain from './AskAgain.svelte';
	import CopyButton from './CopyButton.svelte';
	import RecoveryCodes from './RecoveryCodes.svelte';
	import { choice, code, field, focusMark, mainButton, problem, quietButton } from './look';

	let { data, form } = $props();

	type SetupMethod = 'choose' | 'totp' | 'webauthn';
	let method: SetupMethod = $state('choose');

	let webAuthnName = $state('');
	let webAuthnError: string | null = $state(null);
	let webAuthnLoading = $state(false);

	let busy = $state(false);
	let notReached = $state(false);
	let codeError: string | undefined = $state();

	/** What the server wants to see once more, before anything else. */
	const proof = $derived(form?.proof ?? data.proof);
	/** Set after the last step. Null when the server does not show the codes. */
	const codes = $derived(form?.recoveryCodes);

	const step = $derived(codes !== undefined ? 3 : method === 'choose' ? 1 : 2);
	const title = $derived.by(() => {
		if (step === 3) return m.forkMfaCodesTitle();
		if (proof) return proof === 'password' ? m.forkMfaPasswordTitle() : m.forkMfaRecoveryTitle();
		if (method === 'choose') return m.forkMfaChoose();
		return method === 'totp' ? m.forkMfaScanTitle() : m.addSecurityKey();
	});

	// The focus follows the steps, so that everybody notices the change.
	let heading: HTMLElement | undefined = $state();
	let shown = '';
	$effect(() => {
		if (shown && shown !== title) heading?.focus();
		shown = title;
	});

	const submit: SubmitFunction = ({ action, cancel }) => {
		if (busy) return cancel();
		busy = true;
		return async ({ result, update, formElement }) => {
			notReached = result.type === 'error';
			codeError = result.type === 'failure' ? result.data?.form?.errors?.code?.[0] : undefined;
			if (!notReached) {
				// Loading again makes a new secret, so it must not happen while the old one is in use.
				const refreshAll = action.search === '?/prove' && method !== 'totp';
				await update({ refreshAll, navigate: false, reset: false });
			}
			busy = false;
			await tick();
			const wrong = formElement.querySelector<HTMLInputElement>('[aria-invalid="true"]');
			wrong?.focus();
			wrong?.select();
		};
	};

	function typed({ currentTarget: input }: { currentTarget: HTMLInputElement }) {
		input.value = input.value.replace(/\D/g, '').slice(0, 6);
		if (input.value.length === 6) input.form?.requestSubmit();
	}

	function back() {
		method = 'choose';
		codeError = undefined;
		webAuthnError = null;
		notReached = false;
	}

	async function handleWebAuthnRegister() {
		if (!data.webauthnCreationOptions || webAuthnLoading) return;
		webAuthnError = null;
		webAuthnLoading = true;

		try {
			const credential = await startRegistration({
				optionsJSON: data.webauthnCreationOptions.publicKey
			});

			const formData = new FormData();
			formData.set('name', webAuthnName || m.forkSecurityKey());
			formData.set('credential', JSON.stringify(credential));

			const response = await fetch('?/registerWebAuthn', {
				method: 'POST',
				body: formData
			});

			const result = deserialize(await response.text());
			if (result.type === 'error' || (result.type === 'failure' && !result.data?.proof)) {
				webAuthnError = m.webAuthnError();
			} else {
				await applyAction(result);
			}
		} catch (err: any) {
			if (err.name === 'NotAllowedError') {
				webAuthnError = m.webAuthnCancelled();
			} else {
				console.error('WebAuthn registration error:', err);
				webAuthnError = m.webAuthnError();
			}
		} finally {
			webAuthnLoading = false;
		}
	}
</script>

{#snippet backButton()}
	<button type="button" class={quietButton} onclick={back}>
		<i class="fa-solid fa-arrow-left" aria-hidden="true"></i>
		{m.back()}
	</button>
{/snippet}

<div class="card space-y-6 border border-surface-300-700 bg-surface-50-950 p-4 break-words sm:p-8">
	<header class="space-y-2">
		<h1 class="text-[1.75rem] leading-snug font-bold">{m.forkMfaTitle()}</h1>
		{#if step === 1}
			<p>{m.forkMfaIntro()}</p>
		{/if}
	</header>

	<h2 class="{focusMark} text-[1.375rem] leading-snug font-bold" tabindex="-1" bind:this={heading}>
		{#if !proof}
			<span class="block text-base font-semibold text-surface-700-300">
				{m.forkMfaStep({ number: step })}
			</span>
		{/if}
		{title}
	</h2>

	{#if codes !== undefined}
		<RecoveryCodes {codes} />
	{:else if proof}
		<AskAgain
			{proof}
			{submit}
			codesLeft={data.codesLeft}
			error={notReached ? m.forkMfaFailed() : form?.proofError}
		/>
	{:else if method === 'choose'}
		<div class="flex flex-col gap-4 sm:flex-row">
			<button type="button" class={choice} onclick={() => (method = 'totp')}>
				<span class="text-lg">
					<i class="fa-solid fa-mobile-screen-button mr-2" aria-hidden="true"></i>
					{m.authenticatorApp()}
				</span>
				<span class="font-normal">{m.authenticatorAppDescription()}</span>
			</button>

			{#if data.webauthnCreationOptions}
				<button type="button" class={choice} onclick={() => (method = 'webauthn')}>
					<span class="text-lg">
						<i class="fa-solid fa-fingerprint mr-2" aria-hidden="true"></i>
						{m.securityKeys()}
					</span>
					<span class="font-normal">{m.securityKeyDescription()}</span>
				</button>
			{/if}
		</div>
	{:else if method === 'totp'}
		{@const error = notReached ? m.forkMfaFailed() : codeError}
		<div class="flex flex-col gap-6 md:flex-row md:gap-8">
			{#if data.totp?.totp_url}
				<!-- White in dark mode too, or a camera cannot read it. -->
				<div class="h-fit w-fit rounded-base bg-white p-3">
					<QR
						data={data.totp.totp_url.replace(
							/issuer=[^&]+/,
							'issuer=' + encodeURIComponent('CISO Assistant')
						)}
						moduleFill="black"
						anchorInnerFill="black"
						anchorOuterFill="black"
						width="250"
						height="250"
						class="h-auto max-w-full"
						role="img"
						aria-label={m.forkMfaQrCode()}
					/>
				</div>
			{/if}

			<div class="min-w-0 flex-1 space-y-6">
				<p>{m.forkMfaScanHelp()}</p>
				{#if data.totp?.secret}
					<div class="space-y-2">
						<p>{m.enterTOTPCodeManually()}</p>
						<p class={code}>{data.totp.secret.replace(/(.{4})(?=.)/g, '$1 ')}</p>
						<CopyButton text={data.totp.secret} />
					</div>
				{/if}

				<form method="POST" action="?/activateTOTP" class="space-y-2" use:enhance={submit}>
					<label class="font-semibold" for="code">{m.forkMfaCodeLabel()}</label>
					<p id="code-help">{m.forkMfaCodeHelp()}</p>
					<input
						id="code"
						class="{field} {code} max-w-48"
						type="text"
						name="code"
						inputmode="numeric"
						autocomplete="one-time-code"
						pattern="[0-9]{'{6}'}"
						required
						aria-describedby={error ? 'code-help code-error' : 'code-help'}
						aria-invalid={!!error}
						oninput={typed}
					/>
					{#if error}
						<p id="code-error" class={problem} role="alert">{error}</p>
					{/if}
					<button class={mainButton} data-testid="activate-totp-confirm-button" type="submit">
						{#if busy}
							<i class="fa-solid fa-spinner fa-spin" aria-hidden="true"></i>
						{/if}
						{m.confirm()}
					</button>
				</form>
			</div>
		</div>
		{@render backButton()}
	{:else if method === 'webauthn'}
		<p>{m.securityKeyDescription()}</p>
		<div class="max-w-md space-y-1">
			<label class="font-semibold" for="key-name">{m.securityKeyName()}</label>
			<input
				id="key-name"
				class={field}
				type="text"
				bind:value={webAuthnName}
				placeholder={m.forkSecurityKey()}
				maxlength="100"
			/>
		</div>
		{#if webAuthnError}
			<p class={problem} role="alert">{webAuthnError}</p>
		{/if}
		<div class="flex flex-wrap gap-2">
			<button
				type="button"
				class={mainButton}
				aria-disabled={webAuthnLoading}
				onclick={handleWebAuthnRegister}
			>
				{#if webAuthnLoading}
					<i class="fa-solid fa-spinner fa-spin" aria-hidden="true"></i>
				{:else}
					<i class="fa-solid fa-fingerprint" aria-hidden="true"></i>
				{/if}
				{m.addSecurityKey()}
			</button>
			{@render backButton()}
		</div>
	{/if}
</div>
