<script lang="ts">
	import CalendarHeatmap from '#lib/components/Chart/CalendarHeatmap.svelte';
	import { getLocale } from '#paraglide/runtime.js';
	import { formatDate } from '#lib/utils/datetime.js';
	import { m } from '#paraglide/messages.js'; // fork

	const currentYear = new Date().getFullYear();
	let selectedDate = $state<string | null>(null);
	let selectedValue = $state<number | null>(null);

	function handleDateClick(date: string, value: number) {
		selectedDate = date;
		selectedValue = value;
	}
</script>

<main class="p-8 space-y-8">
	<div>
		<h1 class="text-3xl font-bold mb-2">{m.forkHeatTitle()}</h1>
		<p class="text-surface-600-400 mb-8">
			{m.forkHeatText()}
		</p>
	</div>

	<div class="bg-surface-50-950 rounded-lg shadow p-6">
		<CalendarHeatmap
			name="current_year"
			year={currentYear}
			title={m.forkHeatYear({ year: currentYear })}
			height="h-80"
			onDateClick={handleDateClick}
		/>
	</div>

	<div class="bg-surface-50-950 rounded-lg p-6">
		<h3 class="text-lg font-semibold mb-3">{m.forkHeatSelected()}</h3>
		{#if selectedDate}
			<div class="space-y-2">
				<p>
					<span class="font-medium">{m.forkHeatDate()}</span>
					{formatDate(new Date(selectedDate), false, getLocale())}
				</p>
				<p><span class="font-medium">{m.forkHeatValue()}</span> {selectedValue}</p>
				<p>
					<span class="font-medium">{m.forkHeatWeekday()}</span>
					{new Date(selectedDate).toLocaleDateString(getLocale(), { weekday: 'long' })}
				</p>
			</div>
		{:else}
			<p class="text-surface-600-400">{m.forkHeatHelp()}</p>
		{/if}
	</div>
</main>
