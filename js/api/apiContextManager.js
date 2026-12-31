// js/api/apiContextManager.js - API Context Manager
// Manages API state, live polling, deduplication, and context data

import { sectorContext } from './sectorContext.js';
import { numberContext } from './numberContext.js';
import { getLive, getHistoryPage, isRound, MIN_SECONDS_BETWEEN_ROUNDS, MIN_POLL_MS, MAX_POLL_MS } from './evolutionApi.js';

const MAX_BACKOFF_MS = 60000; // added to the normal wait after repeated errors
// Errors that mean polling cannot succeed until the person changes something
const FATAL_POLL_ERRORS = new Set([
    'quota_exceeded', 'invalid_key', 'key_replaced', 'key_not_configured',
    'plan_ended', 'table_not_entitled', 'game_not_entitled'
]);

class ApiContextManager {
    constructor() {
        this.currentProvider = 'evolution';
        this.currentTable = null;
        this.isLivePolling = false;
        this.pollingTimer = null;
        this.pollGeneration = 0;
        this.lastSpin = null;
        this.lastApiResponse = null;
        this.pollingIntervalMs = MIN_POLL_MS;
        this.autoModeEnabled = false;

        // Newest round already handled, so live polling only reports newer ones
        this.lastRoundId = null;
        this.lastRoundTimestamp = null;
        // Results typed in by hand since that round, oldest first, so live mode doesn't record them again
        this.typedResults = [];

        // Plan info from /v1/meta, and the history the context was calibrated on
        this.meta = null;
        this.calibrationWindow = null;
        this.contextSpins = []; // Store spin history for current context (newest first)
        this.sectorDataAvailable = false; // Track if sector data is available
        this.numberDataAvailable = false; // Track if number-level data is available
        
        // Track data quality information
        this.lastDataQuality = null;
        this.historicalMaxReceived = false;
        this.numberHistoricalMaxReceived = false;
    }

    /**
     * Enables auto mode (API becomes input source)
     */
    enableAutoMode() {
        this.autoModeEnabled = true;
    }

    /**
     * Disables auto mode (manual input enabled)
     */
    disableAutoMode() {
        this.autoModeEnabled = false;
        this.stopLivePolling(); // Stop polling when disabling auto mode
    }

    /**
     * Sets auto mode state (convenience method for toggle)
     * @param {boolean} enabled - True to enable auto mode, false to disable
     */
    setAutoMode(enabled) {
        if (enabled) {
            this.enableAutoMode();
        } else {
            this.disableAutoMode();
        }
    }

    /**
     * Checks if auto mode is currently enabled
     * @returns {boolean} True if auto mode is enabled
     */
    isAutoModeEnabled() {
        return this.autoModeEnabled;
    }

    /**
     * Checks if currently in live polling mode (alias for isPolling)
     * @returns {boolean} True if live polling is active
     */
    isLivePollingActive() {
        return this.isLivePolling;
    }

    /**
     * Sets provider and table for context
     * @param {string} provider - Provider name
     * @param {string} table - Table name
     */
    setContext(provider, table) {
        // If changing provider/table, reset context
        if (this.currentProvider !== provider || this.currentTable !== table) {
            this.stopLivePolling();
            this.contextSpins = [];
            this.sectorDataAvailable = false;
            this.numberDataAvailable = false;
            this.lastRoundId = null;
            this.lastRoundTimestamp = null;
            this.typedResults = [];
            this.calibrationWindow = null;
            sectorContext.reset();
            numberContext.reset();
        }
        this.currentProvider = provider;
        this.currentTable = table;
    }

    /**
     * Stores /v1/meta (plan, usage, tables)
     * @param {Object} meta
     */
    setMeta(meta) {
        this.meta = meta;
    }

    getMeta() {
        return this.meta;
    }

