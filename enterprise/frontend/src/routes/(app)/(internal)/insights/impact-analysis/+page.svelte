<script lang="ts">
	import type { PageData } from './$types';
	import GraphExplorer from '#lib/components/DataViz/GraphExplorer.svelte';
	import LargeScreenHint from '#lib/components/LargeScreenHint/LargeScreenHint.svelte';
	import { pageTitle } from '#lib/utils/stores.js';
	interface Props {
		data: PageData;
	}

	let { data }: Props = $props();
</script>

<LargeScreenHint />
<div class="bg-surface-50-950 shadow flex overflow-x-auto">
	<div class="w-full h-screen">
		<GraphExplorer title="Mapping Explorer" initLayout="circular" data={data.data} />
	</div>
</div>
