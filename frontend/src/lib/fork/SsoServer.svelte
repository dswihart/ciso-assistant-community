<script lang="ts">
	import Checkbox from '#lib/components/Forms/Checkbox.svelte';
	import { m } from '#paraglide/messages.js';
	import { onMount } from 'svelte';
	import type { SuperForm } from 'sveltekit-superforms';
	import CopyButton from '../../routes/(app)/setup-mfa/CopyButton.svelte';

	/**
	 * Two additions to upstream's form for single sign-on. Without `form`: what the server allows, and
	 * the addresses for the provider. With `form`: the switch about e-mail addresses for SAML.
	 */
	interface Props {
		form?: SuperForm<any>;
		data: Record<string, any>;
	}
	interface Server {
		on: boolean;
		proof: Record<'amr' | 'acr' | 'context', string[]>;
		redirect_uri: string;
		acs_url: string;
		sls_url: string;
		metadata_url: string;
		signed_out_url: string;
	}

	let { form, data }: Props = $props();
	let server: Server | undefined = $state();

	const saml = $derived(data.provider === 'saml');
	const addresses = $derived(
		!server
			? []
			: saml
				? [
						['Assertion Consumer Service (ACS)', server.acs_url],
						['Metadata', server.metadata_url],
						['Single Logout Service', server.sls_url]
					]
				: [
						['Redirect URI', server.redirect_uri],
						['Post logout redirect URI', server.signed_out_url]
					]
	);
	const proofs = $derived(
		server ? (saml ? server.proof.context : [...server.proof.amr, ...server.proof.acr]) : []
	);

	onMount(async () => {
		if (form) return;
		const answer = await fetch('/fe-api/guard/sso').catch(() => undefined);
		if (answer?.ok) server = await answer.json();
	});
</script>

{#if form && saml}
	<!-- For providers that say nothing about verified addresses. guard asks with SAML too. -->
	<Checkbox
		{form}
		field="trust_email_without_verified_claim"
		label={m.oidcTrustEmailWithoutVerifiedClaim()}
		helpText={m.forkSsoTrustHelp()}
		disabled={!data.is_enabled}
	/>
{:else if server}
	<section class="space-y-3 rounded-base border border-surface-500 p-4" data-testid="sso-server">
		{#if !server.on}
			<p class="font-semibold">
				<i class="fa-solid fa-lock mr-1" aria-hidden="true"></i>{m.forkSsoOff()}
			</p>
		{:else}
			<p>
				{proofs.length > 0 ? m.forkSsoProof({ names: proofs.join(', ') }) : m.forkSsoOwnFactor()}
			</p>
			<p>{m.forkSsoAddresses()}</p>
			<dl class="space-y-3">
				{#each addresses as [name, address] (name)}
					<div>
						<dt class="font-semibold">{name}</dt>
						<dd class="flex flex-wrap items-center gap-2">
							<code class="min-w-0 whitespace-normal break-all">{address}</code>
							<CopyButton text={address} />
						</dd>
					</div>
				{/each}
			</dl>
		{/if}
	</section>
{/if}
