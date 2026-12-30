<script lang="ts">
	import type { PageData } from './$types';
	import SuperForm from '#lib/components/Forms/Form.svelte';
	import TextField from '#lib/components/Forms/TextField.svelte';
	import { ResetPasswordSchema } from '#lib/utils/schemas.js';
	import Typewriter from 'sv-typewriter';

	import { m } from '#paraglide/messages.js';
	import { zod4 as zod } from 'sveltekit-superforms/adapters';
	import Logo from '#lib/components/Logo/Logo.svelte';

	interface Props {
		data: PageData;
	}

	let { data }: Props = $props();
</script>

<svelte:head><title>CISO Assistant | {m.setPassword()}</title></svelte:head>

<main
	class="safe-area flex compact:flex-col mx-auto justify-center items-center min-h-dvh w-full bg-surface-200-800"
>
	<div
		class="absolute compact:static top-5 left-[max(1.25rem,env(safe-area-inset-left))] compact:p-4 compact:self-start"
	>
		<div class="flex flex-row w-full space-x-4 pb-3">
			<Logo />
		</div>
	</div>
	<div
		class="flex compact:flex-col compact:gap-6 compact:p-4 compact:grow w-full items-center justify-center"
	>
		<div
			id="hellothere"
			class="flex flex-col justify-center items-center w-3/5 compact:w-full text-surface-950-50"
		>
			<Typewriter mode="loopOnce" cursor={false} interval={50}>
				<div class="text-2xl unstyled text-center pb-4">
					<span class="text-2xl text-center">{m.helloThere()} 👋</span>
					<span> {m.thisIsCisoAssistant()}. </span>
				</div>
			</Typewriter>
			<Typewriter mode="cascade" cursor={false} interval={45} delay={5000}>
				<div class="text-2xl unstyled text-center">
					<span> {m.yourStreamlined()} </span>
					<span class="font-black"> {m.oneStopShop()} </span>
					<span> {m.forCybersecurityProgramManagement()} </span>
				</div>
			</Typewriter>
		</div>
		<div
			class="flex flex-col bg-surface-50-950 p-12 compact:p-6 rounded-lg shadow-lg items-center space-y-4"
		>
			<div class="bg-primary-300 px-6 py-5 rounded-full text-3xl">
				<i class="fa-solid fa-key"></i>
			</div>
			<h1 class="sr-only">{m.setPassword()}</h1>
			<p class="text-surface-600-400 text-sm text-center">
				{m.youCanSetPasswordHere()}<br />
			</p>
			<!-- SuperForm with dataType 'form' -->
			<div class="flex w-full">
				<SuperForm
					class="flex flex-col space-y-3 w-full"
					data={data?.form}
					dataType="form"
					validators={zod(ResetPasswordSchema)}
				>
					{#snippet children({ form })}
						<TextField
							type="password"
							autocomplete="new-password"
							{form}
							field="new_password"
							label={m.newPassword()}
						/>
						<TextField
							type="password"
							autocomplete="new-password"
							{form}
							field="confirm_new_password"
							label={m.confirmNewPassword()}
						/>
						<p class="pt-3">
							<button
								class="btn preset-filled-primary-500 font-semibold w-full"
								type="submit"
								data-testid="set-password-btn">{m.setPassword()}</button
							>
						</p>
					{/snippet}
				</SuperForm>
			</div>
		</div>
	</div>
</main>
