<script lang="ts" module>
	export type AnnotationPopupCSSProps = {
		element: string;
		timestamp?: string;
		selectedText?: string;
		placeholder?: string;
		initialValue?: string;
		submitLabel?: string;
		accentColor?: string;
		isExiting?: boolean;
		lightMode?: boolean;
		computedStyles?: Record<string, string>;
		popupStyle?: string;
		allowDelete?: boolean;
		onSubmit?: (payload: { text: string }) => void;
		onCancel?: () => void;
		onDelete?: () => void;
	};

	export type AnnotationPopupCSSHandle = {
		shake: () => void;
	};
</script>

<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import type { Attachment } from 'svelte/attachments';
	import { originalSetTimeout } from '../core/freeze-animations.js';
	import { IconTrash } from './icons/index.js';
	import './annotation-popup.scss';

	let {
		element,
		timestamp,
		selectedText,
		placeholder = 'What should change?',
		initialValue = '',
		submitLabel = 'Add',
		accentColor = '#3c82f7',
		isExiting = false,
		lightMode = false,
		computedStyles,
		popupStyle = '',
		allowDelete = true,
		onSubmit,
		onCancel,
		onDelete
	}: AnnotationPopupCSSProps = $props();

	let text = $state('');
	let isShaking = $state(false);
	let animState = $state<'initial' | 'enter' | 'entered' | 'exit'>('initial');
	let isExitActive = $derived(isExiting || animState === 'exit');
	let isFocused = $state(false);
	let isStylesExpanded = $state(false);
	let textareaRef: HTMLTextAreaElement | null = null;
	let cancelTimer: ReturnType<typeof setTimeout> | null = null;
	let shakeTimer: ReturnType<typeof setTimeout> | null = null;

	onMount(() => {
		text = initialValue;

		const enterTimer = originalSetTimeout(() => {
			animState = 'enter';
		}, 0);
		const enteredTimer = originalSetTimeout(() => {
			animState = 'entered';
		}, 200);
		const focusTimer = originalSetTimeout(() => {
			if (!textareaRef) return;
			textareaRef.focus();
			textareaRef.selectionStart = textareaRef.selectionEnd = textareaRef.value.length;
			textareaRef.scrollTop = textareaRef.scrollHeight;
		}, 50);

		return () => {
			clearTimeout(enterTimer);
			clearTimeout(enteredTimer);
			clearTimeout(focusTimer);
		};
	});

	onDestroy(() => {
		if (cancelTimer) clearTimeout(cancelTimer);
		if (shakeTimer) clearTimeout(shakeTimer);
	});

	export function shake() {
		if (shakeTimer) clearTimeout(shakeTimer);
		isShaking = true;
		shakeTimer = originalSetTimeout(() => {
			isShaking = false;
			textareaRef?.focus();
		}, 250);
	}

	function handleCancel() {
		animState = 'exit';
		cancelTimer = originalSetTimeout(() => {
			onCancel?.();
		}, 150);
	}

	function handleSubmit() {
		const trimmed = text.trim();
		if (!trimmed) return;
		onSubmit?.({ text: trimmed });
	}

	function handleKeyDown(e: KeyboardEvent) {
		if (e.key === 'Enter' && !e.shiftKey) {
			e.preventDefault();
			handleSubmit();
		}
		if (e.key === 'Escape') {
			handleCancel();
		}
	}

	const popupClassName = $derived(
		[
			'popup',
			lightMode ? 'light' : '',
			animState === 'enter' ? 'enter' : '',
			animState === 'entered' ? 'entered' : '',
			isExitActive ? 'exit' : '',
			isShaking ? 'shake' : ''
		]
			.filter(Boolean)
			.join(' ')
	);

	const captureTextarea: Attachment<HTMLTextAreaElement> = (node) => {
		textareaRef = node;

		return () => {
			if (textareaRef === node) textareaRef = null;
		};
	};
</script>

<div
	class={popupClassName}
	data-annotation-popup
	role="dialog"
	aria-label="Annotation editor"
	tabindex="-1"
	style={popupStyle}
	onpointerdown={(e) => e.stopPropagation()}
>
	<div class="header">
		{#if computedStyles && Object.keys(computedStyles).length > 0}
			<button
				type="button"
				class="headerToggle"
				onclick={() => {
					const wasExpanded = isStylesExpanded;
					isStylesExpanded = !isStylesExpanded;
					if (wasExpanded) originalSetTimeout(() => textareaRef?.focus(), 0);
				}}
			>
				<svg
					class="chevron {isStylesExpanded ? 'expanded' : ''}"
					width="14"
					height="14"
					viewBox="0 0 14 14"
					fill="none"
				>
					<path
						d="M5.5 10.25L9 7.25L5.75 4"
						stroke="currentColor"
						stroke-width="1.5"
						stroke-linecap="round"
						stroke-linejoin="round"
					/>
				</svg>
				<span class="element">{element}</span>
			</button>
		{:else}
			<span class="element">{element}</span>
		{/if}
		{#if timestamp}
			<span class="timestamp">{timestamp}</span>
		{/if}
	</div>

	{#if computedStyles && Object.keys(computedStyles).length > 0}
		<div class="stylesWrapper {isStylesExpanded ? 'expanded' : ''}">
			<div class="stylesInner">
				<div class="stylesBlock">
					{#each Object.entries(computedStyles) as [key, value] (key)}
						<div class="styleLine">
							<span class="styleProperty">{key.replace(/([A-Z])/g, '-$1').toLowerCase()}</span>
							: <span class="styleValue">{value}</span>;
						</div>
					{/each}
				</div>
			</div>
		</div>
	{/if}

	{#if selectedText}
		<div class="quote">
			&ldquo;{selectedText.slice(0, 80)}{selectedText.length > 80 ? '...' : ''}&rdquo;
		</div>
	{/if}

	<textarea
		{@attach captureTextarea}
		class="textarea"
		style={`border-color: ${isFocused ? accentColor : ''}`}
		{placeholder}
		rows="2"
		bind:value={text}
		onkeydown={handleKeyDown}
		onfocus={() => (isFocused = true)}
		onblur={() => (isFocused = false)}
	></textarea>

	<div class="actions">
		{#if allowDelete}
			<div class="deleteWrapper">
				<button
					type="button"
					class="deleteButton"
					onclick={() => onDelete?.()}
					aria-label="Delete annotation"
				>
					<IconTrash size={22} />
				</button>
			</div>
		{/if}
		<button type="button" class="cancel" onclick={handleCancel}>Cancel</button>
		<button
			type="button"
			class="submit"
			style={`background-color:${accentColor};opacity:${text.trim() ? 1 : 0.4};`}
			onclick={handleSubmit}
			disabled={!text.trim()}
		>
			{submitLabel}
		</button>
	</div>
</div>
