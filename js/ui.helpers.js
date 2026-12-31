// js/ui.helpers.js

// --- DOM ELEMENT REFERENCES (Shared across UI modules) ---
export const dom = {};

// --- TRAINING LOG STATE ---

// --- PARAMETER DEFINITIONS for UI ---
export const parameterDefinitions = {
    // Core Strategy Parameters
    learningRate_success: { min: 0.01, max: 1.0, step: 0.01, category: 'coreStrategy' },
    learningRate_failure: { min: 0.01, max: 0.5, step: 0.01, category: 'coreStrategy' },
    maxWeight: { min: 1.0, max: 10.0, step: 0.1, category: 'coreStrategy' },
    minWeight: { min: 0.0, max: 1.0, step: 0.01, category: 'coreStrategy' },
    decayFactor: { min: 0.7, max: 0.99, step: 0.01, category: 'coreStrategy' },
    patternMinAttempts: { min: 1, max: 20, step: 1, category: 'coreStrategy' },
    patternSuccessThreshold: { min: 50, max: 100, step: 1, category: 'coreStrategy' },
    triggerMinAttempts: { min: 1, max: 20, step: 1, category: 'coreStrategy' },
    triggerSuccessThreshold: { min: 50, max: 100, step: 1, category: 'coreStrategy' },
    // Adaptive Influence Rates
    SUCCESS: { min: 0.01, max: 0.5, step: 0.01, category: 'adaptiveRates' },
    FAILURE: { min: 0.01, max: 0.5, step: 0.01, category: 'adaptiveRates' },
    MIN_INFLUENCE: { min: 0.0, max: 1.0, step: 0.01, category: 'adaptiveRates' },
    MAX_INFLUENCE: { min: 1.0, max: 5.0, step: 0.1, category: 'adaptiveRates' },
    // Table Change Warning Parameters
    WARNING_ROLLING_WINDOW_SIZE: { min: 5, max: 50, step: 1, category: 'warningParameters' },
    WARNING_MIN_PLAYS_FOR_EVAL: { min: 1, max: 20, step: 1, category: 'warningParameters' },
    WARNING_LOSS_STREAK_THRESHOLD: { min: 1, max: 10, step: 1, category: 'warningParameters' },
    WARNING_ROLLING_WIN_RATE_THRESHOLD: { min: 0, max: 100, step: 1, category: 'warningParameters' },
    DEFAULT_AVERAGE_WIN_RATE: { min: 0, max: 100, step: 1, category: 'warningParameters' }
};

// Map parameter names to their respective config objects and display labels
export const parameterMap = {
    // Strategy Core Settings
    learningRate_success: { label: 'Success Learn Rate', container: 'strategyLearningRatesSliders' },
    learningRate_failure: { label: 'Failure Learn Rate', container: 'strategyLearningRatesSliders' },
    maxWeight: { label: 'Max Weight', container: 'strategyLearningRatesSliders' },
    minWeight: { label: 'Min Weight', container: 'strategyLearningRatesSliders' },
    decayFactor: { label: 'Decay Factor', container: 'strategyLearningRatesSliders' },
    patternMinAttempts: { label: 'Pattern Min Attempts', container: 'patternThresholdsSliders' },
    patternSuccessThreshold: { label: 'Pattern Success %', container: 'patternThresholdsSliders' },
    triggerMinAttempts: { label: 'Trigger Min Attempts', container: 'patternThresholdsSliders' },
    triggerSuccessThreshold: { label: 'Trigger Success %', container: 'patternThresholdsSliders' },
    // Adaptive Influence Rates
    SUCCESS: { label: 'Adaptive Success Rate', container: 'adaptiveInfluenceSliders' },
    FAILURE: { label: 'Adaptive Failure Rate', container: 'adaptiveInfluenceSliders' },
    MIN_INFLUENCE: { label: 'Min Influence', container: 'adaptiveInfluenceSliders' },
    MAX_INFLUENCE: { label: 'Max Influence', container: 'adaptiveInfluenceSliders' },
    // Warning Parameters
    WARNING_ROLLING_WINDOW_SIZE: { label: 'Rolling Window', container: 'warningParametersSliders' },
    WARNING_MIN_PLAYS_FOR_EVAL: { label: 'Min Plays for Eval', container: 'warningParametersSliders' },
    WARNING_LOSS_STREAK_THRESHOLD: { label: 'Loss Streak Threshold', container: 'warningParametersSliders' },
    WARNING_ROLLING_WIN_RATE_THRESHOLD: { label: 'Win Rate Threshold %', container: 'warningParametersSliders' },
    DEFAULT_AVERAGE_WIN_RATE: { label: 'Default Avg Win Rate %', container: 'warningParametersSliders' }
};

// --- HELPER FUNCTIONS ---

/**
 * Returns the color class for a roulette number
 * @param {number} num - Roulette number (0-36)
 * @returns {string} CSS class name
 */
export function getRouletteNumberColor(num) {
    const redNumbers = [1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36];
    if (num === 0) return 'green';
    return redNumbers.includes(num) ? 'red' : 'black';
}

/**
 * Toggle visibility of a guide/content section
 * @param {string} contentId - ID of the content element to toggle
 */
export function toggleGuide(contentId) {
    const content = document.getElementById(contentId);
    if (content) {
        const open = content.classList.toggle('open');
        document.querySelectorAll(`[aria-controls="${contentId}"]`).forEach(control => {
            control.setAttribute('aria-expanded', String(open));
        });
    }
}

