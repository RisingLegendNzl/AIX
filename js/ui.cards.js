// js/ui.cards.js

// --- IMPORTS ---
import { getHitZone, calculateTrendStats, getBoardStateStats, calculatePocketDistance, runNeighbourAnalysis as runSharedNeighbourAnalysis, getRecommendation, toggleArgs, isPlayedSignal, calculateRollingPerformance as calculateSharedRollingPerformance } from './shared-logic.js';
import * as config from './config.js';
import * as state from './state.js';
import * as analysis from './analysis.js';
import { apiContext } from './api/apiContextManager.js';
import { dom, showPatternAlert, hidePatternAlert, getRouletteNumberColor } from './ui.helpers.js';

// --- PARAMETER DEFINITIONS ---
export const parameterDefinitions = {
    learningRate_success: { min: 0.01, max: 1.0, step: 0.01 },
    learningRate_failure: { min: 0.01, max: 0.5, step: 0.01 },
    maxWeight: { min: 1, max: 10, step: 0.5 },
    minWeight: { min: 0.01, max: 0.5, step: 0.01 },
    decayFactor: { min: 0.5, max: 0.99, step: 0.01 },
    patternMinAttempts: { min: 1, max: 20, step: 1 },
    patternSuccessThreshold: { min: 40, max: 90, step: 1 },
    triggerMinAttempts: { min: 1, max: 20, step: 1 },
    triggerSuccessThreshold: { min: 40, max: 90, step: 1 },
    hitRateThreshold: { min: 20, max: 60, step: 1 },
    hitRateMultiplier: { min: 0.1, max: 2.0, step: 0.1 },
    streakMultiplier: { min: 1, max: 15, step: 1 },
    maxStreakPoints: { min: 5, max: 30, step: 1 },
    proximityMaxDistance: { min: 1, max: 10, step: 1 },
    proximityMultiplier: { min: 0.5, max: 5, step: 0.5 },
    neighbourMultiplier: { min: 0.1, max: 2.0, step: 0.1 },
    maxNeighbourPoints: { min: 5, max: 30, step: 1 },
    aiConfidenceMultiplier: { min: 5, max: 50, step: 5 },
    minAiPointsForReason: { min: 1, max: 20, step: 1 },
    ADAPTIVE_STRONG_PLAY_THRESHOLD: { min: 20, max: 80, step: 5 },
    ADAPTIVE_PLAY_THRESHOLD: { min: 5, max: 40, step: 5 },
    SIMPLE_PLAY_THRESHOLD: { min: 1, max: 20, step: 1 },
    LESS_STRICT_STRONG_PLAY_THRESHOLD: { min: 15, max: 60, step: 5 },
    LESS_STRICT_PLAY_THRESHOLD: { min: 1, max: 30, step: 5 },
    LESS_STRICT_HIGH_HIT_RATE_THRESHOLD: { min: 40, max: 80, step: 5 },
    LESS_STRICT_MIN_STREAK: { min: 1, max: 5, step: 1 },
    MIN_TREND_HISTORY_FOR_CONFIRMATION: { min: 1, max: 10, step: 1 },
    SUCCESS: { min: 0.01, max: 0.5, step: 0.01 },
    FAILURE: { min: 0.01, max: 0.3, step: 0.01 },
    MIN_INFLUENCE: { min: 0.1, max: 1.0, step: 0.1 },
    MAX_INFLUENCE: { min: 1.5, max: 5.0, step: 0.1 },
    FORGET_FACTOR: { min: 0.9, max: 0.999, step: 0.001 },
    CONFIDENCE_WEIGHTING_MULTIPLIER: { min: 0.001, max: 0.05, step: 0.001 },
    CONFIDENCE_WEIGHTING_MIN_THRESHOLD: { min: 5, max: 30, step: 1 },
    WARNING_ROLLING_WINDOW_SIZE: { min: 5, max: 30, step: 1 },
    WARNING_MIN_PLAYS_FOR_EVAL: { min: 3, max: 15, step: 1 },
    WARNING_LOSS_STREAK_THRESHOLD: { min: 2, max: 10, step: 1 },
    WARNING_ROLLING_WIN_RATE_THRESHOLD: { min: 20, max: 50, step: 5 },
    DEFAULT_AVERAGE_WIN_RATE: { min: 20, max: 50, step: 1 },
    LOW_POCKET_DISTANCE_BOOST_MULTIPLIER: { min: 1.0, max: 3.0, step: 0.1 },
    HIGH_POCKET_DISTANCE_SUPPRESS_MULTIPLIER: { min: 0.1, max: 1.0, step: 0.1 },
    WARNING_FACTOR_SHIFT_WINDOW_SIZE: { min: 3, max: 15, step: 1 },
    WARNING_FACTOR_SHIFT_DIVERSITY_THRESHOLD: { min: 0.3, max: 0.9, step: 0.05 },
    WARNING_FACTOR_SHIFT_MIN_DOMINANCE_PERCENT: { min: 20, max: 60, step: 5 },
    conditionalProbMultiplier: { min: 1, max: 30, step: 1 },
    minConditionalSampleSize: { min: 1, max: 10, step: 1 }
};

// --- HELPER FUNCTION ---
/**
 * Wraps a base number to valid roulette range (0-36)
 * Numbers > 36 are wrapped using modulo 37
 * Numbers < 0 are handled by taking absolute value first
 * @param {number} baseNum - The calculated base number
 * @returns {number} The wrapped number in range 0-36
 */
function wrapBaseNumber(baseNum) {
    if (baseNum < 0) {
        // For negative numbers, wrap around from 36
        return ((baseNum % 37) + 37) % 37;
    }
    if (baseNum > 36) {
        return baseNum % 37;
    }
    return baseNum;
}

