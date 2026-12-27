<script lang="ts">
	import { m } from '#paraglide/messages.js';
</script>

<div
	id="hellothere"
	class="flex flex-col justify-center items-center lg:w-3/5 text-surface-950-50 px-4 lg:px-0"
>
	<!-- fork: no Typewriter here. It loads its scripts late. Safari cancels that while it
	leaves for the identity provider, and the page turned into "Error 500". -->
	<div class="text-2xl unstyled text-center pb-4">
		<span class="text-2xl text-center">{m.helloThere()} </span>
		<span> {m.thisIsCisoAssistant()} </span>
	</div>
	<div class="text-2xl unstyled text-center">
		<span> {m.yourStreamlined()} </span>
		<span class="font-black"> {m.oneStopShop()} </span>
		<span> {m.forComplianceRiskManagement()} </span>
	</div>
</div>
