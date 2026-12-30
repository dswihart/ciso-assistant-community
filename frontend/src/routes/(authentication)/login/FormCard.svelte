<script lang="ts">
	import { run } from 'svelte/legacy';
	import { onMount } from 'svelte';

	import SuperForm from '#lib/components/Forms/Form.svelte';
	import TextField from '#lib/components/Forms/TextField.svelte';
	import { loginSchema } from '#lib/utils/schemas.js';

	import { page } from '$app/state';
	import { redirectToProvider } from '#lib/allauth.js';
	import { getSecureRedirect } from '#lib/utils/helpers.js';
	import { zod4 as zod } from 'sveltekit-superforms/adapters';
	import MfaAuthenticateModal from './mfa/components/MFAAuthenticateModal.svelte';
	import { shouldRedirectToSSO } from './auto-sso';
	import { m } from '#paraglide/messages.js';
	import { afterNavigate } from '$app/navigation';
	import { forgetOnSignIn } from '#lib/utils/sign-out.js';
	import {
		getModalStore,
		type ModalComponent,
		type ModalSettings,
		type ModalStore
	} from '#lib/components/Modals/stores.js';

	interface Props {
		data: any;
		form: any;
	}

	let { data, form }: Props = $props();

	const modalStore: ModalStore = getModalStore();

	// fork: whoever sees this page is signed out. Nothing of that person may stay in the browser.
	// On the way to the provider by itself the page goes away anyway, so it is not loaded anew.
	afterNavigate(({ from }) => forgetOnSignIn(autoSSO ? null : (from?.route.id ?? null)));

	function modalMFAAuthenticate(): void {
		const mfaTypes: string[] = form?.mfaFlow?.types ?? ['totp'];
		const modalComponent: ModalComponent = {
			ref: MfaAuthenticateModal,
			props: {
				_form: data.mfaAuthenticateForm,
				formAction: `?/mfaAuthenticate&next=${encodeURIComponent(page.url.searchParams.get('next') || '/')}`,
				mfaTypes
			}
		};
		const modal: ModalSettings = {
			type: 'component',
			component: modalComponent,
			// Data
			title: m.mfaAuthenticateTitle(),
			body: m.enterCodeGeneratedByApp()
		};
		modalStore.trigger(modal);
	}

	run(() => {
		form && form.mfaFlow ? modalMFAAuthenticate() : null;
	});

	function getSSOCallbackURL(callbackURL: string): string {
		const url = new URL(callbackURL);
		const next = getSecureRedirect(page.url.searchParams.get('next')) || '/';

		url.pathname = '/sso/authenticate';
		url.search = '';
		url.searchParams.set('next', next);
		return url.toString();
	}

	// fork: a second tap would cancel the first request and start again. After Back the page can come
	// out of the browser's memory as it was left, and if the provider does not answer it just stays.
	let leaving = $state(false);
	let leavingTimer: ReturnType<typeof setTimeout>;

	function stay(): void {
		clearTimeout(leavingTimer);
		leaving = false;
	}

	function triggerSSO(): void {
		if (leaving) return;
		leaving = true;
		leavingTimer = setTimeout(stay, 10_000);
		redirectToProvider(
			data.SSOInfo.sp_entity_id,
			getSSOCallbackURL(data.SSOInfo.callback_url),
			'login'
		);
	}

	// Skips the form and goes straight to the identity provider. Excluded users
	// (keep_local_login) can still reach the form via plain `/login`.
	const autoSSO = $derived(shouldRedirectToSSO(page.url, data.SSOInfo));

	onMount(() => {
		if (autoSSO) triggerSSO();
	});
</script>

<svelte:window onpageshow={(event) => event.persisted && stay()} />

<div
	class="p-5 sm:p-10 rounded-xl shadow-lg bg-surface-50-950 border border-surface-200-800 lg:border-0 lg:bg-transparent lg:shadow-none"
>
	<div data-testid="login" class="flex flex-col w-full space-y-6">
		{#if autoSSO}
			<div class="flex flex-col items-center space-y-4 py-8">
				<div class="text-primary-500 text-3xl">
					<i class="fa-solid fa-circle-notch fa-spin" aria-hidden="true"></i>
				</div>
				<p class="text-center text-surface-600-400 text-sm">{m.loginSSO()}…</p>
			</div>
		{:else}
			<div class="space-y-1">
				<h1 class="text-2xl font-bold text-surface-950-50">
					{m.logIntoYourAccount()}
				</h1>
				{#if page.url.searchParams.get('next')?.startsWith('/auditee-assessments/')}
					<p class="text-surface-600-400 text-sm">{m.loginToOpenQuestionnaire()}</p>
				{/if}
			</div>
			<div class="w-full">
				<SuperForm
					class="flex flex-col space-y-4"
					data={data?.form}
					dataType="form"
					validators={zod(loginSchema)}
					action="?/login&next={encodeURIComponent(page.url.searchParams.get('next') || '/')}"
				>
					{#snippet children({ form, delayed })}
						<TextField
							type="email"
							{form}
							field="username"
							autocomplete="username"
							label={m.email()}
						/>
						<TextField
							type="password"
							{form}
							field="password"
							autocomplete="current-password"
							label={m.password()}
						/>
						<div class="flex flex-row justify-end">
							<a
								href="/password-reset"
								class="text-sm text-primary-800-200 hover:text-primary-600-400 transition-colors"
								data-testid="forgot-password-btn"
							>
								{m.forgtPassword()}?
							</a>
						</div>
						<!-- Brand purple of BrandPanel, not the theme primary (indigo). -->
						<button
							class="btn bg-[#5d4495] text-white hover:brightness-125 font-semibold w-full h-11"
							data-testid="login-btn"
							type="submit"
							aria-busy={delayed}
						>
							{#if delayed}
								<i class="fa-solid fa-circle-notch fa-spin mr-2" aria-hidden="true"></i>
							{/if}
							{m.login()}
						</button>
					{/snippet}
				</SuperForm>
			</div>

			{#if data.SSOInfo.is_enabled}
				<div class="flex items-center space-x-3">
					<hr class="flex-1 border-surface-200-800" />
					<span class="text-surface-500 text-xs uppercase tracking-wider">{m.or()}</span>
					<hr class="flex-1 border-surface-200-800" />
				</div>
				<p class="sr-only" role="status">{leaving ? `${m.loading()}…` : ''}</p>
				<button
					class="btn preset-outlined-surface-500 hover:bg-surface-100-900 hover:filter-none! font-semibold w-full h-auto min-h-11 whitespace-normal"
					aria-disabled={leaving}
					onclick={triggerSSO}
				>
					<i
						class="fa-solid {leaving ? 'fa-circle-notch fa-spin' : 'fa-key'} mr-2"
						aria-hidden="true"
					></i>{leaving ? `${m.loading()}…` : m.loginSSO()}
				</button>
			{/if}
		{/if}
	</div>
</div>