// --- UI UPDATE FUNCTIONS ---

export function updateAllTogglesUI() {
    if (dom.trendConfirmationToggle) dom.trendConfirmationToggle.checked = state.useTrendConfirmation;
    if (dom.weightedZoneToggle) dom.weightedZoneToggle.checked = state.useWeightedZone;
    if (dom.proximityBoostToggle) dom.proximityBoostToggle.checked = state.useProximityBoost;
    if (dom.pocketDistanceToggle) dom.pocketDistanceToggle.checked = state.usePocketDistance;
    if (dom.lowestPocketDistanceToggle) dom.lowestPocketDistanceToggle.checked = state.useLowestPocketDistance;
    if (dom.advancedCalculationsToggle) dom.advancedCalculationsToggle.checked = state.useAdvancedCalculations;
    if (dom.dynamicStrategyToggle) dom.dynamicStrategyToggle.checked = state.useDynamicStrategy;
    if (dom.adaptivePlayToggle) dom.adaptivePlayToggle.checked = state.useAdaptivePlay;
    if (dom.tableChangeWarningsToggle) dom.tableChangeWarningsToggle.checked = state.useTableChangeWarnings;
    if (dom.dueForHitToggle) dom.dueForHitToggle.checked = state.useDueForHit;
    if (dom.neighbourFocusToggle) dom.neighbourFocusToggle.checked = state.useNeighbourFocus;
    if (dom.lessStrictModeToggle) dom.lessStrictModeToggle.checked = state.useLessStrict;
    if (dom.dynamicTerminalNeighbourCountToggle) dom.dynamicTerminalNeighbourCountToggle.checked = state.useDynamicTerminalNeighbourCount;
    if (dom.offsetGroupsToggle) dom.offsetGroupsToggle.checked = state.useOffsetGroups;
    if (dom.offsetOneSpinBackToggle) {
        dom.offsetOneSpinBackToggle.checked = state.useOffsetOneSpinBack;
        dom.offsetOneSpinBackToggle.disabled = !state.useOffsetGroups;
    }
    if (dom.noWrapToggle) dom.noWrapToggle.checked = state.useNoWrap;
}

export function updateWinLossCounter() {
    let wins = 0;
    let losses = 0;

    state.history.forEach(item => {
        // Only count items where:
        // 1. A recommendation was made (recommendedGroupId exists)
        // 2. The result is known (winningNumber is set)
        // 3. The recommendation had a positive signal (finalScore > 0)
        const details = item.recommendationDetails;
        // Count only spins the app said to play. Older entries saved before the signal
        // was recorded fall back to "had a positive score".
        const played = details && (details.signal !== undefined ? isPlayedSignal(details.signal) : details.finalScore > 0);
        if (item.recommendedGroupId && item.winningNumber !== null && played) {
            // Win = recommended group actually hit
            // Loss = recommended group did not hit
            if (item.hitTypes && item.hitTypes.includes(item.recommendedGroupId)) {
                wins++;
            } else {
                losses++;
            }
        }
    });

    if (dom.winCount) dom.winCount.textContent = wins;
    if (dom.lossCount) dom.lossCount.textContent = losses;
}