    /**
     * Marks the newest round already in the app, so live polling starts after it
     * @param {{round_id: string, timestamp: string}|null} round
     * @param {number[]} [typedAhead] - Results typed in that are newer than this round, oldest first
     */
    markLatestRound(round, typedAhead = []) {
        if (!round) return;
        this.lastRoundId = round.round_id ?? null;
        this.lastRoundTimestamp = round.timestamp ?? null;
        this.typedResults = [...typedAhead];
    }

    /** Remembers a result typed in by hand, so live mode can tell it is already recorded */
    noteTypedResult(number) {
        if (this.lastRoundId !== null) this.typedResults.push(number);
    }

    /**
     * Drops rounds that were already typed in by hand.
     * @param {Array} rounds - New rounds, oldest first
     * @returns {{rounds: Array, typedAhead: number[]}} What is left to record, and typed
     *   results the feed has not reached yet
     * @private
     */
    _withoutTyped(rounds) {
        const typed = this.typedResults;
        for (let start = 0; start < typed.length; start++) {
            const overlap = Math.min(typed.length - start, rounds.length);
            if (rounds.slice(0, overlap).every((r, i) => r.number === typed[start + i])) {
                return { rounds: rounds.slice(overlap), typedAhead: typed.slice(start + overlap) };
            }
        }
        return { rounds, typedAhead: [] };
    }

    /**
     * Records which stretch of history the sector/number max values describe
     * @param {{rounds: number, label: string}|null} window
     */
    setCalibrationWindow(window) {
        this.calibrationWindow = window;
        sectorContext.setCalibrationWindow(window);
        numberContext.setCalibrationWindow(window);
    }

    getCalibrationWindow() {
        return this.calibrationWindow;
    }

    /**
     * Sets the live poll interval (never faster than MIN_POLL_MS)
     * @param {number} ms
     */
    setPollingInterval(ms) {
        this.pollingIntervalMs = Math.max(MIN_POLL_MS, Math.round(ms));
    }

    getPollingInterval() {
        return this.pollingIntervalMs;
    }

    /**
     * Gets a unique context identifier
     * @returns {string|null} Context ID or null if no context set
     */
    getContextId() {
        if (!this.currentProvider || !this.currentTable) {
            return null;
        }
        return `${this.currentProvider}:${this.currentTable}`;
    }

    /**
     * Stores the last API response for reference
     * @param {Object} response - API response data
     */
    setLastApiResponse(response) {
        this.lastApiResponse = response;
    }

    /**
     * Gets the last stored API response
     * @returns {Object|null} Last API response or null
     */
    getLastApiResponse() {
        return this.lastApiResponse;
    }

