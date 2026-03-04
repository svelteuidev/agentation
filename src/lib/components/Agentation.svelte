<script lang="ts">
	import PageFeedbackToolbarCSS from './PageFeedbackToolbarCSS.svelte';
	import type { PageFeedbackToolbarCSSProps } from './PageFeedbackToolbarCSS.svelte';

	let props: PageFeedbackToolbarCSSProps = $props();
</script>

<PageFeedbackToolbarCSS {...props} />
