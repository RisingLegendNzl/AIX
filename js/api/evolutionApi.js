// js/api/evolutionApi.js - Evolution Roulette Results API client
//
// Talks to /api/roulette (the Vercel proxy in api/roulette.js), which forwards to
// "Evolution Roulette Results API — All Live Tables" on RapidAPI (GameData365).
//
// Upstream endpoints used:
//   GET /v1/live     latest round for every table (or one), with age_seconds + stale flag
//   GET /v1/history  cursor-paginated rounds for one table, newest first, with gap markers
//   GET /v1/meta     plan, monthly usage and the current table registry
//   GET /ping        health check

const API_ENDPOINT = '/api/roulette';

// Fallback registry, used until /v1/meta has been read. /v1/meta is the source of truth.
export const TABLE_CATALOG = [
    { table_id: 'lightning_roulette', table_name: 'Lightning Roulette' },
    { table_id: 'immersive_roulette', table_name: 'Immersive Roulette' },
    { table_id: 'dragonara_roulette', table_name: 'Dragonara Roulette' },
    { table_id: 'alea_speed_roulette', table_name: 'Speed Roulette' },
    { table_id: 'alea_speed_auto_roulette', table_name: 'Speed Auto Roulette' },
    { table_id: 'alea_auto_roulette_vip', table_name: 'Auto-Roulette VIP' },
    { table_id: 'alea_roulette', table_name: 'Roulette' },
    { table_id: 'alea_french_roulette_gold', table_name: 'French Roulette Gold' },
    { table_id: 'alea_salon_prive_roulette', table_name: 'Salon Privé Roulette' },
    { table_id: 'alea_casino_malta_roulette', table_name: 'Casino Malta Roulette' },
    { table_id: 'alea_football_studio_roulette', table_name: 'Football Studio Roulette' },
    { table_id: 'alea_ruletka_live', table_name: 'Ruletka Live' }
];

const RED_NUMBERS = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);

// Evolution tables settle a round every ~32 s at the fastest
export const MIN_SECONDS_BETWEEN_ROUNDS = 30;
// Never poll faster than this, whatever the plan allows
export const MIN_POLL_MS = 4000;
// Live mode never waits longer than this between checks, even when the plan is too small for it
export const MAX_POLL_MS = 60000;
const SECONDS_PER_MONTH = 30 * 24 * 60 * 60;

/** Error raised for any refused or failed API call. `code` is the API's error code. */
export class RouletteApiError extends Error {
    constructor(status, code, message, extra = {}) {
        super(message);
        this.name = 'RouletteApiError';
        this.status = status;
        this.code = code;
        this.renew = extra.renew || null;
    }
}

// --- Quota tracking (from X-Requests-* headers) ---

export const quota = {
    used: null,
    limit: null,
    remaining: null,
    resetAt: null,     // Date
    updatedAt: null
};

function readQuotaHeaders(headers) {
    const num = (name) => {
        const v = headers.get(name);
        if (v === null || v === '') return null;
        const n = Number(v);
        return Number.isFinite(n) ? n : null;
    };
    const used = num('x-requests-used');
    const limit = num('x-requests-limit') ?? num('x-ratelimit-requests-limit');
    const remaining = num('x-requests-remaining') ?? num('x-ratelimit-requests-remaining');
    const resetRaw = headers.get('x-requests-reset') ?? headers.get('x-ratelimit-requests-reset');

    if (used === null && limit === null && remaining === null) return;

    if (used !== null) quota.used = used;
    if (limit !== null) quota.limit = limit;
    if (remaining !== null) quota.remaining = remaining;
    if (resetRaw) {
        const asNumber = Number(resetRaw);
        // Either an ISO date (UTC) or seconds until reset
        const date = Number.isFinite(asNumber) ? new Date(Date.now() + asNumber * 1000) : new Date(resetRaw);
        if (!isNaN(date.getTime())) quota.resetAt = date;
    }
    quota.updatedAt = new Date();
}

// --- Core request ---

