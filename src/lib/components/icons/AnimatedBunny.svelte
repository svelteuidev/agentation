<script lang="ts">
	export let size = 20;
	export let color = '#4C74FF';
</script>

<svg width={size} height={size} viewBox="0 0 28 28" fill="none" aria-hidden="true">
	<circle cx="14" cy="16" r="8" fill={color} fill-opacity="0.12" />
	<path d="M9 8V2M19 8V2" stroke={color} stroke-width="2" stroke-linecap="round" />
	<circle cx="11" cy="16" r="1.2" fill={color} />
	<circle cx="17" cy="16" r="1.2" fill={color} />
	<path
		d="M11 20C12 21 13 21.5 14 21.5C15 21.5 16 21 17 20"
		stroke={color}
		stroke-width="1.4"
		stroke-linecap="round"
	/>
</svg>
