// Which fields did the person change? A save sends only these (AD-13).

/** The names that the shared form adds to what it posts. */
export const CHANGED = '__fork_changed';
export const VERSION = '__fork_version';

type Values = Record<string, unknown>;

const isEmpty = (value: unknown) =>
	value === undefined || value === null || value === '' || (Array.isArray(value) && !value.length);

/** Equal in meaning. A picker may turn "nothing" into another kind of nothing, or sort its links. */
export function same(one: unknown, other: unknown, inOrder = false): boolean {
	if (isEmpty(one) || isEmpty(other)) return isEmpty(one) && isEmpty(other);
	if (typeof one !== 'object' || typeof other !== 'object') return one === other;
	if (one instanceof Date || other instanceof Date) {
		return one instanceof Date && other instanceof Date && one.getTime() === other.getTime();
	}
	if (Array.isArray(one) && Array.isArray(other)) {
		if (one.length !== other.length) return false;
		const links = [...one, ...other].every((part) => typeof part !== 'object');
		const [a, b] = links && !inOrder ? [[...one].sort(), [...other].sort()] : [one, other];
		return a.every((part, i) => same(part, b[i], inOrder));
	}
	if (Array.isArray(one) || Array.isArray(other) || !isPlain(one) || !isPlain(other)) return false;
	const names = new Set([...Object.keys(one!), ...Object.keys(other!)]);
	return [...names].every((name) => same((one as Values)[name], (other as Values)[name], inOrder));
}

// A chosen file is not plain, so it always counts as changed.
const isPlain = (value: unknown) =>
	[Object.prototype, null].includes(Object.getPrototypeOf(value as object));

const isTouched = (tainted: unknown): boolean =>
	tainted === true ||
	(typeof tainted === 'object' && tainted !== null && Object.values(tainted).some(isTouched));

/**
 * The fields that differ from what was loaded. Superforms' own list of touched fields is not
 * enough: some forms change a second field quietly, and that one has to be saved as well.
 */
export function changedFields(loaded: Values, now: Values, tainted: Values = {}): string[] {
	const names = new Set([...Object.keys(loaded), ...Object.keys(now)]);
	return [...names].filter((name) => !same(loaded[name], now[name], isTouched(tainted[name])));
}

// A tag is `<id>.<entry>.<field>:<mark>,...`, see `Tag` in backend/guard/policy/saves.py.
function partsOf(tag: string) {
	const [, record, entry, marks] = /^([^.]+)\.(\d+)\.(.*)$/.exec(tag) ?? [];
	return {
		record,
		entry,
		marks: new Map(marks?.split(',').map((m) => m.split(':') as [string, string]))
	};
}

/**
 * The old tag with the marks of these fields from a fresh one. Only what the person knows about
 * may be taken over. All other fields keep their mark, so a change by somebody else is noticed.
 */
export function withMarkOf(names: string[], old: string, fresh: string): string {
	const [before, now] = [partsOf(old), partsOf(fresh)];
	if (!before.record || before.record !== now.record) return old;
	for (const name of names) {
		if (before.marks.has(name) && now.marks.has(name)) before.marks.set(name, now.marks.get(name)!);
	}
	const marks = [...before.marks].map((mark) => mark.join(':')).join(',');
	return `${before.record}.${before.entry}.${marks}`;
}