    /**
     * Starts polling /v1/live for the current table.
     * New rounds are delivered oldest first; rounds missed between polls are
     * recovered from /v1/history when the gap is longer than one spin.
     * @param {Object} handlers
     * @param {Function} handlers.onRounds  async (rounds[]) => void, called with new rounds
     * @param {Function} [handlers.onStatus] (status) => void; status.type is one of
     *        'tick' | 'baseline' | 'stale' | 'closed' | 'retry' | 'stopped' | 'missed'
     * @param {Function} [handlers.getIntervalMs] () => number, read before each wait
     */
    startLivePolling({ onRounds, onStatus = () => {}, getIntervalMs } = {}) {
        if (this.isLivePolling || !this.currentTable || typeof onRounds !== 'function') {
            return false;
        }

        this.isLivePolling = true;
        const generation = ++this.pollGeneration;
        const table = this.currentTable;
        let backoffMs = 0;

        const waitMs = () => Math.min(MAX_POLL_MS, this.pollingIntervalMs) + backoffMs;
        const schedule = () => {
            if (!this.isLivePolling || generation !== this.pollGeneration) return;
            if (getIntervalMs) this.setPollingInterval(getIntervalMs());
            this.pollingTimer = setTimeout(tick, waitMs());
        };

        const tick = async () => {
            if (!this.isLivePolling || generation !== this.pollGeneration) return;
            try {
                const live = await getLive(table);
                if (generation !== this.pollGeneration) return;
                backoffMs = 0;

                const entry = live.tables.find(t => t.table_id === table);
                if (!entry || !entry.latest) {
                    onStatus({ type: 'closed', table });
                    return schedule();
                }

                onStatus({ type: entry.stale ? 'stale' : 'tick', table: entry });

                const latest = entry.latest;
                // The timestamp settles it if the feed changes its ID format mid-session
                if (!isRound(latest) || latest.round_id === this.lastRoundId || latest.timestamp === this.lastRoundTimestamp) {
                    return schedule();
                }

                // First sight of this table with nothing loaded: remember it, don't replay it
                if (this.lastRoundId === null) {
                    this.markLatestRound(latest);
                    onStatus({ type: 'baseline', table: entry, round: latest });
                    return schedule();
                }

                const landed = await this._roundsSinceLast(table, latest, onStatus);
                if (generation !== this.pollGeneration) return;

                const { rounds, typedAhead } = this._withoutTyped(landed);
                this.markLatestRound(latest, typedAhead);
                if (rounds.length > 0) {
                    await onRounds(rounds);
                }
            } catch (error) {
                if (generation !== this.pollGeneration) return;
                if (FATAL_POLL_ERRORS.has(error.code)) {
                    this.stopLivePolling();
                    onStatus({ type: 'stopped', error });
                    return;
                }
                backoffMs = Math.min(MAX_BACKOFF_MS, backoffMs ? backoffMs * 2 : 5000);
                onStatus({ type: 'retry', error, retryInMs: waitMs() });
            }
            schedule();
        };

        console.log('[ApiContext] Live polling started for', table);
        tick();
        return true;
    }

    /**
     * New rounds after lastRoundId, oldest first. Reads /v1/history when the time
     * since the last known round is long enough for spins to have been missed.
     * @private
     */
    async _roundsSinceLast(table, latest, onStatus) {
        const lastTime = this.lastRoundTimestamp ? Date.parse(this.lastRoundTimestamp) : NaN;
        const latestTime = Date.parse(latest.timestamp);
        const secondsBetween = (latestTime - lastTime) / 1000;

        if (!Number.isFinite(secondsBetween) || secondsBetween < MIN_SECONDS_BETWEEN_ROUNDS * 1.5) {
            return [latest];
        }

        try {
            const page = await getHistoryPage({ table, from: this.lastRoundTimestamp, limit: 1000 });
            const newer = [];
            let sawGap = false;
            for (const item of page.items) { // newest first
                if (item.type === 'gap') { sawGap = true; continue; }
                if (!isRound(item)) continue;
                if (item.round_id === this.lastRoundId) break;
                if (Date.parse(item.timestamp) <= lastTime) break;
                newer.push(item);
            }
            const recovered = newer.filter(r => r.round_id !== latest.round_id).length;
            if (!newer.some(r => r.round_id === latest.round_id)) newer.unshift(latest);
            if (sawGap) {
                onStatus({ type: 'missed', reason: 'gap' });
            } else if (recovered === 0 && secondsBetween > MIN_SECONDS_BETWEEN_ROUNDS * 3) {
                // History is filled in batches and may not have the in-between rounds yet
                onStatus({ type: 'missed', reason: 'history_lag' });
            }
            return newer.reverse();
        } catch (error) {
            onStatus({ type: 'missed', reason: 'history_failed', error });
            return [latest];
        }
    }

    /**
     * Stops live polling
     */
    stopLivePolling() {
        if (this.pollingTimer) {
            clearTimeout(this.pollingTimer);
            this.pollingTimer = null;
        }
        if (this.isLivePolling) {
            console.log('[ApiContext] Live polling stopped');
        }
        this.isLivePolling = false;
        this.pollGeneration++;
    }

