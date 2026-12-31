// analysis.js

// --- IMPORTS ---
import { calculateTrendStats, getBoardStateStats, runNeighbourAnalysis as runSharedNeighbourAnalysis, getRecommendation, evaluateCalculationStatus, toggleArgs, simulateHistory, calculateRollingPerformance as calculateSharedRollingPerformance } from './shared-logic.js';
import * as config from './config.js';
import * as state from './state.js';
import * as ui from './ui.js';
import { calculatePocketDistance } from './shared-logic.js';
import { apiContext } from './api/apiContextManager.js';


// Spins looked back over when checking for a repeat or neighbour hit
const RECENT_SPIN_WINDOW = 8;

// --- ANALYSIS FUNCTIONS ---


export function labelHistoryFailures(sortedHistory) {
    let lastSuccessfulType = null;
    sortedHistory.forEach((item) => {
        if (item.status === 'pending' || item.winningNumber === null) return;
        if (item.status === 'success') {
            item.failureMode = 'none';
            if (item.recommendedGroupId && item.hitTypes.includes(item.recommendedGroupId)) {
                lastSuccessfulType = item.recommendedGroupId;
            }
            return;
        }
        if (item.recommendedGroupId) {
            if (lastSuccessfulType && item.recommendedGroupId === lastSuccessfulType) {
                item.failureMode = 'streakBreak';
            } else if (lastSuccessfulType && item.recommendedGroupId !== lastSuccessfulType) {
                item.failureMode = 'sectionShift';
            } else {
                item.failureMode = 'normalLoss';
            }
        } else {
            item.failureMode = 'normalLoss';
        }
    });
}

/**
 * Calculates rolling performance metrics for table change warnings.
 */
export function calculateRollingPerformance(history, strategyConfig) {
    let winsInWindow = 0;
    let lossesInWindow = 0;
    let playsInWindow = 0;
    let consecutiveLosses = 0;

    const relevantHistory = [...history]
        .filter(item => item.winningNumber !== null && item.recommendationDetails && item.recommendedGroupId)
        .sort((a, b) => b.id - a.id);

    for (let i = 0; i < relevantHistory.length; i++) {
        const item = relevantHistory[i];

        if (item.recommendationDetails.finalScore > 0) {
            playsInWindow++;
            if (item.hitTypes.includes(item.recommendedGroupId)) {
                winsInWindow++;
                consecutiveLosses = 0;
            } else {
                lossesInWindow++;
                consecutiveLosses++;
            }
        }

        if (playsInWindow >= strategyConfig.WARNING_ROLLING_WINDOW_SIZE) {
            break;
        }
    }

    const rollingWinRate = playsInWindow > 0 ? (winsInWindow / playsInWindow) * 100 : 0;

    return {
        rollingWinRate,
        consecutiveLosses,
        totalPlaysInWindow: playsInWindow
    };
}

/**
 * Calculates consecutive hits and misses for each prediction type.
 */
export function calculateConsecutivePerformance(history, allPredictionTypes) {
    const consecutiveHits = {};
    const consecutiveMisses = {};

    allPredictionTypes.forEach(type => {
        consecutiveHits[type.id] = 0;
        consecutiveMisses[type.id] = 0;
    });

    if (history.length === 0) return { consecutiveHits, consecutiveMisses };

    for (let i = history.length - 1; i >= 0; i--) {
        const item = history[i];
        if (item.status === 'pending' || item.winningNumber === null) {
            break; 
        }

        let allTypesEvaluatedForThisItem = false;
        allPredictionTypes.forEach(type => {
            if (item.typeSuccessStatus && item.typeSuccessStatus.hasOwnProperty(type.id)) {
                allTypesEvaluatedForThisItem = true;
                if ((consecutiveHits[type.id] === 0 && consecutiveMisses[type.id] === 0) || 
                    (item.typeSuccessStatus[type.id] && consecutiveHits[type.id] > 0) ||
                    (!item.typeSuccessStatus[type.id] && consecutiveMisses[type.id] > 0)) {
                    
                    if (item.typeSuccessStatus[type.id]) {
                        consecutiveHits[type.id]++; 
                        consecutiveMisses[type.id] = 0;
                    } else {
                        consecutiveMisses[type.id]++; 
                        consecutiveHits[type.id] = 0;
                    }
                } else {
                    consecutiveHits[type.id] = 0;
                    consecutiveMisses[type.id] = 0;
                }
            } else {
                consecutiveHits[type.id] = 0;
                consecutiveMisses[type.id] = 0;
            }
        });
    }

    return { consecutiveHits, consecutiveMisses };
}


