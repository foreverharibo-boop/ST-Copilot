const initialized = new WeakSet();
const preferenceKey = 'st-copilot:extension-settings-category';

/** Local UI navigation only: changing tabs never saves conversations or settings profiles. */
export function setupExtensionSettingsTabs() {
    const root = document.querySelector('.st-copilot-settings.scp-compact-settings');
    if (!root || initialized.has(root)) return;
    initialized.add(root);
    const tabs = [...root.querySelectorAll('[data-scp-category]')];
    const panels = [...root.querySelectorAll('.scp-ext-pane')];
    const nav = root.querySelector('.scp-ext-tabs');
    const activate = (key, focus = false) => {
        const selected = tabs.find(tab => tab.dataset.scpCategory === key) || tabs[0];
        if (!selected) return;
        for (const tab of tabs) {
            const active = tab === selected;
            tab.setAttribute('aria-selected', String(active));
            tab.tabIndex = active ? 0 : -1;
        }
        for (const panel of panels) panel.hidden = panel.id !== selected.getAttribute('aria-controls');
        if (focus) selected.focus({ preventScroll: true });
        // Scroll only the horizontal tab strip; keep the user's page position.
        const left = selected.offsetLeft;
        if (left < nav.scrollLeft) nav.scrollLeft = left;
        else if (left + selected.offsetWidth > nav.scrollLeft + nav.clientWidth)
            nav.scrollLeft = left + selected.offsetWidth - nav.clientWidth;
        try { localStorage.setItem(preferenceKey, selected.dataset.scpCategory); } catch (_) {}
    };
    for (const [index, tab] of tabs.entries()) {
        tab.addEventListener('click', () => activate(tab.dataset.scpCategory));
        tab.addEventListener('keydown', event => {
            const next = event.key === 'ArrowRight' ? (index + 1) % tabs.length
                : event.key === 'ArrowLeft' ? (index - 1 + tabs.length) % tabs.length
                : event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : null;
            if (next === null) return;
            event.preventDefault();
            activate(tabs[next].dataset.scpCategory, true);
        });
    }
    let saved;
    try { saved = localStorage.getItem(preferenceKey); } catch (_) {}
    activate(saved);
}
