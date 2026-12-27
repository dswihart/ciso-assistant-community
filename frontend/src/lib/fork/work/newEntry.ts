type Values = Record<string, unknown>;

/**
 * The texts of a form for a new entry. The form is emptied only once the page has loaded again, seconds
 * after the server has stored the entry, and until then the stored texts are no unsaved work.
 */
export function newEntry(names: string[]) {
	let sent: Values = {};
	let stored: Values = {};
	return {
		send: (values: Values) => void (sent = { ...values }),
		accept: () => void (stored = sent),
		empty: () => void (stored = {}),
		unsaved: (values: Values) =>
			names.some((name) => !!values[name] && values[name] !== stored[name])
	};
}
