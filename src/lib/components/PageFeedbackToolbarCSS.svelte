<script lang="ts" module>
	type SharedAnnotation = import('../types.js').Annotation;

	export type DemoAnnotation = {
		selector: string;
		comment: string;
		selectedText?: string;
	};

	export type PageFeedbackToolbarCSSProps = {
		demoAnnotations?: DemoAnnotation[];
		demoDelay?: number;
		enableDemoMode?: boolean;
		onAnnotationAdd?: (annotation: SharedAnnotation) => void;
		onAnnotationDelete?: (annotation: SharedAnnotation) => void;
		onAnnotationUpdate?: (annotation: SharedAnnotation) => void;
		onAnnotationsClear?: (annotations: SharedAnnotation[]) => void;
		onCopy?: (markdown: string) => void;
		onSubmit?: (output: string, annotations: SharedAnnotation[]) => void;
		copyToClipboard?: boolean;
		endpoint?: string;
		sessionId?: string;
		onSessionCreated?: (sessionId: string) => void;
		webhookUrl?: string;
	};

	export type AgentationProps = PageFeedbackToolbarCSSProps;
</script>

<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import AnnotationPopupCSS from './AnnotationPopupCSS.svelte';
	import type { Annotation as AnnotationType } from '../types.js';
	import {
		closestCrossingShadow,
		getAccessibilityInfo,
		getElementClasses,
		getForensicComputedStyles,
		getFullElementPath,
		getNearbyElements,
		getNearbyText,
		identifyElement
	} from '../core/element-identification.js';
	import { freeze, unfreeze } from '../core/freeze-animations.js';
	import { generateOutput, type OutputDetailLevel } from '../core/output.js';
	import {
		clearSessionId,
		getStorageKey,
		loadAnnotations,
		loadSessionId,
		saveAnnotations,
		saveAnnotationsWithSyncMarker,
		saveSessionId
	} from '../core/storage.js';
	import {
		createSession,
		deleteAnnotation,
		getSession,
		requestAction,
		syncAnnotation,
		updateAnnotation
	} from '../core/sync.js';

	let {
		demoAnnotations = [],
		demoDelay = 1000,
		enableDemoMode = false,
		onAnnotationAdd,
		onAnnotationDelete,
		onAnnotationUpdate,
		onAnnotationsClear,
		onCopy,
		onSubmit,
		copyToClipboard = true,
		endpoint,
		sessionId: initialSessionId,
		onSessionCreated,
		webhookUrl
	}: PageFeedbackToolbarCSSProps = $props();

	type MarkerClickBehavior = 'edit' | 'delete';

	type PendingAnnotation = {
		x: number;
		y: number;
		element: string;
		elementPath: string;
		selectedText?: string;
		boundingBox?: { x: number; y: number; width: number; height: number };
		nearbyText?: string;
		cssClasses?: string;
		isMultiSelect?: boolean;
		isFixed?: boolean;
		fullPath?: string;
		accessibility?: string;
		computedStyles?: string;
		nearbyElements?: string;
		elementBoundingBoxes?: Array<{ x: number; y: number; width: number; height: number }>;
	};

	type ToolbarSettings = {
		outputDetail: OutputDetailLevel;
		autoClearAfterCopy: boolean;
		annotationColor: string;
		blockInteractions: boolean;
		markerClickBehavior: MarkerClickBehavior;
		webhookUrl: string;
		webhooksEnabled: boolean;
	};

	const DEFAULT_SETTINGS: ToolbarSettings = {
		outputDetail: 'standard',
		autoClearAfterCopy: false,
		annotationColor: '#3c82f7',
		blockInteractions: true,
		markerClickBehavior: 'edit',
		webhookUrl: '',
		webhooksEnabled: true
	};

	let mounted = $state(false);
	let isActive = $state(false);
	let isFrozen = $state(false);
	let showMarkers = $state(true);
	let isDarkMode = $state(true);
	let settings = $state<ToolbarSettings>(DEFAULT_SETTINGS);
	let annotations = $state<AnnotationType[]>([]);
	let pendingAnnotation = $state<PendingAnnotation | null>(null);
	let editingAnnotation = $state<AnnotationType | null>(null);
	let copied = $state(false);
	let sendState = $state<'idle' | 'sending' | 'sent' | 'failed'>('idle');
	let currentSessionId = $state<string | null>(initialSessionId ?? null);
	let connectionStatus = $state<'disconnected' | 'connecting' | 'connected'>(
		endpoint ? 'connecting' : 'disconnected'
	);
	let showSettings = $state(false);
	let tooltip = $state('');

	let pendingMultiElements: Array<{
		element: HTMLElement;
		rect: DOMRect;
		name: string;
		path: string;
	}> = [];

	const pathname =
		typeof window !== 'undefined' && window.location ? window.location.pathname : '/';

	function makeId() {
		return `ann_${Math.random().toString(36).slice(2, 10)}`;
	}

	function isElementFixed(element: HTMLElement): boolean {
		let current: HTMLElement | null = element;
		while (current && current !== document.body) {
			const position = window.getComputedStyle(current).position;
			if (position === 'fixed' || position === 'sticky') return true;
			current = current.parentElement;
		}
		return false;
	}

	function getSelectedText(): string | undefined {
		const selection = window.getSelection();
		if (!selection || selection.isCollapsed) return undefined;
		const text = selection.toString().trim();
		return text.length ? text.slice(0, 500) : undefined;
	}

	function buildPendingFromElement(
		target: HTMLElement,
		clientX: number,
		clientY: number
	): PendingAnnotation {
		const rect = target.getBoundingClientRect();
		const { name, path } = identifyElement(target);
		const fixed = isElementFixed(target);

		return {
			x: (clientX / window.innerWidth) * 100,
			y: fixed ? clientY : clientY + window.scrollY,
			element: name,
			elementPath: path,
			selectedText: getSelectedText(),
			boundingBox: {
				x: rect.left,
				y: rect.top,
				width: rect.width,
				height: rect.height
			},
			nearbyText: getNearbyText(target),
			cssClasses: getElementClasses(target),
			isFixed: fixed,
			fullPath: getFullElementPath(target),
			accessibility: getAccessibilityInfo(target),
			computedStyles:
				settings.outputDetail === 'forensic' ? getForensicComputedStyles(target) : undefined,
			nearbyElements: getNearbyElements(target)
		};
	}

	async function fireWebhook(
		eventType: string,
		annotation: AnnotationType | null,
		force = false
	): Promise<boolean> {
		const targetUrl = settings.webhookUrl || webhookUrl;
		if (!targetUrl || (!settings.webhooksEnabled && !force)) return false;

		try {
			const body = {
				type: eventType,
				timestamp: Date.now(),
				url: window.location.href,
				sessionId: currentSessionId,
				annotation,
				annotations
			};
			const res = await fetch(targetUrl, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(body)
			});
			return res.ok;
		} catch {
			return false;
		}
	}

	async function ensureSession(): Promise<string | null> {
		if (!endpoint) return null;

		if (currentSessionId) {
			try {
				const session = await getSession(endpoint, currentSessionId);
				return session.id;
			} catch {
				clearSessionId(pathname);
				currentSessionId = null;
			}
		}

		const created = await createSession(endpoint, window.location.href);
		currentSessionId = created.id;
		saveSessionId(pathname, created.id);
		onSessionCreated?.(created.id);
		return created.id;
	}

	function persistAnnotations(next: AnnotationType[]) {
		annotations = next;
		if (endpoint && currentSessionId) {
			saveAnnotationsWithSyncMarker(pathname, next, currentSessionId);
		} else {
			saveAnnotations(pathname, next);
		}
	}

	async function addAnnotation(text: string) {
		if (!pendingAnnotation) return;
		const next: AnnotationType = {
			id: makeId(),
			timestamp: Date.now(),
			comment: text,
			...pendingAnnotation,
			url: window.location.href,
			sessionId: currentSessionId ?? undefined
		};

		const updated = [...annotations, next];
		persistAnnotations(updated);
		onAnnotationAdd?.(next);
		void fireWebhook('annotation.created', next);

		if (endpoint) {
			const sid = await ensureSession();
			if (sid) {
				syncAnnotation(endpoint, sid, { ...next, sessionId: sid }).catch(() => {});
				currentSessionId = sid;
			}
		}

		pendingAnnotation = null;
		pendingMultiElements = [];
	}

	function removeAnnotationById(id: string) {
		const found = annotations.find((a) => a.id === id);
		if (!found) return;

		const updated = annotations.filter((a) => a.id !== id);
		persistAnnotations(updated);
		onAnnotationDelete?.(found);
		void fireWebhook('annotation.deleted', found);

		if (endpoint) {
			deleteAnnotation(endpoint, id).catch(() => {});
		}
	}

	function startEdit(annotation: AnnotationType) {
		editingAnnotation = annotation;
		pendingAnnotation = null;
	}

	function submitEdit(text: string) {
		if (!editingAnnotation) return;
		const next = annotations.map((a) =>
			a.id === editingAnnotation?.id
				? { ...a, comment: text, updatedAt: new Date().toISOString() }
				: a
		);
		const updatedAnnotation = next.find((a) => a.id === editingAnnotation?.id);
		if (!updatedAnnotation) return;

		persistAnnotations(next);
		onAnnotationUpdate?.(updatedAnnotation);
		void fireWebhook('annotation.updated', updatedAnnotation);

		if (endpoint) {
			updateAnnotation(endpoint, updatedAnnotation.id, {
				comment: updatedAnnotation.comment,
				updatedAt: updatedAnnotation.updatedAt
			}).catch(() => {});
		}

		editingAnnotation = null;
	}

	function clearAll() {
		const cleared = annotations;
		annotations = [];
		localStorage.removeItem(getStorageKey(pathname));
		onAnnotationsClear?.(cleared);
		void fireWebhook('annotation.cleared', null);

		if (endpoint) {
			for (const annotation of cleared) {
				deleteAnnotation(endpoint, annotation.id).catch(() => {});
			}
		}
	}

	async function copyOutput() {
		const output = generateOutput(annotations, pathname, settings.outputDetail);
		if (!output) return;

		if (copyToClipboard) {
			await navigator.clipboard?.writeText(output);
		}

		onCopy?.(output);
		copied = true;
		setTimeout(() => (copied = false), 1200);

		if (settings.autoClearAfterCopy) {
			clearAll();
		}
	}

	async function sendAnnotations() {
		const output = generateOutput(annotations, pathname, settings.outputDetail);
		if (!output) return;

		onSubmit?.(output, annotations);
		sendState = 'sending';

		const webhookOk = await fireWebhook('action.requested', null, true);
		let syncOk = true;

		if (endpoint && currentSessionId) {
			try {
				await requestAction(endpoint, currentSessionId, output);
			} catch {
				syncOk = false;
			}
		}

		sendState = webhookOk || syncOk ? 'sent' : 'failed';
		setTimeout(() => (sendState = 'idle'), 1200);
	}

	function toggleFreeze() {
		if (isFrozen) {
			unfreeze();
			isFrozen = false;
		} else {
			freeze();
			isFrozen = true;
		}
	}

	function createMultiPending() {
		if (pendingMultiElements.length === 0) return;

		const boxes = pendingMultiElements.map((item) => ({
			x: item.rect.left,
			y: item.rect.top,
			width: item.rect.width,
			height: item.rect.height
		}));

		const first = pendingMultiElements[0];
		const centerX = first.rect.left + first.rect.width / 2;
		const centerY = first.rect.top + first.rect.height / 2;

		pendingAnnotation = {
			x: (centerX / window.innerWidth) * 100,
			y: centerY + window.scrollY,
			element: `${pendingMultiElements.length} selected elements`,
			elementPath: 'multi-select',
			nearbyText: pendingMultiElements
				.map((p) => p.name)
				.join(', ')
				.slice(0, 400),
			isMultiSelect: true,
			elementBoundingBoxes: boxes
		};
		pendingMultiElements = [];
	}

	function handleDocumentClick(event: MouseEvent) {
		if (!isActive || pendingAnnotation || editingAnnotation) return;

		const target = event.target as HTMLElement | null;
		if (!target) return;

		if (closestCrossingShadow(target, '[data-feedback-toolbar]')) return;
		if (closestCrossingShadow(target, '[data-annotation-popup]')) return;
		if (closestCrossingShadow(target, '[data-annotation-marker]')) return;

		if (event.metaKey && event.shiftKey) {
			const rect = target.getBoundingClientRect();
			const { name, path } = identifyElement(target);
			pendingMultiElements.push({ element: target, rect, name, path });
			tooltip = `${pendingMultiElements.length} selected`;
			setTimeout(() => (tooltip = ''), 800);
			event.preventDefault();
			event.stopPropagation();
			return;
		}

		pendingAnnotation = buildPendingFromElement(target, event.clientX, event.clientY);
		if (settings.blockInteractions) {
			event.preventDefault();
			event.stopPropagation();
		}
	}

	function handleKeyUp(event: KeyboardEvent) {
		if (!(event.metaKey || event.ctrlKey) && pendingMultiElements.length > 0) {
			createMultiPending();
			return;
		}

		if (event.key === 'Escape') {
			pendingAnnotation = null;
			editingAnnotation = null;
			pendingMultiElements = [];
		}

		if ((event.key === 'p' || event.key === 'P') && isActive) {
			toggleFreeze();
		}
	}

	function handleSseEvent(raw: MessageEvent<string>) {
		if (!raw.data) return;
		try {
			const parsed = JSON.parse(raw.data) as {
				type?: string;
				payload?: { annotation?: AnnotationType };
			};
			const annotation = parsed.payload?.annotation;
			if (!annotation) return;

			if (parsed.type === 'annotation.created') {
				if (!annotations.find((a) => a.id === annotation.id)) {
					persistAnnotations([...annotations, annotation]);
				}
			}
			if (parsed.type === 'annotation.updated') {
				persistAnnotations(annotations.map((a) => (a.id === annotation.id ? annotation : a)));
			}
			if (parsed.type === 'annotation.deleted') {
				persistAnnotations(annotations.filter((a) => a.id !== annotation.id));
			}
		} catch {
			// no-op
		}
	}

	let eventSource: EventSource | null = null;

	onMount(async () => {
		mounted = true;
		annotations = loadAnnotations<AnnotationType>(pathname);

		try {
			const raw = localStorage.getItem('feedback-toolbar-settings');
			if (raw) settings = { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
			const theme = localStorage.getItem('feedback-toolbar-theme');
			if (theme) isDarkMode = theme === 'dark';
		} catch {
			// ignore local storage failures
		}

		if (endpoint) {
			connectionStatus = 'connecting';
			try {
				const storedSessionId = loadSessionId(pathname);
				const joinId = initialSessionId ?? storedSessionId;

				if (joinId) {
					const session = await getSession(endpoint, joinId);
					currentSessionId = session.id;
					saveSessionId(pathname, session.id);
					persistAnnotations(session.annotations);
				} else {
					const created = await createSession(endpoint, window.location.href);
					currentSessionId = created.id;
					saveSessionId(pathname, created.id);
					onSessionCreated?.(created.id);
				}

				connectionStatus = 'connected';

				if (currentSessionId) {
					eventSource = new EventSource(`${endpoint}/sessions/${currentSessionId}/events`);
					eventSource.onmessage = handleSseEvent;
					eventSource.onerror = () => {
						connectionStatus = 'disconnected';
					};
				}
			} catch {
				connectionStatus = 'disconnected';
			}
		}

		if (enableDemoMode && demoAnnotations.length > 0 && annotations.length === 0) {
			demoAnnotations.forEach((demo: DemoAnnotation, index: number) => {
				setTimeout(
					() => {
						const target = document.querySelector(demo.selector) as HTMLElement | null;
						if (!target) return;
						const rect = target.getBoundingClientRect();
						const { name, path } = identifyElement(target);
						const annotation: AnnotationType = {
							id: makeId(),
							x: ((rect.left + rect.width / 2) / window.innerWidth) * 100,
							y: rect.top + rect.height / 2 + window.scrollY,
							comment: demo.comment,
							element: name,
							elementPath: path,
							timestamp: Date.now(),
							selectedText: demo.selectedText
						};
						persistAnnotations([...annotations, annotation]);
					},
					demoDelay * (index + 1)
				);
			});
		}

		document.addEventListener('click', handleDocumentClick, true);
		document.addEventListener('keyup', handleKeyUp, true);
	});

	$effect(() => {
		if (!mounted) return;
		try {
			localStorage.setItem('feedback-toolbar-settings', JSON.stringify(settings));
			localStorage.setItem('feedback-toolbar-theme', isDarkMode ? 'dark' : 'light');
		} catch {
			// ignore
		}
	});

	onDestroy(() => {
		document.removeEventListener('click', handleDocumentClick, true);
		document.removeEventListener('keyup', handleKeyUp, true);
		eventSource?.close();
		if (isFrozen) unfreeze();
	});
</script>

<div class="toolbar-host" data-feedback-toolbar>
	{#if tooltip}
		<div class="toast">{tooltip}</div>
	{/if}

	{#if showMarkers && isActive}
		{#each annotations as annotation, index (annotation.id)}
			<button
				class="marker"
				data-annotation-marker
				style={`left:${annotation.x}%;top:${annotation.isFixed ? annotation.y : annotation.y - window.scrollY}px;background:${settings.annotationColor};`}
				onclick={(event) => {
					event.stopPropagation();
					if (settings.markerClickBehavior === 'delete') {
						removeAnnotationById(annotation.id);
						return;
					}
					startEdit(annotation);
				}}
				title={annotation.comment}
			>
				{index + 1}
			</button>
		{/each}
	{/if}

	{#if pendingAnnotation}
		<div data-annotation-popup>
			<AnnotationPopupCSS
				element={pendingAnnotation.element}
				selectedText={pendingAnnotation.selectedText}
				accentColor={settings.annotationColor}
				submitLabel="Add"
				on:submit={(event) => addAnnotation(event.detail.text)}
				on:cancel={() => {
					pendingAnnotation = null;
					pendingMultiElements = [];
				}}
				on:delete={() => {
					pendingAnnotation = null;
					pendingMultiElements = [];
				}}
			/>
		</div>
	{/if}

	{#if editingAnnotation}
		<div data-annotation-popup>
			<AnnotationPopupCSS
				element={editingAnnotation.element}
				selectedText={editingAnnotation.selectedText}
				initialValue={editingAnnotation.comment}
				submitLabel="Save"
				accentColor={settings.annotationColor}
				on:submit={(event) => submitEdit(event.detail.text)}
				on:cancel={() => {
					editingAnnotation = null;
				}}
				on:delete={() => {
					const id = editingAnnotation?.id;
					editingAnnotation = null;
					if (id) removeAnnotationById(id);
				}}
			/>
		</div>
	{/if}

	<div class:light={!isDarkMode} class="toolbar" data-feedback-toolbar>
		<button onclick={() => (isActive = !isActive)} data-active={isActive}
			>{isActive ? 'On' : 'Off'}</button
		>
		<button onclick={() => (showMarkers = !showMarkers)} disabled={!isActive}>
			{showMarkers ? 'Hide' : 'Show'}
		</button>
		<button onclick={toggleFreeze} disabled={!isActive}>{isFrozen ? 'Resume' : 'Pause'}</button>
		<button onclick={copyOutput} disabled={annotations.length === 0}
			>{copied ? 'Copied' : 'Copy'}</button
		>
		<button onclick={sendAnnotations} disabled={annotations.length === 0}>
			{sendState === 'sending'
				? 'Sending'
				: sendState === 'sent'
					? 'Sent'
					: sendState === 'failed'
						? 'Failed'
						: 'Send'}
		</button>
		<button onclick={clearAll} disabled={annotations.length === 0}>Clear</button>
		<button onclick={() => (showSettings = !showSettings)}
			>{showSettings ? 'Close' : 'Settings'}</button
		>
	</div>

	{#if showSettings}
		<div class:light={!isDarkMode} class="settings" data-feedback-toolbar>
			<label>
				Detail
				<select bind:value={settings.outputDetail}>
					<option value="compact">Compact</option>
					<option value="standard">Standard</option>
					<option value="detailed">Detailed</option>
					<option value="forensic">Forensic</option>
				</select>
			</label>

			<label>
				Marker color
				<input type="color" bind:value={settings.annotationColor} />
			</label>

			<label class="switch">
				<input type="checkbox" bind:checked={settings.blockInteractions} />
				Block page interactions while active
			</label>

			<label class="switch">
				<input type="checkbox" bind:checked={settings.autoClearAfterCopy} />
				Auto-clear after copy
			</label>

			<label>
				Marker click
				<select bind:value={settings.markerClickBehavior}>
					<option value="edit">Edit</option>
					<option value="delete">Delete</option>
				</select>
			</label>

			<label>
				Webhook URL
				<input
					type="url"
					bind:value={settings.webhookUrl}
					placeholder={webhookUrl ?? 'https://example.com/hook'}
				/>
			</label>

			<label class="switch">
				<input
					type="checkbox"
					bind:checked={settings.webhooksEnabled}
					disabled={!settings.webhookUrl && !webhookUrl}
				/>
				Auto-send webhook events
			</label>

			<label class="switch">
				<input type="checkbox" bind:checked={isDarkMode} />
				Dark mode
			</label>

			{#if endpoint}
				<div class="status">
					Sync: {connectionStatus}{currentSessionId ? ` (${currentSessionId.slice(0, 8)})` : ''}
				</div>
			{/if}
		</div>
	{/if}
</div>

<style>
	.toolbar-host {
		position: fixed;
		right: 16px;
		bottom: 16px;
		z-index: 100020;
		font-family:
			ui-sans-serif,
			system-ui,
			-apple-system,
			Segoe UI,
			sans-serif;
	}

	.toolbar {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		max-width: 380px;
		border: 1px solid #393939;
		background: #171717;
		border-radius: 12px;
		padding: 8px;
		box-shadow: 0 10px 30px rgba(0, 0, 0, 0.28);
	}

	.toolbar.light,
	.settings.light {
		background: #ffffff;
		border-color: #d9d9d9;
		color: #161616;
	}

	button {
		border: 1px solid #3f3f3f;
		border-radius: 8px;
		color: inherit;
		background: #262626;
		font-size: 12px;
		padding: 6px 10px;
		cursor: pointer;
	}

	.light button {
		background: #f6f6f6;
		border-color: #d9d9d9;
	}

	button:disabled {
		opacity: 0.45;
		cursor: not-allowed;
	}

	.settings {
		margin-top: 8px;
		border: 1px solid #393939;
		background: #171717;
		border-radius: 12px;
		padding: 10px;
		display: grid;
		gap: 8px;
		width: 290px;
		font-size: 12px;
	}

	label {
		display: grid;
		gap: 4px;
	}

	.switch {
		display: flex;
		gap: 8px;
		align-items: center;
	}

	input,
	select {
		border: 1px solid #444;
		border-radius: 8px;
		padding: 6px;
		background: #101010;
		color: #fff;
	}

	.light input,
	.light select {
		background: #fff;
		color: #111;
		border-color: #ccc;
	}

	.marker {
		position: fixed;
		transform: translate(-50%, -50%);
		width: 24px;
		height: 24px;
		border-radius: 999px;
		border: 2px solid #fff;
		color: #fff;
		font-weight: 700;
		font-size: 11px;
		padding: 0;
		z-index: 100010;
	}

	.status {
		opacity: 0.8;
		font-size: 11px;
	}

	.toast {
		position: fixed;
		right: 16px;
		bottom: 76px;
		padding: 6px 10px;
		border-radius: 8px;
		background: #2a2a2a;
		color: #fff;
		font-size: 11px;
	}
</style>
