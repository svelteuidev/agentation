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

export {
	identifyElement,
	getElementPath,
	getNearbyText,
	getElementClasses,
	isInShadowDOM,
	getShadowHost,
	closestCrossingShadow
} from './core/element-identification.js';

export { loadAnnotations, saveAnnotations, getStorageKey } from './core/storage.js';
