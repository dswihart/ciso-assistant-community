import { describe, expect, it } from 'vitest';
import { formatScoreValue, getFieldVisibility } from '#lib/utils/helpers.js';

// The server leaves out what the audit's `field_visibility` does not show. For a key the map lacks
// it takes its own default, and for the documentation score that is "hidden" (backend/core/utils.py,
// DEFAULT_VISIBILITY). The pages have to read the map in the same way. A page that expects a score
// the server did not send gave NaN to a ring, and the ring stopped the whole page.
describe('an audit whose map does not name the documentation score', () => {
	const pair = { auditor: 'edit', respondent: 'hidden' };
	const audit = { field_visibility: { score: pair, is_scored: pair } };

	it('shows the score, but no documentation score', () => {
		for (const role of ['auditor', 'respondent'] as const)
			expect(getFieldVisibility(audit, role).showDocumentationScore).toBe(false);
		expect(getFieldVisibility(audit, 'auditor').showScore).toBe(true);
	});

	it('treats an empty map the same way', () => {
		expect(getFieldVisibility({ field_visibility: {} }).showDocumentationScore).toBe(false);
	});

	it('still shows it when the map does', () => {
		const shown = { field_visibility: { ...audit.field_visibility, documentation_score: pair } };
		expect(getFieldVisibility(shown, 'auditor').showDocumentationScore).toBe(true);
	});
});

describe('the ring of a score', () => {
	it('is empty, not NaN, when the server sent no score', () => {
		expect(formatScoreValue(undefined, 4, false, 1)).toBe(0);
		expect(formatScoreValue(null, 4, false, 1)).toBe(0);
	});

	it('is filled as before when there is one', () => {
		expect(formatScoreValue(1, 4, false, 1)).toBe(0);
		expect(formatScoreValue(2.5, 4, false, 1)).toBe(50);
		expect(formatScoreValue(4, 4, false, 1)).toBe(100);
	});
});