export function drawRouletteWheel(resultNum, lastWinning) {
    if (!dom.rouletteWheelContainer) return;

    const rouletteWheel = config.rouletteWheel;
    const wheelSize = rouletteWheel.length;
    const radius = 140;
    const centerX = 150;
    const centerY = 150;
    const redNumbers = [1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36];
    const COLORS = { red: '#D3382D', black: '#121314', green: '#1F9D57', rim: '#0B281F', hub: '#10362A', line: 'rgba(238,235,221,0.35)', marker: '#F2C14E', lastWin: '#EEEBDD' };

    const wrappedResultNum = (resultNum !== null && !isNaN(resultNum)) ? wrapBaseNumber(resultNum) : null;
    const labelParts = ['European roulette wheel'];
    if (wrappedResultNum !== null) labelParts.push(`calculated result ${wrappedResultNum} marked in gold`);
    if (lastWinning !== null && lastWinning !== undefined) labelParts.push(`last winning number ${lastWinning} marked in white`);

    let svgContent = `<svg viewBox="0 0 300 300" role="img" aria-label="${labelParts.join(', ')}">`;
    svgContent += `<circle cx="${centerX}" cy="${centerY}" r="${radius + 10}" fill="${COLORS.rim}"/>`;

    const anglePerSlot = (2 * Math.PI) / wheelSize;
    rouletteWheel.forEach((num, i) => {
        const startAngle = i * anglePerSlot - Math.PI / 2;
        const endAngle = startAngle + anglePerSlot;
        const x1 = centerX + radius * Math.cos(startAngle);
        const y1 = centerY + radius * Math.sin(startAngle);
        const x2 = centerX + radius * Math.cos(endAngle);
        const y2 = centerY + radius * Math.sin(endAngle);

        let fillColor = COLORS.green;
        if (num !== 0) fillColor = redNumbers.includes(num) ? COLORS.red : COLORS.black;

        svgContent += `<path d="M ${centerX} ${centerY} L ${x1} ${y1} A ${radius} ${radius} 0 0 1 ${x2} ${y2} Z" fill="${fillColor}" stroke="${COLORS.line}" stroke-width="0.6"/>`;

        const textAngle = startAngle + anglePerSlot / 2;
        const textRadius = radius - 16;
        const textX = centerX + textRadius * Math.cos(textAngle);
        const textY = centerY + textRadius * Math.sin(textAngle);
        const rotation = (textAngle * 180 / Math.PI) + 90;
        const isResult = num === wrappedResultNum;
        svgContent += `<text x="${textX}" y="${textY}" fill="${isResult ? COLORS.marker : '#FFFFFF'}" font-size="${isResult ? 12 : 10}" font-weight="700" font-family="Big Shoulders Display, Arial Narrow, sans-serif" text-anchor="middle" dominant-baseline="central" transform="rotate(${rotation} ${textX} ${textY})">${num}</text>`;
    });

    if (wrappedResultNum !== null && rouletteWheel.includes(wrappedResultNum)) {
        const resultIndex = rouletteWheel.indexOf(wrappedResultNum);
        const resultAngle = resultIndex * anglePerSlot - Math.PI / 2 + anglePerSlot / 2;
        const markerRadius = radius + 3;
        const markerX = centerX + markerRadius * Math.cos(resultAngle);
        const markerY = centerY + markerRadius * Math.sin(resultAngle);
        svgContent += `<circle cx="${markerX}" cy="${markerY}" r="7" fill="${COLORS.marker}" stroke="${COLORS.rim}" stroke-width="2"/>`;
    }

    if (lastWinning !== null && lastWinning !== undefined && rouletteWheel.includes(lastWinning)) {
        const lastWinIndex = rouletteWheel.indexOf(lastWinning);
        const lastWinAngle = lastWinIndex * anglePerSlot - Math.PI / 2 + anglePerSlot / 2;
        const lastWinMarkerRadius = radius - 40;
        const lastWinMarkerX = centerX + lastWinMarkerRadius * Math.cos(lastWinAngle);
        const lastWinMarkerY = centerY + lastWinMarkerRadius * Math.sin(lastWinAngle);
        svgContent += `<circle cx="${lastWinMarkerX}" cy="${lastWinMarkerY}" r="6" fill="${COLORS.lastWin}" stroke="${COLORS.rim}" stroke-width="2"/>`;
    }

    svgContent += `<circle cx="${centerX}" cy="${centerY}" r="62" fill="${COLORS.hub}" stroke="${COLORS.line}" stroke-width="1"/>`;
    if (wrappedResultNum !== null) {
        svgContent += `<text x="${centerX}" y="${centerY - 6}" fill="${COLORS.marker}" font-size="46" font-weight="800" font-family="Big Shoulders Display, Arial Narrow, sans-serif" text-anchor="middle" dominant-baseline="central">${wrappedResultNum}</text>`;
        svgContent += `<text x="${centerX}" y="${centerY + 28}" fill="#B4C4B9" font-size="11" font-family="Instrument Sans, sans-serif" text-anchor="middle">result</text>`;
    }
    svgContent += `</svg>`;
    dom.rouletteWheelContainer.innerHTML = svgContent;
}

export function updateRouletteLegend(recommendation) {
    if (!dom.rouletteLegend) return;
    let legendHtml = `<span class="legend-item"><span class="legend-dot" style="background-color: #F2C14E;"></span>Result</span>`;
    legendHtml += `<span class="legend-item"><span class="legend-dot" style="background-color: #EEEBDD;"></span>Last win</span>`;
    dom.rouletteLegend.innerHTML = legendHtml;
}

/**
 * Renders the results board: confirmed winning numbers, newest at the top,
 * red to the left, black to the right and zero in the middle, like a table display.
 */
let lastStripTop = null;
export function renderSpinStrip() {
    const strip = document.getElementById('spinStrip');
    if (!strip) return;
    const log = state.confirmedWinsLog || [];
    if (log.length === 0) {
        strip.innerHTML = '<li class="spin-strip-empty">Results appear here as you log them.</li>';
        lastStripTop = null;
        return;
    }
    const recent = log.slice(-24).reverse();
    const topKey = `${log.length}:${recent[0]}`;
    const isNew = lastStripTop !== null && lastStripTop !== topKey;
    lastStripTop = topKey;
    strip.innerHTML = recent.map((num, i) => {
        const color = getRouletteNumberColor(num);
        return `<li class="spin-${color}${i === 0 && isNew ? ' is-new' : ''}">${num}</li>`;
    }).join('');
}

