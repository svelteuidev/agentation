<script lang="ts">
	import { onMount } from 'svelte';
	import { Agentation } from '../lib/index.js';

	let mounted = false;

	onMount(() => {
		mounted = true;
	});
</script>

<main class="page">
	<header class="hero">
		<div>
			<p class="eyebrow">Agentation Svelte Demo</p>
			<h1>Interactive Test Surface</h1>
			<p>
				Use the floating toolbar to annotate cards, controls, forms, text, tables, and animated
				elements.
			</p>
		</div>
		<div class="hero-actions">
			<button class="primary">Ship Changes</button>
			<button>Preview Build</button>
		</div>
	</header>

	<section class="grid">
		<article class="card">
			<h2>Design Review</h2>
			<p>Highlight spacing, typography, or visual hierarchy issues.</p>
			<div class="chips">
				<span>layout</span>
				<span>copy</span>
				<span>contrast</span>
			</div>
		</article>

		<article class="card">
			<h2>Interactive Controls</h2>
			<div class="row">
				<label class="toggle">
					<input type="checkbox" checked />
					Enable Beta
				</label>
				<label>
					Stage
					<select>
						<option>Development</option>
						<option>Staging</option>
						<option>Production</option>
					</select>
				</label>
			</div>
			<div class="row">
				<button>Run checks</button>
				<button class="ghost">Open logs</button>
			</div>
		</article>

		<article class="card">
			<h2>Animated Target</h2>
			<p>Try freeze mode while this animation is running.</p>
			<div class="pulse"></div>
		</article>
	</section>

	<section class="panel">
		<h2>Feedback Form</h2>
		<div class="form-grid">
			<label>
				Issue title
				<input type="text" placeholder="Button misaligned on tablet" />
			</label>
			<label>
				Severity
				<select>
					<option>Blocking</option>
					<option>Important</option>
					<option>Suggestion</option>
				</select>
			</label>
			<label class="full">
				Description
				<textarea rows="4" placeholder="Describe expected and actual behavior..."></textarea>
			</label>
		</div>
	</section>

	<section class="panel">
		<h2>Table Content</h2>
		<table>
			<thead>
				<tr>
					<th>Feature</th>
					<th>Status</th>
					<th>Owner</th>
				</tr>
			</thead>
			<tbody>
				<tr>
					<td>Toolbar Core</td>
					<td><span class="ok">Done</span></td>
					<td>UI Team</td>
				</tr>
				<tr>
					<td>Webhook Sync</td>
					<td><span class="warn">In Review</span></td>
					<td>Platform</td>
				</tr>
				<tr>
					<td>Draw Mode</td>
					<td><span class="todo">Planned</span></td>
					<td>Next Milestone</td>
				</tr>
			</tbody>
		</table>
	</section>
</main>

{#if mounted}
	<Agentation />
{/if}

<style>
	.page {
		max-width: 1100px;
		margin: 0 auto;
		padding: 2rem 1rem 7rem;
		display: grid;
		gap: 1rem;
		color: #f5f7fb;
	}

	.hero,
	.card,
	.panel {
		border: 1px solid #2a3552;
		border-radius: 14px;
		background: linear-gradient(160deg, #101828, #111f3d);
		padding: 1rem;
	}

	.hero {
		display: flex;
		justify-content: space-between;
		gap: 1rem;
		align-items: flex-end;
	}

	.eyebrow {
		font-size: 0.78rem;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: #95b5ff;
		margin-bottom: 0.4rem;
	}

	.hero h1 {
		font-size: 2rem;
		line-height: 1.1;
		margin: 0 0 0.35rem;
	}

	.hero-actions {
		display: flex;
		gap: 0.5rem;
	}

	.grid {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 1rem;
	}

	h2 {
		margin: 0 0 0.5rem;
		font-size: 1.05rem;
	}

	p {
		color: #c7d2e8;
		margin: 0;
	}

	.row {
		display: flex;
		gap: 0.6rem;
		align-items: center;
		margin-top: 0.7rem;
	}

	.toggle {
		display: flex;
		gap: 0.4rem;
		align-items: center;
	}

	.chips {
		display: flex;
		gap: 0.4rem;
		margin-top: 0.8rem;
	}

	.chips span {
		font-size: 0.72rem;
		padding: 0.2rem 0.5rem;
		border: 1px solid #38518b;
		border-radius: 999px;
		color: #c4d8ff;
	}

	button,
	input,
	select,
	textarea {
		border-radius: 8px;
		border: 1px solid #31477b;
		background: #0e1830;
		color: #eef3ff;
		padding: 0.45rem 0.6rem;
	}

	button {
		cursor: pointer;
	}

	button.primary {
		background: #2f78ff;
		border-color: #2f78ff;
	}

	button.ghost {
		background: transparent;
	}

	.pulse {
		margin-top: 0.75rem;
		height: 54px;
		border-radius: 10px;
		background: linear-gradient(90deg, #295ec5, #58a6ff);
		animation: pulse 2s ease-in-out infinite;
	}

	@keyframes pulse {
		0% {
			transform: scale(1);
			opacity: 0.65;
		}
		50% {
			transform: scale(1.03);
			opacity: 1;
		}
		100% {
			transform: scale(1);
			opacity: 0.65;
		}
	}

	.form-grid {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0.75rem;
	}

	label {
		display: grid;
		gap: 0.35rem;
		font-size: 0.88rem;
		color: #d3e0ff;
	}

	label.full {
		grid-column: 1 / -1;
	}

	table {
		width: 100%;
		border-collapse: collapse;
	}

	th,
	td {
		padding: 0.6rem 0.5rem;
		text-align: left;
		border-bottom: 1px solid #253250;
	}

	.ok,
	.warn,
	.todo {
		padding: 0.12rem 0.45rem;
		border-radius: 999px;
		font-size: 0.76rem;
	}

	.ok {
		background: #113d26;
		color: #7be8ab;
	}

	.warn {
		background: #41360e;
		color: #f8dd72;
	}

	.todo {
		background: #2f2144;
		color: #d4b5ff;
	}

	@media (max-width: 900px) {
		.grid {
			grid-template-columns: 1fr;
		}

		.hero {
			flex-direction: column;
			align-items: flex-start;
		}

		.form-grid {
			grid-template-columns: 1fr;
		}
	}
</style>