/**
 * Analyzes recent successful plays to detect shifts in primary driving factors.
 */
export function analyzeFactorShift(history, strategyConfig) {
    let factorShiftDetected = false;
    let reason = '';

    const relevantSuccessfulPlays = [...history]
        .filter(item => item.status === 'success' && item.winningNumber !== null && item.recommendationDetails && item.recommendationDetails.primaryDrivingFactor !== "N/A")
        .sort((a, b) => b.id - a.id)
        .slice(0, strategyConfig.WARNING_FACTOR_SHIFT_WINDOW_SIZE);

    if (relevantSuccessfulPlays.length < strategyConfig.WARNING_FACTOR_SHIFT_WINDOW_SIZE) {
        return { factorShiftDetected: false, reason: 'Not enough successful plays to detect factor shift.' };
    }

    const factorCounts = {};
    relevantSuccessfulPlays.forEach(item => {
        const factor = item.recommendationDetails.primaryDrivingFactor;
        factorCounts[factor] = (factorCounts[factor] || 0) + 1;
    });

    const totalFactorsConsidered = relevantSuccessfulPlays.length;
    let dominantFactor = null;
    let dominantFactorPercentage = 0;
    let diversityScore = 0;

    Object.keys(factorCounts).forEach(factor => {
        const percentage = (factorCounts[factor] / totalFactorsConsidered) * 100;
        if (percentage > dominantFactorPercentage) {
            dominantFactorPercentage = percentage;
            dominantFactor = factor;
        }
        diversityScore += Math.pow(factorCounts[factor] / totalFactorsConsidered, 2);
    });

    if (dominantFactorPercentage < strategyConfig.WARNING_FACTOR_SHIFT_MIN_DOMINANCE_PERCENT) {
        factorShiftDetected = true;
        reason = `No single dominant primary factor (${dominantFactorPercentage.toFixed(1)}%) in recent successful plays.`;
    }

    if (!factorShiftDetected && diversityScore < (1 - strategyConfig.WARNING_FACTOR_SHIFT_DIVERSITY_THRESHOLD)) {
        factorShiftDetected = true;
        reason = `High diversity of primary factors in recent successful plays.`;
    }

    return { factorShiftDetected, reason: factorShiftDetected ? reason : '' };
}

/**
 * Detects if the winning number is a repeat of a number in the recent history.
 */
export function isRepeatNumber(winningNumber, history, recentHistoryLength = RECENT_SPIN_WINDOW) {
    if (history.length === 0) return false;
    const relevantHistory = history
        .filter(item => item.winningNumber !== null)
        .sort((a, b) => b.id - a.id)
        .slice(0, recentHistoryLength);

    return relevantHistory.some(item => item.winningNumber === winningNumber);
}

/**
 * Detects if the winning number is a neighbor of a number in the recent history.
 */
export function isNeighborHit(winningNumber, history, recentHistoryLength = RECENT_SPIN_WINDOW, rouletteWheel = config.rouletteWheel, neighborDistance = 1) {
    if (history.length === 0) return false;
    const relevantHistory = history
        .filter(item => item.winningNumber !== null)
        .sort((a, b) => b.id - a.id)
        .slice(0, recentHistoryLength);

    for (const item of relevantHistory) {
        const lastSpin = item.winningNumber;
        if (lastSpin === winningNumber) continue;
        
        const distance = calculatePocketDistance(winningNumber, lastSpin, rouletteWheel);
        if (distance <= neighborDistance) {
            return true;
        }
    }
    return false;
}


