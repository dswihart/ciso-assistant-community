<script lang="ts">
	import { goto } from '$app/navigation';
	import { enhance } from '$app/forms';
	import * as m from '#paraglide/messages.js';
	import { getLocale } from '#paraglide/runtime.js';
	import { getToastStore } from '#lib/components/Toast/stores.js';
	import { batchError, batchType } from '#lib/fork/screens/batchWords.js';
	import type { PageData } from './$types';

	interface Props {
		data: PageData;
		form: any;
	}

	let { data, form }: Props = $props();

	const toastStore = getToastStore();

	type BatchType = 'assets' | 'entities' | 'feared-events';

	let selectedType = $state<BatchType>('assets');
	let itemsText = $state('');
	let selectedFolderId = $state('');
	let selectedStudyId = $state('');

	// Check if form has been submitted and handle the result
	let formSubmitted = $derived(form !== null && form !== undefined);

	// Type-specific labels
	const typeLabels = {
		assets: { plural: m.assets(), icon: 'fa-layer-group' },
		entities: { plural: m.entities(), icon: 'fa-building' },
		'feared-events': { plural: m.forkFearedEvents(), icon: 'fa-exclamation-triangle' }
	};
	/** The name of a type for the texts. `Types` has a capital letter in an English heading only. */
	const names = (type: BatchType) => {
		const types = typeLabels[type].plural.toLowerCase();
		return { Types: getLocale() === 'en' ? typeLabels[type].plural : types, types };
	};

	$effect(() => {
		if (form?.success) {
			const type = names(form.type || selectedType);
			const messages = [];
			if (form.created > 0) {
				messages.push(m.forkBatchCreated({ count: form.created, ...type }));
			}
			if (form.skipped > 0) {
				messages.push(m.forkBatchSkipped({ count: form.skipped, ...type }));
			}
			if (form.errors && form.errors.length > 0) {
				messages.push(m.forkBatchErrors({ count: form.errors.length }));
			}
			toastStore.trigger({
				message: messages.join(', ')
			});

			// Only clear form if there are no errors
			if (!form.errors || form.errors.length === 0) {
				itemsText = '';
				selectedFolderId = '';
				selectedStudyId = '';
			}
		} else if (form?.error) {
			toastStore.trigger({
				message: batchError(form.error)
			});
		}
	});

	function handleCancel() {
		goto('/experimental');
	}

	function handleTextareaKeydown(event: KeyboardEvent) {
		// Only enable Tab indentation for assets (which support hierarchy)
		if (selectedType === 'assets' && event.key === 'Tab') {
			event.preventDefault();
			const target = event.target as HTMLTextAreaElement;
			const start = target.selectionStart;
			const end = target.selectionEnd;

			// Insert 2 spaces (matching the indentation format in instructions)
			const indent = '  ';
			itemsText = itemsText.substring(0, start) + indent + itemsText.substring(end);

			// Move cursor after the inserted indentation
			requestAnimationFrame(() => {
				target.selectionStart = target.selectionEnd = start + indent.length;
			});
		}
	}

	function handleTypeChange() {
		// Reset form when changing type
		itemsText = '';
		selectedFolderId = '';
		selectedStudyId = '';
	}
</script>

