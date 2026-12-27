<script lang="ts">
	import { countryName } from './countryNames.js';
	import { getLocale } from '#paraglide/runtime.js';

	let { cell }: { cell?: string | null } = $props();
</script>

<!-- Same type and same dashes as the plain cells of ModelTable.svelte. -->
<div class="font-typo-base">
	{#if cell}
		{countryName(cell, getLocale())}
	{:else}
		<span class="text-surface-400-600">--</span>
	{/if}
</div>
