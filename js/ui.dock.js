// js/ui.dock.js
// Keeps the winning-number box on screen: when its place in the terminal scrolls out of
// view, the box docks to the bottom of the window, lined up with the terminal column,
// and returns to its place when that comes back into view. It stays the same element,
// so typing, focus and Enter-to-submit keep working while it moves.

export function initWinningNumberDock() {
    const box = document.getElementById('winningNumberSection');
    if (!box || !('IntersectionObserver' in window)) return;

    // The slot holds the box's space in the terminal while the box is docked
    const slot = document.createElement('div');
    slot.className = 'result-dock-slot';
    box.parentNode.insertBefore(slot, box);
    slot.appendChild(box);

    const place = () => {
        const r = slot.getBoundingClientRect();
        box.style.setProperty('--dock-left', `${Math.round(r.left)}px`);
        box.style.setProperty('--dock-width', `${Math.round(r.width)}px`);
    };

    const setDocked = (docked) => {
        if (docked === box.classList.contains('is-docked')) return;
        if (docked) {
            slot.style.minHeight = `${box.offsetHeight}px`;
            place();
        } else {
            slot.style.minHeight = '';
        }
        box.classList.toggle('is-docked', docked);
        // Room at the end of the page so the last content can scroll clear of the docked box
        document.body.classList.toggle('has-docked-result', docked);
    };

    new IntersectionObserver(([entry]) => {
        // Dock once less than a third of the box's place is visible, above or below the window
        setDocked(entry.intersectionRatio < 0.34);
    }, { threshold: [0, 0.34, 0.67, 1] }).observe(slot);

    window.addEventListener('resize', () => { if (box.classList.contains('is-docked')) place(); }, { passive: true });
}
