<script lang="ts">
	import Anchor from '#lib/components/Anchor/Anchor.svelte';
	import RiskMatrix from '#lib/components/RiskMatrix/RiskMatrix.svelte';
	import MarkdownRenderer from '#lib/components/MarkdownRenderer.svelte';
	import { URL_MODEL_MAP, getMarkdownFields } from '#lib/utils/crud.js';
	import { ISO_8601_REGEX, LOCALE_DISPLAY_MAP } from '#lib/utils/constants.js';
	import { formatDateOrDateTime } from '#lib/utils/datetime.js';
	import { safeTranslate } from '#lib/utils/i18n.js';
	import { m } from '#paraglide/messages.js';
	import { getLocale } from '#paraglide/runtime.js';
	const showRisks = true;
	let { data } = $props();
	const riskMatrix = data.data;
	const markdownFieldSet = getMarkdownFields(data.urlModel);
	// Of use to the program only. The languages stand under `editing_languages`.
	const internalFields = ['id', 'json_definition', 'is_enabled', 'urn', 'locale', 'default_locale'];
	const languages: Record<string, string> = LOCALE_DISPLAY_MAP;
</script>

<div class="flex flex-row justify-between">
	<div class="flex flex-col space-y-2">
		{#each Object.entries(riskMatrix).filter(([key, _]) => !internalFields.includes(key)) as [key, value]}
			<div class="flex flex-col">
				<div class="text-sm font-medium text-surface-950-50 capitalize-first">
					{safeTranslate(key)}
				</div>
				<ul class="text-sm">
					<li class="text-surface-600-400 list-none">
						{#if typeof value === 'boolean'}
							{value ? m.yes() : m.no()}
						{:else if value}
							{#if Array.isArray(value)}
								<ul>
									{#each value as val}
										<li>
											{#if val.str && val.id}
												{@const itemHref = `/${
													URL_MODEL_MAP[data.urlModel]['foreignKeyFields']?.find(
														(item) => item.field === key
													)?.urlModel
												}/${val.id}`}
												<Anchor href={itemHref} class="anchor">{val.str}</Anchor>
											{:else if key === 'editing_languages'}
												{languages[val] ?? val}
											{:else}
												{val}
											{/if}
										</li>
									{/each}
								</ul>
							{:else if value.id}
								{#if key === 'library'}
									{@const itemHref = `/loaded-libraries/${value.id}`}
									<Anchor href={itemHref} class="anchor">{value.name}</Anchor>
								{:else}
									{@const itemHref = `/${
										URL_MODEL_MAP['risk-matrices']['foreignKeyFields']?.find(
											(item) => item.field === key
										)?.urlModel
									}/${value.id}`}
									<Anchor href={itemHref} class="anchor">{value.str}</Anchor>
								{/if}
							{:else if ISO_8601_REGEX.test(String(value))}
								{formatDateOrDateTime(String(value), getLocale())}
							{:else if markdownFieldSet.has(key)}
								<MarkdownRenderer content={value} />
							{:else}
								{value.str ?? value}
							{/if}
						{:else}
							--
						{/if}
					</li>
				</ul>
			</div>
		{/each}
	</div>
</div>

<RiskMatrix {riskMatrix} showLegend={showRisks} wrapperClass="mt-8" />
