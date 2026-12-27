import { readFileSync } from 'node:fs';
import { expect, it, vi } from 'vitest';
import { freshRatings } from './freshRatings';

const routes = 'src/routes/(app)/(internal)';
const read = (file: string) => readFileSync(`${routes}/${file}`, 'utf8');

it('is another address each time, for the same list', () => {
	vi.useFakeTimers({ now: 1000 });
	const first = freshRatings('http://backend/api/risk-scenarios/a1/impact/');
	vi.setSystemTime(1001);
	const second = freshRatings('http://backend/api/risk-scenarios/a1/impact/');
	vi.useRealTimers();
	expect(first).not.toBe(second);
	expect(new URL(first).pathname).toBe('/api/risk-scenarios/a1/impact/');
});

// These are the lists of levels that the server keeps for an hour (`cache_page`) and that depend
// on the matrix of one record.
it('is used for every list of levels that the server keeps', () => {
	const scenario = read('risk-scenarios/[id=uuid]/edit/+page.server.ts');
	for (const list of ['probability', 'impact', 'strengthOfKnowledge']) {
		expect(scenario).toContain(`freshRatings(${list}ChoicesEndpoint)`);
	}
	expect(read('operating-modes/[id=uuid]/+page.server.ts')).toMatch(
		/freshRatings\([^)]*likelihood/s
	);
	expect(read('select-options/+server.ts')).toContain('detail ? freshRatings(endpoint)');
});
