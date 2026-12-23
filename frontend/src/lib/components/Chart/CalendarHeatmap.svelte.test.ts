import { render, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import CalendarHeatmap from './CalendarHeatmap.svelte';

// The generated translations are tens of MB, and the chart needs a real canvas.
vi.mock('#paraglide/messages.js', () => ({ m: { activitiesCount: () => 'count' } }));
vi.mock('#paraglide/runtime.js', () => ({ getLocale: () => 'en' }));
vi.mock('echarts', () => ({}));
const mount = vi.hoisted(() => vi.fn());
vi.mock('#lib/utils/echartsTheme.js', () => ({
	mountThemeAwareChart: mount,
	isCompactViewport: () => false
}));

async function drawn(data?: Array<[string, number]>) {
	render(CalendarHeatmap, { props: { name: 'test', year: 2026, data } });
	await waitFor(() => expect(mount).toHaveBeenCalled());
	return mount.mock.calls[0][2]().series[0].data;
}

describe('CalendarHeatmap', () => {
	beforeEach(() => mount.mockReset());

	it.each([[[]], [undefined]])('draws no activity when there is none: %j', async (data) => {
		expect(await drawn(data as [])).toEqual([]);
	});

	it('draws what it was given', async () => {
		expect(await drawn([['2026-12-22', 3]])).toEqual([['2026-12-22', 3]]);
	});
});