function runSimulationOnHistory(spinsToProcess) {
    return simulateHistory(spinsToProcess, {
        toggles: state.getToggles(),
        strategyConfig: config.STRATEGY_CONFIG,
        adaptiveRates: config.ADAPTIVE_LEARNING_RATES,
        activePredictionTypes: state.activePredictionTypes,
        allPredictionTypes: config.allPredictionTypes,
        terminalMapping: config.terminalMapping,
        rouletteWheel: config.rouletteWheel
    });
}

export async function runAllAnalyses(winningNumber = null) {
    console.log(`ANALYSIS: runAllAnalyses started. Passed winningNumber: ${winningNumber}`);
    
    for (const factorName in state.adaptiveFactorInfluences) {
        state.adaptiveFactorInfluences[factorName] = Math.max(config.ADAPTIVE_LEARNING_RATES.MIN_INFLUENCE, state.adaptiveFactorInfluences[factorName] * config.ADAPTIVE_LEARNING_RATES.FORGET_FACTOR);
    }
    state.saveState();

    const trendStats = calculateTrendStats(state.history, config.STRATEGY_CONFIG, state.activePredictionTypes, config.allPredictionTypes, config.terminalMapping, config.rouletteWheel);
    const boardStats = getBoardStateStats(state.history, config.STRATEGY_CONFIG, state.activePredictionTypes, config.allPredictionTypes, config.terminalMapping, config.rouletteWheel);
    const neighbourScores = runSharedNeighbourAnalysis(state.history, config.STRATEGY_CONFIG, state.useDynamicTerminalNeighbourCount, config.allPredictionTypes, config.terminalMapping, config.rouletteWheel);
    
    const rollingPerformance = calculateSharedRollingPerformance(state.history, config.STRATEGY_CONFIG.WARNING_ROLLING_WINDOW_SIZE, config.STRATEGY_CONFIG.WARNING_MIN_PLAYS_FOR_EVAL);
    const factorShiftStatus = analyzeFactorShift(state.history, config.STRATEGY_CONFIG);

    ui.renderAnalysisList(neighbourScores);
    ui.renderStrategyWeights();
    ui.renderBoardState(boardStats);
    console.log("ANALYSIS: Analysis panels rendered.");

    const lastPendingItem = [...state.history].reverse().find(item => item.status === 'pending' && item.winningNumber === null);

    if (lastPendingItem) {
        console.log(`ANALYSIS: runAllAnalyses found pending item ID: ${lastPendingItem.id}.`);

        const lastWinning = state.confirmedWinsLog.length > 0 ? state.confirmedWinsLog[state.confirmedWinsLog.length - 1] : null;

        const recommendationForPendingItem = getRecommendation({
            trendStats, boardStats, neighbourScores, inputNum1: lastPendingItem.num1, inputNum2: lastPendingItem.num2,
            isForWeightUpdate: false, 
            currentAdaptiveInfluences: state.adaptiveFactorInfluences,
            lastWinningNumber: lastWinning, useProximityBoostBool: state.useProximityBoost, useWeightedZoneBool: state.useWeightedZone,
            useNeighbourFocusBool: state.useNeighbourFocus, 
            useTrendConfirmationBool: state.useTrendConfirmation,
            useAdaptivePlayBool: state.useAdaptivePlay, 
            useLessStrictBool: state.useLessStrict,
            useTableChangeWarningsBool: state.useTableChangeWarnings, 
            rollingPerformance: rollingPerformance, 
            factorShiftStatus: factorShiftStatus, 
            useLowestPocketDistanceBool: state.useLowestPocketDistance, 
            isCurrentRepeat: isRepeatNumber(lastWinning, state.history), 
            isCurrentNeighborHit: isNeighborHit(lastWinning, state.history), 
            ...toggleArgs(state),
            current_STRATEGY_CONFIG: config.STRATEGY_CONFIG, current_ADAPTIVE_LEARNING_RATES: config.ADAPTIVE_LEARNING_RATES,
            activePredictionTypes: state.activePredictionTypes,
            currentHistoryForTrend: state.history, useDynamicTerminalNeighbourCount: state.useDynamicTerminalNeighbourCount,
            allPredictionTypes: config.allPredictionTypes, terminalMapping: config.terminalMapping, rouletteWheel: config.rouletteWheel
        });

        const currentPendingStateOfItem = state.history.find(item => item.id === lastPendingItem.id);
        if (currentPendingStateOfItem && currentPendingStateOfItem.status === 'pending' && currentPendingStateOfItem.winningNumber === null) {
            currentPendingStateOfItem.recommendedGroupId = recommendationForPendingItem.bestCandidate?.type.id || null;
            currentPendingStateOfItem.recommendationDetails = { 
                ...recommendationForPendingItem.details, 
                signal: recommendationForPendingItem.signal, 
                reason: recommendationForPendingItem.reason
            };
            console.log(`ANALYSIS: runAllAnalyses successfully updated pending item ID: ${lastPendingItem.id}.`);
        } else {
            console.warn(`ANALYSIS: runAllAnalyses NOT updating pending item ID: ${lastPendingItem.id}.`);
        }
        ui.renderHistory();
    }
    console.log("ANALYSIS: runAllAnalyses finished.");
}

