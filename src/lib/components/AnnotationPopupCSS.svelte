<script lang="ts">
	import { createEventDispatcher, onMount } from 'svelte';

	const dispatch = createEventDispatcher<{
		submit: { text: string };
		cancel: void;
		delete: void;
	}>();

	let {
		element,
		selectedText,
		placeholder = 'What should change?',
		initialValue = '',
		submitLabel = 'Add',
		accentColor = '#3c82f7'
	}: {
		element: string;
		selectedText?: string;
		placeholder?: string;
		initialValue?: string;
		submitLabel?: string;
		accentColor?: string;
	} = $props();

	let text = $state(initialValue);
	let textareaEl: HTMLTextAreaElement | null = null;

	onMount(() => {
		textareaEl?.focus();
	});

	function handleSubmit() {
		const trimmed = text.trim();
		if (!trimmed) return;
		dispatch('submit', { text: trimmed });
	}

	function handleKeyDown(event: KeyboardEvent) {
		if (event.key === 'Escape') {
			dispatch('cancel');
			return;
		}
		if (event.key === 'Enter' && !event.shiftKey) {
			event.preventDefault();
			handleSubmit();
		}
	}
</script>

<div class="popup" onmousedown={(event) => event.stopPropagation()}>
	<div class="header">{element}</div>
	{#if selectedText}
		<div class="quote">"{selectedText.slice(0, 80)}{selectedText.length > 80 ? '...' : ''}"</div>
	{/if}
	<textarea
		bind:this={textareaEl}
		bind:value={text}
		class="textarea"
		style={`border-color: ${accentColor};`}
		rows="3"
		{placeholder}
		onkeydown={handleKeyDown}
	></textarea>
	<div class="actions">
		<button type="button" class="danger" onclick={() => dispatch('delete')}>Delete</button>
		<button type="button" onclick={() => dispatch('cancel')}>Cancel</button>
		<button type="button" class="primary" onclick={handleSubmit}>{submitLabel}</button>
	</div>
</div>

<style>
	.popup {
		position: fixed;
		z-index: 100030;
		right: 16px;
		bottom: 88px;
		width: 320px;
		border-radius: 12px;
		background: #1f1f1f;
		color: #fff;
		border: 1px solid #393939;
		box-shadow: 0 10px 40px rgba(0, 0, 0, 0.32);
		padding: 12px;
	}

	.header {
		font-size: 13px;
		font-weight: 600;
		margin-bottom: 8px;
	}

	.quote {
		font-size: 12px;
		color: #c1c1c1;
		margin-bottom: 8px;
	}

	.textarea {
		width: 100%;
		resize: vertical;
		min-height: 70px;
		border-radius: 8px;
		border: 1px solid #4d4d4d;
		background: #121212;
		color: #fff;
		padding: 8px;
		outline: none;
	}

	.actions {
		margin-top: 10px;
		display: flex;
		gap: 8px;
		justify-content: flex-end;
	}

	button {
		border-radius: 8px;
		border: 1px solid #404040;
		background: #2a2a2a;
		color: #fff;
		padding: 6px 10px;
		cursor: pointer;
		font-size: 12px;
	}

	.primary {
		background: #3c82f7;
		border-color: #3c82f7;
	}

	.danger {
		margin-right: auto;
		background: #3a1a1a;
		border-color: #6a2828;
	}
</style>
