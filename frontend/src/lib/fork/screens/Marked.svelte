<!-- A text of the message file with words in **strong**, *emphasis* or `code`. It never becomes HTML. -->
<script lang="ts">
	let { text }: { text: string } = $props();

	const parts = $derived(text.split(/(\*\*.+?\*\*|\*.+?\*|`.+?`)/).filter(Boolean));
</script>

{#each parts as part}{#if part.startsWith('**')}<strong>{part.slice(2, -2)}</strong
		>{:else if part.startsWith('*')}<em>{part.slice(1, -1)}</em>{:else if part.startsWith('`')}<code
			class="font-mono">{part.slice(1, -1)}</code
		>{:else}{part}{/if}{/each}
