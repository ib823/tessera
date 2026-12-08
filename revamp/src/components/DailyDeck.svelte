<script lang="ts">
  /*
   * FORA Daily on the home page: the newest set as a deck of cards that reads
   * in place (docs/daily.md). Swipe on touch, two-finger swipe or drag with a
   * mouse, arrow keys once the deck has focus, or the arrow buttons.
   *
   * Native scroll snapping does the moving, so the deck scrolls without
   * JavaScript too. Reading progress is the per-set list the set's own page
   * keeps on this device (reading-state, DAILY_READ_KEY): a check counts as read once it
   * has been on screen for a moment. The deck resumes at the first unread
   * check, or at the end card once all are read.
   */
  import { onMount } from 'svelte';
  import type { DailyItem, DailySummary } from '../data/daily-sets';
  import type { IssueSummary } from '../lib/issues-loader';
  import { inAppClick, issueHref } from '../lib/link-open';
  import { DAILY_READ_KEY, getDailyRead, markDailyRead } from '../lib/reading-state';

  interface Props {
    daily: DailySummary;
    /** Keeps ids unique when more than one layout is in the DOM. */
    idPrefix: string;
    /** The set is from an earlier day: today's is not up yet. */
    late?: boolean;
    /** Published issues, for the "Go deeper" links. */
    issues?: IssueSummary[];
    onOpenIssue?: (issue: IssueSummary) => void;
  }
  let { daily, idPrefix, late = false, issues = [], onOpenIssue }: Props = $props();

  const READ_EVENT = 'fora:daily-read';
  /** How long a check must stay on screen to count as read. */
  const DWELL_MS = 1200;
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const COUNT_WORDS = ['no', 'one', 'two', 'three', 'four', 'five'];
  const EVIDENCE_BARS = { strong: 3, moderate: 2, limited: 1 } as const;
  const VERDICTS: Record<string, string> = { holds: 'Holds', 'partly holds': 'Partly holds', 'does not hold': "Doesn't hold", unproven: 'Unproven' };

  let items = $derived(daily.items);
  let count = $derived(items.length);
  /** The end card is the last slide. */
  let lastSlide = $derived(count);
  let day = $derived.by(() => {
    const [y, m, d] = daily.date.split('-').map(Number);
    return { weekday: DAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()], d, month: MONTHS[m - 1] };
  });
  let longDate = $derived(`${day.weekday} ${day.d} ${day.month}`);
  let shortDate = $derived(`${day.weekday.slice(0, 3)} ${day.d} ${day.month.slice(0, 3)}`);
  /** About 18 seconds a check, rounded to a friendly figure. */
  function seconds(checks: number): string {
    const total = checks * 18;
    return total < 60 ? `about ${Math.max(10, Math.round(total / 5) * 5)} seconds` : `about ${Math.round(total / 15) * 15} seconds`;
  }
  let titleId = $derived(`${idPrefix}-daily-title`);

  let mounted = $state(false);
  let canShare = $state(false);
  let current = $state(0);
  let read = $state<number[]>([]);
  let dragging = $state(false);
  let copied = $state<number | null>(null);
  let announcement = $state('');

  let readCount = $derived(read.filter((n) => n >= 0 && n < count).length);
  let done = $derived(count > 0 && readCount >= count);
  let state = $derived(done ? 'done' : late ? 'late' : readCount > 0 ? 'started' : 'new');
  let metaTime = $derived(readCount > 0 ? `${seconds(count - readCount)} left` : seconds(count));
  let position = $derived(current >= count ? 'Done' : `${current + 1} of ${count}`);

  let track = $state<HTMLDivElement | null>(null);

  function headline(item: DailyItem): string {
    return item.type === 'claim' ? `“${item.headline}”` : item.headline;
  }
  function verdictTone(verdict: string | undefined): string {
    return verdict === 'holds' ? 'holds' : verdict === 'does not hold' ? 'fails' : 'mixed';
  }
  /** "Department of Statistics Malaysia (DOSM)" reads as "DOSM" on a card. */
  function shortPublisher(publisher: string): string {
    return publisher.match(/\(([A-Z][A-Za-z]{1,11})\)\s*$/)?.[1] ?? publisher;
  }
  function sourceLine(source: DailyItem['sources'][number]): string {
    return `${shortPublisher(source.publisher)}, ${source.title}${source.date ? ` (${source.date.slice(0, 4)})` : ''}`;
  }
  function relatedIssues(item: DailyItem): IssueSummary[] {
    return (item.related ?? []).flatMap((id) => issues.filter((issue) => issue.id === id));
  }

  // --- Reading progress (shared with /daily/{date} on this device) ---
  function loadRead(): number[] {
    return getDailyRead(daily.date, count);
  }
  function markRead(index: number) {
    if (read.includes(index)) return;
    read = [...read, index].sort((a, b) => a - b);
    markDailyRead(daily.date, index);
    window.dispatchEvent(new CustomEvent(READ_EVENT, { detail: { date: daily.date, from: idPrefix } }));
  }

  // --- Moving between slides ---
  function slides(): HTMLElement[] {
    return track ? [...track.querySelectorAll<HTMLElement>(':scope > [data-deck-slide]')] : [];
  }
  function padStart(): number {
    return track ? parseFloat(getComputedStyle(track).paddingLeft) || 0 : 0;
  }
  function reduceMotion(): boolean {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }
  function describe(index: number): string {
    return index >= count ? `End of ${day.weekday}'s set` : `Check ${index + 1} of ${count}: ${items[index].label}`;
  }
  function go(index: number, instant = false) {
    const all = slides();
    if (!track || all.length === 0) return;
    const target = Math.max(0, Math.min(all.length - 1, index));
    track.scrollTo({ left: all[target].offsetLeft - padStart(), behavior: instant || reduceMotion() ? 'auto' : 'smooth' });
    current = target;
    announcement = describe(target);
  }
  function nearest(): number {
    const all = slides();
    if (!track || all.length === 0) return 0;
    if (track.scrollLeft >= track.scrollWidth - track.clientWidth - 2) return all.length - 1;
    const x = track.scrollLeft + padStart();
    let best = 0;
    let distance = Infinity;
    all.forEach((slide, n) => {
      const d = Math.abs(slide.offsetLeft - x);
      if (d < distance) {
        distance = d;
        best = n;
      }
    });
    return best;
  }
  let frame = 0;
  function onScroll() {
    if (frame || dragState) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      current = nearest();
    });
  }
  function onKeyDown(event: KeyboardEvent) {
    if (event.target !== track || event.altKey || event.ctrlKey || event.metaKey) return;
    const next = event.key === 'ArrowRight' ? current + 1
      : event.key === 'ArrowLeft' ? current - 1
      : event.key === 'Home' ? 0
      : event.key === 'End' ? lastSlide
      : null;
    if (next === null) return;
    event.preventDefault();
    go(next);
  }
  function step(direction: 1 | -1) {
    const next = current + direction;
    if (next < 0 || next > lastSlide) return;
    go(next);
  }
  function restart() {
    go(0);
    track?.focus({ preventScroll: true });
  }

  // --- Mouse drag (touch and trackpads scroll natively) ---
  let dragState: { id: number; x: number; y: number; left: number; from: number; moved: boolean } | null = null;
  let suppressClick = false;
  function onPointerDown(event: PointerEvent) {
    if (!track || event.pointerType !== 'mouse' || event.button !== 0) return;
    if ((event.target as HTMLElement).closest('button, input, select, textarea, summary')) return;
    dragState = { id: event.pointerId, x: event.clientX, y: event.clientY, left: track.scrollLeft, from: current, moved: false };
  }
  function onPointerMove(event: PointerEvent) {
    if (!track || !dragState || event.pointerId !== dragState.id) return;
    const dx = event.clientX - dragState.x;
    if (!dragState.moved) {
      if (Math.abs(dx) < 6 || Math.abs(dx) < Math.abs(event.clientY - dragState.y)) return;
      dragState.moved = true;
      dragging = true;
      track.setPointerCapture(event.pointerId);
      window.getSelection()?.removeAllRanges();
    }
    event.preventDefault();
    track.scrollLeft = dragState.left - dx;
  }
  function endDrag(event: PointerEvent, cancelled: boolean) {
    if (!track || !dragState || event.pointerId !== dragState.id) return;
    const { moved, left, from } = dragState;
    dragState = null;
    if (!moved) return;
    if (track.hasPointerCapture(event.pointerId)) track.releasePointerCapture(event.pointerId);
    const travelled = track.scrollLeft - left;
    const threshold = Math.min(80, track.clientWidth * 0.15);
    const target = cancelled || Math.abs(travelled) < threshold ? from : from + Math.sign(travelled);
    suppressClick = !cancelled;
    go(target);
    dragging = false;
  }
  function onClickCapture(event: MouseEvent) {
    if (!suppressClick) return;
    suppressClick = false;
    event.preventDefault();
    event.stopPropagation();
  }

  // --- Share ---
  async function share(item: DailyItem) {
    const url = `${location.origin}${daily.href}#${item.anchor}`;
    try {
      if (typeof navigator.share === 'function') {
        await navigator.share({ title: headline(item), url });
      } else {
        await navigator.clipboard.writeText(url);
        copied = item.index;
        announcement = 'Link copied';
        setTimeout(() => { if (copied === item.index) copied = null; }, 2000);
      }
    } catch {
      // The reader closed the share sheet.
    }
  }

  onMount(() => {
    const el = track;
    if (!el) return;
    mounted = true;
    canShare = typeof navigator.share === 'function' || !!navigator.clipboard?.writeText;
    read = loadRead();

    // Resume at the first unread check, or at the end card once all are read.
    const resume = read.length >= count ? lastSlide : items.findIndex((_, n) => !read.includes(n));
    if (resume > 0) requestAnimationFrame(() => go(resume, true));

    // A check counts as read once most of it has been on screen, with the
    // deck itself in view and the tab visible, for DWELL_MS.
    let deckOnScreen = false;
    const visible = new Set<number>();
    const timers = new Map<number, number>();
    const evaluate = () => {
      const active = deckOnScreen && document.visibilityState === 'visible';
      for (let n = 0; n < count; n += 1) {
        const want = active && visible.has(n) && !read.includes(n);
        if (want && !timers.has(n)) {
          timers.set(n, window.setTimeout(() => {
            timers.delete(n);
            markRead(n);
          }, DWELL_MS));
        } else if (!want && timers.has(n)) {
          clearTimeout(timers.get(n));
          timers.delete(n);
        }
      }
    };
    const observers: IntersectionObserver[] = [];
    if ('IntersectionObserver' in window) {
      const deckObserver = new IntersectionObserver(([entry]) => {
        const needed = Math.min(entry.boundingClientRect.height, window.innerHeight) * 0.5;
        deckOnScreen = entry.isIntersecting && entry.intersectionRect.height >= needed;
        evaluate();
      }, { threshold: [0, 0.25, 0.5, 0.75, 1] });
      deckObserver.observe(el);
      const slideObserver = new IntersectionObserver((entries) => {
        for (const entry of entries) {
          const n = Number((entry.target as HTMLElement).dataset.deckIndex);
          if (entry.intersectionRatio >= 0.6) visible.add(n);
          else visible.delete(n);
        }
        evaluate();
      }, { root: el, threshold: [0, 0.6, 1] });
      el.querySelectorAll('[data-deck-card]').forEach((card) => slideObserver.observe(card));
      observers.push(deckObserver, slideObserver);
    }

    const reload = () => {
      read = loadRead();
      evaluate();
    };
    const onStorage = (event: StorageEvent) => { if (event.key === DAILY_READ_KEY) reload(); };
    const onRead = (event: Event) => { if ((event as CustomEvent).detail?.from !== idPrefix) reload(); };
    document.addEventListener('visibilitychange', evaluate);
    window.addEventListener('storage', onStorage);
    window.addEventListener(READ_EVENT, onRead);
    window.addEventListener('pageshow', reload);
    return () => {
      observers.forEach((observer) => observer.disconnect());
      timers.forEach((timer) => clearTimeout(timer));
      document.removeEventListener('visibilitychange', evaluate);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener(READ_EVENT, onRead);
      window.removeEventListener('pageshow', reload);
      if (frame) cancelAnimationFrame(frame);
    };
  });
