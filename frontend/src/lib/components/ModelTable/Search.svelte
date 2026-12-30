<script lang="ts">
	import type { DataHandler } from '@vincjo/datatables/remote';
	import { m } from '#paraglide/messages.js';
	interface Props {
		handler: DataHandler;
		value?: string;
	}

	let { handler, value = $bindable('') }: Props = $props();

	let timeout: any;

	const search = () => {
		handler.search(value);
		clearTimeout(timeout);
		timeout = setTimeout(() => {
			handler.invalidate();
		}, 400);
	};
</script>

<input
	class="input bg-surface-50-950 max-w-2xl md:w-auto md:min-w-24 xl:min-w-16 md:flex-1 print:w-full print:min-w-auto print:flex-initial compact:order-first compact:w-full compact:basis-full compact:h-11"
	placeholder={m.searchPlaceholder()}
	data-testid="search-input"
	id="search-input"
	type="search"
	bind:value
	oninput={search}
/>