    /**
     * Adds a new spin to context
     * @param {number} spin - Spin number to add
     * @param {Object} [options]
     * @param {boolean} [options.force=false] - Add even if it equals the newest spin.
     *        Live rounds are already de-duplicated by round ID, and the same number
     *        can genuinely come up twice in a row.
     * @returns {boolean} True if spin was added
     */
    addSpin(spin, { force = false } = {}) {
        // Manual entries: treat an identical newest spin as a duplicate submission
        if (!force && this.contextSpins.length > 0 && this.contextSpins[0] === spin) {
            return false;
        }
        
        // Add to front (newest first)
        this.contextSpins.unshift(spin);
        
        // Keep max 50 spins
        if (this.contextSpins.length > 50) {
            this.contextSpins.pop();
        }
        
        this.lastSpin = spin;

        // With API history loaded, step the long streaks on by one spin; recounting
        // from the 50 kept spins would cut every streak off at 50.
        if (sectorContext.dataSource === 'api') {
            sectorContext.advanceWithSpin(spin);
        } else {
            sectorContext.calculateFromSpinHistory(this.contextSpins);
        }
        if (numberContext.dataSource === 'api') {
            numberContext.advanceWithSpin(spin);
        } else {
            numberContext.calculateFromSpinHistory(this.contextSpins);
        }
        
        return true;
    }

    /**
     * Newest spins in the context (newest first)
     * @param {number} count
     * @returns {Array<number>}
     */
    getRecentSpins(count = 2) {
        return this.contextSpins.slice(0, count);
    }

    /**
     * Replaces all context spins (used when loading history)
     * @param {Array<number>} spins - Array of spins (newest first)
     */
    replaceContextSpins(spins) {
        this.contextSpins = spins.slice(0, 50);
        this.lastSpin = spins[0] ?? null;
        
        // API-calibrated streaks come from the full loaded history; only fall back
        // to counting the kept spins when there is no API data
        if (sectorContext.dataSource !== 'api') {
            sectorContext.calculateFromSpinHistory(this.contextSpins);
        }
        if (numberContext.dataSource !== 'api') {
            numberContext.calculateFromSpinHistory(this.contextSpins);
        }
    }

    /**
     * Gets current context spin history
     * @returns {Array<number>} Array of spins (newest to oldest)
     */
    getContextSpins() {
        return [...this.contextSpins]; // Return a copy to prevent external mutation
    }

    /**
     * Updates sector context from API losses data
     * @param {Object} lossesData - Sector losses data from API
     * @returns {boolean} True if update was successful
     */
    updateSectorContext(lossesData) {
        if (!lossesData || !lossesData.sectors) {
            console.log('[ApiContext] No sector losses data to update');
            return false;
        }
        
        // Store data quality info
        this.lastDataQuality = lossesData.dataQuality;
        this.historicalMaxReceived = lossesData.hasHistoricalMax;
        
        // Convert normalized format to sectorContext format
        const apiData = [];
        for (const [name, data] of Object.entries(lossesData.sectors)) {
            apiData.push({
                name,
                losses: data.current,
                max: data.max
            });
        }
        
        const success = sectorContext.updateFromApi(apiData);
        this.sectorDataAvailable = success;
        
        console.log('[ApiContext] Sector context updated:', {
            success,
            hasHistoricalMax: lossesData.hasHistoricalMax,
            dataQuality: lossesData.dataQuality,
            apiMaxValuesReceived: lossesData.apiMaxValuesReceived || []
        });
        
        return success;
    }

    /**
     * Updates number-level context from API losses data
     * @param {Object} numberLossesData - Number losses data from API
     * @returns {boolean} True if update was successful
     */
    updateNumberContext(numberLossesData) {
        if (!numberLossesData || !numberLossesData.numbers) {
            console.log('[ApiContext] No number losses data to update');
            return false;
        }
        
        // Store data quality info
        this.numberHistoricalMaxReceived = numberLossesData.hasHistoricalMax;
        
        // Convert normalized format to numberContext format
        const apiData = {};
        for (const [num, data] of Object.entries(numberLossesData.numbers)) {
            apiData[num] = {
                losses: data.current,
                max: data.max
            };
        }
        
        const success = numberContext.updateFromApi(apiData);
        this.numberDataAvailable = success;
        
        console.log('[ApiContext] Number context updated:', {
            success,
            hasHistoricalMax: numberLossesData.hasHistoricalMax,
            dataQuality: numberLossesData.dataQuality,
            numbersReceived: Object.keys(numberLossesData.numbers).length
        });
        
        return success;
    }

