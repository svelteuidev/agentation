import { beforeEach, describe, expect, test } from 'bun:test';
import {
	clearSyncMarkers,
	getStorageKey,
	getUnsyncedAnnotations,
	loadAnnotations,
	saveAnnotations,
	saveAnnotationsWithSyncMarker
} from '../../src/lib/core/storage.js';
import type { Annotation } from '../../src/lib/types.js';

class MemoryStorage {
	private map = new Map<string, string>();
	get length() {
		return this.map.size;
	}
	key(index: number) {
		return Array.from(this.map.keys())[index] ?? null;
	}
	getItem(key: string) {
		return this.map.has(key) ? this.map.get(key)! : null;
	}
	setItem(key: string, value: string) {
		this.map.set(key, value);
	}
	removeItem(key: string) {
		this.map.delete(key);
	}
	clear() {
		this.map.clear();
	}
}

const storage = new MemoryStorage();
const globalWithWindow = globalThis as typeof globalThis & {
	window: Window & typeof globalThis;
	localStorage: MemoryStorage;
};
globalWithWindow.window = globalThis as unknown as Window & typeof globalThis;
globalWithWindow.localStorage = storage;

const annotation: Annotation = {
	id: 'ann_1',
	x: 10,
	y: 20,
	comment: 'test',
	element: 'button',
	elementPath: 'body > button',
	timestamp: Date.now()
};

describe('storage helpers', () => {
	beforeEach(() => storage.clear());

	test('save/load roundtrip', () => {
		saveAnnotations('/path', [annotation]);
		const loaded = loadAnnotations('/path');
		expect(loaded).toHaveLength(1);
		expect(loaded[0]?.id).toBe('ann_1');
	});

	test('sync marker helpers work', () => {
		saveAnnotationsWithSyncMarker('/path', [annotation], 'session_1');
		expect(getUnsyncedAnnotations('/path', 'session_1')).toHaveLength(0);
		expect(getUnsyncedAnnotations('/path', 'other')).toHaveLength(1);
		clearSyncMarkers('/path');
		expect(getUnsyncedAnnotations('/path', 'session_1')).toHaveLength(1);
	});

	test('storage key prefix remains stable', () => {
		expect(getStorageKey('/abc')).toBe('feedback-annotations-/abc');
	});
});
