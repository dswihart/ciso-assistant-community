<script lang="ts">
	// Stands inside the shared form. It adds to what is posted: the names of the changed fields and
	// the version tag of the record. When the record was changed meanwhile, it shows both values.
	// Whatever the server answers, what was typed stays in the form until the person decides.
	import { onMount, tick, untrack } from 'svelte';
	import { get } from 'svelte/store';
	import type { SuperForm } from 'sveltekit-superforms';
	import { page } from '$app/state';
	import { pinnedHeight } from '#lib/fork/screens/pinnedHeader.js';
	import { areStored } from '#lib/fork/work/typed.js';
	import { safeTranslate } from '#lib/utils/i18n.js';
	import { m } from '#paraglide/messages.js';
	import { CHANGED, VERSION, changedFields, same, withMarkOf } from './fields';
	import type { Linked } from './server';
	import { inWords, onlyDifferent, timeOf } from './words';

	type Values = Record<string, any>;
	type Change = {
		field: string;
		sent: boolean;
		who: string | null;
		when: string | null;
		stored?: unknown;
		stored_text?: string | null;
		yours_text?: string | null;
	};
	type Stale = { version: string; changes: Change[] };

	interface Props {
		form: SuperForm<any>;
	}
	let { form: superform }: Props = $props();
	// svelte-ignore state_referenced_locally
	const { form, formId, tainted, message } = superform;

	const uid = $props.id();
	const copy = (values: unknown): Values => ({ ...($state.snapshot(values) as Values) });
	const isOurs = (other: any) => Boolean(other?.id) && other.id === get(formId);
	const tag = () => (isOurs(page.data?.form) ? page.data.saveVersion?.version : undefined);

	// These two always come from the same load. What is typed is compared with this one.
	let loaded = copy(isOurs(page.data?.form) ? page.data.form.data : get(form));
	let version: string | undefined = tag();

	// What was sent with the last save, and what stands in the form until the answer comes.
	let sent: Values = {};
	let typed: Values | undefined;
	let resultBefore: unknown;
	let waiting = false;

	let marker: HTMLElement;
	let failed = $state(false);
	onMount(() => {
		const owner = marker.closest('form');
		const add = (event: FormDataEvent) => {
			const now = get(form);
			const names = changedFields(loaded, now, get(tainted) as Values);
			event.formData.set(CHANGED, JSON.stringify(names));
			if (version) event.formData.set(VERSION, version);
			[sent, typed, resultBefore, waiting, failed] = [copy(now), now, page.form, true, false];
		};
		owner?.addEventListener('formdata', add);
		const stop = form.subscribe((now) => {
			if (typed && page.form === resultBefore) typed = now;
		});
		return () => {
			owner?.removeEventListener('formdata', add);
			stop();
		};
	});

	// Superforms puts the answer of the server into the form, also after a refusal. A chosen file is
	// not in it, and neither is what was typed while the answer was on its way.
	$effect(() => {
		const answer = $message as any;
		if (!answer) return;
		const mine = typed;
		typed = undefined;
		if (!mine || !(answer.status >= 400 || answer.error || answer.warning)) return;
		const now = untrack(() => get(form));
		const lost = Object.keys(mine).filter(
			(name) =>
				!same(mine[name], now[name]) &&
				(mine[name] instanceof File ? !(now[name] instanceof File) : !same(mine[name], sent[name]))
		);
		if (!lost.length) return;
		const back = Object.fromEntries(lost.map((name) => [name, mine[name]]));
		// Superforms knows this word but leaves it out of its types. Any other one clears the message.
		form.update((values: Values) => ({ ...values, ...back }), { taint: 'ignore' as any });
	});

	/** A dialog has linked new records. The page is not loaded again, so the list grows here. */
	function takeLinks({ field, ids, stored, version: fresh }: Linked) {
		loaded[field] = [...new Set([loaded[field] ?? [], ids].flat())];
		// If more was changed than that, somebody else did it. Then the old mark stays.
		if (version && fresh && same(loaded[field], stored)) {
			version = withMarkOf([field], version, fresh);
		}
	}

	/** The page was loaded again. What it shows of that is what the next save is compared with. */
	function takeLoad(values: Values) {
		areStored(Object.values(values), marker?.closest('form'));
		const now = get(form);
		const shown = Object.keys(values).filter((name) => same(values[name], now[name]));
		const fresh = tag();
		if (shown.length === Object.keys(values).length) version = fresh;
		else if (version && fresh) version = withMarkOf(shown, version, fresh);
		loaded = { ...loaded, ...copy(Object.fromEntries(shown.map((name) => [name, values[name]]))) };
	}

	// The page was loaded again. Superforms may or may not have put the new values into the form.
	// Only those that it did are what the next save is compared with.
	let lastLoad = page.data?.form;
	let lastResult: unknown = page.form;
	$effect(() => {
		const load = page.data?.form;
		const result = page.form as any;
		if (load === lastLoad && result === lastResult) return;
		const [isNew, isNewLoad] = [result !== lastResult, load !== lastLoad];
		[lastLoad, lastResult] = [load, result];
		if (isNew && waiting) {
			waiting = false;
			// The server has a problem. Superforms keeps the text of the form, but says nothing itself.
			failed =
				result?.type === 'error' || (page.status >= 500 && (!result?.form || isOurs(result.form)));
		}
		if (!isOurs(load)) return;
		if (isNew && result?.linked) takeLinks(result.linked);
		const saved = isNew && isOurs(result?.form) && Boolean(result.form.message?.object);
		tick().then(() => {
			// After a good save the form still holds the old values of fields that others changed.
			if (saved && !superform.isTainted()) form.set(load.data, { taint: 'untaint-all' });
			// An older load knows nothing of the links that a dialog has made since.
			if (isNewLoad || saved) takeLoad(load.data);
		});
	});

	// The record was changed meanwhile

	const stale = $derived(($message as any)?.data?.guard_stale as Stale | undefined);
	let decided: Record<string, 'mine' | 'theirs'> = $state({});
	let wentOn = $state(false);
	let versionBefore: string | undefined;
	let undo: Record<string, () => void> = {};
	let panel: HTMLElement | undefined = $state();
	let notice: HTMLElement | undefined = $state();
	const parts: Record<string, HTMLElement | undefined> = $state({});

	const open = $derived((stale?.changes ?? []).filter((change) => !decided[change.field]));
	const ready = $derived(wentOn || (Boolean(stale?.changes.length) && !open.length));

	$effect(() => {
		if (!stale) return;
		untrack(() => {
			[decided, wentOn, undo, versionBefore] = [{}, false, {}, version];
		});
		tick().then(() => show(panel));
	});
	$effect(() => {
		if (failed) tick().then(() => show(notice));
	});

	/** To the top of the window, below the header. The buttons of a long form are far down. */
	function show(element: HTMLElement | undefined) {
		if (!element) return;
		element.focus({ preventScroll: true });
		element.style.scrollMarginTop = `${pinnedHeight() + 8}px`;
		element.scrollIntoView?.({ block: 'start' });
	}

	/** A field with date and time shows a text of its own and does not follow the form. */
	function showTime(field: string, value: unknown) {
		const input = [...(marker.closest('form')?.elements ?? [])].find(
			(one) => (one as HTMLInputElement).type === 'datetime-local' && one.id === idOf(field)
		) as HTMLInputElement | undefined;
		if (!input) return;
		const time = new Date(String(value));
		const local = new Date(time.getTime() - time.getTimezoneOffset() * 60_000);
		input.value = isNaN(time.getTime()) ? '' : local.toISOString().slice(0, 16);
	}

	const idOf = (field: string) => `form-input-${field.replaceAll('_', '-')}`;
	const isFile = (field: string) =>
		$form[field] instanceof File || Boolean(page.data?.model?.fileFields?.includes(field));
	// A chosen file is sent after the other fields, so the server does not count it as sent.
	const isMine = (change: Change) => change.sent || $form[change.field] instanceof File;

	async function decide(change: Change, choice: 'mine' | 'theirs') {
		const { field } = change;
		const [formBefore, loadedBefore] = [$form[field], loaded[field]];
		const takes = choice === 'theirs' && (!isFile(field) || $form[field] instanceof File);
		const put = (value: unknown) => {
			form.update((now: Values) => ({ ...now, [field]: value }));
			showTime(field, value);
		};
		undo[field] = () => {
			loaded[field] = loadedBefore;
			if (takes) put(formBefore);
		};
		decided[field] = choice;
		if ('stored' in change && !isFile(field)) loaded[field] = $state.snapshot(change.stored);
		if (takes) put(isFile(field) ? undefined : $state.snapshot(change.stored));
		if (!open.length) version = stale!.version;
		await tick();
		show(open.length ? parts[open[0].field] : panel);
		if (!takes || isFile(field)) return;
		// A list drops what it does not know yet, such as a record made in another window. That is not
		// a change by the person, so it is not sent.
		await tick();
		if (decided[field] === 'theirs') loaded[field] = $state.snapshot($form[field]);
	}

	async function chooseAgain(field: string) {
		undo[field]?.();
		delete decided[field];
		version = versionBefore;
		await tick();
		show(parts[field]);
	}

	function goOn() {
		version = stale!.version;
		wentOn = true;
		show(panel);
	}

	const saveAgain = () => marker.closest('form')?.requestSubmit();

	/** The word that stands above the field on this page. */
	function nameOf(field: string): string {
		const ids = [idOf(field), field];
		const label = [...(marker?.closest('form')?.querySelectorAll('label') ?? [])].find((one) =>
			ids.includes(one.htmlFor)
		);
		return label?.textContent?.replace('*', '').trim() || safeTranslate(field);
	}

	/** What is stored and what was typed. Of a group of values only those that differ. */
	function bothOf(change: Change): { stored?: string; yours?: string } {
		const { field } = change;
		const now = $form[field];
		const hasStored = 'stored' in change;
		const [theirs, mine] = hasStored ? onlyDifferent(change.stored, now) : [undefined, now];
		return {
			stored: hasStored
				? change.stored_text || (inWords(field, theirs, page.data) ?? m.forkSaveInList())
				: undefined,
			yours: isMine(change)
				? (same(sent[field], now) && change.yours_text) ||
					(inWords(field, mine, page.data) ?? m.forkSaveInForm())
				: undefined
		};
	}
