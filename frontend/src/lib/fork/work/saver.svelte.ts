// Saves changes one by one and remembers those that are not saved yet.
// One Saver belongs to a page. SaveState.svelte shows it and guards the way out.

import { SvelteMap, SvelteSet } from 'svelte/reactivity';
import { send } from './send';
import { areStored } from './typed';

export interface Change {
	/** The record. Changes of one record are sent one after the other. */
	id: string;
	/** What was changed. A newer change of the same thing takes the place of the older one. */
	field: string;
	/** What the person calls it. */
	label: string;
	action: string;
	values: Record<string, unknown>;
	saved?: (body: any) => void;
	/** Puts back what was on the screen before this change. `false`: the person said no. */
	undo?: () => unknown;
}

interface Item extends Change {
	key: string;
	state: 'waiting' | 'saving' | 'failed';
	reason: string;
	timer?: ReturnType<typeof setTimeout>;
	/** Undo of this change alone. `undo` may go back further, over older unsaved ones. */
	ownUndo?: () => unknown;
	/** Ends the wait for the changes of this record that came before. */
	hurry?: () => void;
}

type Values = Record<string, any>;

/** Writes values on a record. A map, like the answers, only gets the entries that are given. */
function put(record: Values, values: Values) {
	for (const [name, value] of Object.entries(values)) {
		if (name === 'id') continue;
		const isMap = value && typeof value === 'object' && !Array.isArray(value);
		record[name] = isMap ? { ...record[name], ...value } : value;
	}
}

/** Every text in the values of a change, also those of the single answers. */
const textsOf = (value: unknown): unknown[] =>
	value && typeof value === 'object' ? Object.values(value).flatMap(textsOf) : [value];

export class Saver {
	#items = new SvelteMap<string, Item>();
	// Nothing on the screen depends on it.
	// eslint-disable-next-line svelte/prefer-svelte-reactivity
	#line = new Map<string, Promise<unknown>>();
	// eslint-disable-next-line svelte/prefer-svelte-reactivity
	#stored = new Map<string, Values>();
	#seen = new WeakSet<Values>();
	/** Fields with typed text for which nobody pressed Save yet. */
	texts = new SvelteSet<string>();
	savedOnce = $state(false);

	get failed(): Item[] {
		return [...this.#items.values()].filter((item) => item.state === 'failed');
	}
	get saving(): boolean {
		return [...this.#items.values()].some((item) => item.state !== 'failed');
	}
	get unsaved(): boolean {
		return this.#items.size > 0 || this.texts.size > 0;
	}

	/** True when it is saved. False when it failed, or when a newer change took its place. */
	save(change: Change): Promise<boolean> {
		return this.#start(this.#add(change));
	}

	/** Saves when nothing newer came for so many milliseconds. */
	later(change: Change, wait: number) {
		const item = this.#add(change);
		item.timer = setTimeout(() => this.#start(item), wait);
	}

	/** Sends at once what is still waiting. With `closing` also what waits for an earlier save. */
	flush(closing = false) {
		for (const item of [...this.#items.values()]) {
			if (item.state === 'waiting') this.#start(item);
		}
		if (!closing) return;
		for (const item of this.#items.values()) item.hurry?.();
	}

	/** Takes over freshly loaded records, and puts what is not saved yet back on them. */
	loaded<T extends Values>(records: T[]): T[] {
		for (const record of records) {
			// A record that comes a second time already has changes of this page on it.
			if (!this.#seen.has(record)) {
				const { answers } = record;
				this.#stored.set(record.id, { ...record, ...(answers && { answers: { ...answers } }) });
			}
			this.#seen.add(record);
			for (const item of this.#items.values()) if (item.id === record.id) put(record, item.values);
		}
		return records;
	}

	/** Puts the stored values back on a record, for the names in `values` only. */
	restore(record: Values, values: Values) {
		const stored = this.#stored.get(record.id) ?? {};
		const old: Values = {};
		for (const [name, value] of Object.entries(values)) {
			const isMap = value && typeof value === 'object' && !Array.isArray(value);
			old[name] = isMap
				? Object.fromEntries(Object.keys(value).map((key) => [key, stored[name]?.[key] ?? null]))
				: stored[name];
		}
		put(record, old);
		if (!('result' in values)) return;
		// Who may not see the result only gets this flag of it.
		record.not_applicable = (old.result !== undefined ? old : values).result === 'not_applicable';
		if (old.result !== undefined) return;
		record.not_applicable = !record.not_applicable;
		delete record.result;
	}

	async retry(): Promise<boolean> {
		await Promise.all(this.failed.map((item) => this.#start(item)));
		return this.failed.length === 0;
	}

	undo(key: string) {
		// As long as it stands on the screen, it is reported as not saved.
		if (this.#items.get(key)?.undo?.() !== false) this.#items.delete(key);
	}

	/** Waits for the running saves, but not for ever. */
	async settle(most = 5000) {
		this.flush();
		await Promise.race([
			Promise.all(this.#line.values()),
			new Promise((done) => setTimeout(done, most))
		]);
	}

	forget() {
		for (const item of this.#items.values()) clearTimeout(item.timer);
		this.#items.clear();
		this.texts.clear();
	}

	#add(change: Change): Item {
		const key = `${change.id} ${change.field}`;
		const older = this.#items.get(key);
		clearTimeout(older?.timer);
		const item: Item = {
			...change,
			key,
			state: 'waiting',
			reason: '',
			undo: older?.undo ?? change.undo,
			ownUndo: change.undo
		};
		this.#items.set(key, item);
		return item;
	}

	async #start(from: Item): Promise<boolean> {
		clearTimeout(from.timer);
		let isHurried = false;
		const item: Item = { ...from, state: 'saving', reason: '' };
		const hurried = new Promise<void>((go) => {
			item.hurry = () => {
				isHurried = true;
				go();
			};
		});
		const isNewest = () => this.#items.get(item.key) === item;
		this.#items.set(item.key, item);

		const before = this.#line.get(item.id) ?? Promise.resolve();
		const run = Promise.race([before, hurried]).then(() =>
			isNewest() ? send(item.action, item.values, isHurried) : undefined
		);
		this.#line.set(item.id, Promise.all([before, run]));
		const sent = await run;
		if (!sent) return false;
		const stored = this.#stored.get(item.id);
		if (sent.ok && stored) put(stored, item.values);
		if (sent.ok) areStored(textsOf(item.values));

		if (!isNewest()) {
			// This one is stored now, so the newer one goes back to it and no further.
			const newer = this.#items.get(item.key);
			if (sent.ok && newer) newer.undo = newer.ownUndo;
			return false;
		}
		if (!sent.ok) {
			this.#items.set(item.key, { ...item, state: 'failed', reason: sent.reason });
			return false;
		}
		this.#items.delete(item.key);
		this.savedOnce = true;
		item.saved?.(sent.body);
		return true;
	}
}
