// js/ui.live.js - Live table panel (Evolution Roulette Results API)

import * as evo from './api/evolutionApi.js';
import { apiContext } from './api/apiContextManager.js';
import { dom, updateApiLiveButtonState, updateHistoricalDataIndicator, getRouletteNumberColor } from './ui.helpers.js';
import { handleSubmitResult, handleNewCalculation, loadApiHistoryIntoApp } from './ui.events.js';
import { renderHistory, updateMainRecommendationDisplay } from './ui.cards.js';
import * as state from './state.js';


// Live-feed events go to the browser console (the on-screen status line shows the current state)
function logEvent(level, message) {
    const method = level === 'error' ? 'error' : level === 'warning' ? 'warn' : 'log';
    console[method](`[live] ${message}`);
}

const SELECTED_TABLE_KEY = 'aixSelectedTable';

// Latest /v1/live entry per table_id, and the registry from /v1/meta
let liveByTable = {};
let tableRegistry = [...evo.TABLE_CATALOG];
let tablesLoaded = false;
let lastTickAt = null;
let ageTimer = null;

// --- Small helpers ---

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

/** Text from the API goes into HTML strings, so escape it */
function esc(value) {
    return String(value ?? '').replace(/[&<>"']/g, ch => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[ch]));
}

function formatCount(n) {
    return Number.isFinite(n) ? n.toLocaleString() : '—';
}

/** "3 days", "5 hours", "40 minutes" for the span between two ISO times */
function formatSpan(fromIso, toIso) {
    const ms = Date.parse(toIso) - Date.parse(fromIso);
    if (!Number.isFinite(ms) || ms <= 0) return 'a short stretch';
    const minutes = ms / 60000;
    if (minutes < 90) return `${Math.max(1, Math.round(minutes))} minutes`;
    const hours = minutes / 60;
    if (hours < 36) return `${Math.round(hours)} hours`;
    return `${Math.round(hours / 24)} days`;
}

function formatAge(seconds) {
    if (!Number.isFinite(seconds)) return '';
    if (seconds < 60) return `${Math.round(seconds)} s ago`;
    if (seconds < 3600) return `${Math.round(seconds / 60)} min ago`;
    return `${Math.round(seconds / 3600)} h ago`;
}

function tableName(tableId) {
    const t = tableRegistry.find(x => x.table_id === tableId);
    return t ? t.table_name : tableId;
}

function setStatus(message, tone = 'neutral') {
    if (!dom.apiStatusMessage) return;
    dom.apiStatusMessage.textContent = message;
    dom.apiStatusMessage.dataset.tone = tone;
}

function selectedTable() {
    return apiContext.currentTable;
}

// --- Rendering ---

function renderTableBoard() {
    if (!dom.apiTableBoard) return;
    const current = selectedTable();

    dom.apiTableBoard.innerHTML = tableRegistry.map(t => {
        const live = liveByTable[t.table_id];
        const latest = live?.latest;
        const isSelected = t.table_id === current;
        const number = latest && Number.isInteger(latest.number) ? latest.number : null;
        const color = number !== null ? getRouletteNumberColor(number) : 'empty';
        let meta = tablesLoaded ? 'Closed now' : '';
        if (live) {
            const age = Number.isFinite(live.age_seconds) ? live.age_seconds : null;
            meta = live.stale ? `Stale, ${formatAge(age)}` : formatAge(age);
        }
        const history = Number.isFinite(t.history_days) ? ` History kept ${t.history_days} days.` : '';
        return `
            <button type="button" role="radio" class="table-tile${isSelected ? ' is-selected' : ''}${live?.stale ? ' is-stale' : ''}"
                aria-checked="${isSelected}" data-table-id="${esc(t.table_id)}" tabindex="${isSelected || (!current && t === tableRegistry[0]) ? 0 : -1}"
                title="${esc(t.table_name)}.${history}">
                <span class="pocket pocket-${color}" aria-hidden="true">${number ?? ''}</span>
                <span class="table-tile-text">
                    <span class="table-tile-name">${esc(t.table_name)}</span>
                    <span class="table-tile-meta">${meta}</span>
                </span>
                <span class="sr-only">${number !== null ? `Latest number ${number}` : ''}</span>
            </button>`;
    }).join('');
}

function renderPlanSummary() {
    if (!dom.apiPlanSummary) return;
    const meta = apiContext.getMeta();
    const plan = meta?.plan;
    const usage = meta?.usage;
    const q = evo.quota;

    if (!plan && q.limit === null) {
        dom.apiPlanSummary.innerHTML = '';
        dom.apiPlanSummary.hidden = true;
        return;
    }

    const limit = q.limit ?? plan?.requests_per_month ?? null;
    const used = q.used ?? usage?.requests ?? null;
    const remaining = q.remaining ?? (limit !== null && used !== null ? limit - used : null);
    const ends = plan?.ends_at ? new Date(plan.ends_at) : null;
    const roundsLeft = roundsRemaining();

    const rows = [
        ['Plan', plan?.name ? esc(plan.name) : 'RapidAPI'],
        ['Requests', limit !== null
            ? `${formatCount(remaining)} of ${formatCount(limit)} left`
            : (used !== null ? `${formatCount(used)} used` : '—')],
        ['History rounds', roundsLeft !== null
            ? (Number.isFinite(usage?.rounds)
                ? `${formatCount(roundsLeft)} of ${formatCount(plan.rounds_per_month)} left`
                : `${formatCount(plan.rounds_per_month)} a month`)
            : '—'],
        ['History kept', Number.isFinite(plan?.window_days) ? formatWindow(plan.window_days) : '—'],
        ['Resets', q.resetAt ? q.resetAt.toLocaleDateString() : (ends && !isNaN(ends) ? ends.toLocaleDateString() : '—')]
    ];

    dom.apiPlanSummary.hidden = false;
    dom.apiPlanSummary.innerHTML = rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
    renderHistoryCost();
}

/** History rounds left this month, when the plan reports a monthly round allowance */
function roundsRemaining() {
    const meta = apiContext.getMeta();
    const perMonth = meta?.plan?.rounds_per_month;
    if (!Number.isFinite(perMonth)) return null;
    const usedRounds = Number.isFinite(meta?.usage?.rounds) ? meta.usage.rounds : 0;
    return Math.max(0, perMonth - usedRounds);
}

/** "6 hours", "5 days" from a plan's window_days */
function formatWindow(days) {
    if (days < 1) return `last ${Math.round(days * 24)} hours`;
    return `last ${Math.round(days)} ${Math.round(days) === 1 ? 'day' : 'days'}`;
}

/**
 * Explains what a history load costs and greys out depths the plan can't serve,
 * so one click can't spend most of a month's history allowance.
 */
function renderHistoryCost() {
    if (!dom.apiHistoryDepth) return;
    const plan = apiContext.getMeta()?.plan;
    const left = roundsRemaining();
    const perRequest = Number.isFinite(plan?.max_depth) ? plan.max_depth : null;
    // Rough rounds in the plan window, at the fastest Evolution pace (~25 s a spin)
    const windowRounds = Number.isFinite(plan?.window_days) ? Math.floor(plan.window_days * 86400 / 25) : null;

    for (const option of dom.apiHistoryDepth.options) {
        const n = option.value === 'all' ? (windowRounds ?? Infinity) : parseInt(option.value, 10);
        option.disabled = (left !== null && n > left) || (windowRounds !== null && option.value !== 'all' && n > windowRounds * 1.2);
    }
    if (dom.apiHistoryDepth.selectedOptions[0]?.disabled) {
        const firstOk = [...dom.apiHistoryDepth.options].find(o => !o.disabled);
        if (firstOk) dom.apiHistoryDepth.value = firstOk.value;
    }

    if (!dom.apiHistoryCost) return;
    if (!plan) { dom.apiHistoryCost.textContent = ''; return; }
    const value = dom.apiHistoryDepth.value;
    const rounds = value === 'all' ? (windowRounds ?? 0) : parseInt(value, 10);
    const requests = perRequest ? Math.ceil(rounds / perRequest) : null;
    const parts = [`Uses about ${formatCount(rounds)} history rounds`];
    if (requests) parts[0] += ` and ${requests} ${requests === 1 ? 'request' : 'requests'}`;
    if (left !== null) {
        parts.push(Number.isFinite(apiContext.getMeta()?.usage?.rounds)
            ? `you have ${formatCount(left)} rounds left this month`
            : `your plan allows ${formatCount(plan.rounds_per_month)} a month`);
    }
    dom.apiHistoryCost.textContent = parts.join('; ') + '.';
}

function renderPollInfo() {
    if (!dom.apiPollInfo) return;
    if (!selectedTable()) {
        dom.apiPollInfo.textContent = '';
        return;
    }
    const plan = apiContext.getMeta()?.plan;
    const pace = `Live mode checks every ${evo.formatInterval(evo.livePollMs(plan))}`;
    const runway = evo.liveRunwayMs(plan);
    if (runway !== null) {
        const { remaining, resetAt } = evo.quota;
        dom.apiPollInfo.textContent = `${pace} and uses about 2 requests each time. ` +
            `Your ${formatCount(remaining)} requests would last about ${evo.formatInterval(runway)}` +
            (resetAt ? `, and more arrive on ${resetAt.toLocaleDateString()}.` : '.') +
            ' Typing results yourself uses none; Refill numbers and refreshing the page use 2.';
    } else {
        dom.apiPollInfo.textContent = `${pace}, inside your monthly requests.`;
    }
}

function renderLivePill(state, detail = '') {
    if (!dom.liveStatusPill) return;
    const table = selectedTable();
    dom.liveStatusPill.dataset.state = state;
    const label = {
        off: table ? 'Not live' : 'No table',
        live: 'Live',
        stale: 'Feed paused',
        retry: 'Reconnecting',
        stopped: 'Stopped'
    }[state] || state;
    dom.liveStatusPill.innerHTML = `
        <span class="live-dot" aria-hidden="true"></span>
        <span class="live-pill-state">${label}</span>
        ${table ? `<span class="live-pill-table">${esc(tableName(table))}</span>` : ''}
        ${detail ? `<span class="live-pill-detail">${esc(detail)}</span>` : ''}`;
}

function refreshPillAge() {
    if (!apiContext.isLivePollingActive() || !lastTickAt) return;
    const entry = liveByTable[selectedTable()];
    if (!entry) return;
    const age = (entry.age_seconds || 0) + (Date.now() - lastTickAt) / 1000;
    renderLivePill(entry.stale ? 'stale' : 'live', `last spin ${formatAge(age)}`);
}

function updateControls() {
    const hasTable = !!selectedTable();
    if (dom.apiAutoToggle) dom.apiAutoToggle.disabled = !hasTable;
    if (dom.apiRefreshButton) dom.apiRefreshButton.disabled = !hasTable;
    if (dom.apiLoadHistoryButton) dom.apiLoadHistoryButton.disabled = !hasTable;
    if (dom.apiLiveButton) dom.apiLiveButton.disabled = !hasTable;
    if (dom.apiConnectButton) dom.apiConnectButton.textContent = tablesLoaded ? 'Refresh tables' : 'Load tables';
    renderPollInfo();
}

// --- Actions ---

async function loadTables() {
    const button = dom.apiConnectButton;
    if (button) { button.disabled = true; button.setAttribute('aria-busy', 'true'); }
    setStatus('Loading tables…');

    try {
        const [meta, live] = await Promise.all([
            evo.getMeta().catch(error => ({ error })),
            evo.getLive()
        ]);

        if (!meta.error) {
            apiContext.setMeta(meta);
            tableRegistry = meta.tables.map(t => ({
                table_id: t.table_id,
                table_name: t.table_name || t.table_id,
                history_days: t.history_days
            }));
        }

        liveByTable = Object.fromEntries(live.tables.map(t => [t.table_id, t]));
        // Tables that are live but missing from the registry still get a tile
        for (const t of live.tables) {
            if (!tableRegistry.some(r => r.table_id === t.table_id)) {
                tableRegistry.push({ table_id: t.table_id, table_name: t.table_name || t.table_id });
            }
        }
        tablesLoaded = true;
        lastTickAt = Date.now();

        renderTableBoard();
        renderPlanSummary();
        updateControls();

        const open = live.tables.length;
        setStatus(selectedTable()
            ? `${open} tables open. ${tableName(selectedTable())} selected.`
            : `${open} tables open. Choose one to follow.`);
        if (meta.error) {
            logEvent('warning', `Plan details unavailable: ${evo.describeError(meta.error)}`);
        }
    } catch (error) {
        setStatus(evo.describeError(error), 'error');
        logEvent('error', `Loading tables failed: ${evo.describeError(error)}`);
    } finally {
        if (button) { button.disabled = false; button.removeAttribute('aria-busy'); }
        updateControls();
    }
}

function selectTable(tableId) {
    if (!tableId) return;
    if (tableId === selectedTable()) {
        primeFromTable();
        return;
    }
    const wasLive = apiContext.isLivePollingActive();
    apiContext.setContext('evolution', tableId);
    try { localStorage.setItem(SELECTED_TABLE_KEY, tableId); } catch { /* storage unavailable */ }

    updateHistoricalDataIndicator(null);
    updateApiLiveButtonState(false);
    renderTableBoard();
    renderPlanSummary();
    updateControls();
    renderLivePill('off');

    const focusTarget = dom.apiTableBoard?.querySelector(`[data-table-id="${CSS.escape(tableId)}"]`);
    if (focusTarget) focusTarget.focus();

    if (wasLive) logEvent('info', `Switched to ${tableName(tableId)}; live mode stopped`);
    primeFromTable({ newTable: true });
}

/**
 * Drops an unresolved calculation that was made from other numbers, so the
 * next result is scored against the table's own latest two spins.
 */
function discardPendingCalculation() {
    const pendingId = state.currentPendingCalculationId;
    if (pendingId === null || pendingId === undefined) return;
    const index = state.history.findIndex(item => item.id === pendingId && item.status === 'pending' && item.winningNumber === null);
    if (index !== -1) state.history.splice(index, 1);
    state.setCurrentPendingCalculationId(null);
}

/**
 * Starts from one known spin when the one before it isn't known: it becomes "Subtract from",
 * and the next spin completes the pair.
 */
function startFromSingleSpin(number) {
    discardPendingCalculation();
    apiContext.replaceContextSpins([number]);
    dom.number1.value = '';
    dom.number2.value = number;
    dom.winningNumberInput.value = '';
    updateMainRecommendationDisplay();
    renderHistory();
    state.saveState();
}

/**
 * Brings the app up to date with the selected table. Spins that landed since the app's last
 * result are recorded first, so the open calculation gets its result and the record moves.
 * Then "Number to subtract" and "Subtract from" hold the table's two latest spins (older one
 * first) and "Winning number" is clear for the next one. Live mode continues from there.
 * @param {Object} [options]
 * @param {boolean} [options.quiet=false] - Skip the first status line (used on page load)
 * @param {boolean} [options.newTable=false] - Just switched table, so there is nothing to catch up on
 */
async function primeFromTable({ quiet = false, newTable = false } = {}) {
    const table = selectedTable();
    if (!table) return;
    const button = dom.apiRefreshButton;
    if (button) { button.disabled = true; button.setAttribute('aria-busy', 'true'); }
    if (!quiet) setStatus(`Reading the latest spins at ${tableName(table)}…`);

    try {
        // History gives the newest rounds in order; /v1/live tops it up because
        // history is filled in batches and can trail by a few minutes.
        const [page, live] = await Promise.all([
            evo.getHistoryPage({ table, limit: 20 }).catch(() => null),
            evo.getLive(table)
        ]);
        if (table !== selectedTable()) return; // another table was picked meanwhile

        const entry = live.tables.find(t => t.table_id === table);
        if (entry) { liveByTable[table] = entry; lastTickAt = Date.now(); }

        const rounds = evo.newestUnbrokenRounds(page ? page.items : [], entry?.latest);
        const spins = rounds.map(r => r.number);

        renderTableBoard();
        renderPlanSummary();

        if (spins.length === 0) {
            setStatus(`${tableName(table)} has not spun enough yet to fill the numbers.`, 'warning');
            return;
        }
        const appSpins = newTable ? [] : state.recentSpinRun();
        if (!page && appSpins.length) {
            setStatus(`Could not read the last spins at ${tableName(table)}, so your numbers are unchanged. Press Refill numbers to try again.`, 'warning');
            return;
        }
        if (spins.length === 1) {
            startFromSingleSpin(spins[0]);
            apiContext.markLatestRound(rounds[0]);
            setStatus(`${tableName(table)}: only the newest spin (${spins[0]}) is known right now. Press Refill numbers after the next one.`, 'warning');
            return;
        }

        const place = appSpins.length ? evo.alignSpins(spins, appSpins) : null;
        const missed = place ? rounds.slice(0, place.behind).reverse() : [];
        const typedAhead = place ? appSpins.slice(0, place.ahead).reverse() : [];
        apiContext.markLatestRound(rounds[0], typedAhead);

        if (place) {
            // Same run of spins: keep the open calculation and give it the results that landed
            dom.number1.value = appSpins[1];
            dom.number2.value = appSpins[0];
            for (const round of missed) await processRound(round, { flash: false });
        } else {
            discardPendingCalculation();
            dom.number1.value = spins[1];
            dom.number2.value = spins[0];
        }
        apiContext.replaceContextSpins([...typedAhead].reverse().concat(spins));
        dom.winningNumberInput.value = '';
        handleNewCalculation(true);
        renderHistory();
        state.saveState();

        const added = missed.length === 0 ? ''
            : ` ${missed.length} ${missed.length === 1 ? 'spin' : 'spins'} landed since your last result (${missed.map(r => r.number).join(', ')}) and ${missed.length === 1 ? 'is' : 'are'} now in your record.`;
        setStatus(`${tableName(table)}: ${dom.number1.value} then ${dom.number2.value}.${added || ' Go live and the next spin fills in as the winning number.'}`);
    } catch (error) {
        setStatus(evo.describeError(error), 'error');
    } finally {
        if (button) { button.disabled = false; button.removeAttribute('aria-busy'); }
        updateControls();
    }
}

async function loadHistory() {
    const table = selectedTable();
    if (!table) return;

    const depthValue = dom.apiHistoryDepth?.value || '1000';
    const maxRounds = depthValue === 'all' ? Infinity : parseInt(depthValue, 10);
    const replayCount = parseInt(dom.apiReplayCount?.value || '50', 10);

    const confirmed = confirm(
        `Replace your current history with the latest ${replayCount} rounds from ${tableName(table)}?`
    );
    if (!confirmed) return;

    const button = dom.apiLoadHistoryButton;
    if (button) { button.disabled = true; button.setAttribute('aria-busy', 'true'); }
    const wasLive = apiContext.isLivePollingActive();
    if (wasLive) stopLive('History is loading. Start live mode again when it finishes.');

    try {
        setStatus('Loading history…');
        const planDepth = apiContext.getMeta()?.plan?.max_depth;
        const result = await evo.getHistory(table, {
            maxRounds,
            pageSize: Number.isFinite(planDepth) ? planDepth : 1000,
            onPage: ({ pages, rounds, pageLimit }) => {
                setStatus(`Loading history: ${formatCount(rounds)} rounds, ${pages} ${pages === 1 ? 'request' : 'requests'}` +
                    (pageLimit ? ` (up to ${formatCount(pageLimit)} per request on your plan)` : ''));
            }
        });

        if (result.rounds.length === 0) {
            setStatus('No rounds in this table\'s history window yet.', 'warning');
            return;
        }

        // Streak context from everything loaded
        const stats = evo.computeStreakStats(result.items);
        const label = `${formatCount(stats.rounds)} rounds over ${formatSpan(stats.oldest, stats.newest)}`;
        apiContext.setCalibrationWindow({
            rounds: stats.rounds, gaps: stats.gaps, from: stats.oldest, to: stats.newest, label
        });
        apiContext.setLastApiResponse(result);
        apiContext.updateSectorContext(evo.statsToSectorLosses(stats));
        apiContext.updateNumberContext(evo.statsToNumberLosses(stats));
        apiContext.markLatestRound(result.rounds[0]);
        updateHistoricalDataIndicator(apiContext.getDataSourceStatus());

        logEvent('info', `History: ${label} from ${tableName(table)} (${result.pages} ${result.pages === 1 ? 'request' : 'requests'})`);
        if (stats.gaps > 0) {
            logEvent('warning', `${stats.gaps} ${stats.gaps === 1 ? 'gap' : 'gaps'} in the feed; streaks restart after each one`);
        }
        if (stats.backfilled > 0) {
            logEvent('data', `${formatCount(stats.backfilled)} rounds were recovered after the fact (backfilled)`);
        }
        if (result.reachedWindowEdge && Number.isFinite(maxRounds)) {
            logEvent('info', 'Reached the start of your plan\'s history window');
        }

        // Replay only the newest unbroken stretch into the app's history
        const { spins, truncatedByGap } = evo.latestContinuousSpins(result.items, replayCount);
        if (truncatedByGap) {
            logEvent('warning', `Replayed ${spins.length} rounds: the feed has a gap before that`);
        }
        await loadApiHistoryIntoApp(spins, tableName(table));
        renderPlanSummary();
        renderPollInfo();
    } catch (error) {
        setStatus(evo.describeError(error), 'error');
        logEvent('error', `History load failed: ${evo.describeError(error)}`);
    } finally {
        if (button) { button.disabled = false; button.removeAttribute('aria-busy'); }
        updateControls();
    }
}

/**
 * Feeds one round from the table into the app the same way a typed result would be.
 * @param {Object} round
 * @param {Object} [options]
 * @param {boolean} [options.flash=true] - Show the number landing; off when catching up on several
 */
async function processRound(round, { flash = true } = {}) {
    const spin = round.number;
    apiContext.addSpin(spin, { force: true });

    const num1 = parseInt(dom.number1.value, 10);
    const num2 = parseInt(dom.number2.value, 10);

    if (!isNaN(num1) && !isNaN(num2)) {
        dom.winningNumberInput.value = spin;
        if (flash) {
            dom.winningNumberInput.classList.add('just-landed');
            await sleep(600);
        }
        await handleSubmitResult(true);
        dom.winningNumberInput.classList.remove('just-landed');
        // handleSubmitResult queues the next calculation; let it run before the next round
        await sleep(flash ? 150 : 80);
    } else {
        const recent = apiContext.getRecentSpins(2);
        if (recent.length >= 2) {
            dom.number1.value = recent[1];
            dom.number2.value = recent[0];
            handleNewCalculation(true);
            await sleep(150);
        }
    }
}

function startLive() {
    const table = selectedTable();
    if (!table) return;

    // Following a table means results come from it, so switch auto mode on
    if (!apiContext.isAutoModeEnabled()) {
        apiContext.setAutoMode(true);
        if (dom.apiAutoToggle) dom.apiAutoToggle.checked = true;
        document.body.classList.add('is-auto-mode');
    }

    const started = apiContext.startLivePolling({
        getIntervalMs: () => evo.livePollMs(apiContext.getMeta()?.plan),
        onRounds: async (rounds) => {
            for (const round of rounds) {
                await processRound(round);
            }
            const last = rounds[rounds.length - 1];
            setStatus(rounds.length === 1
                ? `New spin at ${tableName(table)}: ${last.number}`
                : `${rounds.length} new spins at ${tableName(table)}: ${rounds.map(r => r.number).join(', ')}`);
            renderPlanSummary();
        },
        onStatus: (status) => {
            if (status.table) {
                liveByTable[table] = status.table;
                lastTickAt = Date.now();
            }
            switch (status.type) {
                case 'tick':
                case 'baseline':
                    renderLivePill('live', `last spin ${formatAge(status.table?.age_seconds)}`);
                    if (status.type === 'baseline') {
                        // Nothing was read from this table before, so the boxes don't hold its last two spins
                        startFromSingleSpin(status.round.number);
                        setStatus(`Following ${tableName(table)}. Last number ${status.round.number}; waiting for the next spin.`);
                    }
                    break;
                case 'stale':
                    renderLivePill('stale', formatAge(status.table?.age_seconds));
                    break;
                case 'closed':
                    renderLivePill('stale', 'table closed');
                    setStatus(`${tableName(table)} is closed right now. Live mode keeps checking.`, 'warning');
                    break;
                case 'retry':
                    renderLivePill('retry');
                    setStatus(`${evo.describeError(status.error)} Retrying in ${evo.formatInterval(status.retryInMs)}.`, 'warning');
                    break;
                case 'missed':
                    logEvent('warning', status.reason === 'gap'
                        ? 'The feed has a gap: some spins are missing from the record'
                        : 'Some spins between checks could not be recovered');
                    break;
                case 'stopped':
                    updateApiLiveButtonState(false);
                    renderLivePill('stopped');
                    setStatus(evo.describeError(status.error), 'error');
                    logEvent('error', `Live mode stopped: ${evo.describeError(status.error)}`);
                    if (status.error?.renew) {
                        logEvent('info', `Renew at ${status.error.renew}`);
                    }
                    break;
            }
            renderTableBoard();
            renderPlanSummary();
            renderPollInfo();
        }
    });

    if (started) {
        updateApiLiveButtonState(true);
        renderLivePill('live');
        setStatus(`Connecting to ${tableName(table)}…`);
        if (!ageTimer) ageTimer = setInterval(refreshPillAge, 5000);
    }
}

function stopLive(message = 'Live mode stopped.') {
    apiContext.stopLivePolling();
    updateApiLiveButtonState(false);
    renderLivePill('off');
    if (ageTimer) { clearInterval(ageTimer); ageTimer = null; }
    setStatus(message);
}

// --- Keyboard support for the table radiogroup ---

function handleBoardKeydown(event) {
    const tiles = Array.from(dom.apiTableBoard.querySelectorAll('.table-tile'));
    const index = tiles.indexOf(document.activeElement);
    if (index === -1) return;
    const cols = getComputedStyle(dom.apiTableBoard).gridTemplateColumns.split(' ').length || 1;
    const moves = { ArrowRight: 1, ArrowDown: cols, ArrowLeft: -1, ArrowUp: -cols, Home: -index, End: tiles.length - 1 - index };
    if (!(event.key in moves)) return;
    event.preventDefault();
    const next = Math.max(0, Math.min(tiles.length - 1, index + moves[event.key]));
    tiles.forEach((t, i) => t.tabIndex = i === next ? 0 : -1);
    tiles[next].focus();
}

// --- Wiring ---

export function attachApiEventHandlers() {
    renderTableBoard();
    renderLivePill('off');

    // Restore the last table without spending a request
    let saved = null;
    try { saved = localStorage.getItem(SELECTED_TABLE_KEY); } catch { /* storage unavailable */ }
    if (saved && tableRegistry.some(t => t.table_id === saved)) {
        apiContext.setContext('evolution', saved);
        renderTableBoard();
        renderLivePill('off');
        setStatus(`${tableName(saved)} selected.`);
        primeFromTable({ quiet: true });
    } else {
        setStatus('Load tables to see the latest number at each Evolution table.');
    }
    updateControls();

    dom.apiConnectButton?.addEventListener('click', loadTables);

    dom.apiTableBoard?.addEventListener('click', (e) => {
        const tile = e.target.closest('.table-tile');
        if (tile) selectTable(tile.dataset.tableId);
    });
    dom.apiTableBoard?.addEventListener('keydown', handleBoardKeydown);

    dom.apiAutoToggle?.addEventListener('change', () => {
        const enabled = dom.apiAutoToggle.checked;
        apiContext.setAutoMode(enabled);
        if (enabled) {
            setStatus('Auto mode on: results now come from the table. Go live to follow it.');
        } else {
            stopLive('Auto mode off: you enter results by hand again.');
        }
        document.body.classList.toggle('is-auto-mode', enabled);
        updateControls();
    });

    dom.apiLiveButton?.addEventListener('click', () => {
        if (apiContext.isLivePollingActive()) {
            stopLive();
        } else {
            startLive();
        }
    });

    dom.apiRefreshButton?.addEventListener('click', () => primeFromTable());
    dom.apiLoadHistoryButton?.addEventListener('click', loadHistory);
    dom.apiHistoryDepth?.addEventListener('change', renderHistoryCost);
}
