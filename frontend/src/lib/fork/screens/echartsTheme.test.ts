import { afterEach, expect, it, vi } from 'vitest';
import { TEXT_SIZE_CHANGED } from '#lib/fork/screens/textSize.js';
import { mountThemeAwareChart } from '#lib/utils/echartsTheme.js';

/** The option a chart really gets on a screen of that width. */
function drawn(option: any, screen: number, width = 300, height = 0): any {
	vi.stubGlobal('matchMedia', (query: string) => ({
		matches: screen < 16 * Number(/width < ([\d.]+)rem/.exec(query)?.[1]),
		addEventListener() {},
		removeEventListener() {}
	}));
	const setOption = vi.fn();
	const echarts = { init: () => ({ setOption, resize() {}, dispose() {} }) };
	const box = document.createElement('div');
	Object.defineProperty(box, 'clientWidth', { value: width });
	Object.defineProperty(box, 'clientHeight', { value: height });
	mountThemeAwareChart(echarts, box, () => option)();
	const { backgroundColor, ...rest } = setOption.mock.calls[0][0];
	expect(backgroundColor).toBe('transparent');
	return rest;
}
const compact = (option: any) => drawn(option, 390);

afterEach(() => vi.unstubAllGlobals());

const label = () => 'text';
const options: Record<string, any> = {
	radar: { radar: { radius: '65%', center: ['50%', '55%'] }, series: [{ type: 'radar' }] },
	radars: { radar: [{ radius: '60%', axisName: { color: '#666', fontSize: 11 } }] },
	treemap: { series: { type: 'treemap', label: { show: true, formatter: label } } },
	pie: {
		title: { text: 'Progress' },
		legend: { top: 'bottom' },
		series: [{ type: 'pie', radius: ['40%', '70%'], center: ['50%', '45%'] }]
	}
};

it.each(Object.keys(options))('leaves the %s of a wide screen as it is', (name) => {
	const before = structuredClone(name === 'treemap' ? {} : options[name]);
	const out = drawn(options[name], 1280);
	expect(out).toEqual(options[name]);
	for (const key in options[name]) expect(out[key]).toBe(options[name][key]);
	compact(options[name]);
	if (name !== 'treemap') expect(options[name]).toEqual(before);
});

it('makes the radar smaller and breaks its names at about 12 characters', () => {
	const { radar } = compact(options.radar);
	expect(radar).toMatchObject({
		radius: '50%',
		center: ['50%', '55%'],
		axisName: { fontSize: 12 }
	});
	const wrap = radar.axisName.formatter;
	expect(wrap('OT intrusion through remote maintenance')).toBe(
		'OT intrusion\nthrough\nremote\nmaintenance'
	);
	expect(wrap('Authentification')).toBe('Authentification');
	expect(wrap('Phishing')).toBe('Phishing');
	expect(wrap(undefined)).toBe('');
});

it('makes the radar smaller still in a chart narrower than on a phone', () => {
	expect(drawn(options.radar, 1180, 246).radar.radius).toBe('40%');
	expect(drawn(options.radar, 390, 284).radar.radius).toBe('50%');
});

it('gives each name of a radar the width beside the circle, in the size of the text', () => {
	const names = ['Supply chain compromise', 'Cloud malfunction', 'Denial of service'];
	const option = {
		radar: { ...options.radar.radar, indicator: names.map((name) => ({ name })) },
		series: [{ type: 'radar' }]
	};
	const { radar } = drawn(option, 390, 284, 320);
	expect(radar.radius).toBeGreaterThan(40);
	expect(radar.axisName.fontSize).toBe(12);
	expect(names.map((name) => radar.axisName.formatter(name).replaceAll('\n', ' '))).toEqual(names);
	expect(radar.axisName.formatter('Another name')).toBe('Another name');
	// A sheet, a wide screen and a tablet held upright keep what they had.
	expect(drawn(option, 1280, 284, 320).radar).toBe(option.radar);
	expect(drawn(option, 820, 714, 320).radar).toBe(option.radar);
	expect(drawn(option, 1180, 400, 320).radar.radius).toBe('50%');
});

it('puts numbers around a radar without room for its names, and the names below it', () => {
	const names = ['Phishing', 'Kompromittierungsindikatoren in der Lieferkette', 'Flood'];
	const indicator = names.map((name) => ({ name }));
	const { radar } = drawn(
		{ radar: { indicator }, series: [{ type: 'radar', data: [{ value: [1, 2, 3] }] }] },
		390,
		284,
		320
	);
	expect(names.map(radar.axisName.formatter)).toEqual(['1', '2', '3']);
	expect(radar.radius).toBe('60%');
});

it('leaves the radar as it is where a tablet has room for its names', () => {
	expect(drawn(options.radar, 820, 714).radar).toBe(options.radar.radar);
});

it('keeps the other settings of the radar names, and handles several radars', () => {
	const own = () => 'own';
	const { radar } = compact({
		radar: [...options.radars.radar, { axisName: { formatter: own } }]
	});
	expect(radar[0].axisName).toMatchObject({ color: '#666', fontSize: 12 });
	expect(radar[0].axisName.formatter('a b')).toBe('a b');
	expect(radar[1].axisName.formatter).toBe(own);
});