</script>

<span hidden bind:this={marker}></span>

<!-- A long text gets a window of its own, which the keyboard can scroll as well. -->
{#snippet value(label: string, text: string)}
	{@const long = text.length > 600}
	<div>
		<p class="font-bold">{label}</p>
		<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
		<p
			class="whitespace-pre-wrap wrap-anywhere border-l-4 border-surface-400-600 pl-3 {long
				? 'max-h-[50vh] overflow-y-auto'
				: ''}"
			tabindex={long ? 0 : undefined}
			role={long ? 'group' : undefined}
			aria-label={long ? label : undefined}
		>
			{text}
		</p>
	</div>
{/snippet}

{#if failed}
	<p
		bind:this={notice}
		tabindex="-1"
		role="alert"
		data-save-notice
		data-testid="save-failed"
		class="rounded-lg border-2 border-error-500 bg-surface-50-950 p-4 text-base font-bold text-surface-950-50"
	>
		{m.forkSaveFailed()}
	</p>
{/if}

{#if stale}
	<section
		bind:this={panel}
		tabindex="-1"
		aria-labelledby="{uid}-title"
		data-save-notice
		data-testid="save-conflict"
		class="space-y-4 rounded-lg border-2 border-error-500 bg-surface-50-950 p-4 text-base text-surface-950-50"
	>
		<p id="{uid}-title" role="alert" class="text-lg font-bold">
			{ready ? m.forkSaveReady() : m.forkSaveTitle()}
		</p>
		{#if ready}
			<button
				type="button"
				class="btn preset-filled min-h-11 h-auto whitespace-normal"
				data-testid="save-again"
				onclick={saveAgain}>{m.forkSaveAgain()}</button
			>
		{:else if stale.changes.length}
			<p>{m.forkSaveKept()}</p>
		{:else}
			<p>{m.forkSaveUnknown()}</p>
			<button
				type="button"
				class="btn preset-filled min-h-11 h-auto whitespace-normal"
				onclick={goOn}>{m.forkSaveGoOn()}</button
			>
		{/if}
		{#each stale.changes as change (change.field)}
			{@const name = nameOf(change.field)}
			{@const both = bothOf(change)}
			<div
				bind:this={parts[change.field]}
				tabindex="-1"
				role="group"
				aria-labelledby="{uid}-{change.field}"
				class="space-y-3 border-t border-surface-300-700 pt-3"
				data-testid="conflict-{change.field}"
			>
				<p id="{uid}-{change.field}" class="font-bold wrap-anywhere">
					{change.who && change.when
						? m.forkSaveChanged({ who: change.who, field: name, when: timeOf(change.when) })
						: m.forkSaveChangedBySomebody({ field: name })}
				</p>
				{#if decided[change.field]}
					<p>
						{decided[change.field] === 'mine' ? m.forkSaveMineKept() : m.forkSaveStoredTaken()}
					</p>
					<button
						type="button"
						class="btn preset-tonal-surface border border-surface-500 min-h-11 h-auto max-w-full whitespace-normal wrap-anywhere"
						onclick={() => chooseAgain(change.field)}
						>{m.forkSaveChooseAgain({ field: name })}</button
					>
				{:else}
					{#if both.stored === undefined}
						<p>{m.forkSaveHidden()}</p>
					{:else}
						{@render value(m.forkSaveStored(), both.stored)}
					{/if}
					{#if both.yours !== undefined}
						{@render value(m.forkSaveYours(), both.yours)}
					{/if}
					<div class="flex flex-wrap gap-3">
						{#if isMine(change)}
							<button
								type="button"
								class="btn preset-filled min-h-11 h-auto max-w-full whitespace-normal wrap-anywhere"
								onclick={() => decide(change, 'mine')}>{m.forkSaveKeepMine({ field: name })}</button
							>
						{/if}
						{#if 'stored' in change}
							<button
								type="button"
								class="btn preset-tonal-surface border border-surface-500 min-h-11 h-auto max-w-full whitespace-normal wrap-anywhere"
								onclick={() => decide(change, 'theirs')}
								>{m.forkSaveTakeStored({ field: name })}</button
							>
						{/if}
					</div>
				{/if}
			</div>
		{/each}
	</section>
{/if}
