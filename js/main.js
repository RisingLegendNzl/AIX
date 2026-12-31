// js/main.js

// --- IMPORTS ---
import * as config from './config.js';
import * as state from './state.js';
import * as ui from './ui.js';
import * as analysis from './analysis.js';

// --- STATE MANAGEMENT ---
function loadState() {
    console.log("main.js: loadState started.");
    const savedState = localStorage.getItem('terminalCalculatorState');
    if (!savedState) {
        console.log("main.js: No saved state found. Using defaults.");
        // No saved state, use defaults
        analysis.updateActivePredictionTypes();
        ui.updateAllTogglesUI();
        ui.initializeAdvancedSettingsUI();
        return;
    }

    const appState = JSON.parse(savedState);
    console.log("main.js: Loaded appState from localStorage:", appState);
    
    const newHistory = (appState.history || []).map(item => ({
        ...item,
        recommendedGroupId: item.recommendedGroupId || null,
        recommendedGroupPocketDistance: item.recommendedGroupPocketDistance ?? null,
        recommendationDetails: item.recommendationDetails || null
    }));
    state.setHistory(newHistory);
    state.setConfirmedWinsLog(appState.confirmedWinsLog || []);

    // Load currentPendingCalculationId
    if (appState.currentPendingCalculationId !== undefined) {
        // Validate if the loaded ID actually points to a pending item in the loaded history
        const foundPendingItem = newHistory.find(
            item => item.id === appState.currentPendingCalculationId && item.status === 'pending' && item.winningNumber === null
        );
        if (foundPendingItem) {
            state.setCurrentPendingCalculationId(appState.currentPendingCalculationId);
            console.log(`main.js: Successfully loaded and validated currentPendingCalculationId: ${appState.currentPendingCalculationId}`);
        } else {
            // If the ID is invalid or doesn't match a pending item, reset it to null
            state.setCurrentPendingCalculationId(null);
            console.warn(`main.js: Loaded currentPendingCalculationId (${appState.currentPendingCalculationId}) did not match a valid pending item in history. Resetting ID to null.`);
        }
    } else {
        state.setCurrentPendingCalculationId(null); // Ensure it's null if not in saved state
        console.log("main.js: currentPendingCalculationId not found in saved state. Setting to null.");
    }


    if (appState.TOGGLES && appState.TOGGLE_DEFAULTS_VERSION === config.TOGGLE_DEFAULTS_VERSION) {
        state.setToggles(appState.TOGGLES);
    } else {
        // Saved before the current tested defaults: start from them once, then keep the user's changes
        state.setToggles({ ...config.DEFAULT_PARAMETERS.TOGGLES });
        console.log("main.js: Toggles reset to the tested defaults (version " + config.TOGGLE_DEFAULTS_VERSION + ").");
    }
    if (appState.strategyStates) state.setStrategyStates(appState.strategyStates);
    if (appState.patternMemory) state.setPatternMemory(appState.patternMemory);
    if (appState.adaptiveFactorInfluences) Object.assign(state.adaptiveFactorInfluences, appState.adaptiveFactorInfluences); // Ensure this is merged, not overwritten
    delete state.adaptiveFactorInfluences['High AI Confidence']; // the AI was removed
    if (appState.STRATEGY_CONFIG) Object.assign(config.STRATEGY_CONFIG, appState.STRATEGY_CONFIG);
    if (appState.ADAPTIVE_LEARNING_RATES) Object.assign(config.ADAPTIVE_LEARNING_RATES, appState.ADAPTIVE_LEARNING_RATES);

    analysis.updateActivePredictionTypes();
    ui.updateAllTogglesUI();
    ui.initializeAdvancedSettingsUI();
    console.log("main.js: loadState finished.");
}


// --- APPLICATION INITIALIZATION ---

// The script is loaded with type="module", which defers execution until the DOM is parsed.
// So, we can run our initialization code directly.

// 1. Initialize the UI (get DOM elements, attach listeners)
ui.initializeUI();

// 2. Load any saved state from localStorage
loadState();

// 3. Remove anything the old AI model left in this browser
try {
    localStorage.removeItem('roulette-ml-scaler');
    indexedDB?.deleteDatabase('tensorflowjs');
} catch (e) { /* storage may be unavailable */ }

/** Puts the two newest numbers back in the boxes, so the recommendation and hit rates return after a refresh */
function restoreInputs() {
    const [newest, previous] = state.recentSpinRun(2);
    if (newest === undefined || previous === undefined) return;
    document.getElementById('number1').value = previous;
    document.getElementById('number2').value = newest;
}
restoreInputs();

// 4. Run the initial analyses and render the UI based on loaded state
console.log("main.js: Running initial analyses.");
analysis.runAllAnalyses(); // This will update analysis panels and potentially pending history item details
ui.renderHistory(); // Ensure history list is rendered based on loaded state
ui.updateWinLossCounter(); // The record comes from the saved history too

// NEW: Call updateMainRecommendationDisplay explicitly on initial load to show current recommendation
// This uses the current input fields (which might be empty) and current settings.
console.log("main.js: Calling updateMainRecommendationDisplay on initial load.");
ui.updateMainRecommendationDisplay();

// Read initial values directly for startup sequence (mostly for initial wheel draw if inputs are populated)
const initialNum1 = parseInt(document.getElementById('number1').value, 10);
const initialNum2 = parseInt(document.getElementById('number2').value, 10);
const lastWinningOnLoad = state.confirmedWinsLog.length > 0 ? state.confirmedWinsLog[state.confirmedWinsLog.length - 1] : null;

// This will be handled by updateMainRecommendationDisplay's internal call to drawRouletteWheel.
// Keeping this as a fallback or for clarity if inputs are empty on load.
if (!isNaN(initialNum1) && !isNaN(initialNum2)) {
    ui.drawRouletteWheel(Math.abs(initialNum2 - initialNum1), lastWinningOnLoad);
} else {
    ui.drawRouletteWheel(null, lastWinningOnLoad);
}

console.log("Application initialized using modular structure.");