it('shows whole names in a treemap, also when series is a list', () => {
	const expected = { show: true, formatter: label, overflow: 'break', fontSize: 12 };
	expect(compact(options.treemap).series.label).toEqual(expected);
	expect(compact({ series: [options.treemap.series] }).series[0].label).toEqual(expected);
	expect(options.treemap.series.label).toEqual({ show: true, formatter: label });
});

it('changes only the names and the rings on a tablet held sideways', () => {
	expect(drawn(options.radar, 1180).radar.axisName.fontSize).toBe(10);
	expect(drawn(options.treemap, 1180).series.label.overflow).toBe('break');
	const { title, legend, series } = options.pie;
	const ring = { ...series[0], center: ['50%', '52%'], radius: ['35%', '60%'] };
	expect(drawn(options.pie, 1180)).toEqual({ title, legend, series: [ring] });
	expect(drawn({ legend, series }, 1180)).toEqual({ legend, series });
});

it('leaves a ring that has its room in px already (chartRoom.ts) where it is', () => {
	const series = [{ type: 'pie', radius: [27, 50], center: [112, 110] }];
	expect(drawn({ ...options.pie, series }, 1180).series).toEqual(series);
});

it('moves a ring down when the chart has a title', () => {
	expect(compact(options.pie).series[0]).toMatchObject({
		center: ['50%', '52%'],
		radius: ['35%', '60%']
	});
	expect(compact({ ...options.pie, title: [{ text: 'Progress' }] }).series[0].radius[0]).toBe(
		'35%'
	);
});

it.each([undefined, { text: '' }, { subtext: 'Severity' }])(
	'leaves a ring in its place with the title %j',
	(title) => {
		expect(compact({ ...options.pie, title }).series[0]).toMatchObject({
			center: ['50%', '45%'],
			radius: ['40%', '70%'],
			labelLayout: { hideOverlap: true }
		});
	}
);

it('writes the names of a treemap below it on a phone, before the chart measures its room', () => {
	const data = [{ name: 'Phishing', value: 3 }];
	const parent = document.createElement('div');
	const names = () => parent.querySelector('ul')?.textContent;
	for (const [screen, text] of [
		[390, 'Phishing 3'],
		[1180, undefined]
	] as const) {
		vi.stubGlobal('matchMedia', (query: string) => ({
			matches: screen < 16 * Number(/width < ([\d.]+)rem/.exec(query)?.[1])
		}));
		const box = document.createElement('div');
		parent.replaceChildren(box);
		const seen = vi.fn(names);
		const echarts = {
			init: () => (seen(), { setOption() {}, resize() {}, dispose() {} })
		};
		const stop = mountThemeAwareChart(echarts, box, () => ({ series: { type: 'treemap', data } }));
		expect(seen).toHaveReturnedWith(text);
		stop();
		expect(names()).toBeUndefined();
	}
});

/** A chart in a window of 1280px that counts how often it was made, and with which settings. */
function mounted(box: HTMLElement) {
	const page = { fontSize: 16, print: false };
	const heard = new Set<() => void>();
	vi.stubGlobal('matchMedia', (query: string) => ({
		get matches() {
			return !page.print && 1280 < page.fontSize * Number(/width < ([\d.]+)rem/.exec(query)?.[1]);
		},
		addEventListener: (_: string, listener: () => void) => heard.add(listener),
		removeEventListener: (_: string, listener: () => void) => heard.delete(listener)
	}));
	const made: any[] = [];
	const echarts = {
		init: (_: unknown, __: unknown, settings: any) => {
			made.push(settings);
			box.append(document.createElement('svg'));
			return { setOption() {}, resize() {}, dispose: () => box.replaceChildren() };
		}
	};
	const stop = mountThemeAwareChart(echarts, box, () => ({ series: [] }));
	return { page, made, stop, tell: () => heard.forEach((listener) => listener()), heard };
}

it('makes the chart anew when only the size of the text has changed', () => {
	const { page, made, stop, heard } = mounted(document.createElement('div'));
	const sign = () => window.dispatchEvent(new Event(TEXT_SIZE_CHANGED));
	sign();
	expect(made).toHaveLength(1);
	// 175 %: below md and below xl.
	page.fontSize = 28;
	sign();
	expect(made).toHaveLength(3);
	sign();
	expect(made).toHaveLength(3);
	page.fontSize = 16;
	sign();
	expect(made).toHaveLength(5);
	stop();
	expect(heard.size).toBe(0);
	page.fontSize = 24;
	sign();
	expect(made).toHaveLength(5);
});

it('keeps the height of a chart on paper where the box is only as high as its drawing', () => {
	const box = document.createElement('div');
	let onPaper = false;
	Object.defineProperty(box, 'clientHeight', {
		get: () => (onPaper && !box.childElementCount ? 0 : 700)
	});
	const { page, made, stop, tell } = mounted(box);
	page.fontSize = 28;
	tell();
	onPaper = page.print = true;
	tell();
	expect(made.slice(-2)).toEqual([
		{ renderer: 'svg', height: 700 },
		{ renderer: 'svg', height: 700 }
	]);
	// Back on the screen it takes the height of its box again.
	onPaper = page.print = false;
	tell();
	expect(made.at(-1)).toEqual({ renderer: 'svg' });
	stop();
});