</script>

{#snippet typeIcon(type: string)}
  {#if type === 'fact'}
    <svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="6"></circle><path d="m20 20-3.5-3.5"></path></svg>
  {:else if type === 'number'}
    <svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20V11"></path><path d="M10 20V5"></path><path d="M16 20v-7"></path><path d="M21 20H3"></path></svg>
  {:else}
    <svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg>
  {/if}
{/snippet}

<div class="deck" class:deck--ready={mounted} id={`${idPrefix}-daily`} data-daily-deck={daily.date} data-daily-state={state}>
  <header class="deck-head">
    <h2 class="deck-title" id={titleId}><span class="deck-kicker" translate="no">FORA Daily</span> <span class="deck-date" translate="no"><span class="deck-date-long">{longDate}</span><span class="deck-date-short" aria-hidden="true">{shortDate}</span></span></h2>
    <p class="deck-meta" data-deck-meta>
      {#if done}<svg class="deck-tick" aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"></path></svg>All {count} read
      {:else}<span><span class="deck-meta-count">{count} checks{' · '}</span>{metaTime}</span>{/if}
    </p>
    <div class="deck-progress">
      <div class="deck-bars" role="group" aria-label="Checks">
        {#each items as item (item.anchor)}
          <button
            type="button"
            class="deck-bar"
            class:deck-bar--on={item.index <= current}
            class:deck-bar--read={read.includes(item.index)}
            aria-label={`Check ${item.index + 1}: ${item.label}${read.includes(item.index) ? ', read' : ''}`}
            aria-current={item.index === current ? 'true' : undefined}
            tabindex={mounted ? 0 : -1}
            onclick={() => go(item.index)}
          ><span aria-hidden="true"></span></button>
        {/each}
      </div>
      <span class="deck-count" data-deck-count aria-hidden="true">{position}</span>
    </div>
    <div class="deck-arrows">
      <button type="button" class="deck-arrow" aria-label="Previous check" aria-controls={`${idPrefix}-daily-track`} aria-disabled={current <= 0} tabindex={mounted ? 0 : -1} onclick={() => step(-1)}>
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"></polyline></svg>
      </button>
      <button type="button" class="deck-arrow" aria-label="Next check" aria-controls={`${idPrefix}-daily-track`} aria-disabled={current >= lastSlide} tabindex={mounted ? 0 : -1} onclick={() => step(1)}>
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"></polyline></svg>
      </button>
    </div>
  </header>
  {#if late}<p class="deck-note" data-deck-late>Today's set is not up yet. Here is {day.weekday}'s.</p>{/if}

  <div class="deck-viewport" class:deck-viewport--more={current < lastSlide - 1} class:deck-viewport--last={current === lastSlide - 1}>
    <!-- The carousel region takes focus for arrow keys (APG carousel pattern). -->
    <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
    <div
      bind:this={track}
      id={`${idPrefix}-daily-track`}
      class="deck-track"
      class:deck-track--dragging={dragging}
      role="region"
      aria-roledescription="carousel"
      aria-labelledby={titleId}
      tabindex="0"
      onscroll={onScroll}
      onkeydown={onKeyDown}
      onpointerdown={onPointerDown}
      onpointermove={onPointerMove}
      onpointerup={(event) => endDrag(event, false)}
      onpointercancel={(event) => endDrag(event, true)}
      onclickcapture={onClickCapture}
      ondragstart={(event) => { if (dragState) event.preventDefault(); }}
    >
      {#each items as item (item.anchor)}
        <div class="deck-slide" role="group" aria-roledescription="slide" aria-label={`${item.index + 1} of ${count}: ${item.label}`} data-deck-slide>
          <article class={`dcard dcard--${item.type}`} aria-labelledby={`${idPrefix}-daily-${item.anchor}`} data-deck-card data-deck-index={item.index} data-daily-card={item.index}>
            <div class="dcard-top">
              <p class="dcard-kicker">
                <span class={`dcard-pill dcard-pill--${item.type}`}>{@render typeIcon(item.type)}<span>{item.label}</span></span>
                <span class="dcard-where">{item.lens} · {item.place}</span>
              </p>
              {#if mounted && canShare}
                <button type="button" class="dcard-share" aria-label={copied === item.index ? 'Link copied' : 'Share this check'} onclick={() => share(item)}>
                  {#if copied === item.index}
                    <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"></path></svg>
                  {:else}
                    <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"></path><polyline points="16 6 12 2 8 6"></polyline><line x1="12" y1="2" x2="12" y2="15"></line></svg>
                  {/if}
                </button>
              {/if}
            </div>

            {#if item.type === 'number' && item.figure}<p class="dcard-figure" translate="no" class:dcard-figure--long={item.figure.length > 7} class:dcard-figure--longer={item.figure.length > 12}>{item.figure}</p>{/if}
            <h3 class="dcard-title" id={`${idPrefix}-daily-${item.anchor}`}>{headline(item)}</h3>
            {#if item.type === 'number' && item.trend}<p class="dcard-trend">{item.trend}</p>{/if}
            {#if item.type === 'claim' && item.verdict}
              <p class="dcard-verdict-row">
                <span class={`dcard-verdict dcard-verdict--${verdictTone(item.verdict)}`}><span class="sr-only">Verdict: </span>{VERDICTS[item.verdict]}</span>
                {#if item.evidence}
                  <span class="dcard-evidence">{item.evidence[0].toUpperCase() + item.evidence.slice(1)} evidence<span class="dcard-evidence-bars" aria-hidden="true">{#each [1, 2, 3] as n}<span class="dcard-evidence-bar" class:on={n <= EVIDENCE_BARS[item.evidence]}></span>{/each}</span></span>
                {/if}
              </p>
            {/if}

            <p class="dcard-body">{item.body}</p>
            {#if item.type === 'claim' && item.counterpoint}
              <div class="dcard-consider"><p class="dcard-label">But consider</p><p>{item.counterpoint}</p></div>
            {/if}
            {#if item.type === 'number' && item.reasons && item.reasons.length > 0}
              <div class="dcard-reasons"><p class="dcard-label">Possible reasons, not proven</p><ol>{#each item.reasons as reason}<li>{reason}</li>{/each}</ol></div>
            {/if}
            {#if item.angle}
              <div class="dcard-angle"><p class="dcard-label">Your angle</p><p>{item.angle}</p></div>
            {/if}

            <div class="dcard-foot">
              {#each relatedIssues(item) as issue (issue.id)}
                <a class="dcard-related" href={issueHref(issue.id)} onclick={inAppClick(() => onOpenIssue?.(issue))}><span class="dcard-label">Go deeper · related issue</span><span class="dcard-related-title">{issue.headline}</span></a>
              {/each}
              <div class="dcard-sources">
                <span class="dcard-source-tag" aria-hidden="true">{item.sources.length > 1 ? 'Sources' : 'Source'}</span>
                <ul aria-label="Sources">
                  {#each item.sources as source (source.url + source.title)}
                    <li><a href={source.url} rel="noopener noreferrer" title={`${source.publisher}, ${source.title}`}>{sourceLine(source)}</a>{#if !source.primary}<span class="dcard-see-also"> (see also)</span>{/if}</li>
                  {/each}
                </ul>
              </div>
            </div>
          </article>
        </div>
      {/each}
      <div class="deck-slide" role="group" aria-roledescription="slide" aria-label={`End of ${day.weekday}'s set`} data-deck-slide>
        <section class="dcard dcard--end" aria-labelledby={`${idPrefix}-daily-end`} data-deck-end>
          <svg class="dcard-end-mark" aria-hidden="true" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><path d="m8 12.5 2.75 2.75L16.5 9.5"></path></svg>
          <h3 class="dcard-title" id={`${idPrefix}-daily-end`}>That's {day.weekday}'s {COUNT_WORDS[count] ?? count}.</h3>
          <p class="dcard-body">{late ? "Today's set is on its way." : 'The next set arrives tomorrow from 6:30am, Malaysia time.'} Daily checks never send notifications.</p>
          <div class="dcard-end-actions">
            <a class="dcard-end-link" href="/daily/archive">Past daily checks <span aria-hidden="true">→</span></a>
            {#if mounted}<button type="button" class="dcard-end-again" onclick={restart}>Back to the first check</button>{/if}
          </div>
        </section>
      </div>
    </div>
  </div>
  <p class="sr-only" aria-live="polite" data-deck-announce>{announcement}</p>
</div>

<style>
  /* Sizes follow TodayView's breakpoints: a full-width deck that bleeds to
     the screen edges up to 1100px, the right-hand column above it. */
  .deck { --deck-gutter:16px; --deck-gap:12px; --deck-card:calc(100% - 44px); min-width:0; }

  .deck-head { display:grid; grid-template-columns:minmax(0, 1fr) auto; grid-template-areas:"title arrows" "progress meta"; align-items:center; gap:8px 12px; margin-bottom:12px; }
  .deck-title { grid-area:title; display:flex; flex-direction:column; gap:1px; min-width:0; margin:0; }
  .deck-kicker { font:700 .75rem/1.6 var(--fora-sans); text-transform:uppercase; letter-spacing:.08em; color:var(--fora-brand); }
  .deck-date { font:700 1.25rem/1.2 var(--fora-serif); letter-spacing:-.01em; color:var(--fora-ink); }
  .deck-meta { grid-area:meta; justify-self:end; display:flex; align-items:center; gap:6px; margin:0; font:.75rem/1.5 var(--fora-sans); color:var(--fora-muted); white-space:nowrap; }
  .deck-meta-count { display:none; }
  .deck-date-short { display:none; }
  .deck-tick { color:var(--fora-brand); flex:none; }
  .deck[data-daily-state='done'] .deck-meta { color:var(--fora-ink-2); font-weight:600; }
  .deck-progress { grid-area:progress; display:flex; align-items:center; gap:12px; min-width:0; }
  .deck-bars { display:flex; flex:1; max-width:200px; gap:4px; }
  .deck-bar { flex:1; min-width:24px; height:24px; padding:0; border:0; background:none; cursor:pointer; display:flex; align-items:center; touch-action:manipulation; }
  .deck-bar span { display:block; width:100%; height:4px; border-radius:2px; background:var(--fora-rule); transition:background-color 200ms ease, opacity 200ms ease, transform 200ms ease; }
  .deck-bar--read span { background:var(--fora-brand); opacity:.35; }
  .deck-bar--on span { background:var(--fora-brand); opacity:1; }
  .deck-bar[aria-current='true'] span { transform:scaleY(1.5); }
  .deck-count { flex:none; font:600 .75rem/1 var(--fora-sans); font-variant-numeric:tabular-nums; color:var(--fora-muted); }
  .deck-arrows { grid-area:arrows; display:flex; gap:8px; }
  .deck-arrow { display:flex; align-items:center; justify-content:center; width:44px; height:44px; padding:0; border:1px solid var(--fora-rule); border-radius:999px; background:var(--fora-surface); color:var(--fora-ink-2); cursor:pointer; transition:background-color 150ms ease, border-color 150ms ease, opacity 150ms ease; touch-action:manipulation; }
  .deck-arrow[aria-disabled='true'] { opacity:.38; cursor:default; }
  .deck:not(.deck--ready) .deck-arrow, .deck:not(.deck--ready) .deck-bar { visibility:hidden; }
  @media (hover:hover) and (pointer:fine) {
    .deck-arrow:not([aria-disabled='true']):hover { border-color:var(--fora-control-edge); color:var(--fora-ink); }
    .deck-bar:not(.deck-bar--on):hover span { background:var(--fora-brand); opacity:.6; }
    .deck-bar--on:hover span { background:var(--fora-brand-strong); }
  }
  .deck-note { margin:-4px 0 12px; font:.8125rem/1.5 var(--fora-sans); color:var(--fora-ink-2); }

  .deck-viewport { position:relative; }
  .deck-track { position:relative; z-index:1; display:flex; gap:var(--deck-gap); margin:0 calc(-1 * var(--deck-gutter)); padding:2px var(--deck-gutter) 6px; overflow-x:auto; overflow-y:hidden; scroll-snap-type:x mandatory; scroll-padding-inline:var(--deck-gutter); overscroll-behavior-x:contain; scrollbar-width:none; -webkit-overflow-scrolling:touch; }
  .deck-track::-webkit-scrollbar { display:none; }
  /* Room after the end card, so it rests where every other card rests. */
  .deck-track::after { content:''; flex:0 0 max(0px, calc(100% - var(--deck-card) - var(--deck-gap))); }
  .deck-track:focus-visible { outline-offset:-3px; border-radius:var(--fora-radius-card); }
  .deck-track--dragging { scroll-snap-type:none; cursor:grabbing; user-select:none; -webkit-user-select:none; }
  .deck-track--dragging * { pointer-events:none; }
  @media (hover:hover) and (pointer:fine) { .deck-track { cursor:grab; } .deck-track a, .deck-track button { cursor:pointer; } }
  .deck-slide { flex:0 0 var(--deck-card); min-width:0; display:flex; scroll-snap-align:start; scroll-snap-stop:always; }

  .dcard { flex:1; min-width:0; display:flex; flex-direction:column; padding:18px 20px 16px; border:1px solid var(--fora-rule); border-radius:var(--fora-radius-card); background:var(--fora-surface); }
  .dcard-top { display:flex; align-items:flex-start; justify-content:space-between; gap:8px; min-height:40px; }
  .dcard-kicker { display:flex; flex-wrap:wrap; align-items:center; gap:6px 10px; margin:0; padding-top:4px; min-width:0; }
  .dcard-pill { display:inline-flex; align-items:center; gap:6px; padding:4px 10px; border-radius:999px; font:600 .8125rem/1.4 var(--fora-sans); white-space:nowrap; }
  .dcard-pill--fact { background:var(--card-fact-bg, var(--fora-brand-tint)); color:var(--card-fact-color, var(--fora-brand)); }
  .dcard-pill--number { background:var(--fora-brand-tint); color:var(--fora-brand-strong); }
  .dcard-pill--claim { background:var(--card-reframe-bg, var(--fora-sponsored)); color:var(--card-reframe-color, var(--fora-ink)); }
  .dcard-where { font:600 .75rem/1.5 var(--fora-sans); color:var(--fora-muted); }
  .dcard-share { flex:none; display:flex; align-items:center; justify-content:center; width:40px; height:40px; margin-block-start:-2px; margin-inline-end:-6px; padding:0; border:1px solid var(--fora-rule); border-radius:10px; background:var(--fora-surface); color:var(--fora-muted); cursor:pointer; touch-action:manipulation; transition:border-color 150ms ease, color 150ms ease; }
  @media (hover:hover) and (pointer:fine) { .dcard-share:hover { border-color:var(--fora-control-edge); color:var(--fora-ink); } }

  .dcard-figure { margin:12px 0 0; font:700 2.5rem/1 var(--fora-serif); letter-spacing:-.02em; color:var(--fora-brand); overflow-wrap:anywhere; }
  .dcard-title { margin:12px 0 0; font:700 1.25rem/1.25 var(--fora-serif); letter-spacing:-.01em; color:var(--fora-ink); overflow-wrap:break-word; }
  .dcard-figure--long { font-size:2rem; }
  .dcard-figure--longer { font-size:1.625rem; line-height:1.1; }
  .dcard-figure + .dcard-title { margin-top:8px; font-size:1.125rem; }
  .dcard-trend { margin:6px 0 0; font:.8125rem/1.45 var(--fora-sans); color:var(--fora-muted); }
  .dcard-verdict-row { display:flex; flex-wrap:wrap; align-items:center; gap:6px 14px; margin:12px 0 0; font:600 .8125rem/1.4 var(--fora-sans); }
  .dcard-verdict { padding:3px 10px; border-radius:999px; }
  .dcard-verdict--holds { background:var(--fora-brand-tint); color:var(--fora-brand-strong); }
  .dcard-verdict--fails { background:var(--fora-signal-tint); color:var(--fora-signal); }
  .dcard-verdict--mixed { background:var(--fora-sponsored); color:var(--fora-ink); }
  .dcard-evidence { display:inline-flex; align-items:center; gap:8px; color:var(--fora-ink-2); }
  .dcard-evidence-bars { display:inline-flex; gap:3px; }
  .dcard-evidence-bar { width:5px; height:12px; border-radius:1px; background:var(--fora-rule); }
  .dcard-evidence-bar.on { background:var(--fora-ink-2); }
  .dcard-body { margin:10px 0 0; font:.9375rem/1.55 var(--fora-sans); color:var(--fora-ink-2); }
  .dcard-label { margin:0; font:700 .75rem/1.5 var(--fora-sans); text-transform:uppercase; letter-spacing:.06em; color:var(--fora-brand); }
  .dcard-consider { margin-top:12px; padding-inline-start:12px; border-inline-start:2px solid var(--fora-rule); }
  .dcard-consider p:last-child { margin:2px 0 0; font:.9375rem/1.55 var(--fora-sans); color:var(--fora-ink-2); }
  .dcard-reasons { margin-top:12px; }
  .dcard-reasons ol { list-style:upper-alpha; margin:4px 0 0; padding-inline-start:1.25rem; font:.875rem/1.5 var(--fora-sans); color:var(--fora-ink-2); }
  .dcard-angle { margin-top:12px; padding:10px 12px; border-radius:8px; background:var(--fora-brand-tint); }
  .dcard-angle p:last-child { margin:2px 0 0; font:400 1rem/1.4 var(--fora-serif); color:var(--fora-ink); }

  @supports (text-wrap:pretty) {
    .dcard-title, .dcard-body, .dcard-consider p:last-child, .dcard-angle p:last-child { text-wrap:pretty; }
  }

  .dcard-foot { display:grid; gap:10px; margin-top:auto; padding-top:12px; }
  .dcard-related { display:grid; gap:2px; padding:10px 0 0; border-top:1px solid var(--fora-rule); color:inherit; text-decoration:none; }
  .dcard-related-title { font:700 .9375rem/1.3 var(--fora-serif); color:var(--fora-ink); display:-webkit-box; -webkit-line-clamp:2; line-clamp:2; -webkit-box-orient:vertical; overflow:hidden; }
  @media (hover:hover) and (pointer:fine) { .dcard-related:hover .dcard-related-title { text-decoration:underline; text-underline-offset:3px; } }
  .dcard-sources { padding-top:10px; border-top:1px solid var(--fora-rule); font:.75rem/1.5 var(--fora-sans); color:var(--fora-muted); }
  .dcard-sources ul { display:inline; list-style:none; margin:0; padding:0; }
  .dcard-sources li { display:inline; }
  .dcard-sources li + li::before { content:' · '; color:var(--fora-muted); }
  .dcard-source-tag { margin-inline-end:4px; font-weight:700; color:var(--fora-ink-2); }
  .dcard-sources a { color:var(--fora-brand); text-decoration:underline; text-decoration-thickness:1px; text-underline-offset:2px; }

  .dcard--end { align-items:flex-start; justify-content:center; background:var(--fora-paper); border-style:dashed; }
  .dcard-end-mark { color:var(--fora-brand); }
  .dcard--end .dcard-title { margin-top:12px; }
  .dcard-end-actions { display:flex; flex-wrap:wrap; align-items:center; gap:4px 16px; margin-top:12px; }
  .dcard-end-link, .dcard-end-again { display:inline-flex; align-items:center; gap:6px; min-height:44px; padding:0; border:0; background:none; font:600 .875rem var(--fora-sans); color:var(--fora-brand); text-decoration:none; cursor:pointer; }
  .dcard-end-again { color:var(--fora-ink-2); text-decoration:underline; text-underline-offset:3px; text-decoration-thickness:1px; }
  @media (hover:hover) and (pointer:fine) { .dcard-end-link:hover { text-decoration:underline; text-underline-offset:3px; } }

  /* Tablet: about two and a third cards; the header on one line. */
  @media (min-width:601px) and (max-width:1100px) {
    .deck { --deck-gutter:24px; --deck-gap:16px; --deck-card:max(280px, min(400px, calc((100% - 32px) / 2.3))); }
    .deck-head { grid-template-columns:minmax(0, 1fr) auto auto; grid-template-areas:"title progress arrows" "meta progress arrows"; gap:2px 16px; }
    .deck-title { flex-direction:row; align-items:baseline; flex-wrap:wrap; gap:2px 12px; }
    .deck-meta { justify-self:start; }
    .deck-meta-count { display:inline; }
    .deck-progress { width:min(240px, 30vw); }
    .dcard { padding:20px 22px 16px; }
  }

  /* Desktop: one card at a time in the right-hand column, with the edges of
     the next cards showing underneath, like the issue reader's deck. */
  @media (min-width:1101px) {
    .deck { --deck-gutter:0px; --deck-gap:16px; --deck-card:100%; }
    .deck-head { grid-template-columns:minmax(0, 1fr) auto; grid-template-areas:"title title" "meta meta" "progress arrows"; gap:0 12px; }
    .deck-title { gap:12px; }
    .deck-meta { justify-self:start; margin:4px 0 8px; }
    .deck-meta-count { display:inline; }
    .deck-kicker { display:block; padding-bottom:12px; border-bottom:1px solid var(--fora-ink); color:var(--fora-ink); letter-spacing:.07em; }
    .deck-arrow { width:40px; height:40px; }
    .deck-viewport { padding-bottom:12px; }
    .deck-viewport::before, .deck-viewport::after { content:''; position:absolute; z-index:0; border:1px solid var(--fora-rule); border-radius:var(--fora-radius-card); background:var(--fora-surface); opacity:0; transition:opacity 200ms ease; }
    .deck-viewport::before { inset:12px 12px 0; }
    .deck-viewport::after { inset:6px 6px 6px; }
    .deck-viewport--more::before, .deck-viewport--more::after, .deck-viewport--last::after { opacity:1; }
    .deck-track { padding:0; }
    .deck-track::after { display:none; }
    .dcard { padding:18px 18px 14px; }
  }

  @media (max-width:374px) {
    .deck { --deck-card:calc(100% - 32px); --deck-gap:10px; }
    .dcard { padding:16px 16px 14px; }
    .deck-bar { min-width:20px; }
    .deck-date-long { position:absolute; width:1px; height:1px; overflow:hidden; clip-path:inset(50%); white-space:nowrap; }
    .deck-date-short { display:inline; }
    .dcard-title { font-size:1.125rem; }
    .dcard-figure { font-size:2.125rem; }
  }

  @media (prefers-reduced-motion:reduce) {
    .deck-bar span, .deck-arrow, .deck-viewport::before, .deck-viewport::after { transition:none; }
  }
  @media (forced-colors:active) {
    .deck-bar span { background:GrayText; }
    .deck-bar--on span, .dcard-evidence-bar.on { background:Highlight; }
    .dcard-pill, .dcard-verdict { border:1px solid CanvasText; }
  }
  @media print {
    .deck-progress, .deck-arrows, .dcard-share, .dcard-end-again, .deck-viewport::before, .deck-viewport::after { display:none !important; }
    .deck-track { display:grid; gap:12px; margin:0; padding:0; overflow:visible; }
    .deck-slide { break-inside:avoid; }
  }
</style>
