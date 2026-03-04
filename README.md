# agentation-svelte

Svelte port of Agentation: a floating annotation toolbar for AI coding workflows.

## Install

```bash
bun add -D agentation-svelte
# or npm i -D agentation-svelte
```

## Usage

```svelte
<script lang="ts">
	import { Agentation } from 'agentation-svelte';
</script>

<main>Your app</main>
<Agentation />
```

## Props

- `onAnnotationAdd(annotation)`
- `onAnnotationDelete(annotation)`
- `onAnnotationUpdate(annotation)`
- `onAnnotationsClear(annotations)`
- `onCopy(markdown)`
- `onSubmit(output, annotations)`
- `copyToClipboard` (default `true`)
- `endpoint` (Agentation MCP HTTP URL)
- `sessionId`
- `onSessionCreated(sessionId)`
- `webhookUrl`
- `enableDemoMode`
- `demoAnnotations`
- `demoDelay`

## Exports

- `Agentation`
- `PageFeedbackToolbarCSS`
- `AnnotationPopupCSS`
- `type Annotation`
- DOM/storage helpers from `core/element-identification` and `core/storage`

## Notes

- Modern desktop browsers only.
- `reactComponents` metadata is intentionally removed in this Svelte package.
- Draw-mode parity is not included in this version.