export function updateActivePredictionTypes() {
    const newActiveTypes = config.getActivePredictionTypes(state.getToggles());
    state.setActivePredictionTypes(newActiveTypes);
    
    ui.updateRouletteLegend();
}

export async function handleStrategyChange() {
    console.log("handleStrategyChange: Function started.");
    
    for (const factorName in state.adaptiveFactorInfluences) {
        state.adaptiveFactorInfluences[factorName] = Math.max(config.ADAPTIVE_LEARNING_RATES.MIN_INFLUENCE, state.adaptiveFactorInfluences[factorName] * config.ADAPTIVE_LEARNING_RATES.FORGET_FACTOR);
    }
    state.saveState();

    let currentLivePendingItem = null;
    if (state.currentPendingCalculationId) {
        currentLivePendingItem = state.history.find(item => item.id === state.currentPendingCalculationId);
        if (currentLivePendingItem && currentLivePendingItem.status === 'pending' && currentLivePendingItem.winningNumber === null) {
            console.log(`handleStrategyChange: Preserving current pending item ID: ${currentLivePendingItem.id}`);
        } else {
            currentLivePendingItem = null;
            state.setCurrentPendingCalculationId(null);
        }
    }

    // Every spin, including the two numbers the first calculation started from, so a replay
    // rebuilds the same calculations instead of losing the oldest two each time
    const currentWinningNumbers = state.spinSequence();

    // CRITICAL: Ensure activePredictionTypes reflects current useAdvancedCalculations setting before simulation
    updateActivePredictionTypes();

    let simulatedHistory = [];
    if (currentWinningNumbers.length >= 3) {
        simulatedHistory = runSimulationOnHistory(currentWinningNumbers);
        console.log(`handleStrategyChange: runSimulationOnHistory generated ${simulatedHistory.length} items.`);
    } else {
        console.log("handleStrategyChange: Not enough confirmed winning numbers for re-simulation.");
    }
    
    if (currentLivePendingItem) {
        // A fresh id that sorts after the replayed spins, so its result lands in the right place
        const newPendingCopy = { ...currentLivePendingItem, id: state.nextHistoryId(simulatedHistory), recommendedGroupId: null, recommendationDetails: null };
        simulatedHistory.push(newPendingCopy);
        state.setCurrentPendingCalculationId(newPendingCopy.id);
        console.log(`handleStrategyChange: Re-added preserved pending item ID: ${newPendingCopy.id}`);
    } else {
        state.setCurrentPendingCalculationId(null);
    }
    
    state.setHistory(simulatedHistory);
    state.setConfirmedWinsLog(simulatedHistory.filter(item => item.winningNumber !== null).map(item => item.winningNumber));
    labelHistoryFailures(state.history.slice().sort((a, b) => a.id - b.id));
    console.log("handleStrategyChange: History re-simulated and set.");

    await runAllAnalyses();
    ui.renderHistory();
    ui.updateWinLossCounter();
    ui.updateMainRecommendationDisplay(); 
    console.log("handleStrategyChange: UI updated based on strategy change.");
}

