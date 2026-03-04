<script lang="ts">
	import IconSendArrow from './IconSendArrow.svelte';
	export let size = 24;
	export let sent = false;
</script>

<IconSendArrow {size} state={sent ? 'sent' : 'idle'} />
