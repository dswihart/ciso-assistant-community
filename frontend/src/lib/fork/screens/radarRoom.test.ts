import { describe, expect, it } from 'vitest';
import { radarRoom } from './radarRoom';

const threats = [
	'Ransomware deployment',
	'Credential stuffing',
	'Insider data exfiltration',
	'Supply chain compromise',
	'Cloud misconfiguration',
	'Denial of service',
	'Malicious firmware update',
	'OT remote intrusion',
	'Payment page skimming'
];
const box = { width: 284, height: 320, size: 12, middle: 0.55 };

describe('the names around a radar on a phone', () => {
	it('stand whole beside the circle', () => {
		for (const width of [300, 324]) {
			const room = radarRoom({ ...box, width, names: threats })!;
			expect(room.lines.map((text) => text.replaceAll('\n', ' '))).toEqual(threats);
			expect(room.size).toBe(12);
			expect(room.radius).toBeGreaterThanOrEqual(0.3 * (width / 2) - 1);
		}
	});

	it('leave the circle as large as it was when they are short', () => {
		const room = radarRoom({ ...box, names: ['Integrity', 'Privacy', 'Impact', 'Safety'] });
		expect(room?.radius).toBe(71);
	});

	it('are as large as wanted, or a bit smaller, and never below 12px', () => {
		expect(radarRoom({ ...box, names: ['Privacy', 'Safety', 'Impact'], size: 18 })?.size).toBe(18);
		expect(radarRoom({ ...box, names: ['Confidentiality', 'a', 'b', 'c'], size: 18 })?.size).toBe(
			18
		);
		expect(radarRoom({ ...box, width: 200, names: ['a', 'Availability'], size: 13 })).toBeDefined();
	});

	it('have no room when a word is too long, when they are too many, or too large', () => {
		expect(radarRoom({ ...box, names: ['a', 'b'.repeat(40), 'c'] })).toBeUndefined();
		expect(radarRoom({ ...box, names: Array(60).fill('Phishing') })).toBeUndefined();
		expect(radarRoom({ ...box, names: threats, size: 18 })).toBeUndefined();
	});

	it('may be missing', () => {
		expect(radarRoom({ ...box, names: [undefined, 'a', ''] })?.lines).toEqual(['', 'a', '']);
	});
});