export function renderHistory() {
    renderSpinStrip();
    if (!dom.historyList) return;
    if (state.history.length === 0) {
        dom.historyList.innerHTML = '<li class="empty">No spins logged yet. Enter two numbers and calculate, or load history from a live table.</li>';
        return;
    }
    dom.historyList.innerHTML = '';

    const sortedHistory = [...state.history].sort((a, b) => b.id - a.id);
    const groupLabel = (typeId) => {
        const type = config.allPredictionTypes.find(t => t.id === typeId);
        return type ? `<span class="group-name-${type.id}">${type.displayLabel}</span>` : typeId;
    };

    sortedHistory.forEach(item => {
        const li = document.createElement('li');
        const status = item.status === 'success' ? 'is-success' : item.status === 'fail' ? 'is-fail' : 'is-pending';
        li.className = `history-item ${status}`;

        const hasResult = item.winningNumber !== null && item.winningNumber !== undefined;
        const chip = hasResult
            ? `<span class="pocket pocket-${getRouletteNumberColor(item.winningNumber)}" aria-label="Winning number ${item.winningNumber}">${item.winningNumber}</span>`
            : `<span class="pocket pocket-empty" aria-label="Waiting for result">?</span>`;

        const lines = [];

        if (item.recommendedGroupId) {
            const wasCorrect = item.hitTypes && item.hitTypes.includes(item.recommendedGroupId);
            const outcome = !hasResult ? '' : wasCorrect ? ' <span class="ok">hit</span>' : ' <span class="miss">missed</span>';
            lines.push(`<p class="history-meta">Recommended ${groupLabel(item.recommendedGroupId)}${outcome}</p>`);
        }

        if (item.hitTypes && item.hitTypes.length > 0) {
            lines.push(`<p class="history-meta">Hit: ${item.hitTypes.map(groupLabel).join(', ')}</p>`);
        } else if (hasResult) {
            lines.push(`<p class="history-meta">No group hit</p>`);
        }

        if (state.usePocketDistance && item.pocketDistance !== null && item.status === 'success') {
            lines.push(`<p class="history-meta">Closest pocket distance: ${item.pocketDistance}</p>`);
        }

        let aiDetailsHtml = '';
        if (item.recommendationDetails) {
            const aiExplanation = item.recommendationDetails.aiExplanation;
            let aiContentHtml = '';

            if (aiExplanation && aiExplanation.headline) {
                aiContentHtml = `
                    <p class="ai-headline">${aiExplanation.headline}</p>
                    <p>Last ${aiExplanation.windowSize} spins, ${aiExplanation.confidence} confidence</p>
                    <ul>${aiExplanation.bullets.map(bullet => `<li>${bullet}</li>`).join('')}</ul>
                `;
            } else if (state.isAiReady) {
                aiContentHtml = `<p>AI probability: ${((item.recommendationDetails.mlProbability || 0) * 100).toFixed(1)}%. Pattern notes appear after the next calculation.</p>`;
            } else {
                aiContentHtml = `<p>The AI model is still training.</p>`;
            }
            const finalScore = Number(item.recommendationDetails.finalScore);

            aiDetailsHtml = `
                <button type="button" class="ai-details-toggle" data-target="ai-details-${item.id}" aria-expanded="false" aria-controls="ai-details-${item.id}">Show AI insights</button>
                <div id="ai-details-${item.id}" class="ai-details-section">
                    ${aiContentHtml}
                    <p>Primary factor: ${item.recommendationDetails.primaryDrivingFactor || 'none'}. Score ${Number.isFinite(finalScore) ? finalScore.toFixed(2) : '—'}.</p>
                </div>
            `;
        }

        li.innerHTML = `
            ${chip}
            <div class="history-body">
                <p class="history-calc">${item.num2} − ${item.num1} = <strong>${item.difference}</strong></p>
                ${lines.join('')}
                ${aiDetailsHtml}
            </div>
        `;
        dom.historyList.appendChild(li);
    });

    dom.historyList.querySelectorAll('.ai-details-toggle').forEach(toggle => {
        toggle.addEventListener('click', (e) => {
            const button = e.currentTarget;
            const targetSection = document.getElementById(button.dataset.target);
            if (targetSection) {
                const open = targetSection.classList.toggle('open');
                button.setAttribute('aria-expanded', String(open));
                button.textContent = open ? 'Hide AI insights' : 'Show AI insights';
            }
        });
    });
}

export function renderAnalysisList(neighbourScores) {
    if (!dom.analysisList) return;
    const sortedNumbers = Object.keys(neighbourScores).map(Number)
        .sort((a, b) => neighbourScores[b].success - neighbourScores[a].success)
        .filter(num => neighbourScores[num].success > 0.1);

    if (sortedNumbers.length === 0) {
        dom.analysisList.innerHTML = '<li class="empty">No strong neighbour patterns yet.</li>';
        return;
    }
    dom.analysisList.innerHTML = sortedNumbers.map(num => {
        const score = neighbourScores[num].success;
        return `<li><span class="pocket pocket-sm pocket-${getRouletteNumberColor(num)}">${num}</span>${score.toFixed(2)}</li>`;
    }).join('');
}

export function renderBoardState(boardStats) {
    if (!dom.boardStateAnalysis) return;
    let conclusion = '';
    let highestRate = 0;

    dom.boardStateAnalysis.innerHTML = state.activePredictionTypes.map(type => {
        const stats = boardStats[type.id] || { success: 0, total: 0 };
        const rate = stats.total > 0 ? (stats.success / stats.total) * 100 : 0;
        if (rate > highestRate) {
            highestRate = rate;
            conclusion = `<span class="group-name-${type.id}">${type.displayLabel}</span> is leading at ${rate.toFixed(1)}%.`;
        }
        return `
            <li class="bar-row">
                <div class="bar-row-head"><span class="group-name-${type.id}">${type.displayLabel}</span><strong>${rate.toFixed(1)}%</strong></div>
                <div class="bar-track"><div class="bar-fill" style="width:${Math.min(100, rate).toFixed(1)}%"></div></div>
            </li>`;
    }).join('');

    if (dom.boardStateConclusion) {
        dom.boardStateConclusion.innerHTML = highestRate > 0 ? conclusion : 'No group is leading yet.';
    }
}

export function renderStrategyWeights() {
    if (!dom.strategyWeightsDisplay) return;
    const entries = Object.entries(state.adaptiveFactorInfluences);
    const maxInfluence = Math.max(config.ADAPTIVE_LEARNING_RATES.MAX_INFLUENCE || 2, ...entries.map(([, v]) => v));
    dom.strategyWeightsDisplay.innerHTML = `<ul class="bar-list">${entries.map(([factor, influence]) => `
        <li class="bar-row">
            <div class="bar-row-head"><span>${factor}</span><strong>${influence.toFixed(3)}</strong></div>
            <div class="bar-track"><div class="bar-fill" style="width:${Math.max(2, Math.min(100, (influence / maxInfluence) * 100)).toFixed(1)}%"></div></div>
        </li>`).join('')}</ul>`;
}

export function updateOptimizationStatus(message) {
    if (dom.optimizationStatus) {
        dom.optimizationStatus.innerHTML = message;
    }
}

