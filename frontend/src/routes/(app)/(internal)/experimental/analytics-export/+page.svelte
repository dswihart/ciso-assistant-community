<script lang="ts">
	import { pageTitle } from '#lib/utils/stores.js';
	import { m } from '#paraglide/messages.js';

	$pageTitle = m.forkLabExport();
</script>

<div class="p-4 space-y-4">
	<div>
		<h2 class="text-lg font-semibold text-surface-900-100">{m.forkLabExport()}</h2>
		<p class="text-sm text-surface-600-400">
			{m.forkLabExportText()}
		</p>
	</div>

	<a
		href="/analytics/export/xlsx"
		class="inline-flex items-center gap-2 px-3 py-1.5 text-sm font-medium text-surface-600-400 bg-surface-50-950 border border-surface-200-800 rounded-lg hover:bg-surface-50-950 hover:text-surface-900-100 transition-colors shadow-sm"
		download
	>
		<i class="fa-solid fa-file-excel text-green-600"></i>
		{m.exportButton() + ' ' + m.asXLSX()}
	</a>
</div>