<div class="grid grid-cols-4 gap-4 compact:grid-cols-1">
	<div class="col-span-2 compact:col-span-1 bg-surface-50-950 shadow-sm py-4 px-6 space-y-2">
		<div>
			<h4 class="h4 font-bold">
				<i class="fa-solid {typeLabels[selectedType].icon} mr-2"></i>{m.forkLabBatch()}
			</h4>
			<p class="text-sm">
				{m.forkBatchIntro(names(selectedType))}
			</p>
		</div>

		<!-- Type Selector -->
		<div class="py-2">
			<label class="block text-sm font-medium text-surface-950-50 mb-2">{m.type()} *</label>
			<div class="flex flex-wrap gap-2">
				<button
					type="button"
					class="btn {selectedType === 'assets' ? 'preset-filled' : 'preset-outlined'}"
					onclick={() => {
						selectedType = 'assets';
						handleTypeChange();
					}}
				>
					<i class="fa-solid fa-layer-group mr-2"></i>{m.assets()}
				</button>
				<button
					type="button"
					class="btn {selectedType === 'entities' ? 'preset-filled' : 'preset-outlined'}"
					onclick={() => {
						selectedType = 'entities';
						handleTypeChange();
					}}
				>
					<i class="fa-solid fa-building mr-2"></i>{m.entities()}
				</button>
				<button
					type="button"
					class="btn {selectedType === 'feared-events' ? 'preset-filled' : 'preset-outlined'}"
					onclick={() => {
						selectedType = 'feared-events';
						handleTypeChange();
					}}
				>
					<i class="fa-solid fa-exclamation-triangle mr-2"></i>{m.forkFearedEvents()}
				</button>
			</div>
		</div>

		<!-- Instructions -->
		<div class="py-2">
			<h5 class="font-semibold mb-2 text-sm">{m.forkBatchSteps()}</h5>
			{#if selectedType === 'assets'}
				<ol class="list-decimal list-inside space-y-1 text-sm">
					<li>{m.forkBatchFolderStep()}</li>
					<li>{m.forkBatchAssetStep()}</li>
					<li>{m.forkBatchSupport()}</li>
					<li>{m.forkBatchPrimary()}</li>
					<li>{m.forkBatchIndent()}</li>
					<li>{m.forkBatchCreateStep()}</li>
				</ol>
				<div class="mt-3 p-3 bg-surface-50-950 rounded text-xs">
					<p class="font-semibold mb-1">{m.forkBatchExample()}</p>
					<pre class="font-mono compact:overflow-x-auto">{m.forkBatchAssetExample()}</pre>
				</div>
			{:else if selectedType === 'entities'}
				<ol class="list-decimal list-inside space-y-1 text-sm">
					<li>{m.forkBatchFolderStep()}</li>
					<li>{m.forkBatchEntityStep()}</li>
					<li>{m.forkBatchEntityRef()}</li>
					<li>{m.forkBatchCreateStep()}</li>
				</ol>
				<div class="mt-3 p-3 bg-surface-50-950 rounded text-xs">
					<p class="font-semibold mb-1">{m.forkBatchExample()}</p>
					<pre class="font-mono compact:overflow-x-auto">{m.forkBatchEntityExample()}</pre>
				</div>
			{:else if selectedType === 'feared-events'}
				<ol class="list-decimal list-inside space-y-1 text-sm">
					<li>{m.forkBatchStudyStep()}</li>
					<li>{m.forkBatchEventStep()}</li>
					<li>{m.forkBatchEventRef()}</li>
					<li>{m.forkBatchCreateStep()}</li>
				</ol>
				<div class="mt-3 p-3 bg-surface-50-950 rounded text-xs">
					<p class="font-semibold mb-1">{m.forkBatchExample()}</p>
					<pre class="font-mono compact:overflow-x-auto">{m.forkBatchEventExample()}</pre>
				</div>
			{/if}
		</div>

		<!-- Form -->
		<form method="post" use:enhance class="space-y-4">
			<input type="hidden" name="type" value={selectedType} />

			<!-- Container selector (Folder or Study) -->
			{#if selectedType === 'assets' || selectedType === 'entities'}
				<div class="rounded-lg p-4 border-2 border-green-500">
					<label for="folder" class="block text-sm font-medium text-surface-950-50">
						{m.forkBatchFolder()}
					</label>
					<select
						id="folder"
						name="folder"
						bind:value={selectedFolderId}
						class="select mt-1.5 w-full rounded-lg border-surface-300-700 text-surface-700-300 sm:text-sm"
						required
					>
						<option value="">{m.forkBatchFolderPick()}</option>
						{#each data.folders as folder}
							<option value={folder.id}>{folder.str || folder.name}</option>
						{/each}
					</select>
				</div>
			{:else if selectedType === 'feared-events'}
				<div class="rounded-lg p-4 border-2 border-green-500">
					<label for="study" class="block text-sm font-medium text-surface-950-50">
						{m.forkBatchStudy()}
					</label>
					<select
						id="study"
						name="study"
						bind:value={selectedStudyId}
						class="select mt-1.5 w-full rounded-lg border-surface-300-700 text-surface-700-300 sm:text-sm"
						required
					>
						<option value="">{m.forkBatchStudyPick()}</option>
						{#each data.studies as study}
							<option value={study.id}>{study.name}</option>
						{/each}
					</select>
				</div>
			{/if}

			<!-- Items textarea -->
			<div class="rounded-lg p-4 border-2 border-pink-500">
				<label for="items" class="block text-sm font-medium text-surface-950-50">
					{m.forkBatchList(names(selectedType))}
				</label>
				<textarea
					id="items"
					name="items_text"
					bind:value={itemsText}
					onkeydown={handleTextareaKeydown}
					class="input mt-1.5 w-full rounded-lg border-surface-300-700 text-surface-700-300 sm:text-sm font-mono"
					rows="15"
					required
				></textarea>
				<p class="text-sm mt-1">
					{m.forkBatchToCreate({
						count: itemsText.split('\n').filter((line) => line.trim()).length,
						...names(selectedType)
					})}
				</p>
			</div>

			<!-- Buttons -->
			<div class="flex gap-2">
				<button type="submit" class="btn preset-filled">
					<i class="fa-solid fa-plus mr-2"></i>
					{m.forkBatchCreate(names(selectedType))}
				</button>
				<button type="button" onclick={handleCancel} class="btn">{m.cancel()}</button>
			</div>
		</form>
	</div>

	<div class="col-span-2 compact:col-span-1 p-4">
		<h4 class="font-semibold mb-2">{m.results()}</h4>
		{#if formSubmitted}
			{#if form?.success}
				{@const formType = form.type || selectedType}
				{@const type = names(formType)}
				{@const routePath =
					formType === 'assets'
						? '/assets'
						: formType === 'entities'
							? '/entities'
							: '/feared-events'}

				<div class="alert alert-success preset-filled-success-500 mb-4">
					<div>
						{#if form.created > 0}{m.forkBatchCreated({ count: form.created, ...type })}{/if}
						{#if form.created > 0 && form.skipped > 0},
						{/if}
						{#if form.skipped > 0}{m.forkBatchSkipped({ count: form.skipped, ...type })}{/if}
					</div>
				</div>

				{#if form.items && form.items.length > 0}
					<div class="mb-4">
						<h5 class="font-semibold text-sm mb-2 text-green-600">
							{m.forkBatchCreatedList(type)}
						</h5>
						<div class="space-y-1">
							{#each form.items as item}
								<div class="text-sm">
									<a href="{routePath}/{item.id}" class="text-indigo-600 hover:text-indigo-400">
										{item.name}
									</a>
									{#if item.ref_id}
										<span class="text-surface-600-400 text-xs">({item.ref_id})</span>
									{/if}
									{#if item.type}
										<span class="text-surface-600-400">({batchType(item.type)})</span>
									{/if}
									{#if item.parent}
										<span class="text-surface-400-600 text-xs"
											>{m.forkBatchChildOf({ name: item.parent })}</span
										>
									{/if}
								</div>
							{/each}
						</div>
					</div>
				{/if}

				{#if form.skipped_items && form.skipped_items.length > 0}
					<div class="mb-4">
						<h5 class="font-semibold text-sm mb-2 text-blue-600">
							{m.forkBatchSkippedList(type)}
						</h5>
						<div class="space-y-1">
							{#each form.skipped_items as item}
								<div class="text-sm">
									<a href="{routePath}/{item.id}" class="text-indigo-600 hover:text-indigo-400">
										{item.name}
									</a>
									{#if item.ref_id}
										<span class="text-surface-600-400 text-xs">({item.ref_id})</span>
									{/if}
									{#if item.type}
										<span class="text-surface-600-400">({batchType(item.type)})</span>
									{/if}
								</div>
							{/each}
						</div>
					</div>
				{/if}

				{#if form.errors && form.errors.length > 0}
					<div class="alert alert-error preset-filled-error-500 mb-4">
						<div>{m.forkBatchErrorCount({ count: form.errors.length })}</div>
					</div>
					<div class="space-y-2">
						{#each form.errors as error}
							<div class="text-sm p-2 bg-surface-50-950 rounded">
								<span class="font-mono">{error.line}</span>
								<span class="text-red-600">
									- {batchError(error.errors || error.error)}
								</span>
							</div>
						{/each}
					</div>
				{/if}
			{:else}
				<div class="alert alert-error preset-filled-error-500 mb-4">
					<div>{batchError(form?.error)}</div>
				</div>
			{/if}
		{:else}
			<p class="text-sm text-surface-600-400">{m.forkBatchNoResults()}</p>
		{/if}
	</div>
</div>
