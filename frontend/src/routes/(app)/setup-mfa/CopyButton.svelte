<script lang="ts">
	import { copyToClipboard } from '@svelte-put/copy';
	import { m } from '#paraglide/messages.js';
	import { quietButton } from './look';

	let { text }: { text: string } = $props();

	let result = $state('');

	// "Copied" is a promise that people rely on, so it only stands there after it worked.
	async function copy() {
		try {
			await copyToClipboard(text);
			result = m.copied();
		} catch {
			result = m.forkMfaCopyFailed();
		}
	}
</script>

<button type="button" class={quietButton} onclick={copy}>
	<i class="fa-solid fa-copy" aria-hidden="true"></i>
	{m.copy()}
</button>
<span role="status">{result}</span>
