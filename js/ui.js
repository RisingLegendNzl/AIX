// js/ui.js

// --- IMPORTS ---
// Import helpers (includes dom, training log functions, shared utilities)
import { 
    dom, 
    initializeDomReferences,
    showPatternAlert,
    hidePatternAlert,
    initDeskTabs
} from './ui.helpers.js';

// Import card rendering functions
import { 
    updateAllTogglesUI, 
    updateWinLossCounter, 
    drawRouletteWheel, 
    renderHistory, 
    renderAnalysisList, 
    renderBoardState, 
    renderStrategyWeights, 
    updateRouletteLegend, 
    updateMainRecommendationDisplay, 
    initializeAdvancedSettingsUI, 
    getRecommendationDataForDisplay
} from './ui.cards.js';

// Import event handlers and listener attachment functions
import { 
    attachMainActionListeners,
    attachToggleListeners,
    attachAdvancedSettingsListeners,
    attachGuideAndInfoListeners
} from './ui.events.js';
import { attachApiEventHandlers } from './ui.live.js';
import { initWinningNumberDock } from './ui.dock.js';

// --- RE-EXPORTS ---
// Re-export all public functions so external modules can import from ui.js as before

// From ui.cards.js
export { 
    updateAllTogglesUI, 
    updateWinLossCounter, 
    drawRouletteWheel, 
    renderHistory, 
    renderAnalysisList, 
    renderBoardState, 
    renderStrategyWeights, 
    updateRouletteLegend, 
    updateMainRecommendationDisplay, 
    initializeAdvancedSettingsUI
};

// --- INITIALIZATION ---
export function initializeUI() {
    // 1. Populate the dom object with element references
    initializeDomReferences();

    // 2. Attach all event listeners in the same order as before
    attachMainActionListeners();
    attachToggleListeners();
    attachAdvancedSettingsListeners();
    attachGuideAndInfoListeners();
    attachApiEventHandlers();
    initDeskTabs();
    initWinningNumberDock();
}

