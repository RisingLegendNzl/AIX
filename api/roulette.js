// api/roulette.js - Vercel Serverless Function
// Proxies the "Evolution Roulette Results API — All Live Tables" on RapidAPI
// (GameData365) so the RapidAPI key never reaches the browser.
//
// Required environment variable (Vercel → Project → Settings → Environment Variables):
//   RAPIDAPI_KEY   Your RapidAPI application key, subscribed to
//                  https://rapidapi.com/arturhakobyan/api/evolution-roulette-results-api-all-live-tables
//
// Usage from the browser (GET only):
//   /api/roulette?endpoint=live[&table=lightning_roulette]
//   /api/roulette?endpoint=history&table=lightning_roulette[&limit=1000][&cursor=...][&from=2026-12-30T00:00:00Z]
//   /api/roulette?endpoint=meta
//   /api/roulette?endpoint=ping

const RAPIDAPI_HOST = 'evolution-roulette-results-api-all-live-tables.p.rapidapi.com';
// History pages for some tables can take 10+ seconds upstream; vercel.json allows 30 s
const UPSTREAM_TIMEOUT_MS = 25000;

// Upstream paths and the query parameters each one accepts
const ENDPOINTS = {
    live: { path: '/v1/live', params: ['table'] },
    history: { path: '/v1/history', params: ['table', 'limit', 'cursor', 'from'], required: ['table'] },
    meta: { path: '/v1/meta', params: [] },
    ping: { path: '/ping', params: [] }
};

// Quota headers the upstream sends; passed through so the app can pace polling
const PASSTHROUGH_HEADERS = [
    'x-requests-used',
    'x-requests-limit',
    'x-requests-remaining',
    'x-requests-reset',
    'x-ratelimit-requests-limit',
    'x-ratelimit-requests-remaining',
    'x-ratelimit-requests-reset'
];

const PARAM_PATTERNS = {
    table: /^[a-z0-9_]{1,64}$/,
    limit: /^\d{1,5}$/,
    cursor: /^[A-Za-z0-9_\-=+/.]{1,2048}$/,
    from: /^\d{4}-\d{2}-\d{2}([T ][0-9:.]+(Z|[+-]\d{2}:?\d{2})?)?$/
};

function sendError(res, status, error, message) {
    return res.status(status).json({ status: 'error', error, message });
}

export default async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store');

    if (req.method !== 'GET') {
        res.setHeader('Allow', 'GET');
        return sendError(res, 405, 'method_not_allowed', 'Use GET.');
    }

    const rapidApiKey = process.env.RAPIDAPI_KEY;
    if (!rapidApiKey) {
        console.error('[roulette] RAPIDAPI_KEY environment variable is not set');
        return sendError(res, 500, 'key_not_configured',
            'RAPIDAPI_KEY is not set in Vercel. Add it under Settings → Environment Variables, then redeploy.');
    }

    const query = req.query || {};
    const endpointName = String(query.endpoint || 'live');
    const endpoint = ENDPOINTS[endpointName];
    if (!endpoint) {
        return sendError(res, 400, 'unknown_endpoint',
            `Unknown endpoint "${endpointName}". Use one of: ${Object.keys(ENDPOINTS).join(', ')}.`);
    }

    // Build the upstream query from allowed, validated parameters only
    const upstreamParams = new URLSearchParams();
    for (const name of endpoint.params) {
        const raw = query[name];
        if (raw === undefined || raw === '') continue;
        const value = String(Array.isArray(raw) ? raw[0] : raw);
        if (!PARAM_PATTERNS[name].test(value)) {
            return sendError(res, 400, 'invalid_parameter', `Parameter "${name}" has an invalid value.`);
        }
        upstreamParams.set(name, value);
    }
    for (const name of endpoint.required || []) {
        if (!upstreamParams.has(name)) {
            return sendError(res, 400, 'missing_parameter', `Parameter "${name}" is required for ${endpointName}.`);
        }
    }

    const qs = upstreamParams.toString();
    const url = `https://${RAPIDAPI_HOST}${endpoint.path}${qs ? `?${qs}` : ''}`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);

    try {
        const upstream = await fetch(url, {
            method: 'GET',
            headers: {
                'Accept': 'application/json',
                'x-rapidapi-host': RAPIDAPI_HOST,
                'x-rapidapi-key': rapidApiKey
            },
            signal: controller.signal
        });

        for (const header of PASSTHROUGH_HEADERS) {
            const value = upstream.headers.get(header);
            if (value !== null) res.setHeader(header, value);
        }

        const text = await upstream.text();
        let body;
        try {
            body = text ? JSON.parse(text) : {};
        } catch {
            body = null;
        }

        if (!upstream.ok) {
            // Keep the upstream error shape ({status, error, message}) when there is one
            if (body && typeof body === 'object') {
                return res.status(upstream.status).json({
                    status: 'error',
                    error: body.error || `upstream_${upstream.status}`,
                    message: body.message || 'The roulette API refused the request.',
                    ...(body.renew ? { renew: body.renew } : {})
                });
            }
            return sendError(res, upstream.status, `upstream_${upstream.status}`,
                text.slice(0, 300) || 'The roulette API refused the request.');
        }

        if (body === null) {
            return sendError(res, 502, 'bad_upstream_response', 'The roulette API returned something that is not JSON.');
        }

        return res.status(200).json(body);
    } catch (error) {
        if (error.name === 'AbortError') {
            return sendError(res, 504, 'upstream_timeout', 'The roulette API took too long to answer. Try again.');
        }
        console.error('[roulette] Proxy error:', error);
        return sendError(res, 502, 'upstream_unreachable', 'Could not reach the roulette API.');
    } finally {
        clearTimeout(timer);
    }
}
