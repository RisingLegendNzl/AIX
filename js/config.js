// config.js
// Parameters for severity bonus, overlap penalty and scoring

export const DEBUG_MODE = false;

// --- Default Strategy Parameters ---
export const DEFAULT_PARAMETERS = {
    STRATEGY_CONFIG: {
        // Learning and Weighting
        learningRate_success: 0.25,
        learningRate_failure: 0.15,
        maxWeight: 5.0,
        minWeight: 0.05,
        decayFactor: 0.92,

        // Pattern Recognition
        patternMinAttempts: 4,
        patternSuccessThreshold: 60,
        triggerMinAttempts: 4,
        triggerSuccessThreshold: 55,

        // Scoring Thresholds and Multipliers
        hitRateThreshold: 35,
        hitRateMultiplier: 1.2,
        maxStreakPoints: 25,
        streakMultiplier: 5,
        proximityMaxDistance: 5,
        proximityMultiplier: 2.5,
        maxNeighbourPoints: 20,
        neighbourMultiplier: 1.0,

        // Adaptive Play Thresholds
        ADAPTIVE_STRONG_PLAY_THRESHOLD: 50,
        ADAPTIVE_PLAY_THRESHOLD: 25,
        LESS_STRICT_STRONG_PLAY_THRESHOLD: 35,
        LESS_STRICT_PLAY_THRESHOLD: 15,
        LESS_STRICT_HIGH_HIT_RATE_THRESHOLD: 55,
        LESS_STRICT_MIN_STREAK: 3,
        SIMPLE_PLAY_THRESHOLD: 20,
        MIN_TREND_HISTORY_FOR_CONFIRMATION: 3,

        // Table Change Warning Parameters
        WARNING_ROLLING_WINDOW_SIZE: 10,
        WARNING_MIN_PLAYS_FOR_EVAL: 5,
        WARNING_LOSS_STREAK_THRESHOLD: 4,
        WARNING_ROLLING_WIN_RATE_THRESHOLD: 40,
        DEFAULT_AVERAGE_WIN_RATE: 45,
        WARNING_FACTOR_SHIFT_WINDOW_SIZE: 5,
        WARNING_FACTOR_SHIFT_DIVERSITY_THRESHOLD: 0.8,
        WARNING_FACTOR_SHIFT_MIN_DOMINANCE_PERCENT: 50,

        // Pocket Distance Multipliers
        LOW_POCKET_DISTANCE_BOOST_MULTIPLIER: 1.5,
        HIGH_POCKET_DISTANCE_SUPPRESS_MULTIPLIER: 0.5,
        
        // Conditional Probability Parameters
        conditionalProbMultiplier: 10,
        minConditionalSampleSize: 5,
        
        // NEW: Severity Bonus Parameters (for number context integration)
        severityMultiplier: 5,      // How much severity bonus contributes to score
        severityThreshold: 0.5,     // Minimum severity ratio to trigger bonus
        
        // NEW: Overlap Penalty Parameters
        overlapPenaltyWeight: 0.2,  // Weight of overlap penalty (0-1)
        overlapPenaltyWindow: 5     // Number of recent failures to consider
    },
    ADAPTIVE_LEARNING_RATES: {
        SUCCESS: 0.15, 
        FAILURE: 0.1,  
        MIN_INFLUENCE: 0.2, 
        MAX_INFLUENCE: 2.5,
        FORGET_FACTOR: 0.995,
        CONFIDENCE_WEIGHTING_MULTIPLIER: 0.02,
        CONFIDENCE_WEIGHTING_MIN_THRESHOLD: 5
    },
    // Highest hit rate of all 12,288 combinations (Dec 2026 test): these steer the pick
    // towards groups covering the most numbers (about 40% of spins hit in the long run).
    // Table change warnings skips bets in cold patches without lowering the hit rate.
    // Dynamic terminal neighbour count stays off: it shrinks the zones and cuts the hit rate to about 37%.
    TOGGLES: {
        useTrendConfirmation: true,
        useWeightedZone: false,
        useProximityBoost: true,
        usePocketDistance: false,
        useLowestPocketDistance: true,
        useAdvancedCalculations: true,
        useDynamicStrategy: false,
        useAdaptivePlay: false,
        useTableChangeWarnings: true,
        useDueForHit: false,
        useNeighbourFocus: false,
        useLessStrict: false,
        useDynamicTerminalNeighbourCount: false,
        useOffsetGroups: true,
        useOffsetOneSpinBack: false,
        useNoWrap: true,
        // Bet size: which numbers the recommendation puts chips on (see BET_MODES)
        betMode: 'top2',
    }
};

// Bet sizes. More numbers raises the hit rate; every extra number costs one more unit,
// so each size loses about the same share of the stake over time (house edge 2.7%).
// Hit rates and sizes measured on real spins and a fair wheel (Dec 2026).
export const BET_MODES = [
    { id: 'single', label: 'One group', detail: 'About 15 numbers, hits about 40%' },
    { id: 'widest', label: 'Widest group', detail: 'About 17 numbers, hits about 45%' },
    { id: 'top2', label: 'Top two groups', detail: 'About 23 numbers, hits about 63%' },
    { id: 'top3', label: 'Top three groups', detail: 'About 28 numbers, hits about 77%' }
];
export const BET_MODE_IDS = BET_MODES.map(m => m.id);

