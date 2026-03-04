<script lang="ts">
	export let size = 24;
	export let state: 'idle' | 'sending' | 'sent' | 'failed' = 'idle';
</script>

<svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
	<g
		class="send-arrow-icon"
		class:dim={state === 'sending'}
		class:hide={state !== 'idle' && state !== 'sending'}
	>
		<path
			d="M9.875 14.125L12.3506 19.6951C12.7184 20.5227 13.9091 20.4741 14.2083 19.6193L18.8139 6.46032C19.0907 5.6695 18.3305 4.90933 17.5397 5.18611L4.38072 9.79174C3.52589 10.0909 3.47731 11.2816 4.30494 11.6494L9.875 14.125ZM9.875 14.125L13.375 10.625"
			stroke="currentColor"
			stroke-width="1.5"
			stroke-linecap="round"
			stroke-linejoin="round"
		/>
	</g>
	<g class="send-check-icon" class:show={state === 'sent'}>
		<path
			d="M12 20C7.58172 20 4 16.4182 4 12C4 7.58172 7.58172 4 12 4C16.4182 4 20 7.58172 20 12C20 16.4182 16.4182 20 12 20Z"
			stroke="#22c55e"
			stroke-width="1.5"
			stroke-linecap="round"
			stroke-linejoin="round"
		/>
		<path
			d="M15 10L11 14.25L9.25 12.25"
			stroke="#22c55e"
			stroke-width="1.5"
			stroke-linecap="round"
			stroke-linejoin="round"
		/>
	</g>
	<g class="send-error-icon" class:show={state === 'failed'}>
		<path
			d="M12 20C7.58172 20 4 16.4182 4 12C4 7.58172 7.58172 4 12 4C16.4182 4 20 7.58172 20 12C20 16.4182 16.4182 20 12 20Z"
			stroke="#ef4444"
			stroke-width="1.5"
			stroke-linecap="round"
			stroke-linejoin="round"
		/>
		<path d="M12 8V12" stroke="#ef4444" stroke-width="1.5" stroke-linecap="round" />
		<circle cx="12" cy="15" r="0.5" fill="#ef4444" stroke="#ef4444" stroke-width="1" />
	</g>
</svg>

<style>
	.send-arrow-icon,
	.send-check-icon,
	.send-error-icon {
		transition:
			opacity 0.15s ease,
			transform 0.15s ease;
		transform-origin: center;
	}
	.send-check-icon,
	.send-error-icon {
		opacity: 0;
		transform: scale(0.8);
	}
	.hide {
		opacity: 0;
		transform: scale(0.8);
	}
	.dim {
		opacity: 0.5;
	}
	.show {
		opacity: 1;
		transform: scale(1);
	}
</style>