/**
 * Shows a pattern alert message with the given warning text.
 * @param {string} message - The warning message to display
 */
export function showPatternAlert(message) {
    if (dom.patternAlert) {
        dom.patternAlert.innerHTML = `<strong>Warning:</strong> ${message}`;
        dom.patternAlert.classList.remove('hidden');
    }
}

/**
 * Hides the pattern alert message.
 */
export function hidePatternAlert() {
    if (dom.patternAlert) {
        dom.patternAlert.classList.add('hidden');
        dom.patternAlert.textContent = '';
    }
}

export function updateApiLiveButtonState(isPollingActive) {
    if (!dom.apiLiveButton) return;
    
    if (isPollingActive) {
        dom.apiLiveButton.textContent = 'Stop live';
        dom.apiLiveButton.classList.remove('btn-primary');
        dom.apiLiveButton.classList.add('btn-danger');
    } else {
        dom.apiLiveButton.textContent = 'Go live';
        dom.apiLiveButton.classList.remove('btn-danger');
        dom.apiLiveButton.classList.add('btn-primary');
    }
}

/**
 * Updates the calibration indicator in the live panel
 * @param {Object|null} status - Status object from apiContext.getDataSourceStatus()
 */
export function updateHistoricalDataIndicator(status) {
    if (!dom.historicalDataIndicator) return;

    let state = 'none';
    let label = 'No table history loaded';
    let detail = 'Streak context uses built-in long-run bounds until you load history.';

    if (status && status.status !== 'not_initialized') {
        label = status.label;
        detail = status.description;
        state = status.isApiCalibrated ? 'api' : 'session';
    }

    dom.historicalDataIndicator.dataset.state = state;
    dom.historicalDataIndicator.innerHTML = `
        <span class="calibration-label">${label}</span>
        <span class="calibration-detail">${detail}</span>
    `;
}

/**
 * Populates the dom object with element references
 */
export function initializeDomReferences() {
    const elementIds = [
        'number1', 'number2', 'resultDisplay', 'historyList', 'analysisList', 'boardStateAnalysis',
        'boardStateConclusion',
        'trendConfirmationToggle', 'weightedZoneToggle', 'proximityBoostToggle', 'pocketDistanceToggle',
        'lowestPocketDistanceToggle', 'advancedCalculationsToggle', 'dynamicStrategyToggle',
        'adaptivePlayToggle', 'tableChangeWarningsToggle', 'dueForHitToggle', 'neighbourFocusToggle',
        'lessStrictModeToggle', 'dynamicTerminalNeighbourCountToggle',
        'offsetGroupsToggle', 'offsetOneSpinBackToggle', 'noWrapToggle',
        'rouletteWheelContainer', 'rouletteLegend', 'strategyWeightsDisplay', 'winningNumberInput',
        'historyInfoToggle', 'historyInfoDropdown', 'winCount', 'lossCount', 'notPlayedCount', 'recordHitRate', 'advancedSettingsHeader',
        'advancedSettingsContent', 'strategyLearningRatesSliders', 'patternThresholdsSliders',
        'adaptiveInfluenceSliders', 'resetParametersButton', 'saveParametersButton', 'loadParametersInput',
        'loadParametersLabel', 'parameterStatusMessage', 'submitResultButton', 'patternAlert',
        'warningParametersSliders',
        // Live table elements (Evolution Roulette Results API)
        'apiConnectButton', 'apiTableBoard', 'apiPlanSummary', 'apiPollInfo',
        'apiHistoryDepth', 'apiReplayCount', 'apiHistoryCost', 'liveStatusPill', 'spinStrip',
        'apiAutoToggle', 'apiLiveButton', 
        'apiRefreshButton', 'apiLoadHistoryButton', 'apiStatusMessage',
        // NEW: Historical data indicator
        'historicalDataIndicator'
    ];
    elementIds.forEach(id => { if(document.getElementById(id)) dom[id] = document.getElementById(id) });
}

/**
 * Wires the strategy desk tabs (WAI-ARIA tabs pattern, manual activation on click,
 * arrow keys move between tabs). The chosen tab is remembered for the next visit.
 */
export function initDeskTabs() {
    const tablist = document.querySelector('.desk-tabs');
    if (!tablist) return;
    const tabs = Array.from(tablist.querySelectorAll('[role="tab"]'));
    const STORAGE_KEY = 'aixDeskTab';

    const select = (tab, focus = false) => {
        tabs.forEach(t => {
            const selected = t === tab;
            t.setAttribute('aria-selected', String(selected));
            t.tabIndex = selected ? 0 : -1;
            const panel = document.getElementById(t.getAttribute('aria-controls'));
            if (panel) panel.hidden = !selected;
        });
        if (focus) tab.focus();
        try { localStorage.setItem(STORAGE_KEY, tab.id); } catch { /* storage unavailable */ }
    };

    tabs.forEach(tab => tab.addEventListener('click', () => select(tab)));
    tablist.addEventListener('keydown', (e) => {
        const index = tabs.indexOf(document.activeElement);
        if (index === -1) return;
        const moves = { ArrowRight: 1, ArrowLeft: -1, Home: -index, End: tabs.length - 1 - index };
        if (!(e.key in moves)) return;
        e.preventDefault();
        const next = (index + moves[e.key] + tabs.length) % tabs.length;
        select(tabs[next], true);
    });

    let saved = null;
    try { saved = localStorage.getItem(STORAGE_KEY); } catch { /* storage unavailable */ }
    const initial = tabs.find(t => t.id === saved) || tabs[0];
    select(initial);
}