export function toggleParameterSliders(enable) {
    const allSliders = document.querySelectorAll('.slider-group input');
    allSliders.forEach(slider => {
        slider.disabled = !enable;
    });
}

/**
 * Calculate optimizer confidence level based on fitness score
 */
function calculateOptimizerConfidence(fitness) {
    if (fitness >= 2.0) {
        return { level: 'Very High', description: 'Strong improvement detected' };
    } else if (fitness >= 1.5) {
        return { level: 'High', description: 'Good improvement detected' };
    } else if (fitness >= 1.0) {
        return { level: 'Medium', description: 'Moderate improvement detected' };
    } else if (fitness >= 0.5) {
        return { level: 'Low', description: 'Weak signals, mixed results' };
    } else {
        return { level: 'Very Low', description: 'No clear winner found' };
    }
}

/**
 * Calculate performance percentile (comparing to baseline of 1.0)
 */
function calculatePerformancePercentile(fitness) {
    const improvement = ((fitness - 1.0) / 1.0) * 100;
    
    if (improvement >= 50) {
        return { percentile: 95, description: 'Top 5%' };
    } else if (improvement >= 25) {
        return { percentile: 80, description: 'Top 20%' };
    } else if (improvement >= 10) {
        return { percentile: 65, description: 'Above average' };
    } else if (improvement >= 0) {
        return { percentile: 50, description: 'Average' };
    } else {
        return { percentile: 30, description: 'Below average' };
    }
}

export function showOptimizationComplete(payload) {
    const fitness = parseFloat(payload.bestFitness);
    const confidence = calculateOptimizerConfidence(fitness);
    const performance = calculatePerformancePercentile(fitness);
    
    if (dom.optimizationStatus) {
        const statusHtml = `
            <span class="opt-status-title">Optimization finished.</span>
            Confidence <strong>${confidence.level}</strong>: ${confidence.description.toLowerCase()}.
            Performance <strong>${performance.description}</strong> (${performance.percentile}th percentile).
        `;
        dom.optimizationStatus.innerHTML = statusHtml;
    }
    
    if (dom.optimizationResult) dom.optimizationResult.classList.remove('hidden');
    if (dom.bestFitnessResult) {
        dom.bestFitnessResult.innerHTML = `<strong>${confidence.level}</strong> (${performance.description})`;
    }
    if (dom.startOptimizationButton) dom.startOptimizationButton.disabled = false;
    if (dom.stopOptimizationButton) dom.stopOptimizationButton.disabled = true;
    toggleParameterSliders(true);
}

export function showOptimizationStopped() {
    if (dom.optimizationStatus) dom.optimizationStatus.textContent = 'Optimization stopped by user.';
    if (dom.startOptimizationButton) dom.startOptimizationButton.disabled = false;
    if (dom.stopOptimizationButton) dom.stopOptimizationButton.disabled = true;
    toggleParameterSliders(true);
}

export function updateOptimizerDebugPanel(debugMetrics) {
    if (!dom.optimizerDebugData || !debugMetrics) return;
    
    const { perGroupStats, totalSimulations, currentSeed } = debugMetrics;
    
    let html = '';
    html += `<div class="debug-stat-row"><span class="debug-stat-label">Simulations run</span><span class="debug-stat-value">${totalSimulations || 0}</span></div>`;
    html += `<div class="debug-stat-row"><span class="debug-stat-label">Seed</span><span class="debug-stat-value">${currentSeed || '—'}</span></div>`;
    html += '<p class="debug-subhead">Per group</p>';
    
    if (perGroupStats && Object.keys(perGroupStats).length > 0) {
        for (const groupId in perGroupStats) {
            const stats = perGroupStats[groupId];
            const type = config.allPredictionTypes.find(t => t.id === groupId);
            if (!type) continue;
            
            const winRate = stats.plays > 0 ? ((stats.wins / stats.plays) * 100).toFixed(1) : '0.0';
            const groupLabel = type.displayLabel || groupId;
            
            html += `<div class="debug-stat-row">`;
            html += `<span class="debug-stat-label group-name-${groupId}">${groupLabel}</span>`;
            html += `<span class="debug-stat-value">${stats.wins} wins / ${stats.losses} losses (${winRate}%)</span>`;
            html += `</div>`;
        }
    } else {
        html += '<p class="empty">No group stats yet.</p>';
    }
    
    dom.optimizerDebugData.innerHTML = html;
}

export function updateAiStatus(message) {
    if (dom.aiModelStatus) dom.aiModelStatus.textContent = message;
}

/**
 * Generates HTML for sector context display
 * @param {Object} sectorContext - Sector context from recommendation
 * @returns {string} HTML string for sector context section
 */
function generateSectorContextHtml(sectorContext) {
    if (!sectorContext) {
        return '';
    }

    const window = apiContext.getCalibrationWindow();
    const dataSourceLabel = sectorContext.dataSource === 'api'
        ? (window?.label ? `Table history, ${window.label}` : 'Table history')
        : 'Session data';

    const severityClass = sectorContext.aggregateSeverity > 0.7 ? 'sev-high'
        : sectorContext.aggregateSeverity > 0.5 ? 'sev-mid'
        : '';

    return `
        <div class="context-note">
            <div class="context-note-head"><span>Streak context, for information</span><span class="fine-print">${dataSourceLabel}</span></div>
            <p class="${severityClass}">${sectorContext.contextDescription || 'No sector context available.'}</p>
            ${sectorContext.dominantSector ? `
                <p>Main sector: ${sectorContext.dominantSector.name}, at ${(sectorContext.dominantSector.ratio * 100).toFixed(0)}% of its longest absence.</p>
            ` : ''}
        </div>
    `;
}

/**
 * Fetches recommendation data for display, including AI prediction.
 */
