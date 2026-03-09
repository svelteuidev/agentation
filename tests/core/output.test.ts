import { describe, expect, test } from 'bun:test';
import { generateOutput } from '../../src/lib/core/output.js';
import type { Annotation } from '../../src/lib/types.js';

const sample: Annotation[] = [
	{
		id: 'a1',
		x: 32.4,
		y: 420,
		comment: 'Increase contrast on this button',
		element: 'button "Save"',
		elementPath: '#app > .toolbar > button',
		timestamp: Date.now(),
		selectedText: 'Save',
		boundingBox: { x: 120, y: 400, width: 88, height: 32 },
		cssClasses: 'btn, btn-primary',
		nearbyText: 'Profile settings',
		computedStyles: 'color: rgb(255,255,255); background-color: rgb(40,40,40)'
	}
];

describe('generateOutput', () => {
	test('returns compact output', () => {
		const out = generateOutput(sample, '/dashboard', 'compact');
		expect(out).toContain('1. **button "Save"**');
		expect(out).toContain('Increase contrast on this button');
	});

	test('returns standard output', () => {
		const out = generateOutput(sample, '/dashboard', 'standard');
		expect(out).toContain('## Page Feedback: /dashboard');
		expect(out).toContain('**Location:** #app > .toolbar > button');
		expect(out).toContain('**Feedback:** Increase contrast on this button');
	});

	test('returns forensic output with detailed sections', () => {
		Object.defineProperty(globalThis, 'window', {
			value: {
				innerWidth: 1440,
				innerHeight: 900,
				location: { href: 'https://example.test/dashboard' },
				devicePixelRatio: 2
			},
			configurable: true
		});
		Object.defineProperty(globalThis, 'navigator', {
			value: {
				userAgent: 'bun-test'
			},
			configurable: true
		});
		const out = generateOutput(sample, '/dashboard', 'forensic');
		expect(out).toContain('**Environment:**');
		expect(out).toContain('**Computed Styles:**');
		expect(out).toContain('### 1. button "Save"');
		Reflect.deleteProperty(globalThis, 'window');
		Reflect.deleteProperty(globalThis, 'navigator');
	});
});