async function request(endpoint, params = {}) {
    const qs = new URLSearchParams({ endpoint });
    for (const [key, value] of Object.entries(params)) {
        if (value !== undefined && value !== null && value !== '') qs.set(key, String(value));
    }

    let response;
    try {
        response = await fetch(`${API_ENDPOINT}?${qs.toString()}`, {
            method: 'GET',
            headers: { 'Accept': 'application/json' }
        });
    } catch (networkError) {
        throw new RouletteApiError(0, 'network_error', 'Could not reach the app server. Check your connection.');
    }

    readQuotaHeaders(response.headers);

    let body = null;
    try {
        body = await response.json();
    } catch {
        body = null;
    }

    if (!response.ok || (body && body.status === 'error')) {
        const code = body?.error || `http_${response.status}`;
        const message = body?.message || `Request failed (${response.status}).`;
        throw new RouletteApiError(response.status, code, message, { renew: body?.renew });
    }
    if (!body) {
        throw new RouletteApiError(response.status, 'bad_response', 'The server sent a response that is not JSON.');
    }
    return body;
}

// --- Endpoints ---

/** GET /ping — true when the API answers. */
export async function ping() {
    const body = await request('ping');
    return body;
}

/**
 * GET /v1/meta — plan, usage and table registry.
 * @returns {Promise<{plan: Object|null, usage: Object|null, tables: Array}>}
 */
export async function getMeta() {
    const body = await request('meta');
    return {
        plan: body.plan || null,
        usage: body.usage || null,
        tables: Array.isArray(body.tables) && body.tables.length > 0 ? body.tables : TABLE_CATALOG
    };
}

/**
 * GET /v1/live — latest round per table.
 * @param {string} [table] - Limit to one table_id
 * @returns {Promise<{serverTime: string|null, tables: Array}>}
 *   Each table: { table_id, table_name, provider, latest, age_seconds, stale }
 */
export async function getLive(table) {
    const body = await request('live', table ? { table } : {});
    return {
        serverTime: body.server_time || null,
        tables: Array.isArray(body.tables) ? body.tables : []
    };
}

/**
 * GET /v1/history — one page of rounds for a table (newest first).
 * @returns {Promise<{items: Array, nextCursor: string|null, limit: number|null, count: number, windowDays: number|null}>}
 */
export async function getHistoryPage({ table, limit, cursor, from } = {}) {
    if (!table) throw new RouletteApiError(400, 'missing_parameter', 'Choose a table first.');
    const body = await request('history', { table, limit, cursor, from });
    return {
        items: Array.isArray(body.rounds) ? body.rounds : [],
        nextCursor: body.next_cursor || null,
        limit: Number.isFinite(body.limit) ? body.limit : null,
        count: Number.isFinite(body.count) ? body.count : 0,
        windowDays: Number.isFinite(body.window_days) ? body.window_days : null
    };
}

/**
 * Pages back through /v1/history until `maxRounds` rounds are collected, the plan's
 * window ends, or `maxPages` requests have been made.
 * @param {string} table
 * @param {Object} options
 * @param {number} [options.maxRounds=1000]  Infinity reads the whole plan window
 * @param {number} [options.maxPages=50]     Hard stop on requests spent
 * @param {number} [options.pageSize=1000]   Asked per page; the API lowers it to the plan cap
 * @param {string} [options.from]            Only rounds at or after this ISO time
 * @param {Function} [options.onPage]        Called with progress after each page
 * @returns {Promise<{items: Array, rounds: Array, gaps: Array, pages: number, pageLimit: number|null,
 *                    windowDays: number|null, reachedWindowEdge: boolean}>}
 */