export async function getRecommendationDataForDisplay(num1Val, num2Val) {
    const trendStats = calculateTrendStats(state.history, config.STRATEGY_CONFIG, state.activePredictionTypes, config.allPredictionTypes, config.terminalMapping, config.rouletteWheel);
    const boardStats = getBoardStateStats(state.history, config.STRATEGY_CONFIG, state.activePredictionTypes, config.allPredictionTypes, config.terminalMapping, config.rouletteWheel);
    const neighbourScores = runSharedNeighbourAnalysis(state.history, config.STRATEGY_CONFIG, state.useDynamicTerminalNeighbourCount, config.allPredictionTypes, config.terminalMapping, config.rouletteWheel);
    const rollingPerformance = calculateSharedRollingPerformance(state.history, config.STRATEGY_CONFIG.WARNING_ROLLING_WINDOW_SIZE, config.STRATEGY_CONFIG.WARNING_MIN_PLAYS_FOR_EVAL);
    const factorShiftStatus = analysis.analyzeFactorShift(state.history, config.STRATEGY_CONFIG);
    const lastWinning = state.confirmedWinsLog.length > 0 ? state.confirmedWinsLog[state.confirmedWinsLog.length - 1] : null;

    updateAiStatus('AI Model: Getting prediction...');
    const aiPredictionData = await analysis.getAiPrediction(state.history);
    updateAiStatus(state.isAiReady ? 'AI Model: Ready!' : `AI Model: Need ${config.AI_CONFIG.trainingMinHistory} confirmed spins to train.`);

    // Get sector context provider if available
    const sectorContextProvider = apiContext.hasSectorData() ? apiContext : null;

    const recommendation = getRecommendation({
        trendStats, boardStats, neighbourScores, inputNum1: num1Val, inputNum2: num2Val,
        isForWeightUpdate: false,
        aiPredictionData,
        currentAdaptiveInfluences: state.adaptiveFactorInfluences,
        lastWinningNumber: lastWinning, useProximityBoostBool: state.useProximityBoost, useWeightedZoneBool: state.useWeightedZone,
        useNeighbourFocusBool: state.useNeighbourFocus,
        isAiReadyBool: state.isAiReady,
        useTrendConfirmationBool: state.useTrendConfirmation,
        useAdaptivePlayBool: state.useAdaptivePlay,
        useLessStrictBool: state.useLessStrict,
        useTableChangeWarningsBool: state.useTableChangeWarnings,
        rollingPerformance: rollingPerformance,
        factorShiftStatus: factorShiftStatus,
        useLowestPocketDistanceBool: state.useLowestPocketDistance,
        isCurrentRepeat: analysis.isRepeatNumber(lastWinning, state.history),
        isCurrentNeighborHit: analysis.isNeighborHit(lastWinning, state.history),
        sectorContextProvider: sectorContextProvider,
        ...toggleArgs(state),
        current_STRATEGY_CONFIG: config.STRATEGY_CONFIG, current_ADAPTIVE_LEARNING_RATES: config.ADAPTIVE_LEARNING_RATES,
        activePredictionTypes: state.activePredictionTypes,
        currentHistoryForTrend: state.history, useDynamicTerminalNeighbourCount: state.useDynamicTerminalNeighbourCount,
        allPredictionTypes: config.allPredictionTypes, terminalMapping: config.terminalMapping, rouletteWheel: config.rouletteWheel,
        historicalMaximums: state.historicalMaximums
    });
    return recommendation;
}


/**
 * Updates the main recommendation display and calculation groups UI.
 * FIX: Now wraps base numbers > 36 instead of hiding them.
 */