    /**
     * Checks if sector data with historical max is available
     * @returns {boolean} True if full sector data with API-provided max is available
     */
    hasSectorData() {
        return this.sectorDataAvailable && sectorContext.isInitialized;
    }

    /**
     * Checks if number-level data with historical max is available
     * @returns {boolean} True if full number data with API-provided max is available
     */
    hasNumberData() {
        return this.numberDataAvailable && numberContext.isInitialized;
    }

    /**
     * Checks if any context data is available (sector or number)
     * This is key for allowing analysis without full data
     * @returns {boolean} True if any context data is available
     */
    hasAnyContextData() {
        return this.hasSectorData() || this.hasNumberData() || 
               sectorContext.isInitialized || numberContext.isInitialized;
    }

    /**
     * Checks if historical max data was derived from API history (sector)
     * @returns {boolean} True if API provided historical max values for sectors
     */
    hasHistoricalMaxData() {
        return this.historicalMaxReceived && sectorContext.dataSource === 'api';
    }

    /**
     * Checks if historical max data was derived from API history (number-level)
     * @returns {boolean} True if API provided historical max values for numbers
     */
    hasNumberHistoricalMaxData() {
        return this.numberHistoricalMaxReceived && numberContext.dataSource === 'api';
    }

    /**
     * Gets the current data source status for UI display
     * @returns {Object} Status object with label, description, and calibration state
     */
    getDataSourceStatus() {
        // Prefer number-level data status if available
        if (this.hasNumberData()) {
            return numberContext.getDataSourceStatus();
        }
        return sectorContext.getDataSourceStatus();
    }

    /**
     * Gets sector context for a group's hit zone
     * @param {Array<number>} hitZoneNumbers - Numbers in the group's hit zone
     * @returns {Object} Sector context for the group
     */
    getGroupSectorContext(hitZoneNumbers) {
        return sectorContext.calculateGroupSectorContext(hitZoneNumbers);
    }

    /**
     * Gets number-level context for a group's hit zone
     * This is the key method for number-level streak aggregation to groups
     * @param {Array<number>} hitZoneNumbers - Numbers in the group's hit zone
     * @returns {Object} Number context for the group
     */
    getGroupNumberContext(hitZoneNumbers) {
        return numberContext.calculateGroupContext(hitZoneNumbers);
    }

    /**
     * Gets combined context for a calculation group
     * Aggregates both sector and number-level data
     * @param {Array<number>} hitZoneNumbers - Numbers in the group's hit zone
     * @returns {Object} Combined context for the group
     */
    getGroupContext(hitZoneNumbers) {
        const sectorCtx = this.getGroupSectorContext(hitZoneNumbers);
        const numberCtx = this.getGroupNumberContext(hitZoneNumbers);
        
        return {
            sector: sectorCtx,
            number: numberCtx,
            // Use number-level data if available, otherwise fall back to sector
            hasContext: numberCtx.hasContext || sectorCtx.hasContext,
            primarySource: numberCtx.hasContext && numberCtx.hasApiData ? 'number' : 
                          (sectorCtx.hasContext && sectorCtx.hasApiData ? 'sector' : 'calculated'),
            // Aggregate severity (prefer number-level as it's more granular)
            aggregateSeverity: numberCtx.hasContext ? numberCtx.aggregateSeverity : 
                              (sectorCtx.hasContext ? sectorCtx.aggregateSeverity : 0),
            contextDescription: numberCtx.hasContext ? numberCtx.contextDescription : 
                               (sectorCtx.hasContext ? sectorCtx.contextDescription : 'No context available')
        };
    }

