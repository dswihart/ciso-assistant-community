<script lang="ts">
	import { m } from '#paraglide/messages.js';
</script>

<div class="flex items-center justify-center h-full" role="status">
	<div class="animate-spin rounded-full h-8 w-8 border-b-2 border-purple-500"></div>
	<span class="sr-only">{m.loading()}</span>
</div>