export async function getHistory(table, options = {}) {
    const {
        maxRounds = 1000,
        maxPages = 50,
        pageSize = 1000,
        from,
        onPage
    } = options;

    const items = [];
    let roundCount = 0;
    let cursor = null;
    let pages = 0;
    let pageLimit = null;
    let windowDays = null;
    let reachedWindowEdge = false;

    while (roundCount < maxRounds && pages < maxPages) {
        const wanted = Number.isFinite(maxRounds) ? Math.min(pageSize, maxRounds - roundCount) : pageSize;
        let page;
        try {
            page = await getHistoryPage({ table, limit: Math.max(1, wanted), cursor, from: cursor ? undefined : from });
        } catch (error) {
            // Paging into the edge of the plan window is the normal end, not a failure
            if (error.code === 'window_exceeded' && items.length > 0) {
                reachedWindowEdge = true;
                break;
            }
            throw error;
        }
        pages++;
        pageLimit = page.limit ?? pageLimit;
        windowDays = page.windowDays ?? windowDays;

        for (const item of page.items) {
            if (item.type === 'gap') {
                items.push(item);
            } else if (roundCount < maxRounds) {
                items.push(item);
                roundCount++;
            }
        }

        if (onPage) onPage({ pages, rounds: roundCount, pageLimit });

        if (!page.nextCursor || page.items.length === 0) {
            reachedWindowEdge = !page.nextCursor;
            break;
        }
        cursor = page.nextCursor;
    }

    return {
        items,
        rounds: items.filter(isRound),
        gaps: items.filter(i => i.type === 'gap'),
        pages,
        pageLimit,
        windowDays,
        reachedWindowEdge
    };
}

// --- Data helpers ---

export function isRound(item) {
    return item && item.type !== 'gap' && Number.isInteger(item.number) && item.number >= 0 && item.number <= 36;
}

/** Numbers from history items, newest first, gaps dropped. */
export function itemsToSpins(items) {
    return items.filter(isRound).map(r => r.number);
}

/**
 * Newest rounds up to the first gap marker: the stretch that is known to be
 * back-to-back, which is what the history replay needs.
 * @returns {{spins: number[], truncatedByGap: boolean}}
 */
export function latestContinuousSpins(items, max = 50) {
    const spins = [];
    for (const item of items) {
        if (item.type === 'gap') {
            return { spins, truncatedByGap: spins.length < max };
        }
        if (isRound(item)) {
            spins.push(item.number);
            if (spins.length >= max) break;
        }
    }
    return { spins, truncatedByGap: false };
}

/**
 * Whether two entries are the same spin. IDs normally settle it, but the feed has changed
 * its ID format before, so the same number within a few seconds also counts.
 */
export function sameRound(a, b) {
    if (!a || !b) return false;
    if (a.round_id && a.round_id === b.round_id) return true;
    const apart = Math.abs(Date.parse(a.timestamp) - Date.parse(b.timestamp)) / 1000;
    return a.number === b.number && apart < MIN_SECONDS_BETWEEN_ROUNDS * 0.6;
}

/**
 * The newest rounds with no spin missing between them, newest first. Stops at a gap in the
 * feed, and at a jump in time between the live spin and the history page.
 * @param {Array} items - History items, newest first
 * @param {Object|null} latest - Newest round from /v1/live, when known
 */
export function newestUnbrokenRounds(items, latest = null) {
    const rounds = [];
    for (const item of items) {
        if (item.type === 'gap') break;
        if (isRound(item)) rounds.push(item);
    }
    if (!isRound(latest) || rounds.some(r => sameRound(r, latest))) return rounds;
    if (rounds.length === 0) return [latest];

    const secondsAfter = (newer, older) => (Date.parse(newer.timestamp) - Date.parse(older.timestamp)) / 1000;
    const spacing = rounds.slice(0, -1).map((r, i) => secondsAfter(r, rounds[i + 1])).sort((a, b) => a - b);
    const typical = spacing.length >= 2 ? spacing[Math.floor(spacing.length / 2)] : null;
    const jump = secondsAfter(latest, rounds[0]);
    if (jump < 0) return rounds;
    return typical !== null && jump > typical * 1.6 ? [latest] : [latest, ...rounds];
}

/**
 * Finds where the app's own run of spins sits in the table's. Both lists are newest first.
 * @returns {{behind: number, ahead: number}|null} behind: table spins the app has not recorded;
 *   ahead: spins already typed into the app that the feed does not show yet; null if they don't line up
 */
