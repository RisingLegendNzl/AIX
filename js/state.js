// js/state.js
import * as config from './config.js';

// --- Application State ---
export let history = [];
export let confirmedWinsLog = [];
export let currentVideoURL = null;
export let activePredictionTypes = [];
// NEW: Store the ID of the currently pending calculation
export let currentPendingCalculationId = null;

export let strategyStates = {
    weightedZone: { weight: 1.0, name: 'Neighbour Weighting' },
    proximityBoost: { weight: 1.0, name: 'Proximity Boost' }
};

export let patternMemory = {};

export let adaptiveFactorInfluences = {
    'Hit Rate': 1.0,
    'Streak': 1.0,
    'Proximity to Last Spin': 1.0,
    'Hot Zone Weighting': 1.0,
    'Statistical Trends': 1.0
};

// --- Global Toggle States ---
export let useTrendConfirmation = config.DEFAULT_PARAMETERS.TOGGLES.useTrendConfirmation;
export let useWeightedZone = config.DEFAULT_PARAMETERS.TOGGLES.useWeightedZone;
export let useProximityBoost = config.DEFAULT_PARAMETERS.TOGGLES.useProximityBoost;
export let usePocketDistance = config.DEFAULT_PARAMETERS.TOGGLES.usePocketDistance;
export let useLowestPocketDistance = config.DEFAULT_PARAMETERS.TOGGLES.useLowestPocketDistance;
export let useAdvancedCalculations = config.DEFAULT_PARAMETERS.TOGGLES.useAdvancedCalculations;
export let useDynamicStrategy = config.DEFAULT_PARAMETERS.TOGGLES.useDynamicStrategy;
export let useAdaptivePlay = config.DEFAULT_PARAMETERS.TOGGLES.useAdaptivePlay;
export let useTableChangeWarnings = config.DEFAULT_PARAMETERS.TOGGLES.useTableChangeWarnings;
export let useDueForHit = config.DEFAULT_PARAMETERS.TOGGLES.useDueForHit;
export let useNeighbourFocus = config.DEFAULT_PARAMETERS.TOGGLES.useNeighbourFocus;
export let useLessStrict = config.DEFAULT_PARAMETERS.TOGGLES.useLessStrict;
export let useDynamicTerminalNeighbourCount = config.DEFAULT_PARAMETERS.TOGGLES.useDynamicTerminalNeighbourCount;
export let useOffsetGroups = config.DEFAULT_PARAMETERS.TOGGLES.useOffsetGroups;
export let useOffsetOneSpinBack = config.DEFAULT_PARAMETERS.TOGGLES.useOffsetOneSpinBack;
export let useNoWrap = config.DEFAULT_PARAMETERS.TOGGLES.useNoWrap;
export let betMode = config.DEFAULT_PARAMETERS.TOGGLES.betMode;

// Every strategy toggle name, in one place
export const TOGGLE_KEYS = Object.keys(config.DEFAULT_PARAMETERS.TOGGLES);

/** Current toggle values as a plain object */
export function getToggles() {
    return {
        useTrendConfirmation, useWeightedZone, useProximityBoost, usePocketDistance, useLowestPocketDistance,
        useAdvancedCalculations, useDynamicStrategy, useAdaptivePlay, useTableChangeWarnings,
        useDueForHit, useNeighbourFocus, useLessStrict, useDynamicTerminalNeighbourCount,
        useOffsetGroups, useOffsetOneSpinBack, useNoWrap, betMode
    };
}

/**
 * Id for a new history item. Ids order the history (oldest to newest) everywhere, so a new
 * item must always sort after every existing one, including replayed items whose ids were
 * made from the clock plus their position.
 */
export function nextHistoryId(items = history) {
    let maxId = 0;
    for (const item of items) if (item.id > maxId) maxId = item.id;
    return Math.max(Date.now(), maxId + 1);
}

/**
 * The full run of spins behind the resolved history, oldest first: the first calculation's
 * two input numbers followed by every result. Replaying this gives back every calculation.
 */
export function spinSequence(items = history) {
    const resolved = items
        .filter(item => item.winningNumber !== null && item.winningNumber !== undefined && item.status !== 'pending')
        .sort((a, b) => a.id - b.id);
    if (resolved.length === 0) return [];
    const first = resolved[0];
    const seeds = [first.num1, first.num2].filter(n => Number.isInteger(n));
    return [...(seeds.length === 2 ? seeds : []), ...resolved.map(item => item.winningNumber)];
}

// --- State Modifying Functions ---
export function setHistory(newHistory) { history = newHistory; }
export function setConfirmedWinsLog(newLog) { confirmedWinsLog = newLog; }
export function setCurrentVideoURL(url) { currentVideoURL = url; }
export function setActivePredictionTypes(types) { activePredictionTypes = types; }
export function setStrategyStates(states) { strategyStates = states; }
export function setPatternMemory(memory) { patternMemory = memory; }
export function setAdaptiveFactorInfluences(influences) { adaptiveFactorInfluences = influences; }

// NEW: Setter for currentPendingCalculationId with logging
export function setCurrentPendingCalculationId(id) {
    if (currentPendingCalculationId !== id) {
        console.log(`STATE: currentPendingCalculationId changed from ${currentPendingCalculationId} to ${id}`);
    }
    currentPendingCalculationId = id;
}

export function setToggles(toggles) {
    useTrendConfirmation = toggles.useTrendConfirmation;
    useWeightedZone = toggles.useWeightedZone;
    useProximityBoost = toggles.useProximityBoost;
    usePocketDistance = toggles.usePocketDistance;
    useLowestPocketDistance = toggles.useLowestPocketDistance;
    useAdvancedCalculations = toggles.useAdvancedCalculations;
    useDynamicStrategy = toggles.useDynamicStrategy;
    useAdaptivePlay = toggles.useAdaptivePlay;
    useTableChangeWarnings = toggles.useTableChangeWarnings;
    useDueForHit = toggles.useDueForHit;
    useNeighbourFocus = toggles.useNeighbourFocus;
    useLessStrict = toggles.useLessStrict;
    useDynamicTerminalNeighbourCount = toggles.useDynamicTerminalNeighbourCount;
    // Saved states from before these toggles existed fall back to the defaults
    const d = config.DEFAULT_PARAMETERS.TOGGLES;
    useOffsetGroups = toggles.useOffsetGroups ?? d.useOffsetGroups;
    useOffsetOneSpinBack = toggles.useOffsetOneSpinBack ?? d.useOffsetOneSpinBack;
    useNoWrap = toggles.useNoWrap ?? d.useNoWrap;
    betMode = config.BET_MODE_IDS.includes(toggles.betMode) ? toggles.betMode : d.betMode;
}

export function saveState() {
    localStorage.setItem('terminalCalculatorState', JSON.stringify({
        history,
        confirmedWinsLog,
        strategyStates,
        patternMemory,
        adaptiveFactorInfluences,
        currentPendingCalculationId, // NEW: Save the pending ID
        TOGGLES: getToggles(),
        TOGGLE_DEFAULTS_VERSION: config.TOGGLE_DEFAULTS_VERSION,
        STRATEGY_CONFIG: config.STRATEGY_CONFIG,
        ADAPTIVE_LEARNING_RATES: config.ADAPTIVE_LEARNING_RATES
    }));
}