// Bump when DEFAULT_PARAMETERS.TOGGLES changes so saved setups move to the new defaults once
export const TOGGLE_DEFAULTS_VERSION = 3;

// --- STRATEGY PRESETS ---
export const STRATEGY_PRESETS = {
    highestWinRate: {
        STRATEGY_CONFIG: {
            ...DEFAULT_PARAMETERS.STRATEGY_CONFIG,
            learningRate_success: 0.35,
            learningRate_failure: 0.05,
            maxWeight: 6.0,
            minWeight: 0.03,
            decayFactor: 0.88,
            patternMinAttempts: 5,
            patternSuccessThreshold: 68,
            triggerMinAttempts: 5,
            triggerSuccessThreshold: 63,
            ADAPTIVE_STRONG_PLAY_THRESHOLD: 60,
            ADAPTIVE_PLAY_THRESHOLD: 30,
            WARNING_LOSS_STREAK_THRESHOLD: 5,
            WARNING_ROLLING_WIN_RATE_THRESHOLD: 35,
            WARNING_FACTOR_SHIFT_WINDOW_SIZE: 7,
            WARNING_FACTOR_SHIFT_DIVERSITY_THRESHOLD: 0.7,
            WARNING_FACTOR_SHIFT_MIN_DOMINANCE_PERCENT: 40,
            LOW_POCKET_DISTANCE_BOOST_MULTIPLIER: 2.0,
            conditionalProbMultiplier: 12,
            minConditionalSampleSize: 4,
            // Enhanced for highest win rate
            severityMultiplier: 8,
            severityThreshold: 0.4,
            overlapPenaltyWeight: 0.3
        },
        ADAPTIVE_LEARNING_RATES: {
            ...DEFAULT_PARAMETERS.ADAPTIVE_LEARNING_RATES,
            FORGET_FACTOR: 0.99,
            CONFIDENCE_WEIGHTING_MULTIPLIER: 0.015,
        },
        TOGGLES: { 
            ...DEFAULT_PARAMETERS.TOGGLES, 
            useTrendConfirmation: true, 
            useWeightedZone: true, 
            useProximityBoost: true, 
            useLessStrict: false, 
            useAdaptivePlay: true, 
            useTableChangeWarnings: true, 
            useLowestPocketDistance: true 
        }
    },
    aggressiveSignals: {
        STRATEGY_CONFIG: {
            ...DEFAULT_PARAMETERS.STRATEGY_CONFIG,
            ADAPTIVE_STRONG_PLAY_THRESHOLD: 40,
            ADAPTIVE_PLAY_THRESHOLD: 15,
            WARNING_LOSS_STREAK_THRESHOLD: 6,
            WARNING_ROLLING_WIN_RATE_THRESHOLD: 30,
            WARNING_FACTOR_SHIFT_WINDOW_SIZE: 10,
            WARNING_FACTOR_SHIFT_DIVERSITY_THRESHOLD: 0.5,
            WARNING_FACTOR_SHIFT_MIN_DOMINANCE_PERCENT: 30,
            LOW_POCKET_DISTANCE_BOOST_MULTIPLIER: 1.8,
            HIGH_POCKET_DISTANCE_SUPPRESS_MULTIPLIER: 0.2,
            conditionalProbMultiplier: 15,
            minConditionalSampleSize: 3,
            // Aggressive settings
            severityMultiplier: 10,
            severityThreshold: 0.3,
            overlapPenaltyWeight: 0.1
        },
        ADAPTIVE_LEARNING_RATES: {
            ...DEFAULT_PARAMETERS.ADAPTIVE_LEARNING_RATES,
            FORGET_FACTOR: 0.98,
            CONFIDENCE_WEIGHTING_MULTIPLIER: 0.025,
        },
        TOGGLES: { 
            ...DEFAULT_PARAMETERS.TOGGLES, 
            useTrendConfirmation: true, 
            useWeightedZone: true, 
            useProximityBoost: true, 
            useLessStrict: true, 
            useAdaptivePlay: true,
            useTableChangeWarnings: true, 
            useLowestPocketDistance: true 
        }
    },
    conservative: {
        STRATEGY_CONFIG: {
            ...DEFAULT_PARAMETERS.STRATEGY_CONFIG,
            learningRate_success: 0.15,
            learningRate_failure: 0.2,
            maxWeight: 4.0,
            minWeight: 0.1,
            decayFactor: 0.95,
            ADAPTIVE_STRONG_PLAY_THRESHOLD: 65,
            ADAPTIVE_PLAY_THRESHOLD: 40,
            WARNING_LOSS_STREAK_THRESHOLD: 3,
            WARNING_ROLLING_WIN_RATE_THRESHOLD: 45,
            LOW_POCKET_DISTANCE_BOOST_MULTIPLIER: 1.2,
            conditionalProbMultiplier: 8,
            minConditionalSampleSize: 7,
            // Conservative settings
            severityMultiplier: 3,
            severityThreshold: 0.6,
            overlapPenaltyWeight: 0.4
        },
        ADAPTIVE_LEARNING_RATES: {
            ...DEFAULT_PARAMETERS.ADAPTIVE_LEARNING_RATES,
            FORGET_FACTOR: 0.999,
            CONFIDENCE_WEIGHTING_MULTIPLIER: 0.01,
        },
        TOGGLES: { 
            ...DEFAULT_PARAMETERS.TOGGLES, 
            useTrendConfirmation: true, 
            useWeightedZone: true, 
            useProximityBoost: false, 
            useLessStrict: false, 
            useAdaptivePlay: true, 
            useTableChangeWarnings: true, 
            useLowestPocketDistance: false 
        }
    }
};