export function alignSpins(tableSpins, appSpins) {
    const linesUp = (t, a) => {
        const available = Math.min(tableSpins.length - t, appSpins.length - a);
        if (available < Math.max(2, Math.min(4, appSpins.length - a))) return false;
        for (let i = 0; i < Math.min(available, 6); i++) {
            if (tableSpins[t + i] !== appSpins[a + i]) return false;
        }
        return true;
    };
    for (let behind = 0; behind < tableSpins.length; behind++) {
        if (linesUp(behind, 0)) return { behind, ahead: 0 };
    }
    for (let ahead = 1; ahead <= 3; ahead++) {
        if (linesUp(0, ahead)) return { behind: 0, ahead };
    }
    return null;
}

/** Sector keys for a round, using the API's server-computed fields when present. */
function sectorsForRound(round) {
    const n = round.number;
    if (n === 0) return [];
    const color = round.color || (RED_NUMBERS.has(n) ? 'red' : 'black');
    const parity = round.parity || (n % 2 === 0 ? 'even' : 'odd');
    const dozen = round.dozen || Math.ceil(n / 12);
    const column = round.column || (((n - 1) % 3) + 1);
    const half = round.half || (n <= 18 ? 'low' : 'high');
    return [color, parity, `dozen${dozen}`, `column${column}`, half];
}

export const SECTOR_KEYS = ['red', 'black', 'dozen1', 'dozen2', 'dozen3',
    'column1', 'column2', 'column3', 'low', 'high', 'even', 'odd'];

/**
 * Current absence streak and the longest absence seen, for every sector and number,
 * across the loaded history. Gaps split the history into separate stretches so a
 * missing hour never counts as an absence.
 * @param {Array} items - History items, newest first (rounds and gap markers)
 */
export function computeStreakStats(items) {
    const keys = [...SECTOR_KEYS, ...Array.from({ length: 37 }, (_, i) => `n${i}`)];
    const run = Object.fromEntries(keys.map(k => [k, 0]));
    const max = Object.fromEntries(keys.map(k => [k, 0]));
    const hitInSegment = Object.fromEntries(keys.map(k => [k, false]));

    // Walk oldest → newest
    const chronological = [...items].reverse();
    let rounds = 0;
    let backfilled = 0;
    let gaps = 0;
    let oldest = null;
    let newest = null;

    const closeSegment = () => {
        for (const k of keys) {
            if (run[k] > max[k]) max[k] = run[k];
            run[k] = 0;
            hitInSegment[k] = false;
        }
    };

    for (const item of chronological) {
        if (item.type === 'gap') {
            gaps++;
            closeSegment();
            continue;
        }
        if (!isRound(item)) continue;

        rounds++;
        if (item.backfilled) backfilled++;
        if (!oldest) oldest = item.timestamp || null;
        newest = item.timestamp || newest;

        const hits = new Set([...sectorsForRound(item), `n${item.number}`]);
        for (const k of keys) {
            if (hits.has(k)) {
                if (run[k] > max[k]) max[k] = run[k];
                run[k] = 0;
                hitInSegment[k] = true;
            } else {
                run[k]++;
            }
        }
    }

    // The newest stretch holds the current streaks
    const current = { ...run };
    const currentIsLowerBound = {};
    for (const k of keys) {
        if (run[k] > max[k]) max[k] = run[k];
        // No hit since the last gap (or since the oldest loaded round): the real streak may be longer
        currentIsLowerBound[k] = !hitInSegment[k];
    }

    return { current, max, currentIsLowerBound, rounds, backfilled, gaps, oldest, newest };
}

/** Shapes streak stats for apiContext.updateSectorContext(). */
export function statsToSectorLosses(stats) {
    const sectors = {};
    for (const key of SECTOR_KEYS) {
        sectors[key] = { current: stats.current[key], max: stats.max[key] };
    }
    return {
        sectors,
        hasHistoricalMax: stats.rounds > 0,
        dataQuality: stats.rounds > 0 ? 'full' : 'current_only',
        apiMaxValuesReceived: stats.rounds > 0 ? [...SECTOR_KEYS] : []
    };
}

