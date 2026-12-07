/** Resolve CSS variables once per canvas render; CSS surfaces update without JS. */
export function canvasThemeResolver(element) {
    const style = getComputedStyle(element);
    const values = new Map();
    return value => String(value).replace(/var\((--scp-[\w-]+)\)/g, (_, key) => {
        if (!values.has(key)) values.set(key, style.getPropertyValue(key).trim() || style.color);
        return values.get(key);
    });
}

/** Observe host theme attributes only while a canvas is open. No polling. */
export function observeHostTheme(redraw) {
    const observer = new MutationObserver(redraw);
    for (const root of [document.documentElement, document.body]) {
        if (root) observer.observe(root, { attributes: true, attributeFilter: ['style', 'class'] });
    }
    return () => observer.disconnect();
}