// --- Core Roulette Data ---
export const terminalMapping = {
    0: [4, 6], 1: [8], 2: [7, 9], 3: [8], 4: [11], 5: [12, 10], 6: [11], 7: [14, 2],
    8: [15, 13, 3, 1], 9: [14, 2], 10: [17, 5], 11: [18, 16, 6, 4], 12: [17, 5],
    13: [20, 23], 14: [9, 21, 7, 19], 15: [8, 20], 16: [11], 17: [12, 24, 10, 22],
    18: [11, 23], 19: [14, 26], 20: [13, 25, 15, 27], 21: [14, 26], 22: [17, 29],
    23: [18, 30, 16, 28], 24: [17, 29], 25: [20, 32], 26: [19, 31, 33, 21],
    27: [20, 32], 28: [23, 35], 29: [22, 34, 24, 36], 30: [23, 35], 31: [26],
    32: [25, 27], 33: [26], 34: [29], 35: [28, 30], 36: [29]
};

export const rouletteWheel = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26];

// --- Prediction Types ---
export const allPredictionTypes = [
    { id: 'diffMinus', label: 'Minus', displayLabel: 'Minus Group', colorClass: 'bg-amber-500', calculateBase: (n1, n2) => Math.abs(n2 - n1) - 1 },
    { id: 'diffResult', label: 'Result', displayLabel: 'Result Group', colorClass: 'bg-blue-500', textColor: '#2563eb', calculateBase: (n1, n2) => Math.abs(n2 - n1) },
    { id: 'diffPlus', label: 'Plus', displayLabel: 'Plus Group', colorClass: 'bg-red-500', textColor: '#dc2626', calculateBase: (n1, n2) => Math.abs(n2 - n1) + 1 },
    { id: 'sumMinus', label: 'Sum (-1)', displayLabel: '+ and -1', colorClass: 'bg-sumMinus', textColor: '#8b5cf6', calculateBase: (n1, n2) => (n1 + n2) - 1 },
    { id: 'sumResult', label: 'Sum Result', displayLabel: '+', colorClass: 'bg-sumResult', textColor: '#10b981', calculateBase: (n1, n2) => (n1 + n2) },
    { id: 'sumPlus', label: 'Sum (+1)', displayLabel: '+ and +1', colorClass: 'bg-sumPlus', textColor: '#f43f5e', calculateBase: (n1, n2) => (n1 + n2) + 1 },
    // Offset groups: the last number (n2) plus or minus a small offset
    { id: 'offsetMinus2', label: '−2', displayLabel: 'Last −2', colorClass: 'bg-offset', textColor: '#7dd3fc', calculateBase: (n1, n2) => n2 - 2 },
    { id: 'offsetMinus1', label: '−1', displayLabel: 'Last −1', colorClass: 'bg-offset', textColor: '#a5f3fc', calculateBase: (n1, n2) => n2 - 1 },
    { id: 'offsetPlus1', label: '+1', displayLabel: 'Last +1', colorClass: 'bg-offset', textColor: '#fde68a', calculateBase: (n1, n2) => n2 + 1 },
    { id: 'offsetPlus2', label: '+2', displayLabel: 'Last +2', colorClass: 'bg-offset', textColor: '#fdba74', calculateBase: (n1, n2) => n2 + 2 }
];

/**
 * Groups that compete for the recommendation under the given toggles
 * @param {Object} toggles - Object with useAdvancedCalculations / useOffsetGroups
 */
export function getActivePredictionTypes(toggles) {
    return allPredictionTypes.filter(type =>
        type.id.startsWith('diff') ||
        (type.id.startsWith('sum') && toggles.useAdvancedCalculations) ||
        (type.id.startsWith('offset') && toggles.useOffsetGroups)
    );
}

export const clonablePredictionTypes = allPredictionTypes.map(type => ({
    id: type.id,
    label: type.label,
    displayLabel: type.displayLabel,
    colorClass: type.colorClass,
    textColor: type.textColor
}));


// --- Active (modifiable) copies of parameters ---
export let STRATEGY_CONFIG = { ...DEFAULT_PARAMETERS.STRATEGY_CONFIG };
export let ADAPTIVE_LEARNING_RATES = { ...DEFAULT_PARAMETERS.ADAPTIVE_LEARNING_RATES };