/** Shapes streak stats for apiContext.updateNumberContext(). */
export function statsToNumberLosses(stats) {
    const numbers = {};
    for (let n = 0; n <= 36; n++) {
        numbers[n] = { current: stats.current[`n${n}`], max: stats.max[`n${n}`] };
    }
    return {
        numbers,
        hasHistoricalMax: stats.rounds > 0,
        dataQuality: stats.rounds > 0 ? 'full' : 'current_only',
        apiMaxValuesReceived: stats.rounds > 0 ? Array.from({ length: 37 }, (_, i) => i) : []
    };
}

// --- Pacing ---

/**
 * Poll interval that keeps live mode inside the plan's monthly quota.
 * Uses the remaining requests until reset when known, otherwise the plan size.
 * @param {Object|null} plan - meta.plan
 * @returns {number} milliseconds
 */
export function recommendedPollMs(plan) {
    let seconds = MIN_POLL_MS / 1000;

    if (quota.remaining !== null && quota.resetAt) {
        const secondsLeft = Math.max(60, (quota.resetAt.getTime() - Date.now()) / 1000);
        const perRequest = secondsLeft / Math.max(1, quota.remaining);
        seconds = Math.max(seconds, perRequest * 1.1);
    } else if (plan && Number.isFinite(plan.requests_per_month) && plan.requests_per_month > 0) {
        seconds = Math.max(seconds, (SECONDS_PER_MONTH / plan.requests_per_month) * 1.1);
    }

    // No point asking much faster than a table can spin
    return Math.round(seconds * 1000);
}

/** Time live mode really waits between checks: the plan's pace, but at least once a minute. */
export function livePollMs(plan) {
    return Math.min(MAX_POLL_MS, recommendedPollMs(plan));
}

/**
 * How long live mode can run on the requests left, when it checks faster than the plan's
 * pace. Each check costs one request, plus one to read history when a new spin has landed.
 * @returns {number|null} milliseconds, or null when the plan covers the pace or is unknown
 */
export function liveRunwayMs(plan) {
    if (quota.remaining === null || recommendedPollMs(plan) <= MAX_POLL_MS) return null;
    return (quota.remaining / 2) * MAX_POLL_MS;
}

/** Plain-language duration: "4 s", "17 s", "4 min", "2 h". */
export function formatInterval(ms) {
    const s = Math.round(ms / 1000);
    if (s < 90) return `${s} s`;
    const m = Math.round(s / 60);
    if (m < 90) return `${m} min`;
    return `${Math.round(m / 60)} h`;
}

/** What the person should do about an error, in one or two sentences. */
export function describeError(error) {
    const code = error?.code;
    switch (code) {
        case 'key_not_configured':
            return 'RAPIDAPI_KEY is missing in Vercel. Add it under Settings → Environment Variables and redeploy.';
        case 'invalid_key':
        case 'key_replaced':
            return 'RapidAPI rejected the key. Check RAPIDAPI_KEY in Vercel matches your RapidAPI app key.';
        case 'table_not_entitled':
        case 'game_not_entitled':
            return 'Your plan does not include this table.';
        case 'history_not_included':
            return 'Your plan does not include history.';
        case 'plan_ended':
            return 'Your RapidAPI plan has ended. Renew it to keep loading data.';
        case 'window_exceeded':
            return 'That is further back than your plan keeps history.';
        case 'quota_exceeded':
            return 'Monthly request quota used up. Live updates are paused until it resets.';
        case 'data_stale':
            return 'The live feed is catching up. Trying again shortly.';
        case 'network_error':
            return 'Could not reach the app server. Check your connection.';
        case 'upstream_timeout':
            return 'The roulette API took too long to answer. Try again.';
        default:
            if (error?.status === 401 || error?.status === 403) {
                return 'RapidAPI refused the request. Make sure you are subscribed to the Evolution Roulette Results API.';
            }
            return error?.message || 'Something went wrong talking to the roulette API.';
    }
}