export async function updateMainRecommendationDisplay() {
    console.log("updateMainRecommendationDisplay: Function started.");
    const num1Val = parseInt(dom.number1.value, 10);
    const num2Val = parseInt(dom.number2.value, 10);
    const lastWinning = state.confirmedWinsLog.length > 0 ? state.confirmedWinsLog[state.confirmedWinsLog.length - 1] : null;


    if (isNaN(num1Val) || isNaN(num2Val)) {
        console.log("updateMainRecommendationDisplay: Invalid inputs detected. Showing placeholder message.");
        dom.resultDisplay.innerHTML = `<p class="empty">Enter the two previous numbers to see a recommendation.</p>`;
        dom.resultDisplay.classList.remove('hidden');
        hidePatternAlert();
        return;
    }

    const recommendation = await getRecommendationDataForDisplay(num1Val, num2Val);
    console.log("updateMainRecommendationDisplay: Got recommendation data.");

    const signalKey = (recommendation.signal || '').toLowerCase().includes('strong') ? 'strong'
        : (recommendation.signal || '').toLowerCase().includes('avoid') ? 'avoid'
        : (recommendation.signal || '').toLowerCase().includes('play') ? 'play'
        : 'wait';
    const signalText = recommendation.signal || 'Wait';

    let recommendationHtml = '';
    const bestDetails = recommendation.bestCandidate?.details;

    if (recommendation.detailedExplanation) {
        const exp = recommendation.detailedExplanation;
        const sectorContextHtml = exp.sectorContext ? generateSectorContextHtml(exp.sectorContext) : '';

        recommendationHtml = `
            <section class="reco" aria-label="Recommendation">
                <p class="reco-signal" data-signal="${signalKey}">${signalText}</p>
                <h2 class="reco-headline">${exp.headline}</h2>
                <p class="reco-sub">
                    <span>Based on the last ${exp.windowSize} spins</span>
                    <span class="badge" data-level="${exp.confidence}">${exp.confidence} confidence</span>
                </p>
                <div class="reco-body">
                    <ul class="reco-points">
                        ${bestDetails?.overrideReason ? `<li><strong>${bestDetails.overrideReason}</strong></li>` : ''}
                        ${exp.bullets.map(bullet => `<li>${bullet}</li>`).join('')}
                        ${bestDetails?.focusNumbers?.length ? `<li>Focus numbers: ${bestDetails.focusNumbers.map(n => `<span class="pocket pocket-sm pocket-${getRouletteNumberColor(n)}">${n}</span>`).join(' ')}</li>` : ''}
                    </ul>
                    <dl class="reco-facts">
                        <div><dt>Primary factor</dt><dd>${exp.primaryFactor}</dd></div>
                        <div><dt>Score</dt><dd>${exp.finalScore}</dd></div>
                        <div><dt>Runner-up</dt><dd>${exp.runnerUpGroup} (${exp.scoreGap}% behind)</dd></div>
                        ${exp.recentPerformance ? `<div><dt>Recent record</dt><dd>${exp.recentPerformance.hits} of ${exp.recentPerformance.total} (${exp.recentPerformance.hitRate}%)</dd></div>` : ''}
                    </dl>
                    ${sectorContextHtml}
                </div>
            </section>
        `;
    } else {
        recommendationHtml = `
            <section class="reco" aria-label="Recommendation">
                <p class="reco-signal" data-signal="${signalKey}">${signalText}</p>
                <div class="reco-fallback">${recommendation.html}</div>
            </section>
        `;
    }

    let fullResultHtml = recommendationHtml + `
        <div>
            <h3 class="groups-head">Calculation groups</h3>
            <div class="groups">
    `;

    const trendStats = calculateTrendStats(state.history, config.STRATEGY_CONFIG, state.activePredictionTypes, config.allPredictionTypes, config.terminalMapping, config.rouletteWheel);
    const boardStats = getBoardStateStats(state.history, config.STRATEGY_CONFIG, state.activePredictionTypes, config.allPredictionTypes, config.terminalMapping, config.rouletteWheel);

    // ALL active prediction types are rendered - base numbers > 36 are wrapped
    state.activePredictionTypes.forEach(type => {
        const predictionTypeDefinition = config.allPredictionTypes.find(t => t.id === type.id);
        if (!predictionTypeDefinition) return;

        const rawBaseNum = predictionTypeDefinition.calculateBase(num1Val, num2Val);
        const baseNum = wrapBaseNumber(rawBaseNum);
        const showWrapped = rawBaseNum !== baseNum;
        const isRecommended = !!(recommendation.bestCandidate && type.id === recommendation.bestCandidate.type.id);

        const terminals = config.terminalMapping?.[baseNum] || [];
        const streak = trendStats.currentStreaks[type.id] || 0;
        const stats = boardStats[type.id] || { success: 0, total: 0 };
        const hitRate = stats.total > 0 ? (stats.success / stats.total) * 100 : 0;

        const statParts = [`<span>Hit rate <strong>${hitRate.toFixed(1)}%</strong></span>`];
        if (streak >= 2) {
            statParts.push(`<span class="confirmed">Confirmed by ${streak}</span>`);
        }

        if (state.usePocketDistance && lastWinning !== null) {
            const hitZone = getHitZone(baseNum, terminals, lastWinning, state.useDynamicTerminalNeighbourCount, config.terminalMapping, config.rouletteWheel);
            let minDist = Infinity;
            hitZone.forEach(zoneNum => {
                const dist = calculatePocketDistance(zoneNum, lastWinning, config.rouletteWheel);
                if (dist < minDist) minDist = dist;
            });
            if (minDist !== Infinity) {
                statParts.push(`<span>Pocket distance <strong>${minDist}</strong></span>`);
            }
        }

        if (apiContext.hasSectorData()) {
            const hitZone = getHitZone(baseNum, terminals, lastWinning, state.useDynamicTerminalNeighbourCount, config.terminalMapping, config.rouletteWheel);
            const sc = apiContext.getGroupSectorContext(hitZone);
            if (sc && sc.hasContext && sc.dominantSector) {
                const severityClass = sc.dominantSector.ratio > 0.7 ? 'sector-high'
                    : sc.dominantSector.ratio > 0.5 ? 'sector-mid'
                    : '';
                statParts.push(`<span class="${severityClass}">Sector ${sc.dominantSector.severity?.description || 'normal'}</span>`);
            }
        }

        const wrappedIndicator = showWrapped
            ? `<span class="group-wrapped">${rawBaseNum} wraps to ${baseNum}</span>`
            : '';

        fullResultHtml += `
            <article class="group${isRecommended ? ' is-recommended' : ''}" aria-label="${type.displayLabel}${isRecommended ? ', recommended' : ''}">
                <span class="pocket group-base pocket-${getRouletteNumberColor(baseNum)}" title="Base number">${baseNum}</span>
                <p class="group-name"><span class="group-name-${type.id}">${type.displayLabel}</span>${isRecommended ? '<span class="group-flag">Recommended</span>' : ''}${wrappedIndicator}</p>
                <p class="group-terminals">Terminals ${terminals.length ? terminals.map(t => `<span class="terminal-num">${t}</span>`).join(' ') : 'none'}</p>
                <p class="group-stats">${statParts.join('')}</p>
            </article>
        `;
    });

    fullResultHtml += '</div></div>';
    
    dom.resultDisplay.innerHTML = fullResultHtml;
    dom.resultDisplay.classList.remove('hidden');

    if (recommendation.signal === 'Avoid Play') {
        showPatternAlert(recommendation.reason.replace('(Table Change Warning: ', '').replace(')', ''));
    } else {
        hidePatternAlert();
    }

    console.log("updateMainRecommendationDisplay: UI elements rendered.");

    // Draw wheel with wrapped result number
    const wrappedResult = wrapBaseNumber(Math.abs(num2Val - num1Val));
    drawRouletteWheel(wrappedResult, lastWinning);
    updateRouletteLegend(recommendation);
}

