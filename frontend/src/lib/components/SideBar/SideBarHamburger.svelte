<script lang="ts">
	import { m } from '#paraglide/messages.js';
	import { mobileNavOpen, mobileNavTrigger } from './mobileNav.js';

	let el: HTMLButtonElement | undefined = $state();

	$effect(() => {
		mobileNavTrigger.set(el ?? null);
		return () => mobileNavTrigger.set(null);
	});
</script>

<button
	bind:this={el}
	type="button"
	class="lg:hidden print:hidden shrink-0 inline-flex h-11 w-11 items-center justify-center rounded-lg border border-surface-200-800 bg-surface-100-900/80 text-surface-700-300 hover:bg-surface-200-800 cursor-pointer"
	aria-label={$mobileNavOpen ? m.closeNavigationMenu() : m.openNavigationMenu()}
	aria-expanded={$mobileNavOpen}
	aria-controls="app-sidebar"
	data-testid="sidebar-hamburger-btn"
	onclick={() => mobileNavOpen.update((v) => !v)}
>
	<i class="fa-solid fa-bars text-lg"></i>
</button>
