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
		deepElementFromPoint,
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
	let currentSessionId = $state<string | null>(null);
	let connectionStatus = $state<'disconnected' | 'connecting' | 'connected'>('disconnected');
	let showSettings = $state(false);
	let tooltip = $state('');
	let hoverInfo = $state<{
		name: string;
		path: string;
		rect: { x: number; y: number; width: number; height: number };
	} | null>(null);
	let hoverPosition = $state({ x: 0, y: 0 });
	let hoveredMarkerRects = $state<Array<{ x: number; y: number; width: number; height: number }>>(
		[]
	);
	let toolbarPosition = $state<{ x: number; y: number } | null>(null);
	let isSelectionDragging = $state(false);
	let dragStart = $state<{ x: number; y: number } | null>(null);
	let dragCurrent = $state<{ x: number; y: number } | null>(null);
	let suppressClickOnce = false;
	let toolbarDragStart: { mouseX: number; mouseY: number; x: number; y: number } | null = null;

	let pendingMultiElements = $state<
		Array<{
			element: HTMLElement;
			rect: DOMRect;
			name: string;
			path: string;
		}>
	>([]);

	const TOOLBAR_POSITION_KEY = 'feedback-toolbar-position';

	$effect(() => {
		if (!mounted && initialSessionId && !currentSessionId) {
			currentSessionId = initialSessionId;
		}
		if (!mounted) {
			connectionStatus = endpoint ? 'connecting' : 'disconnected';
		}
	});

	const pathname =
		typeof window !== 'undefined' && window.location ? window.location.pathname : '/';

	function getToolbarHostStyle() {
		if (!toolbarPosition) return '';
		return `left:${toolbarPosition.x}px;top:${toolbarPosition.y}px;right:auto;bottom:auto;`;
	}

	function clampToolbarPosition(pos: { x: number; y: number }) {
		const width = 380;
		const height = showSettings ? 420 : 70;
		return {
			x: Math.max(8, Math.min(window.innerWidth - width - 8, pos.x)),
			y: Math.max(8, Math.min(window.innerHeight - height - 8, pos.y))
		};
	}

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

	function updateHoverFromPoint(clientX: number, clientY: number) {
		if (!isActive || pendingAnnotation || editingAnnotation) {
			hoverInfo = null;
			return;
		}

		const target = deepElementFromPoint(clientX, clientY);
		if (!target) {
			hoverInfo = null;
			return;
		}

		if (closestCrossingShadow(target, '[data-feedback-toolbar]')) {
			hoverInfo = null;
			return;
		}
		if (closestCrossingShadow(target, '[data-annotation-popup]')) {
			hoverInfo = null;
			return;
		}
		if (closestCrossingShadow(target, '[data-annotation-marker]')) {
			hoverInfo = null;
			return;
		}

		const rect = target.getBoundingClientRect();
		if (rect.width < 2 || rect.height < 2) {
			hoverInfo = null;
			return;
		}

		const { name, path } = identifyElement(target);
		hoverInfo = {
			name,
			path,
			rect: { x: rect.left, y: rect.top, width: rect.width, height: rect.height }
		};
		hoverPosition = { x: clientX + 12, y: clientY + 14 };
	}

	function collectDragSelectionElements(rect: {
		left: number;
		top: number;
		right: number;
		bottom: number;
	}) {
		const found: Array<{ element: HTMLElement; rect: DOMRect; name: string; path: string }> = [];
		const seen: HTMLElement[] = [];
		const elements = Array.from(document.querySelectorAll('body *')) as HTMLElement[];

		for (const element of elements) {
			if (seen.includes(element)) continue;
			if (closestCrossingShadow(element, '[data-feedback-toolbar]')) continue;
			if (closestCrossingShadow(element, '[data-annotation-popup]')) continue;
			if (closestCrossingShadow(element, '[data-annotation-marker]')) continue;
			const box = element.getBoundingClientRect();
			if (box.width < 3 || box.height < 3) continue;
			if (
				box.right < rect.left ||
				box.left > rect.right ||
				box.bottom < rect.top ||
				box.top > rect.bottom
			) {
				continue;
			}
			const { name, path } = identifyElement(element);
			found.push({ element, rect: box, name, path });
			seen.push(element);
		}

		return found;
	}

	function handleDocumentClick(event: MouseEvent) {
		if (suppressClickOnce) {
			suppressClickOnce = false;
			return;
		}
		if (!isActive || pendingAnnotation || editingAnnotation) return;

		const target =
			deepElementFromPoint(event.clientX, event.clientY) ?? (event.target as HTMLElement | null);
		if (!target) return;

		if (closestCrossingShadow(target, '[data-feedback-toolbar]')) return;
		if (closestCrossingShadow(target, '[data-annotation-popup]')) return;
		if (closestCrossingShadow(target, '[data-annotation-marker]')) return;

		if ((event.metaKey || event.ctrlKey) && event.shiftKey) {
			const rect = target.getBoundingClientRect();
			const { name, path } = identifyElement(target);
			pendingMultiElements = [...pendingMultiElements, { element: target, rect, name, path }];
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

	function handleDocumentMouseMove(event: MouseEvent) {
		updateHoverFromPoint(event.clientX, event.clientY);

		if (toolbarDragStart) {
			const deltaX = event.clientX - toolbarDragStart.mouseX;
			const deltaY = event.clientY - toolbarDragStart.mouseY;
			const next = clampToolbarPosition({
				x: toolbarDragStart.x + deltaX,
				y: toolbarDragStart.y + deltaY
			});
			toolbarPosition = next;
			return;
		}

		if (!dragStart) return;
		dragCurrent = { x: event.clientX, y: event.clientY };
		const distanceSq =
			(dragCurrent.x - dragStart.x) * (dragCurrent.x - dragStart.x) +
			(dragCurrent.y - dragStart.y) * (dragCurrent.y - dragStart.y);
		if (distanceSq > 64) {
			isSelectionDragging = true;
		}
	}

	function handleDocumentMouseDown(event: MouseEvent) {
		if (!isActive || pendingAnnotation || editingAnnotation) return;
		if (event.button !== 0) return;
		const target = event.target as HTMLElement | null;
		if (!target) return;
		if (closestCrossingShadow(target, '[data-feedback-toolbar]')) return;
		if (closestCrossingShadow(target, '[data-annotation-popup]')) return;
		if (closestCrossingShadow(target, '[data-annotation-marker]')) return;
		dragStart = { x: event.clientX, y: event.clientY };
		dragCurrent = { x: event.clientX, y: event.clientY };
	}

	function handleDocumentMouseUp(event: MouseEvent) {
		if (toolbarDragStart) {
			toolbarDragStart = null;
			if (toolbarPosition) {
				try {
					localStorage.setItem(TOOLBAR_POSITION_KEY, JSON.stringify(toolbarPosition));
				} catch {
					// ignore storage failures
				}
			}
			suppressClickOnce = true;
		}

		if (!dragStart) return;
		if (isSelectionDragging && dragCurrent) {
			const left = Math.min(dragStart.x, dragCurrent.x);
			const top = Math.min(dragStart.y, dragCurrent.y);
			const right = Math.max(dragStart.x, dragCurrent.x);
			const bottom = Math.max(dragStart.y, dragCurrent.y);
			const elements = collectDragSelectionElements({ left, top, right, bottom });
			pendingMultiElements = elements;
			createMultiPending();
			suppressClickOnce = true;
		}
		dragStart = null;
		dragCurrent = null;
		isSelectionDragging = false;

		updateHoverFromPoint(event.clientX, event.clientY);
	}

	function handleScrollOrResize() {
		if (toolbarPosition) {
			toolbarPosition = clampToolbarPosition(toolbarPosition);
		}
		if (hoverInfo) {
			updateHoverFromPoint(hoverPosition.x - 12, hoverPosition.y - 14);
		}
	}

	function startToolbarDrag(event: MouseEvent) {
		if (event.button !== 0) return;
		if (!isActive) return;
		const target = event.target as HTMLElement;
		if (
			target.closest('button') ||
			target.closest('input') ||
			target.closest('select') ||
			target.closest('textarea') ||
			target.closest('label')
		) {
			return;
		}

		const base = toolbarPosition ?? {
			x: window.innerWidth - 16 - 380,
			y: window.innerHeight - 16 - 70
		};
		toolbarDragStart = {
			mouseX: event.clientX,
			mouseY: event.clientY,
			x: base.x,
			y: base.y
		};
	}

	function setMarkerHoverRects(annotation: AnnotationType | null) {
		if (!annotation) {
			hoveredMarkerRects = [];
			return;
		}
		if (annotation.elementBoundingBoxes?.length) {
			hoveredMarkerRects = annotation.elementBoundingBoxes;
			return;
		}
		if (annotation.boundingBox) {
			hoveredMarkerRects = [annotation.boundingBox];
			return;
		}
		const markerX = (annotation.x / 100) * window.innerWidth;
		const markerY = annotation.isFixed ? annotation.y : annotation.y - window.scrollY;
		const elementUnder = deepElementFromPoint(markerX, markerY);
		if (elementUnder) {
			const rect = elementUnder.getBoundingClientRect();
			hoveredMarkerRects = [{ x: rect.left, y: rect.top, width: rect.width, height: rect.height }];
			return;
		}
		hoveredMarkerRects = [];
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
			const savedPos = localStorage.getItem(TOOLBAR_POSITION_KEY);
			if (savedPos) {
				toolbarPosition = clampToolbarPosition(JSON.parse(savedPos));
			}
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
		document.addEventListener('mousedown', handleDocumentMouseDown, true);
		document.addEventListener('mousemove', handleDocumentMouseMove, true);
		document.addEventListener('mouseup', handleDocumentMouseUp, true);
		document.addEventListener('keyup', handleKeyUp, true);
		window.addEventListener('scroll', handleScrollOrResize, true);
		window.addEventListener('resize', handleScrollOrResize);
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
		document.removeEventListener('mousedown', handleDocumentMouseDown, true);
		document.removeEventListener('mousemove', handleDocumentMouseMove, true);
		document.removeEventListener('mouseup', handleDocumentMouseUp, true);
		document.removeEventListener('keyup', handleKeyUp, true);
		window.removeEventListener('scroll', handleScrollOrResize, true);
		window.removeEventListener('resize', handleScrollOrResize);
		eventSource?.close();
		if (isFrozen) unfreeze();
	});
</script>

<div class="toolbar-host" data-feedback-toolbar style={getToolbarHostStyle()}>
	{#if tooltip}
		<div class="toast">{tooltip}</div>
	{/if}

	{#if hoverInfo && !isSelectionDragging}
		<div
			class="hover-outline"
			style={`left:${hoverInfo.rect.x}px;top:${hoverInfo.rect.y}px;width:${hoverInfo.rect.width}px;height:${hoverInfo.rect.height}px;`}
		></div>
		<div
			class="hover-tooltip"
			style={`left:${Math.min(window.innerWidth - 280, hoverPosition.x)}px;top:${Math.min(window.innerHeight - 64, hoverPosition.y)}px;`}
		>
			<div>{hoverInfo.name}</div>
			<div class="hover-path">{hoverInfo.path}</div>
		</div>
	{/if}

	{#if pendingMultiElements.length > 0}
		{#each pendingMultiElements as pending (pending.path)}
			<div
				class="multi-outline"
				style={`left:${pending.rect.left}px;top:${pending.rect.top}px;width:${pending.rect.width}px;height:${pending.rect.height}px;`}
			></div>
		{/each}
	{/if}

	{#if hoveredMarkerRects.length > 0}
		{#each hoveredMarkerRects as rect (`${rect.x}:${rect.y}:${rect.width}:${rect.height}`)}
			<div
				class="marker-hover-outline"
				style={`left:${rect.x}px;top:${rect.y}px;width:${rect.width}px;height:${rect.height}px;`}
			></div>
		{/each}
	{/if}

	{#if isSelectionDragging && dragStart && dragCurrent}
		<div
			class="selection-rect"
			style={`left:${Math.min(dragStart.x, dragCurrent.x)}px;top:${Math.min(dragStart.y, dragCurrent.y)}px;width:${Math.abs(dragCurrent.x - dragStart.x)}px;height:${Math.abs(dragCurrent.y - dragStart.y)}px;`}
		></div>
	{/if}

	{#if showMarkers && isActive}
		{#each annotations as annotation, index (annotation.id)}
			<button
				class="marker"
				data-annotation-marker
				style={`left:${annotation.x}%;top:${annotation.isFixed ? annotation.y : annotation.y - window.scrollY}px;background:${settings.annotationColor};`}
				onmouseenter={() => setMarkerHoverRects(annotation)}
				onmouseleave={() => setMarkerHoverRects(null)}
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

	<div
		class:light={!isDarkMode}
		class="toolbar"
		data-feedback-toolbar
		role="toolbar"
		tabindex="-1"
		onmousedown={startToolbarDrag}
	>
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

	.hover-outline,
	.marker-hover-outline,
	.multi-outline,
	.selection-rect {
		position: fixed;
		pointer-events: none;
	}

	.hover-outline {
		border: 2px solid #3c82f7;
		background: rgba(60, 130, 247, 0.08);
		z-index: 100001;
	}

	.marker-hover-outline {
		border: 2px solid #22c55e;
		background: rgba(34, 197, 94, 0.08);
		z-index: 100002;
	}

	.multi-outline {
		border: 2px dashed #f59e0b;
		background: rgba(245, 158, 11, 0.06);
		z-index: 100001;
	}

	.selection-rect {
		border: 1px dashed #3c82f7;
		background: rgba(60, 130, 247, 0.12);
		z-index: 100003;
	}

	.hover-tooltip {
		position: fixed;
		max-width: 260px;
		padding: 6px 8px;
		border-radius: 8px;
		background: rgba(11, 15, 25, 0.92);
		border: 1px solid rgba(106, 143, 255, 0.45);
		color: #fff;
		font-size: 11px;
		line-height: 1.3;
		pointer-events: none;
		z-index: 100004;
	}

	.hover-path {
		opacity: 0.78;
		margin-top: 3px;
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
		cursor: grab;
		user-select: none;
	}

	.toolbar:active {
		cursor: grabbing;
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