function createSlider(containerId, label, paramObj, paramName) {
    const container = document.getElementById(containerId);
    if (!container) {
        console.warn(`Slider container ${containerId} not found.`);
        return;
    }
    const id = `${paramName}Slider`;
    const paramDef = parameterDefinitions[paramName];
    if (!paramDef) {
        console.error(`Parameter definition for ${paramName} not found.`);
        return;
    }
    const { min, max, step } = paramDef;

    const sliderGroup = document.createElement('div');
    sliderGroup.className = 'slider-group';
    sliderGroup.innerHTML = `
        <label for="${id}">${label}</label>
        <input type="range" id="${id}" min="${min}" max="${max}" step="${step}" value="${paramObj[paramName]}">
        <input type="number" id="${id}Input" min="${min}" max="${max}" step="${step}" value="${paramObj[paramName]}" aria-label="${label} value">
    `;
    container.appendChild(sliderGroup);

    const slider = document.getElementById(id);
    const numberInput = document.getElementById(`${id}Input`);

    const updateValue = (newValue) => {
        console.log(`Slider ${paramName} value updated to: ${newValue}`);
        let val = parseFloat(newValue);
        if (isNaN(val)) val = paramObj[paramName];
        val = Math.max(min, Math.min(max, val));

        slider.value = val;
        numberInput.value = val;
        paramObj[paramName] = val;

        state.saveState();
        dom.parameterStatusMessage.textContent = 'Parameter changed. Re-analyzing...';
        analysis.handleStrategyChange();
        updateMainRecommendationDisplay();
    };

    slider.addEventListener('input', (e) => updateValue(e.target.value));
    numberInput.addEventListener('change', (e) => updateValue(e.target.value));
}

export function initializeAdvancedSettingsUI() {
    dom.strategyLearningRatesSliders.innerHTML = '';
    dom.patternThresholdsSliders.innerHTML = '';
    dom.adaptiveInfluenceSliders.innerHTML = '';
    if (dom.warningParametersSliders) dom.warningParametersSliders.innerHTML = '';

    const strategyLearningRatesContainer = document.getElementById('strategyLearningRatesSliders');
    const patternThresholdsContainer = document.getElementById('patternThresholdsSliders');
    const adaptiveInfluenceContainer = document.getElementById('adaptiveInfluenceSliders');
    const warningParametersContainer = document.getElementById('warningParametersSliders');

    strategyLearningRatesContainer.innerHTML = '';
    patternThresholdsContainer.innerHTML = '';
    adaptiveInfluenceContainer.innerHTML = '';
    if (warningParametersContainer) warningParametersContainer.innerHTML = '';

    createSlider('strategyLearningRatesSliders', 'Success Learn Rate', config.STRATEGY_CONFIG, 'learningRate_success');
    createSlider('strategyLearningRatesSliders', 'Failure Learn Rate', config.STRATEGY_CONFIG, 'learningRate_failure');
    createSlider('strategyLearningRatesSliders', 'Max Weight', config.STRATEGY_CONFIG, 'maxWeight');
    createSlider('strategyLearningRatesSliders', 'Min Weight', config.STRATEGY_CONFIG, 'minWeight');
    createSlider('strategyLearningRatesSliders', 'Decay Factor', config.STRATEGY_CONFIG, 'decayFactor');

    createSlider('patternThresholdsSliders', 'Pattern Min Attempts', config.STRATEGY_CONFIG, 'patternMinAttempts');
    createSlider('patternThresholdsSliders', 'Pattern Success %', config.STRATEGY_CONFIG, 'patternSuccessThreshold');
    createSlider('patternThresholdsSliders', 'Trigger Min Attempts', config.STRATEGY_CONFIG, 'triggerMinAttempts');
    createSlider('patternThresholdsSliders', 'Trigger Success %', config.STRATEGY_CONFIG, 'triggerSuccessThreshold');

    createSlider('adaptiveInfluenceSliders', 'Adaptive Success Rate', config.ADAPTIVE_LEARNING_RATES, 'SUCCESS');
    createSlider('adaptiveInfluenceSliders', 'Adaptive Failure Rate', config.ADAPTIVE_LEARNING_RATES, 'FAILURE');
    createSlider('adaptiveInfluenceSliders', 'Min Influence', config.ADAPTIVE_LEARNING_RATES, 'MIN_INFLUENCE');
    createSlider('adaptiveInfluenceSliders', 'Max Influence', config.ADAPTIVE_LEARNING_RATES, 'MAX_INFLUENCE');

    if (warningParametersContainer) {
        createSlider('warningParametersSliders', 'Rolling Window', config.STRATEGY_CONFIG, 'WARNING_ROLLING_WINDOW_SIZE');
        createSlider('warningParametersSliders', 'Min Plays for Eval', config.STRATEGY_CONFIG, 'WARNING_MIN_PLAYS_FOR_EVAL');
        createSlider('warningParametersSliders', 'Loss Streak Threshold', config.STRATEGY_CONFIG, 'WARNING_LOSS_STREAK_THRESHOLD');
        createSlider('warningParametersSliders', 'Win Rate Threshold %', config.STRATEGY_CONFIG, 'WARNING_ROLLING_WIN_RATE_THRESHOLD');
        createSlider('warningParametersSliders', 'Default Avg Win Rate %', config.STRATEGY_CONFIG, 'DEFAULT_AVERAGE_WIN_RATE');
    }
}