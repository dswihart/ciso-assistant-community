type Values = Record<string, unknown>;

/**
 * The texts of a form for a new entry. The form is emptied when the server has stored the entry. What
 * somebody typed while it was on its way belongs to the next one and stays.
 */
export function newEntry(names: string[]) {
	let sent: Values = {};
	let begun: Values = {};
	return {
		send(values: Values) {
			sent = { ...values };
			begun = {};
		},
		/** The server has stored it, and these values still stand in the form. */
		accept(values: Values) {
			const typed = names.filter((name) => values[name] !== sent[name]);
			begun = Object.fromEntries(typed.map((name) => [name, values[name]]));
		},
		begun: (): Values => begun,
		unsaved: (values: Values) => names.some((name) => !!values[name])
	};
}
