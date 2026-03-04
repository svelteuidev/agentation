<script lang="ts">
	import { onMount } from 'svelte';
	import { Agentation } from '../lib/index.js';

	let mounted = false;
	onMount(() => {
		mounted = true;
	});
</script>

<div class="surface" data-testid="parity-surface">
	<header class="topbar" data-testid="topbar-sticky">
		<div class="dots"><span></span><span></span><span></span></div>
		<div class="url">localhost:3000</div>
	</header>

	<div class="layout">
		<aside class="sidebar" data-testid="sidebar-fixed">
			<div class="slot"></div>
			<div class="slot"></div>
			<div class="slot"></div>
			<div class="slot"></div>
		</aside>

		<main class="content">
			<section class="hero card" data-testid="hero">
				<div class="hero-title">Benji's Dashboard</div>
				<button class="cta" data-testid="hero-add">+</button>
			</section>

			<section class="row" data-testid="metrics-row">
				<article class="card metric" data-testid="metric-1">
					<div class="line w40"></div>
					<div class="pill w35"></div>
				</article>
				<article class="card metric" data-testid="metric-2">
					<div class="line w45"></div>
					<div class="pill w30"></div>
				</article>
				<article class="card metric" data-testid="metric-3">
					<div class="line w35"></div>
					<div class="pill w25"></div>
				</article>
			</section>

			<section class="panel" data-testid="interactive-panel">
				<div class="panel-head">
					<div class="line w25"></div>
					<div class="line w18"></div>
					<div class="line w15"></div>
				</div>
				<div class="panel-row">
					<button data-testid="action-primary">Run checks</button>
					<button data-testid="action-secondary">Open logs</button>
					<label><input type="checkbox" checked /> Enable beta</label>
				</div>
			</section>

			<section class="panel table" data-testid="table-panel">
				<div class="table-row" data-testid="table-row-1">
					<span class="line w22"></span><span class="line w18"></span><span class="pill w10"></span>
				</div>
				<div class="table-row" data-testid="table-row-2">
					<span class="line w20"></span><span class="line w15"></span><span class="pill w12"></span>
				</div>
				<div class="table-row" data-testid="table-row-3">
					<span class="line w16"></span><span class="line w18"></span><span class="pill w14"></span>
				</div>
			</section>

			<section class="animation panel" data-testid="animation-target">
				<div class="glow"></div>
			</section>

			<section class="overlay-test" data-testid="overlay-test">
				<div class="layer a">Layer A</div>
				<div class="layer b">Layer B</div>
			</section>

			<section class="long-copy panel" data-testid="text-selection-target">
				<h2>Long Scroll Content</h2>
				<p>
					Select parts of this paragraph to verify text-selection annotation behavior and popup
					placement across long scrolled pages.
				</p>
			</section>

			{#each Array.from({ length: 8 }, (_, i) => i + 1) as n (n)}
				<section class="panel filler" data-testid={`filler-${n}`}>
					<div class="line w30"></div>
					<div class="line w50"></div>
				</section>
			{/each}
		</main>
	</div>
</div>

{#if mounted}
	<Agentation />
{/if}

<style>
	:global(body) {
		background: #efefef;
	}
	.surface {
		max-width: 1080px;
		margin: 24px auto 80px;
		background: #f5f5f5;
		border: 1px solid #d7d7d7;
		border-radius: 24px;
		overflow: hidden;
		box-shadow: 0 16px 40px rgba(0, 0, 0, 0.08);
	}
	.topbar {
		position: sticky;
		top: 0;
		z-index: 20;
		display: flex;
		align-items: center;
		gap: 16px;
		padding: 18px 20px;
		background: #ececec;
		border-bottom: 1px solid #ddd;
	}
	.dots {
		display: flex;
		gap: 8px;
	}
	.dots span {
		width: 16px;
		height: 16px;
		border-radius: 999px;
		background: #ddd;
	}
	.url {
		flex: 1;
		background: #e1e1e1;
		border-radius: 12px;
		padding: 6px 16px;
		color: #909090;
		font-size: 34px;
		line-height: 1;
		transform: scale(0.35);
		transform-origin: left center;
	}
	.layout {
		display: grid;
		grid-template-columns: 88px 1fr;
		min-height: 1400px;
	}
	.sidebar {
		position: sticky;
		top: 78px;
		height: calc(100vh - 110px);
		padding: 24px 14px;
		display: grid;
		gap: 16px;
		background: #ececec;
		border-right: 1px solid #dcdcdc;
	}
	.slot {
		height: 32px;
		border-radius: 10px;
		background: #d7d7d7;
	}
	.content {
		padding: 22px 26px 60px;
		display: grid;
		gap: 16px;
	}
	.card,
	.panel {
		background: #f2f2f2;
		border: 1px solid #dfdfdf;
		border-radius: 14px;
		padding: 14px;
	}
	.hero {
		display: flex;
		justify-content: space-between;
		align-items: center;
	}
	.hero-title {
		color: #767676;
		font-size: 16px;
		font-weight: 600;
	}
	.cta {
		width: 78px;
		height: 42px;
		border-radius: 12px;
		border: none;
		font-size: 32px;
		line-height: 1;
		background: #dedede;
		color: #444;
	}
	.row {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 12px;
	}
	.metric {
		height: 82px;
	}
	.panel-head,
	.panel-row,
	.table-row {
		display: flex;
		align-items: center;
		gap: 12px;
	}
	.panel-row {
		margin-top: 10px;
	}
	.table-row {
		padding: 12px 0;
		border-bottom: 1px solid #e2e2e2;
	}
	.table-row:last-child {
		border-bottom: 0;
	}
	button,
	input {
		border: 1px solid #d2d2d2;
		border-radius: 9px;
		background: #ededed;
		padding: 7px 10px;
		color: #5e5e5e;
	}
	label {
		display: flex;
		align-items: center;
		gap: 8px;
		color: #7a7a7a;
	}
	.line,
	.pill {
		display: block;
		height: 12px;
		border-radius: 999px;
		background: #dcdcdc;
	}
	.pill {
		height: 18px;
	}
	.w10 {
		width: 10%;
	}
	.w12 {
		width: 12%;
	}
	.w14 {
		width: 14%;
	}
	.w15 {
		width: 15%;
	}
	.w16 {
		width: 16%;
	}
	.w18 {
		width: 18%;
	}
	.w20 {
		width: 20%;
	}
	.w22 {
		width: 22%;
	}
	.w25 {
		width: 25%;
	}
	.w30 {
		width: 30%;
	}
	.w35 {
		width: 35%;
	}
	.w40 {
		width: 40%;
	}
	.w45 {
		width: 45%;
	}
	.w50 {
		width: 50%;
	}
	.animation .glow {
		height: 70px;
		border-radius: 12px;
		background: linear-gradient(90deg, #dadada, #f1f1f1);
		animation: pulse 2.2s ease-in-out infinite;
	}
	@keyframes pulse {
		0%,
		100% {
			transform: scale(1);
			opacity: 0.65;
		}
		50% {
			transform: scale(1.02);
			opacity: 1;
		}
	}
	.overlay-test {
		position: relative;
		height: 120px;
	}
	.layer {
		position: absolute;
		inset: 20px auto auto 20px;
		padding: 12px 14px;
		border-radius: 10px;
		background: #dcdcdc;
		color: #666;
	}
	.layer.b {
		left: 170px;
		top: 32px;
		z-index: 4;
		background: #cfcfcf;
	}
	.long-copy h2 {
		margin: 0 0 8px;
		font-size: 16px;
		color: #6b6b6b;
	}
	.long-copy p {
		margin: 0;
		color: #868686;
		line-height: 1.6;
	}
	.filler {
		height: 120px;
		display: grid;
		align-content: center;
		gap: 12px;
	}
	@media (max-width: 900px) {
		.layout {
			grid-template-columns: 1fr;
		}
		.sidebar {
			display: none;
		}
		.row {
			grid-template-columns: 1fr;
		}
	}
</style>
