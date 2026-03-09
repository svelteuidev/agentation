import { describe, expect, test } from 'bun:test';
import {
	getElementClasses,
	parseComputedStylesString
} from '../../src/lib/core/element-identification.js';

describe('element-identification helpers', () => {
	test('parseComputedStylesString parses style map', () => {
		const parsed = parseComputedStylesString('font-size: 16px; color: rgb(255, 255, 255);');
		expect(parsed).toEqual({ 'font-size': '16px', color: 'rgb(255, 255, 255)' });
	});

	test('getElementClasses strips duplicates and hash suffixes', () => {
		const fake = {
			className: 'button button button_primary_abc123 is-active'
		} as unknown as HTMLElement;
		expect(getElementClasses(fake)).toBe('button, button_primary, is-active');
	});
});
