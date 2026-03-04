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
	import {
		IconCheckSmallAnimated,
		IconCopyAnimated,
		IconGear,
		IconEdit,
		IconEyeAnimated,
		IconHelp,
		IconListSparkle,
		IconMoon,
		IconPausePlayAnimated,
		IconPencil,
		IconPlus,
		IconSendArrow,
		IconSun,
		IconTrashAlt,
		IconXmarkLarge,
		IconClose,
		IconChevronLeft,
		IconChevronRight
	} from './icons/index.js';
	import type { Annotation as AnnotationType } from '../types.js';
	import {
		closestCrossingShadow,
		deepElementFromPoint,
		getAccessibilityInfo,
		getDetailedComputedStyles,
		getElementClasses,
		getForensicComputedStyles,
		getFullElementPath,
		getNearbyElements,
		getNearbyText,
		identifyElement,
		parseComputedStylesString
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
	import './page-toolbar.scss';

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
	type SettingsPage = 'main' | 'automations';
	type HoverInfo = {
		name: string;
		path: string;
		rect: { x: number; y: number; width: number; height: number };
	};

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
		computedStylesObj?: Record<string, string>;
		nearbyElements?: string;
		elementBoundingBoxes?: Array<{ x: number; y: number; width: number; height: number }>;
		targetElement?: HTMLElement;
		multiSelectElements?: HTMLElement[];
		drawingIndex?: number;
		strokeId?: string;
	};

	type DrawStroke = {
		id: string;
		points: Array<{ x: number; y: number }>;
		color: string;
		fixed: boolean;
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

	const OUTPUT_DETAIL_OPTIONS: Array<{ value: OutputDetailLevel; label: string }> = [
		{ value: 'compact', label: 'Compact' },
		{ value: 'standard', label: 'Standard' },
		{ value: 'detailed', label: 'Detailed' },
		{ value: 'forensic', label: 'Forensic' }
	];

	const MARKER_CLICK_OPTIONS: Array<{ value: MarkerClickBehavior; label: string }> = [
		{ value: 'edit', label: 'Edit' },
		{ value: 'delete', label: 'Delete' }
	];

	const COLOR_OPTIONS = [
		{ value: '#3c82f7', label: 'Blue' },
		{ value: '#34c759', label: 'Green' },
		{ value: '#ff3b30', label: 'Red' },
		{ value: '#f59e0b', label: 'Amber' },
		{ value: '#a855f7', label: 'Purple' }
	];

	const DEFAULT_SETTINGS: ToolbarSettings = {
		outputDetail: 'standard',
		autoClearAfterCopy: false,
		annotationColor: '#3c82f7',
		blockInteractions: true,
		markerClickBehavior: 'edit',
		webhookUrl: '',
		webhooksEnabled: true
	};

	const TOOLBAR_POSITION_KEY = 'feedback-toolbar-position';
	const pathname = typeof window !== 'undefined' ? window.location.pathname : '/';

	let mounted = $state(false);
	let isActive = $state(false);
	let isFrozen = $state(false);
	let isDarkMode = $state(true);
	let showMarkers = $state(true);
	let settings = $state<ToolbarSettings>(DEFAULT_SETTINGS);
	let settingsPage = $state<SettingsPage>('main');
	let showSettingsMounted = $state(false);
	let showSettingsVisible = $state(false);
	let annotations = $state<AnnotationType[]>([]);
	let drawStrokes = $state<DrawStroke[]>([]);
	let isDrawMode = $state(false);
	let hoveredDrawingIdx = $state<number | null>(null);
	let pendingAnnotation = $state<PendingAnnotation | null>(null);
	let editingAnnotation = $state<AnnotationType | null>(null);
	let pendingExiting = $state(false);
	let editExiting = $state(false);
	let copied = $state(false);
	let sendState = $state<'idle' | 'sending' | 'sent' | 'failed'>('idle');
	let hoverInfo = $state<HoverInfo | null>(null);
	let hoverPosition = $state({ x: 0, y: 0 });
	let hoveredMarkerId = $state<string | null>(null);
	let hoveredMarkerRects = $state<Array<{ x: number; y: number; width: number; height: number }>>(
		[]
	);
	let pendingMultiElements = $state<
		Array<{ element: HTMLElement; rect: DOMRect; name: string; path: string }>
	>([]);
	let isSelectionDragging = $state(false);
	let dragStart = $state<{ x: number; y: number } | null>(null);
	let dragCurrent = $state<{ x: number; y: number } | null>(null);
	let toolbarPosition = $state<{ x: number; y: number } | null>(null);
	let currentSessionId = $state<string | null>(null);
	let connectionStatus = $state<'disconnected' | 'connecting' | 'connected'>('disconnected');
	let tooltipsHidden = $state(false);
	let isDraggingToolbar = $state(false);
	let toolbarDragStart: { mouseX: number; mouseY: number; x: number; y: number } | null = null;
	let suppressClickOnce = false;
	let settingsCloseTimer: ReturnType<typeof setTimeout> | null = null;
	let drawCanvas = $state<HTMLCanvasElement | null>(null);
	let isDrawing = false;
	let currentStroke: Array<{ x: number; y: number }> = [];
	let drawClickStart: { x: number; y: number; strokeIdx: number | null } | null = null;

	const hasAnnotations = $derived(annotations.length > 0);
	const hasFeedback = $derived(annotations.length > 0 || drawStrokes.length > 0);

	$effect(() => {
		if (!mounted && initialSessionId && !currentSessionId) {
			currentSessionId = initialSessionId;
		}
		if (!mounted) {
			connectionStatus = endpoint ? 'connecting' : 'disconnected';
		}
	});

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

	function findStrokeAtPoint(
		x: number,
		y: number,
		strokes: DrawStroke[],
		threshold = 12
	): number | null {
		const scrollY = window.scrollY;
		for (let i = strokes.length - 1; i >= 0; i--) {
			const stroke = strokes[i];
			if (stroke.points.length < 2) continue;
			for (let j = 0; j < stroke.points.length - 1; j++) {
				const a = stroke.points[j];
				const b = stroke.points[j + 1];
				const ax = a.x;
				const bx = b.x;
				const ay = stroke.fixed ? a.y : a.y - scrollY;
				const by = stroke.fixed ? b.y : b.y - scrollY;
				const dx = bx - ax;
				const dy = by - ay;
				const lenSq = dx * dx + dy * dy;
				let t = lenSq === 0 ? 0 : ((x - ax) * dx + (y - ay) * dy) / lenSq;
				t = Math.max(0, Math.min(1, t));
				const px = ax + t * dx;
				const py = ay + t * dy;
				if (Math.hypot(x - px, y - py) < threshold) return i;
			}
		}
		return null;
	}

	function classifyStrokeGesture(points: Array<{ x: number; y: number }>, fixed: boolean): string {
		if (points.length < 2) return 'Mark';
		const scrollY = window.scrollY;
		const viewportPoints = fixed ? points : points.map((p) => ({ x: p.x, y: p.y - scrollY }));
		let minX = Infinity;
		let minY = Infinity;
		let maxX = -Infinity;
		let maxY = -Infinity;
		for (const p of viewportPoints) {
			minX = Math.min(minX, p.x);
			minY = Math.min(minY, p.y);
			maxX = Math.max(maxX, p.x);
			maxY = Math.max(maxY, p.y);
		}
		const width = maxX - minX;
		const height = maxY - minY;
		const diagonal = Math.hypot(width, height);
		const start = viewportPoints[0];
		const end = viewportPoints[viewportPoints.length - 1];
		const startEndDist = Math.hypot(end.x - start.x, end.y - start.y);
		const closedLoop = startEndDist < diagonal * 0.35;
		const aspectRatio = width / Math.max(height, 1);
		if (closedLoop && diagonal > 20) {
			return width > height * 1.2 ? 'Oval' : 'Circle';
		}
		if (aspectRatio > 3 && height < 40) return 'Underline';
		if (startEndDist > diagonal * 0.5) return 'Arrow';
		return 'Drawing';
	}

	function resizeCanvas() {
		if (!drawCanvas) return;
		const dpr = window.devicePixelRatio || 1;
		drawCanvas.style.width = `${window.innerWidth}px`;
		drawCanvas.style.height = `${window.innerHeight}px`;
		drawCanvas.width = Math.floor(window.innerWidth * dpr);
		drawCanvas.height = Math.floor(window.innerHeight * dpr);
	}

	function redrawCanvas(tempStroke?: DrawStroke) {
		if (!drawCanvas) return;
		const ctx = drawCanvas.getContext('2d');
		if (!ctx) return;
		const dpr = window.devicePixelRatio || 1;
		const scrollY = window.scrollY;
		const strokes = tempStroke ? [...drawStrokes, tempStroke] : drawStrokes;
		const pendingStrokeId = pendingAnnotation?.strokeId;
		const editStrokeId = editingAnnotation?.strokeId;
		const pendingIdx = pendingStrokeId
			? strokes.findIndex((stroke) => stroke.id === pendingStrokeId)
			: -1;
		const editIdx = editStrokeId ? strokes.findIndex((stroke) => stroke.id === editStrokeId) : -1;
		const highlightIdx =
			hoveredDrawingIdx ?? (pendingIdx >= 0 ? pendingIdx : null) ?? (editIdx >= 0 ? editIdx : null);

		ctx.clearRect(0, 0, drawCanvas.width, drawCanvas.height);
		ctx.save();
		ctx.scale(dpr, dpr);
		for (let i = 0; i < strokes.length; i++) {
			const stroke = strokes[i];
			if (stroke.points.length < 2) continue;
			const offsetY = stroke.fixed ? 0 : scrollY;
			ctx.globalAlpha = highlightIdx !== null && i !== highlightIdx ? 0.28 : 1;
			ctx.beginPath();
			const p0 = stroke.points[0];
			ctx.moveTo(p0.x, p0.y - offsetY);
			for (let j = 1; j < stroke.points.length - 1; j++) {
				const current = stroke.points[j];
				const next = stroke.points[j + 1];
				const midX = (current.x + next.x) / 2;
				const midY = (current.y + next.y - 2 * offsetY) / 2;
				ctx.quadraticCurveTo(current.x, current.y - offsetY, midX, midY);
			}
			const last = stroke.points[stroke.points.length - 1];
			ctx.lineTo(last.x, last.y - offsetY);
			ctx.strokeStyle = stroke.color;
			ctx.lineWidth = 3;
			ctx.lineCap = 'round';
			ctx.lineJoin = 'round';
			ctx.stroke();
		}
		ctx.globalAlpha = 1;
		ctx.restore();
	}

	function getElementUnderCanvas(clientX: number, clientY: number): HTMLElement | null {
		if (!drawCanvas) return deepElementFromPoint(clientX, clientY);
		const previousVisibility = drawCanvas.style.visibility;
		drawCanvas.style.visibility = 'hidden';
		const target = deepElementFromPoint(clientX, clientY);
		drawCanvas.style.visibility = previousVisibility;
		return target;
	}

	function buildDrawingPending(
		target: HTMLElement | null,
		clientX: number,
		clientY: number,
		stroke: DrawStroke,
		drawingIndex: number
	): PendingAnnotation {
		const gesture = classifyStrokeGesture(stroke.points, stroke.fixed);
		const fallback: PendingAnnotation = {
			x: (clientX / window.innerWidth) * 100,
			y: stroke.fixed ? clientY : clientY + window.scrollY,
			element: `Drawing: ${gesture}`,
			elementPath: '',
			isFixed: stroke.fixed,
			drawingIndex,
			strokeId: stroke.id
		};
		if (!target) return fallback;
		const pending = buildPendingFromElement(target, clientX, clientY);
		return {
			...pending,
			x: fallback.x,
			y: fallback.y,
			isFixed: stroke.fixed,
			element: `Drawing: ${gesture} -> ${pending.element}`,
			targetElement: target,
			drawingIndex,
			strokeId: stroke.id
		};
	}

	function getDrawingSummaryOutput() {
		const linkedStrokeIds = new Set(
			annotations.map((annotation) => annotation.strokeId).filter((id): id is string => Boolean(id))
		);
		const unlinked = drawStrokes.filter((stroke) => !linkedStrokeIds.has(stroke.id));
		if (unlinked.length === 0) return '';
		const lines = unlinked.map((stroke, index) => {
			const shape = classifyStrokeGesture(stroke.points, stroke.fixed);
			const anchor = stroke.points[stroke.points.length - 1];
			const y = stroke.fixed ? anchor.y : anchor.y - window.scrollY;
			return `${index + 1}. ${shape} near (${Math.round(anchor.x)}, ${Math.round(y)})`;
		});
		return `### Drawing Marks\n${lines.join('\n')}`;
	}

	function generateFeedbackOutput() {
		const base = generateOutput(annotations, pathname, settings.outputDetail);
		const drawing = getDrawingSummaryOutput();
		if (base && drawing) return `${base}\n\n${drawing}`;
		return base || drawing;
	}

	function getToolbarStyle() {
		if (!toolbarPosition) return undefined;
		return `left:${toolbarPosition.x}px;top:${toolbarPosition.y}px;right:auto;bottom:auto;`;
	}

	function clampToolbarPosition(pos: { x: number; y: number }) {
		const width = 337;
		const height = 44;
		return {
			x: Math.max(8, Math.min(window.innerWidth - width - 8, pos.x)),
			y: Math.max(8, Math.min(window.innerHeight - height - 8, pos.y))
		};
	}

	function getPopupStyle(xPercent: number, y: number, isFixed = false) {
		const markerY = isFixed ? y : y - window.scrollY;
		const markerX = (xPercent / 100) * window.innerWidth;
		const left = Math.max(160, Math.min(window.innerWidth - 160, markerX));
		if (markerY > window.innerHeight - 290) {
			return `left:${left}px;bottom:${window.innerHeight - markerY + 20}px;`;
		}
		return `left:${left}px;top:${markerY + 20}px;`;
	}

	function getMarkerTooltipStyle(annotation: AnnotationType) {
		const tooltipMaxWidth = 200;
		const tooltipEstimatedHeight = 80;
		const markerSize = 22;
		const gap = 10;
		const markerX = (annotation.x / 100) * window.innerWidth;
		const markerY = annotation.isFixed ? annotation.y : annotation.y - window.scrollY;
		const styles: string[] = [];

		const spaceBelow = window.innerHeight - markerY - markerSize - gap;
		if (spaceBelow < tooltipEstimatedHeight) {
			styles.push(`top:auto`, `bottom:calc(100% + ${gap}px)`);
		}

		const centerX = markerX - tooltipMaxWidth / 2;
		const edgePadding = 10;
		if (centerX < edgePadding) {
			const offset = edgePadding - centerX;
			styles.push(`left:calc(50% + ${offset}px)`);
		} else if (centerX + tooltipMaxWidth > window.innerWidth - edgePadding) {
			const overflow = centerX + tooltipMaxWidth - (window.innerWidth - edgePadding);
			styles.push(`left:calc(50% - ${overflow}px)`);
		}

		return styles.join(';');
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
			boundingBox: { x: rect.left, y: rect.top, width: rect.width, height: rect.height },
			nearbyText: getNearbyText(target),
			cssClasses: getElementClasses(target),
			isFixed: fixed,
			fullPath: getFullElementPath(target),
			accessibility: getAccessibilityInfo(target),
			computedStyles:
				settings.outputDetail === 'forensic' ? getForensicComputedStyles(target) : undefined,
			computedStylesObj: getDetailedComputedStyles(target),
			nearbyElements: getNearbyElements(target),
			targetElement: target
		};
	}

	function persistAnnotations(next: AnnotationType[]) {
		annotations = next;
		if (endpoint && currentSessionId) {
			saveAnnotationsWithSyncMarker(pathname, next, currentSessionId);
		} else {
			saveAnnotations(pathname, next);
		}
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

	async function ensureSession() {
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

	function createMultiPending() {
		if (pendingMultiElements.length === 0) return;
		const boxes = pendingMultiElements.map((item) => ({
			x: item.rect.left,
			y: item.rect.top,
			width: item.rect.width,
			height: item.rect.height
		}));
		const first = pendingMultiElements[pendingMultiElements.length - 1];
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
			elementBoundingBoxes: boxes,
			multiSelectElements: pendingMultiElements.map((p) => p.element)
		};
		pendingMultiElements = [];
	}

	function handleCanvasMouseDown(event: MouseEvent) {
		if (!isActive || !isDrawMode || !drawCanvas || pendingAnnotation || editingAnnotation) return;
		const strokeIdx = findStrokeAtPoint(event.clientX, event.clientY, drawStrokes);
		drawClickStart = { x: event.clientX, y: event.clientY, strokeIdx };
		isDrawing = true;
		currentStroke = [{ x: event.clientX, y: event.clientY }];
	}

	function handleCanvasMouseMove(event: MouseEvent) {
		if (!isActive || !isDrawMode || !drawCanvas) return;
		if (!isDrawing) {
			const strokeIdx = findStrokeAtPoint(event.clientX, event.clientY, drawStrokes);
			hoveredDrawingIdx = strokeIdx;
			if (strokeIdx !== null) drawCanvas.setAttribute('data-stroke-hover', '');
			else drawCanvas.removeAttribute('data-stroke-hover');
			redrawCanvas();
			return;
		}
		const nextPoint = { x: event.clientX, y: event.clientY };
		const previous = currentStroke[currentStroke.length - 1];
		if (Math.hypot(nextPoint.x - previous.x, nextPoint.y - previous.y) < 2) return;
		currentStroke = [...currentStroke, nextPoint];
		redrawCanvas({
			id: '__temp__',
			points: currentStroke,
			color: settings.annotationColor,
			fixed: true
		});
	}

	function handleCanvasMouseUp(event: MouseEvent) {
		if (!isActive || !isDrawMode || !drawCanvas || !isDrawing) return;
		isDrawing = false;
		drawCanvas.removeAttribute('data-stroke-hover');
		const points = currentStroke;
		currentStroke = [];
		const clickStart = drawClickStart;
		drawClickStart = null;

		if (clickStart && clickStart.strokeIdx !== null && points.length <= 3) {
			const moved = Math.hypot(event.clientX - clickStart.x, event.clientY - clickStart.y);
			if (moved < 5) {
				const stroke = drawStrokes[clickStart.strokeIdx];
				if (!stroke) {
					redrawCanvas();
					return;
				}
				const existing = annotations.find((annotation) => annotation.strokeId === stroke.id);
				if (existing) {
					startEdit(existing);
					return;
				}
				const target = getElementUnderCanvas(event.clientX, event.clientY);
				pendingAnnotation = buildDrawingPending(
					target,
					event.clientX,
					event.clientY,
					stroke,
					clickStart.strokeIdx
				);
				hoverInfo = null;
				hoveredDrawingIdx = clickStart.strokeIdx;
				redrawCanvas();
				return;
			}
		}

		if (points.length < 2) {
			redrawCanvas();
			return;
		}

		let minX = Infinity;
		let minY = Infinity;
		let maxX = -Infinity;
		let maxY = -Infinity;
		for (const point of points) {
			minX = Math.min(minX, point.x);
			minY = Math.min(minY, point.y);
			maxX = Math.max(maxX, point.x);
			maxY = Math.max(maxY, point.y);
		}
		const centerX = (minX + maxX) / 2;
		const centerY = (minY + maxY) / 2;
		const centerElement = getElementUnderCanvas(centerX, centerY);
		const fixed = centerElement ? isElementFixed(centerElement) : false;
		const finalPoints = fixed
			? points
			: points.map((point) => ({ x: point.x, y: point.y + window.scrollY }));
		const strokeId = makeId();
		const newStroke: DrawStroke = {
			id: strokeId,
			points: finalPoints,
			color: settings.annotationColor,
			fixed
		};
		const drawingIndex = drawStrokes.length;
		drawStrokes = [...drawStrokes, newStroke];
		const lastPoint = finalPoints[finalPoints.length - 1];
		const markerY = fixed ? lastPoint.y : lastPoint.y - window.scrollY;
		pendingAnnotation = buildDrawingPending(
			centerElement,
			lastPoint.x,
			markerY,
			newStroke,
			drawingIndex
		);
		hoverInfo = null;
		hoveredDrawingIdx = drawingIndex;
		redrawCanvas();
	}

	function handleCanvasMouseLeave() {
		if (isDrawing) return;
		hoveredDrawingIdx = null;
		drawCanvas?.removeAttribute('data-stroke-hover');
		redrawCanvas();
	}

	function cancelPendingAnnotation() {
		const strokeId = pendingAnnotation?.strokeId;
		pendingExiting = true;
		setTimeout(() => {
			if (strokeId) drawStrokes = drawStrokes.filter((stroke) => stroke.id !== strokeId);
			pendingAnnotation = null;
			pendingExiting = false;
			hoveredDrawingIdx = null;
			redrawCanvas();
		}, 150);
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
		persistAnnotations([...annotations, next]);
		onAnnotationAdd?.(next);
		void fireWebhook('annotation.created', next);
		if (endpoint) {
			const sid = await ensureSession();
			if (sid) {
				currentSessionId = sid;
				syncAnnotation(endpoint, sid, { ...next, sessionId: sid }).catch(() => {});
			}
		}
		pendingAnnotation = null;
		pendingExiting = false;
		hoveredDrawingIdx = null;
		redrawCanvas();
	}

	function removeAnnotationById(id: string) {
		const found = annotations.find((a) => a.id === id);
		if (!found) return;
		persistAnnotations(annotations.filter((a) => a.id !== id));
		if (found.strokeId) drawStrokes = drawStrokes.filter((stroke) => stroke.id !== found.strokeId);
		onAnnotationDelete?.(found);
		void fireWebhook('annotation.deleted', found);
		if (endpoint) deleteAnnotation(endpoint, id).catch(() => {});
		redrawCanvas();
	}

	function startEdit(annotation: AnnotationType) {
		editingAnnotation = annotation;
		pendingAnnotation = null;
		if (annotation.strokeId) {
			const drawingIdx = drawStrokes.findIndex((stroke) => stroke.id === annotation.strokeId);
			hoveredDrawingIdx = drawingIdx >= 0 ? drawingIdx : null;
		}
		editExiting = false;
		redrawCanvas();
	}

	function submitEdit(text: string) {
		if (!editingAnnotation) return;
		const next = annotations.map((a) =>
			a.id === editingAnnotation?.id
				? { ...a, comment: text, updatedAt: new Date().toISOString() }
				: a
		);
		const updated = next.find((a) => a.id === editingAnnotation?.id);
		if (!updated) return;
		persistAnnotations(next);
		onAnnotationUpdate?.(updated);
		void fireWebhook('annotation.updated', updated);
		if (endpoint) {
			updateAnnotation(endpoint, updated.id, {
				comment: updated.comment,
				updatedAt: updated.updatedAt
			}).catch(() => {});
		}
		editingAnnotation = null;
		editExiting = false;
		hoveredDrawingIdx = null;
		redrawCanvas();
	}

	function clearAll() {
		if (annotations.length === 0 && drawStrokes.length === 0) return;
		const cleared = annotations;
		annotations = [];
		drawStrokes = [];
		localStorage.removeItem(getStorageKey(pathname));
		onAnnotationsClear?.(cleared);
		void fireWebhook('annotation.cleared', null);
		if (endpoint) {
			for (const annotation of cleared) deleteAnnotation(endpoint, annotation.id).catch(() => {});
		}
		hoveredDrawingIdx = null;
		redrawCanvas();
	}

	async function copyOutput() {
		const output = generateFeedbackOutput();
		if (!output) return;
		if (copyToClipboard) await navigator.clipboard?.writeText(output);
		onCopy?.(output);
		copied = true;
		setTimeout(() => (copied = false), 1200);
		if (settings.autoClearAfterCopy) clearAll();
	}

	async function sendAnnotations() {
		const output = generateFeedbackOutput();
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

	function toggleSettings() {
		if (settingsCloseTimer) {
			clearTimeout(settingsCloseTimer);
			settingsCloseTimer = null;
		}
		if (showSettingsMounted) {
			showSettingsVisible = false;
			settingsCloseTimer = setTimeout(() => {
				showSettingsMounted = false;
				settingsPage = 'main';
			}, 120);
			return;
		}
		showSettingsMounted = true;
		setTimeout(() => {
			showSettingsVisible = true;
		}, 0);
	}

	function hideTooltipsUntilMouseLeave() {
		tooltipsHidden = true;
		setTimeout(() => {
			tooltipsHidden = false;
		}, 700);
	}

	function updateHoverFromPoint(clientX: number, clientY: number) {
		if (!isActive || pendingAnnotation || editingAnnotation || showSettingsMounted || isDrawMode) {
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
		hoverPosition = { x: clientX, y: clientY };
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
			)
				continue;
			const { name, path } = identifyElement(element);
			found.push({ element, rect: box, name, path });
			seen.push(element);
		}
		return found;
	}

	function setMarkerHover(annotation: AnnotationType | null) {
		hoveredMarkerId = annotation?.id ?? null;
		if (!annotation) {
			hoveredMarkerRects = [];
			hoveredDrawingIdx = null;
			redrawCanvas();
			return;
		}
		if (annotation.strokeId) {
			hoveredMarkerRects = [];
			const idx = drawStrokes.findIndex((stroke) => stroke.id === annotation.strokeId);
			hoveredDrawingIdx = idx >= 0 ? idx : null;
			redrawCanvas();
			return;
		}
		hoveredDrawingIdx = null;
		if (annotation.elementBoundingBoxes?.length) {
			hoveredMarkerRects = annotation.elementBoundingBoxes.map((bb) => ({
				x: bb.x,
				y: annotation.isFixed ? bb.y : bb.y - window.scrollY,
				width: bb.width,
				height: bb.height
			}));
			redrawCanvas();
			return;
		}
		if (annotation.boundingBox) {
			hoveredMarkerRects = [
				{
					x: annotation.boundingBox.x,
					y: annotation.isFixed
						? annotation.boundingBox.y
						: annotation.boundingBox.y - window.scrollY,
					width: annotation.boundingBox.width,
					height: annotation.boundingBox.height
				}
			];
			redrawCanvas();
			return;
		}
		hoveredMarkerRects = [];
		redrawCanvas();
	}

	function startToolbarDrag(event: MouseEvent) {
		if (!isActive || event.button !== 0) return;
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
			x: window.innerWidth - 20 - 337,
			y: window.innerHeight - 20 - 44
		};
		toolbarDragStart = { mouseX: event.clientX, mouseY: event.clientY, x: base.x, y: base.y };
		isDraggingToolbar = false;
	}

	function handleDocumentMouseDown(event: MouseEvent) {
		if (!isActive || pendingAnnotation || editingAnnotation || isDrawMode) return;
		if (event.button !== 0) return;
		const target = event.target as HTMLElement | null;
		if (!target) return;
		if (closestCrossingShadow(target, '[data-feedback-toolbar]')) return;
		if (closestCrossingShadow(target, '[data-annotation-popup]')) return;
		if (closestCrossingShadow(target, '[data-annotation-marker]')) return;
		dragStart = { x: event.clientX, y: event.clientY };
		dragCurrent = { x: event.clientX, y: event.clientY };
	}

	function handleDocumentMouseMove(event: MouseEvent) {
		updateHoverFromPoint(event.clientX, event.clientY);
		if (toolbarDragStart) {
			const dx = event.clientX - toolbarDragStart.mouseX;
			const dy = event.clientY - toolbarDragStart.mouseY;
			if (!isDraggingToolbar && dx * dx + dy * dy > 9) isDraggingToolbar = true;
			if (isDraggingToolbar) {
				toolbarPosition = clampToolbarPosition({
					x: toolbarDragStart.x + dx,
					y: toolbarDragStart.y + dy
				});
			}
			return;
		}
		if (!dragStart) return;
		dragCurrent = { x: event.clientX, y: event.clientY };
		const distanceSq =
			(dragCurrent.x - dragStart.x) * (dragCurrent.x - dragStart.x) +
			(dragCurrent.y - dragStart.y) * (dragCurrent.y - dragStart.y);
		if (distanceSq > 64) isSelectionDragging = true;
	}

	function handleDocumentMouseUp(event: MouseEvent) {
		if (toolbarDragStart) {
			toolbarDragStart = null;
			if (isDraggingToolbar) {
				suppressClickOnce = true;
				if (toolbarPosition) {
					try {
						localStorage.setItem(TOOLBAR_POSITION_KEY, JSON.stringify(toolbarPosition));
					} catch {
						// ignore
					}
				}
			}
			setTimeout(() => {
				isDraggingToolbar = false;
			}, 0);
		}

		if (!dragStart) return;
		if (isSelectionDragging && dragCurrent) {
			const left = Math.min(dragStart.x, dragCurrent.x);
			const top = Math.min(dragStart.y, dragCurrent.y);
			const right = Math.max(dragStart.x, dragCurrent.x);
			const bottom = Math.max(dragStart.y, dragCurrent.y);
			pendingMultiElements = collectDragSelectionElements({ left, top, right, bottom });
			createMultiPending();
			suppressClickOnce = true;
		}
		dragStart = null;
		dragCurrent = null;
		isSelectionDragging = false;
		updateHoverFromPoint(event.clientX, event.clientY);
	}

	function handleDocumentClick(event: MouseEvent) {
		const clickTarget = event.target as HTMLElement | null;

		if (showSettingsMounted && clickTarget && !clickTarget.closest('.settingsPanel')) {
			toggleSettings();
		}

		if (suppressClickOnce) {
			suppressClickOnce = false;
			return;
		}
		if (!isActive || pendingAnnotation || editingAnnotation || isDrawMode) return;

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

	function handleScrollOrResize() {
		if (toolbarPosition) toolbarPosition = clampToolbarPosition(toolbarPosition);
		if (hoverInfo) updateHoverFromPoint(hoverPosition.x, hoverPosition.y);
		resizeCanvas();
		redrawCanvas();
	}

	function handleKeyDown(event: KeyboardEvent) {
		if (!isActive) return;
		if ((event.key === 'd' || event.key === 'D') && !event.metaKey && !event.ctrlKey) {
			event.preventDefault();
			isDrawMode = !isDrawMode;
			if (!isDrawMode) hoveredDrawingIdx = null;
			redrawCanvas();
			return;
		}
		if (
			isDrawMode &&
			(event.metaKey || event.ctrlKey) &&
			(event.key === 'z' || event.key === 'Z') &&
			!event.shiftKey
		) {
			event.preventDefault();
			if (drawStrokes.length === 0) return;
			const removed = drawStrokes[drawStrokes.length - 1];
			drawStrokes = drawStrokes.slice(0, -1);
			persistAnnotations(annotations.filter((annotation) => annotation.strokeId !== removed.id));
			if (pendingAnnotation?.strokeId === removed.id) pendingAnnotation = null;
			if (editingAnnotation?.strokeId === removed.id) editingAnnotation = null;
			hoveredDrawingIdx = null;
			redrawCanvas();
		}
	}

	function handleKeyUp(event: KeyboardEvent) {
		if (!(event.metaKey || event.ctrlKey) && pendingMultiElements.length > 0) {
			createMultiPending();
			return;
		}
		if (event.key === 'Escape') {
			const pendingStrokeId = pendingAnnotation?.strokeId;
			if (pendingStrokeId) {
				drawStrokes = drawStrokes.filter((stroke) => stroke.id !== pendingStrokeId);
			}
			pendingAnnotation = null;
			editingAnnotation = null;
			pendingExiting = false;
			editExiting = false;
			pendingMultiElements = [];
			hoveredDrawingIdx = null;
			isDrawMode = false;
			redrawCanvas();
			if (isActive) isActive = false;
		}
		if ((event.key === 'p' || event.key === 'P') && isActive) toggleFreeze();
		if ((event.key === 'h' || event.key === 'H') && isActive) {
			showMarkers = !showMarkers;
			if (!showMarkers) isDrawMode = false;
		}
		if ((event.key === 'c' || event.key === 'C') && isActive && (event.metaKey || event.ctrlKey)) {
			copyOutput();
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
				if (!annotations.find((a) => a.id === annotation.id))
					persistAnnotations([...annotations, annotation]);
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
			if (savedPos) toolbarPosition = clampToolbarPosition(JSON.parse(savedPos));
		} catch {
			// ignore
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
					eventSource.onerror = () => (connectionStatus = 'disconnected');
				}
			} catch {
				connectionStatus = 'disconnected';
			}
		}

		if (enableDemoMode && demoAnnotations.length > 0 && annotations.length === 0) {
			demoAnnotations.forEach((demo, index) => {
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
		document.addEventListener('keydown', handleKeyDown, true);
		document.addEventListener('keyup', handleKeyUp, true);
		window.addEventListener('scroll', handleScrollOrResize, true);
		window.addEventListener('resize', handleScrollOrResize);
		resizeCanvas();
		redrawCanvas();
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

	$effect(() => {
		if (!mounted) return;
		const redrawKey = `${drawStrokes.length}:${hoveredDrawingIdx ?? ''}:${pendingAnnotation?.strokeId ?? ''}:${editingAnnotation?.strokeId ?? ''}:${showMarkers ? '1' : '0'}:${isActive ? '1' : '0'}`;
		if (!redrawKey && drawStrokes.length === 0) return;
		resizeCanvas();
		redrawCanvas();
	});

	$effect(() => {
		if (!mounted) return;
		if (!isActive) return;
		const previousCursor = document.body.style.cursor;
		if (hoveredDrawingIdx !== null) document.body.style.cursor = 'pointer';
		else if (isDrawMode) document.body.style.cursor = 'crosshair';
		else document.body.style.cursor = '';
		return () => {
			document.body.style.cursor = previousCursor;
		};
	});

	onDestroy(() => {
		document.removeEventListener('click', handleDocumentClick, true);
		document.removeEventListener('mousedown', handleDocumentMouseDown, true);
		document.removeEventListener('mousemove', handleDocumentMouseMove, true);
		document.removeEventListener('mouseup', handleDocumentMouseUp, true);
		document.removeEventListener('keydown', handleKeyDown, true);
		document.removeEventListener('keyup', handleKeyUp, true);
		window.removeEventListener('scroll', handleScrollOrResize, true);
		window.removeEventListener('resize', handleScrollOrResize);
		eventSource?.close();
		if (isFrozen) unfreeze();
		if (settingsCloseTimer) clearTimeout(settingsCloseTimer);
	});
</script>

<div class="toolbar" data-feedback-toolbar style={getToolbarStyle()}>
	<div
		class={`toolbarContainer ${!isDarkMode ? 'light' : ''} ${isActive ? 'expanded' : 'collapsed'} ${isDraggingToolbar ? 'dragging' : ''} ${!settings.webhooksEnabled && (settings.webhookUrl || webhookUrl) ? 'serverConnected' : ''}`}
		onclick={!isActive
			? (event) => {
					if (suppressClickOnce) {
						suppressClickOnce = false;
						event.preventDefault();
						return;
					}
					isActive = true;
				}
			: undefined}
		onkeydown={(event) => {
			if (!isActive && (event.key === 'Enter' || event.key === ' ')) {
				event.preventDefault();
				isActive = true;
			}
		}}
		onmousedown={startToolbarDrag}
		role="button"
		tabindex="0"
		title={!isActive ? 'Start feedback mode' : undefined}
	>
		<div class={`toggleContent ${!isActive ? 'visible' : 'hidden'}`}>
			<IconListSparkle size={24} />
			{#if annotations.length > 0}
				<span
					class={`badge ${isActive ? 'fadeOut' : ''}`}
					style={`background-color:${settings.annotationColor};`}
				>
					{annotations.length}
				</span>
			{/if}
		</div>

		<div
			class={`controlsContent ${isActive ? 'visible' : 'hidden'} ${toolbarPosition && toolbarPosition.y < 100 ? 'tooltipBelow' : ''} ${tooltipsHidden || showSettingsVisible ? 'tooltipsHidden' : ''}`}
		>
			<div class="buttonWrapper">
				<button
					class={`controlButton ${!isDarkMode ? 'light' : ''}`}
					onclick={(e) => {
						e.stopPropagation();
						hideTooltipsUntilMouseLeave();
						toggleFreeze();
					}}
					data-active={isFrozen}
				>
					<IconPausePlayAnimated size={24} isPaused={isFrozen} />
				</button>
				<span class="buttonTooltip"
					>{isFrozen ? 'Resume animations' : 'Pause animations'}
					<span class="shortcut">P</span></span
				>
			</div>

			<div class="buttonWrapper">
				<button
					class={`controlButton ${!isDarkMode ? 'light' : ''}`}
					onclick={(e) => {
						e.stopPropagation();
						hideTooltipsUntilMouseLeave();
						isDrawMode = !isDrawMode;
						if (!isDrawMode) hoveredDrawingIdx = null;
						redrawCanvas();
					}}
					data-active={isDrawMode}
				>
					<IconPencil size={24} />
				</button>
				<span class="buttonTooltip"
					>{isDrawMode ? 'Exit draw mode' : 'Draw mode'}
					<span class="shortcut">D</span></span
				>
			</div>

			<div class="buttonWrapper">
				<button
					class={`controlButton ${!isDarkMode ? 'light' : ''}`}
					onclick={(e) => {
						e.stopPropagation();
						hideTooltipsUntilMouseLeave();
						showMarkers = !showMarkers;
						if (!showMarkers) isDrawMode = false;
					}}
					disabled={!hasFeedback}
				>
					<IconEyeAnimated size={24} isOpen={showMarkers} />
				</button>
				<span class="buttonTooltip"
					>{showMarkers ? 'Hide markers' : 'Show markers'} <span class="shortcut">H</span></span
				>
			</div>

			<div class="buttonWrapper">
				<button
					class={`controlButton ${!isDarkMode ? 'light' : ''} ${copied ? 'statusShowing' : ''}`}
					onclick={(e) => {
						e.stopPropagation();
						hideTooltipsUntilMouseLeave();
						copyOutput();
					}}
					disabled={!hasFeedback}
					data-active={copied}
				>
					<IconCopyAnimated size={24} {copied} />
				</button>
				<span class="buttonTooltip">Copy feedback <span class="shortcut">C</span></span>
			</div>

			<div
				class={`buttonWrapper sendButtonWrapper ${!settings.webhooksEnabled && (settings.webhookUrl || webhookUrl) ? 'sendButtonVisible' : ''}`}
			>
				<button
					class={`controlButton ${!isDarkMode ? 'light' : ''} ${sendState === 'sent' || sendState === 'failed' ? 'statusShowing' : ''}`}
					onclick={(e) => {
						e.stopPropagation();
						hideTooltipsUntilMouseLeave();
						sendAnnotations();
					}}
					disabled={!hasFeedback ||
						sendState === 'sending' ||
						(!settings.webhookUrl && !webhookUrl)}
					data-no-hover={sendState === 'sent' || sendState === 'failed'}
				>
					<IconSendArrow size={24} state={sendState} />
					{#if hasAnnotations && sendState === 'idle'}
						<span
							class={`buttonBadge ${!isDarkMode ? 'light' : ''}`}
							style={`background-color:${settings.annotationColor};`}>{annotations.length}</span
						>
					{/if}
				</button>
				<span class="buttonTooltip">Send annotations <span class="shortcut">S</span></span>
			</div>

			<div class="buttonWrapper">
				<button
					class={`controlButton ${!isDarkMode ? 'light' : ''}`}
					onclick={(e) => {
						e.stopPropagation();
						hideTooltipsUntilMouseLeave();
						clearAll();
					}}
					disabled={!hasFeedback}
					data-danger
				>
					<IconTrashAlt size={24} />
				</button>
				<span class="buttonTooltip">Clear all <span class="shortcut">X</span></span>
			</div>

			<div class="buttonWrapper">
				<button
					class={`controlButton ${!isDarkMode ? 'light' : ''}`}
					onclick={(e) => {
						e.stopPropagation();
						hideTooltipsUntilMouseLeave();
						toggleSettings();
					}}
				>
					<IconGear size={24} />
				</button>
				{#if endpoint && connectionStatus !== 'disconnected'}
					<span class={`mcpIndicator ${connectionStatus} ${showSettingsVisible ? 'hidden' : ''}`}
					></span>
				{/if}
				<span class="buttonTooltip">Settings</span>
			</div>

			<div class={`divider ${!isDarkMode ? 'light' : ''}`}></div>

			<div class="buttonWrapper">
				<button
					class={`controlButton ${!isDarkMode ? 'light' : ''}`}
					onclick={(e) => {
						e.stopPropagation();
						hideTooltipsUntilMouseLeave();
						isActive = false;
						showSettingsMounted = false;
						showSettingsVisible = false;
						hoverInfo = null;
					}}
				>
					<IconXmarkLarge size={24} />
				</button>
				<span class="buttonTooltip">Exit <span class="shortcut">Esc</span></span>
			</div>
		</div>

		{#if showSettingsMounted}
			<div
				class={`settingsPanel ${isDarkMode ? 'dark' : 'light'} ${showSettingsVisible ? 'enter' : 'exit'}`}
				role="presentation"
				onpointerdown={(e) => e.stopPropagation()}
			>
				<div class="settingsPanelContainer">
					<div class={`settingsPage ${settingsPage === 'automations' ? 'slideLeft' : ''}`}>
						<div class="settingsHeader">
							<span class="settingsBrand"
								><span class="settingsBrandSlash" style={`color:${settings.annotationColor};`}
									>/</span
								>agentation</span
							>
							<span class="settingsVersion">svelte</span>
							<button class="themeToggle" onclick={() => (isDarkMode = !isDarkMode)}>
								<span class="themeIconWrapper">
									<span class="themeIcon"
										>{#if isDarkMode}<IconSun size={20} />{:else}<IconMoon size={20} />{/if}</span
									>
								</span>
							</button>
						</div>

						<div class="settingsSection">
							<div class="settingsRow">
								<div class={`settingsLabel ${!isDarkMode ? 'light' : ''}`}>
									Output Detail
									<span class="helpIcon"><IconHelp size={20} /></span>
								</div>
								<button
									class={`cycleButton ${!isDarkMode ? 'light' : ''}`}
									onclick={() => {
										const currentIndex = OUTPUT_DETAIL_OPTIONS.findIndex(
											(opt) => opt.value === settings.outputDetail
										);
										const nextIndex = (currentIndex + 1) % OUTPUT_DETAIL_OPTIONS.length;
										settings = {
											...settings,
											outputDetail: OUTPUT_DETAIL_OPTIONS[nextIndex].value
										};
									}}
								>
									<span class="cycleButtonText"
										>{OUTPUT_DETAIL_OPTIONS.find((opt) => opt.value === settings.outputDetail)
											?.label}</span
									>
									<span class="cycleDots">
										{#each OUTPUT_DETAIL_OPTIONS as option (option.value)}
											<span
												class={`cycleDot ${!isDarkMode ? 'light' : ''} ${settings.outputDetail === option.value ? 'active' : ''}`}
											></span>
										{/each}
									</span>
								</button>
							</div>

							<div class="settingsRow settingsRowMarginTop">
								<div class={`settingsLabel ${!isDarkMode ? 'light' : ''}`}>Marker click</div>
								<button
									class={`cycleButton ${!isDarkMode ? 'light' : ''}`}
									onclick={() => {
										const currentIndex = MARKER_CLICK_OPTIONS.findIndex(
											(option) => option.value === settings.markerClickBehavior
										);
										const nextIndex = (currentIndex + 1) % MARKER_CLICK_OPTIONS.length;
										settings = {
											...settings,
											markerClickBehavior: MARKER_CLICK_OPTIONS[nextIndex].value
										};
									}}
								>
									<span class="cycleButtonText"
										>{MARKER_CLICK_OPTIONS.find(
											(option) => option.value === settings.markerClickBehavior
										)?.label}</span
									>
									<span class="cycleDots">
										{#each MARKER_CLICK_OPTIONS as option (option.value)}
											<span
												class={`cycleDot ${!isDarkMode ? 'light' : ''} ${settings.markerClickBehavior === option.value ? 'active' : ''}`}
											></span>
										{/each}
									</span>
								</button>
							</div>
						</div>

						<div class="settingsSection">
							<div class={`settingsLabel settingsLabelMarker ${!isDarkMode ? 'light' : ''}`}>
								Marker Colour
							</div>
							<div class="colorOptions">
								{#each COLOR_OPTIONS as color (color.value)}
									<div
										role="button"
										tabindex="0"
										class={`colorOptionRing ${settings.annotationColor === color.value ? 'selected' : ''}`}
										style={`border-color:${settings.annotationColor === color.value ? color.value : 'transparent'};`}
										onclick={() => (settings = { ...settings, annotationColor: color.value })}
										onkeydown={(e) => {
											if (e.key === 'Enter' || e.key === ' ') {
												e.preventDefault();
												settings = { ...settings, annotationColor: color.value };
											}
										}}
									>
										<div
											class={`colorOption ${settings.annotationColor === color.value ? 'selected' : ''}`}
											style={`background-color:${color.value};`}
										></div>
									</div>
								{/each}
							</div>
						</div>

						<div class="settingsSection">
							<label class="settingsToggle">
								<input
									type="checkbox"
									checked={settings.autoClearAfterCopy}
									onchange={(e) =>
										(settings = {
											...settings,
											autoClearAfterCopy: (e.target as HTMLInputElement).checked
										})}
								/>
								<span
									class={`customCheckbox ${!isDarkMode ? 'light' : ''} ${settings.autoClearAfterCopy ? 'checked' : ''}`}
								>
									{#if settings.autoClearAfterCopy}<IconCheckSmallAnimated size={14} />{/if}
								</span>
								<span class={`toggleLabel ${!isDarkMode ? 'light' : ''}`}
									>Auto-clear after copy</span
								>
							</label>

							<label class="settingsToggle settingsToggleMarginBottom">
								<input
									type="checkbox"
									checked={settings.blockInteractions}
									onchange={(e) =>
										(settings = {
											...settings,
											blockInteractions: (e.target as HTMLInputElement).checked
										})}
								/>
								<span
									class={`customCheckbox ${!isDarkMode ? 'light' : ''} ${settings.blockInteractions ? 'checked' : ''}`}
								>
									{#if settings.blockInteractions}<IconCheckSmallAnimated size={14} />{/if}
								</span>
								<span class={`toggleLabel ${!isDarkMode ? 'light' : ''}`}
									>Block interactions while active</span
								>
							</label>
						</div>

						<div class="settingsSection settingsSectionExtraPadding">
							<button
								class={`settingsNavLink ${!isDarkMode ? 'light' : ''}`}
								onclick={() => (settingsPage = 'automations')}
							>
								Automations
								<span class="settingsNavLinkRight">
									{#if endpoint}<span class={`mcpNavIndicator ${connectionStatus}`}></span>{/if}
									<IconChevronRight size={16} />
								</span>
							</button>
						</div>
					</div>

					<div
						class={`settingsPage automationsPage ${settingsPage === 'automations' ? 'slideIn' : ''}`}
					>
						<button
							class={`settingsBackButton ${!isDarkMode ? 'light' : ''}`}
							onclick={() => (settingsPage = 'main')}
						>
							<IconChevronLeft size={16} />
							Back
						</button>

						<div class="settingsSection">
							<div class="settingsRow">
								<div class={`automationHeader ${!isDarkMode ? 'light' : ''}`}>Sync status</div>
								{#if endpoint}<span class={`mcpStatusDot ${connectionStatus}`}></span>{/if}
							</div>
							<div class={`automationDescription ${!isDarkMode ? 'light' : ''}`}>
								Endpoint sync + webhook controls.
							</div>
						</div>

						<div class="settingsSection settingsSectionGrow">
							<div class="settingsRow">
								<div class={`automationHeader ${!isDarkMode ? 'light' : ''}`}>Webhook</div>
								<div class="autoSendRow">
									<span
										class={`autoSendLabel ${!isDarkMode ? 'light' : ''} ${settings.webhooksEnabled ? 'active' : ''}`}
										>Auto-send</span
									>
									<label
										class={`toggleSwitch ${!settings.webhookUrl && !webhookUrl ? 'disabled' : ''}`}
									>
										<input
											type="checkbox"
											checked={settings.webhooksEnabled}
											disabled={!settings.webhookUrl && !webhookUrl}
											onchange={(e) =>
												(settings = {
													...settings,
													webhooksEnabled: (e.target as HTMLInputElement).checked
												})}
										/>
										<span class="toggleSlider"></span>
									</label>
								</div>
							</div>
							<textarea
								class={`webhookUrlInput ${!isDarkMode ? 'light' : ''}`}
								placeholder={webhookUrl ?? 'https://example.com/hook'}
								bind:value={settings.webhookUrl}
							></textarea>
						</div>
					</div>
				</div>
			</div>
		{/if}
	</div>
</div>

{#if isActive}
	<canvas
		bind:this={drawCanvas}
		class={`drawCanvas ${isDrawMode ? 'active' : ''}`}
		style={`opacity:${showMarkers ? 1 : 0};transition:opacity 0.15s ease;`}
		data-feedback-toolbar
		onmousedown={handleCanvasMouseDown}
		onmousemove={handleCanvasMouseMove}
		onmouseup={handleCanvasMouseUp}
		onmouseleave={handleCanvasMouseLeave}
	></canvas>
{/if}

{#if showMarkers && isActive}
	<div class="markersLayer" data-feedback-toolbar>
		{#each annotations as annotation, index (annotation.id)}
			{@const top = annotation.isFixed ? annotation.y : annotation.y - window.scrollY}
			<button
				type="button"
				class={`marker ${annotation.isMultiSelect ? 'multiSelect' : ''} ${annotation.isFixed ? 'fixed' : ''} enter ${settings.markerClickBehavior === 'delete' && hoveredMarkerId === annotation.id ? 'hovered' : ''}`}
				data-annotation-marker
				style={`left:${annotation.x}%;top:${top}px;background-color:${annotation.isMultiSelect ? '#34c759' : settings.annotationColor};`}
				onmouseenter={() => setMarkerHover(annotation)}
				onmouseleave={() => setMarkerHover(null)}
				onclick={(event) => {
					event.stopPropagation();
					if (settings.markerClickBehavior === 'delete') {
						removeAnnotationById(annotation.id);
						return;
					}
					startEdit(annotation);
				}}
			>
				{#if settings.markerClickBehavior === 'delete' && hoveredMarkerId === annotation.id}
					<IconClose size={annotation.isMultiSelect ? 12 : 10} />
				{:else if settings.markerClickBehavior === 'delete'}
					<IconEdit size={annotation.isMultiSelect ? 14 : 12} />
				{:else}
					<span>{index + 1}</span>
				{/if}

				{#if hoveredMarkerId === annotation.id}
					<div
						class={`markerTooltip ${!isDarkMode ? 'light' : ''} enter`}
						style={getMarkerTooltipStyle(annotation)}
					>
						{#if annotation.selectedText}
							<span class="markerQuote"
								>&ldquo;{annotation.selectedText.slice(0, 40)}{annotation.selectedText.length > 40
									? '...'
									: ''}&rdquo;</span
							>
						{/if}
						<span class="markerNote">{annotation.comment}</span>
					</div>
				{/if}
			</button>
		{/each}
	</div>
{/if}

{#if isActive}
	<div
		class="overlay"
		data-feedback-toolbar
		style={pendingAnnotation || editingAnnotation ? 'z-index:99999;' : undefined}
	>
		{#if hoverInfo && !pendingAnnotation && !isSelectionDragging}
			<div
				class="hoverHighlight enter"
				style={`left:${hoverInfo.rect.x}px;top:${hoverInfo.rect.y}px;width:${hoverInfo.rect.width}px;height:${hoverInfo.rect.height}px;border-color:${settings.annotationColor}80;background-color:${settings.annotationColor}0A;`}
			></div>
		{/if}

		{#if pendingMultiElements.length > 0}
			{#each pendingMultiElements as item (item.path)}
				<div
					class={`singleSelectOutline ${item === pendingMultiElements[pendingMultiElements.length - 1] ? 'enter' : ''}`}
					style={`left:${item.rect.left}px;top:${item.rect.top}px;width:${item.rect.width}px;height:${item.rect.height}px;border-color:${settings.annotationColor}99;background-color:${settings.annotationColor}0D;`}
				></div>
			{/each}
		{/if}

		{#if hoveredMarkerRects.length > 0 && !pendingAnnotation}
			{#each hoveredMarkerRects as rect (`${rect.x}:${rect.y}:${rect.width}:${rect.height}`)}
				<div
					class={`${annotations.find((a) => a.id === hoveredMarkerId)?.isMultiSelect ? 'multiSelectOutline' : 'singleSelectOutline'} enter`}
					style={`left:${rect.x}px;top:${rect.y}px;width:${rect.width}px;height:${rect.height}px;${annotations.find((a) => a.id === hoveredMarkerId)?.isMultiSelect ? '' : `border-color:${settings.annotationColor}99;background-color:${settings.annotationColor}0D;`}`}
				></div>
			{/each}
		{/if}

		{#if hoverInfo && !pendingAnnotation && !isSelectionDragging}
			<div
				class="hoverTooltip enter"
				style={`left:${Math.max(8, Math.min(hoverPosition.x, window.innerWidth - 100))}px;top:${Math.max(hoverPosition.y - 42, 8)}px;`}
			>
				<div class="hoverReactPath">{hoverInfo.path}</div>
				<div class="hoverElementName">{hoverInfo.name}</div>
			</div>
		{/if}

		{#if pendingAnnotation}
			{#if pendingAnnotation.multiSelectElements?.length}
				{#each pendingAnnotation.multiSelectElements.filter( (el) => document.contains(el) ) as el, index (`pending-${index}`)}
					{@const rect = el.getBoundingClientRect()}
					<div
						class={`multiSelectOutline ${pendingExiting ? 'exit' : 'enter'}`}
						style={`left:${rect.left}px;top:${rect.top}px;width:${rect.width}px;height:${rect.height}px;`}
					></div>
				{/each}
			{:else if pendingAnnotation.targetElement && document.contains(pendingAnnotation.targetElement)}
				{@const rect = pendingAnnotation.targetElement.getBoundingClientRect()}
				<div
					class={`singleSelectOutline ${pendingExiting ? 'exit' : 'enter'}`}
					style={`left:${rect.left}px;top:${rect.top}px;width:${rect.width}px;height:${rect.height}px;border-color:${settings.annotationColor}99;background-color:${settings.annotationColor}0D;`}
				></div>
			{:else if pendingAnnotation.boundingBox}
				<div
					class={`${pendingAnnotation.isMultiSelect ? 'multiSelectOutline' : 'singleSelectOutline'} ${pendingExiting ? 'exit' : 'enter'}`}
					style={`left:${pendingAnnotation.boundingBox.x}px;top:${pendingAnnotation.isFixed ? pendingAnnotation.boundingBox.y : pendingAnnotation.boundingBox.y - window.scrollY}px;width:${pendingAnnotation.boundingBox.width}px;height:${pendingAnnotation.boundingBox.height}px;${pendingAnnotation.isMultiSelect ? '' : `border-color:${settings.annotationColor}99;background-color:${settings.annotationColor}0D;`}`}
				></div>
			{/if}

			{@const markerY = pendingAnnotation.isFixed
				? pendingAnnotation.y
				: pendingAnnotation.y - window.scrollY}
			<div
				class={`marker pending ${pendingAnnotation.isMultiSelect ? 'multiSelect' : ''} ${pendingExiting ? 'exit' : 'enter'}`}
				style={`left:${pendingAnnotation.x}%;top:${markerY}px;background-color:${pendingAnnotation.isMultiSelect ? '#34c759' : settings.annotationColor};`}
			>
				<IconPlus size={12} />
			</div>

			<AnnotationPopupCSS
				element={pendingAnnotation.element}
				selectedText={pendingAnnotation.selectedText}
				computedStyles={pendingAnnotation.computedStylesObj}
				placeholder={pendingAnnotation.isMultiSelect
					? 'Feedback for this group of elements...'
					: 'What should change?'}
				accentColor={pendingAnnotation.isMultiSelect ? '#34c759' : settings.annotationColor}
				popupStyle={getPopupStyle(
					pendingAnnotation.x,
					pendingAnnotation.y,
					pendingAnnotation.isFixed
				)}
				allowDelete={false}
				on:submit={(event) => addAnnotation(event.detail.text)}
				on:cancel={cancelPendingAnnotation}
				on:delete={cancelPendingAnnotation}
			/>
		{/if}

		{#if editingAnnotation}
			{#if editingAnnotation.elementBoundingBoxes?.length}
				{#each editingAnnotation.elementBoundingBoxes as bb, index (`edit-${index}`)}
					<div
						class={`multiSelectOutline ${editExiting ? 'exit' : 'enter'}`}
						style={`left:${bb.x}px;top:${editingAnnotation.isFixed ? bb.y : bb.y - window.scrollY}px;width:${bb.width}px;height:${bb.height}px;`}
					></div>
				{/each}
			{:else if editingAnnotation.boundingBox}
				<div
					class={`${editingAnnotation.isMultiSelect ? 'multiSelectOutline' : 'singleSelectOutline'} ${editExiting ? 'exit' : 'enter'}`}
					style={`left:${editingAnnotation.boundingBox.x}px;top:${editingAnnotation.isFixed ? editingAnnotation.boundingBox.y : editingAnnotation.boundingBox.y - window.scrollY}px;width:${editingAnnotation.boundingBox.width}px;height:${editingAnnotation.boundingBox.height}px;${editingAnnotation.isMultiSelect ? '' : `border-color:${settings.annotationColor}99;background-color:${settings.annotationColor}0D;`}`}
				></div>
			{/if}

			<AnnotationPopupCSS
				element={editingAnnotation.element}
				selectedText={editingAnnotation.selectedText}
				initialValue={editingAnnotation.comment}
				submitLabel="Save"
				computedStyles={parseComputedStylesString(editingAnnotation.computedStyles)}
				accentColor={editingAnnotation.isMultiSelect ? '#34c759' : settings.annotationColor}
				popupStyle={getPopupStyle(
					editingAnnotation.x,
					editingAnnotation.y,
					editingAnnotation.isFixed
				)}
				on:submit={(event) => submitEdit(event.detail.text)}
				on:cancel={() => {
					editExiting = true;
					setTimeout(() => {
						editingAnnotation = null;
						editExiting = false;
						hoveredDrawingIdx = null;
						redrawCanvas();
					}, 150);
				}}
				on:delete={() => {
					const id = editingAnnotation?.id;
					editingAnnotation = null;
					editExiting = false;
					if (id) removeAnnotationById(id);
					hoveredDrawingIdx = null;
					redrawCanvas();
				}}
			/>
		{/if}

		{#if isSelectionDragging && dragStart && dragCurrent}
			<div
				class="dragSelection"
				style={`transform:translate(${Math.min(dragStart.x, dragCurrent.x)}px, ${Math.min(dragStart.y, dragCurrent.y)}px);width:${Math.abs(dragCurrent.x - dragStart.x)}px;height:${Math.abs(dragCurrent.y - dragStart.y)}px;`}
			></div>
		{/if}
	</div>
{/if}
