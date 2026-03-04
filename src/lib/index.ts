import Agentation from './components/Agentation.svelte';
import PageFeedbackToolbarCSS from './components/PageFeedbackToolbarCSS.svelte';
import AnnotationPopupCSS from './components/AnnotationPopupCSS.svelte';

export { Agentation, PageFeedbackToolbarCSS, AnnotationPopupCSS };

export type {
	Annotation,
	AnnotationIntent,
	AnnotationSeverity,
	AnnotationStatus,
	Session,
	SessionStatus,
	SessionWithAnnotations,
	ThreadMessage
} from './types.js';

export type {
	DemoAnnotation,
	AgentationProps,
	PageFeedbackToolbarCSSProps
} from './components/PageFeedbackToolbarCSS.svelte';

export type {
	AnnotationPopupCSSProps,
	AnnotationPopupCSSHandle
} from './components/AnnotationPopupCSS.svelte';

export * from './components/icons/index.js';

export {
	identifyElement,
	identifyAnimationElement,
	getElementPath,
	getNearbyText,
	getElementClasses,
	deepElementFromPoint,
	isInShadowDOM,
	getShadowHost,
	closestCrossingShadow,
	getNearbyElements,
	getComputedStylesSnapshot,
	getDetailedComputedStyles,
	getForensicComputedStyles,
	parseComputedStylesString,
	getAccessibilityInfo,
	getFullElementPath
} from './core/element-identification.js';

export {
	loadAnnotations,
	saveAnnotations,
	getStorageKey,
	clearAnnotations,
	loadAllAnnotations,
	saveAnnotationsWithSyncMarker,
	getUnsyncedAnnotations,
	clearSyncMarkers,
	getSessionStorageKey,
	loadSessionId,
	saveSessionId,
	clearSessionId
} from './core/storage.js';

export {
	listSessions,
	createSession,
	getSession,
	syncAnnotation,
	updateAnnotation,
	deleteAnnotation,
	requestAction
} from './core/sync.js';