    /**
     * Gets sector context explanation for UI display
     * @param {Object} groupContext - Context from getGroupSectorContext
     * @returns {Object} Explanation object for UI
     */
    getSectorExplanation(groupContext) {
        return sectorContext.generateExplanation(groupContext);
    }

    /**
     * Gets number context explanation for UI display
     * @param {Object} groupContext - Context from getGroupNumberContext
     * @returns {Object} Explanation object for UI
     */
    getNumberExplanation(groupContext) {
        return numberContext.generateExplanation(groupContext);
    }

    /**
     * Gets the confidence modifier from sector context
     * @param {Object} groupContext - Sector context object
     * @returns {number} Confidence modifier (0.85 to 1.0)
     */
    getSectorConfidenceModifier(groupContext) {
        return sectorContext.getConfidenceModifier(groupContext);
    }

    /**
     * Gets the confidence modifier from number context
     * @param {Object} groupContext - Number context object
     * @returns {number} Confidence modifier (0.85 to 1.0)
     */
    getNumberConfidenceModifier(groupContext) {
        return numberContext.getConfidenceModifier(groupContext);
    }

    /**
     * Gets the best available confidence modifier
     * Prefers number-level if available
     * @param {Array<number>} hitZoneNumbers - Numbers in the group's hit zone
     * @returns {number} Confidence modifier (0.85 to 1.0)
     */
    getConfidenceModifier(hitZoneNumbers) {
        if (this.hasNumberData()) {
            const ctx = this.getGroupNumberContext(hitZoneNumbers);
            return this.getNumberConfidenceModifier(ctx);
        }
        if (this.hasSectorData()) {
            const ctx = this.getGroupSectorContext(hitZoneNumbers);
            return this.getSectorConfidenceModifier(ctx);
        }
        return 1.0; // No modification if no data
    }

    /**
     * Gets sector summary for all sectors
     * @returns {Object} Summary of all sector data
     */
    getSectorSummary() {
        const summary = {
            dataSource: sectorContext.dataSource,
            isInitialized: sectorContext.isInitialized,
            sectors: {}
        };
        
        // Get severity for each sector
        const sectorIds = ['red', 'black', 'dozen1', 'dozen2', 'dozen3', 
                          'column1', 'column2', 'column3', 'low', 'high', 'even', 'odd'];
        
        for (const sectorId of sectorIds) {
            const severity = sectorContext.getSectorSeverity(sectorId);
            summary.sectors[sectorId] = severity;
        }
        
        return summary;
    }

    /**
     * Gets number summary for all numbers
     * @returns {Object} Summary of all number data
     */
    getNumberSummary() {
        return numberContext.getSummary();
    }

    /**
     * Clears context spins and losses data but preserves provider/table settings
     * Use this when clearing history but wanting to maintain the current context source
     */
    clearContext() {
        this.contextSpins = [];
        this.lastSpin = null;
        this.lastApiResponse = null;
        this.sectorDataAvailable = false;
        this.numberDataAvailable = false;
        this.lastDataQuality = null;
        this.historicalMaxReceived = false;
        this.numberHistoricalMaxReceived = false;
        this.lastRoundId = null;
        this.lastRoundTimestamp = null;
        this.calibrationWindow = null;
        sectorContext.reset();
        numberContext.reset();
        // Note: currentProvider and currentTable are preserved
        // Note: autoModeEnabled and polling state are preserved
    }

    /**
     * Resets all context data including provider/table settings
     */
    reset() {
        this.clearContext();
        this.currentProvider = 'evolution';
        this.currentTable = null;
        this.stopLivePolling();
        this.autoModeEnabled = false;
    }

    /**
     * Gets current polling state
     * @returns {boolean} True if currently polling
     */
    isPolling() {
        return this.isLivePolling;
    }
}

// Export singleton instance
export const apiContext = new ApiContextManager();

// Export class for testing
export { ApiContextManager };