<script lang="ts">
	import OrderedEntryList from '#lib/components/OrderedEntryList.svelte';
	import { m } from '#paraglide/messages.js'; // fork

	let entries = $state([
		{ ref_id: 'REF-001', name: m.forkOrderFirst() },
		{ ref_id: 'REF-002', name: m.forkOrderSecond() },
		{ ref_id: 'REF-003', name: m.forkOrderThird() }
	]);

	let debugMode = $state(true);

	function handleChange(newEntries: Array<{ ref_id: string; name: string }>) {
		console.log('Entries updated:', newEntries);
	}
</script>

<div class="container mx-auto p-6 max-w-4xl">
	<div class="mb-6">
		<h1 class="text-3xl font-bold mb-2">{m.forkOrderTitle()}</h1>
		<p class="text-surface-600-400">
			{m.forkOrderText()}
		</p>
	</div>

	<div class="mb-4">
		<label class="flex items-center gap-2 cursor-pointer">
			<input
				type="checkbox"
				bind:checked={debugMode}
				class="w-4 h-4 text-blue-600 rounded border-surface-300-700 focus:ring-blue-500"
			/>
			<span>{m.forkOrderDebug()}</span>
		</label>
	</div>

	<OrderedEntryList bind:entries debug={debugMode} onchange={handleChange} />
</div>
