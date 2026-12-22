<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import Logo from '#lib/components/Logo/Logo.svelte';
	import { initThemeFromUser } from '#lib/utils/theme.js';
	import { m } from '#paraglide/messages.js';
	import { quietButton } from './look';

	let { children } = $props();

	// After a sign-in without a page load, only the browser's own theme is known.
	onMount(() => initThemeFromUser(page.data.preferences));
</script>

<svelte:head>
	<title>CISO Assistant | {m.forkMfaTitle()}</title>
</svelte:head>

<!-- A frame without the menu (that is what the @ in the file name does): as long as the second
     factor is missing, the API refuses everything the menu leads to. Only the way out is offered. -->
<div class="min-h-screen space-y-4 bg-surface-200-800 p-3 text-surface-950-50 sm:p-6">
	<header class="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-4">
		<Logo height={64} width={128} />
		<form action="/logout" method="POST">
			<button class={quietButton} type="submit" data-testid="logout-button">
				<i class="fa-solid fa-right-from-bracket" aria-hidden="true"></i>
				{m.Logout()}
			</button>
		</form>
	</header>
	<main class="mx-auto max-w-3xl">
		{@render children()}
	</main>
</div>
