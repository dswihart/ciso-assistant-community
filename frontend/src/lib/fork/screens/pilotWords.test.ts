import { afterEach, expect, it } from 'vitest';
import { baseLocale, overwriteGetLocale } from '#paraglide/runtime.js';
import {
	answerWord,
	durationText,
	kindWord,
	modeWord,
	runState,
	share,
	sizeText
} from './pilotWords';

const speak = (locale: 'en' | 'fr' | 'de') => overwriteGetLocale(() => locale);
afterEach(() => overwriteGetLocale(() => baseLocale));

it('keeps the codes of the server in English and says them in French', () => {
	speak('en');
	for (const code of ['pending', 'parsing', 'parsed', 'failed', 'queued', 'running', 'succeeded'])
		expect(runState(code)).toBe(code);
	for (const code of ['yes', 'partial', 'no', 'needs_info']) expect(answerWord(code)).toBe(code);
	expect(kindWord('applied_control')).toBe('applied control');
	speak('fr');
	expect(runState('parsed')).toBe('analysé');
	expect(answerWord('needs_info')).toBe('à préciser');
	expect(modeWord('thorough')).toBe('approfondi');
	expect(kindWord('applied_control')).toBe('Mesure appliquée');
	expect(runState('new code')).toBe('new code');
	expect(kindWord('new_code')).toBe('new code');
});

it('writes sizes, shares and times as before in English, and the French way in French', () => {
	const all = () => [
		sizeText(12),
		sizeText(1536),
		sizeText(4_600_000),
		share(0.5),
		share(null),
		durationText(3_723_000),
		durationText(247_000),
		durationText(9_000),
		durationText(null)
	];
	speak('en');
	expect(all()).toEqual(['12 B', '1.5 KB', '4.4 MB', '0.50', '—', '1h 2m 3s', '4m 7s', '9s', '—']);
	speak('fr');
	expect(all()).toEqual([
		'12 o',
		'1,5 Ko',
		'4,4 Mo',
		'0,50',
		'—',
		'1 h 2 min 3 s',
		'4 min 7 s',
		'9 s',
		'—'
	]);
});
