// The server sends a record of these, but takes no change: its views of them only read. A quick form and
// a capability come from a library, and an assignment is made in its matrix. Roles are not here, because
// the Enterprise edition edits them.
const ONLY_READ = [
	'asset-capabilities',
	'quick-forms',
	'responsibility-assignments',
	'responsibility-roles'
];

/** Is there nothing to edit in the records of this kind? Then they have no Edit button either. */
export const isOnlyRead = (urlModel: string | undefined): boolean =>
	ONLY_READ.includes(urlModel ?? '');
