import assert from 'node:assert/strict';
import path from 'node:path';

export async function inspectExtensionSettings(page, temp) {
    // Optional help must stay below controls, including session override rows with reset buttons.
    await page.evaluate(() => {
        const overlay = document.getElementById('scp-settings-overlay');
        for (const node of [...document.body.children]) node.style.display = node.contains(overlay) ? 'block' : 'none';
        document.getElementById('scp-settings-overlay').style.display = 'flex';
        document.getElementById('scp-settings-overlay').classList.add('visible');
    });
    for (const width of [320, 390]) {
        await page.setViewportSize({ width, height: 900 });
        for (const tab of ['global', 'session', 'memory', 'tools']) {
            await page.evaluate(tab => {
                document.querySelectorAll('.scp-sp-tab-pane').forEach(p => p.style.display = p.id === 'scp-sp-pane-' + tab ? 'block' : 'none');
            }, tab);
            assert.equal(await page.locator('.scp-sp-ov-wrap > .scp-setting-detail').count(), 0, 'help must not squeeze the reset row');
            const overflow = await page.evaluate(() => [...document.querySelectorAll('#scp-settings-overlay .scp-setting-detail')]
                .filter(n => n.getClientRects().length && n.getBoundingClientRect().right > innerWidth + 1).map(n => n.id));
            assert.deepEqual(overflow, [], `${width}px overlay ${tab} help overflow`);
            if (width === 390 && tab === 'session') await page.screenshot({ path: path.join(temp, 'session-help-390.png') });
        }
    }
    await page.evaluate(() => document.getElementById('scp-settings-overlay').style.display = 'none');
    await page.evaluate(() => {
        const root = document.querySelector('.st-copilot-settings');
        for (const node of [...document.body.children]) node.style.display = node.contains(root) ? 'block' : 'none';
        const hostStyle = document.createElement('style');
        hostStyle.textContent = '.inline-drawer-content{display:none}.menu_button{font-size:22px;padding:16px;width:100%}.text_pole{font-size:22px;min-height:45px}.checkbox_label{display:block}';
        document.head.append(hostStyle);
        root.querySelector(':scope > .inline-drawer > .inline-drawer-content').style.display = 'block';
    });
    for (const width of [320,390,900]) {
        await page.setViewportSize({ width, height:900 });
        await page.evaluate(width => {
            const root = document.querySelector('.st-copilot-settings');
            root.style.width = Math.min(width-32,560)+'px';
        }, width);
        for (const key of ['basic','connection','context','editing','tools','display','storage']) {
            await page.locator(`[data-scp-category="${key}"]`).click();
            const sizes = await page.evaluate(() => {
                const root = document.querySelector('.st-copilot-settings');
                const pane = root.querySelector('.scp-ext-pane:not([hidden])');
                const bounds = root.getBoundingClientRect();
                const overflow = [...pane.querySelectorAll('*')].filter(n=>n.getClientRects().length && n.getBoundingClientRect().right > bounds.right + 2).map(n=>n.id||n.className||n.tagName);
                return { count:root.querySelectorAll('.scp-ext-pane:not([hidden])').length,
                    active:root.querySelector('[aria-selected="true"]').dataset.scpCategory,
                    tabRows:new Set([...root.querySelectorAll('.scp-ext-tab')].map(n=>Math.round(n.getBoundingClientRect().top))).size,
                    overflow, font:getComputedStyle(root.querySelector('#scp-hotkey')).fontSize };
            });
            assert.equal(sizes.count,1);assert.equal(sizes.active,key);assert.equal(sizes.tabRows,1);
            assert.equal(sizes.font,'12px');assert.deepEqual(sizes.overflow,[],`${width}px ${key} overflow`);
            if(width===390 && ['basic','connection','context','editing'].includes(key)) await page.screenshot({path:path.join(temp,`extension-${key}-390.png`)});
        }
    }
    // Different title/description lengths must share rows, both with and without help.
    for (const width of [320, 390, 900]) {
        await page.setViewportSize({ width, height: 1000 });
        await page.evaluate(width => document.querySelector('.st-copilot-settings').style.width = Math.min(width - 32, 560) + 'px', width);
        for (const visible of [true, false]) {
            await page.evaluate(visible => {
                const toggle = document.getElementById('scp-show-descriptions');
                toggle.checked = visible; toggle.dispatchEvent(new Event('change', { bubbles: true }));
            }, visible);
            for (const category of ['context', 'editing', 'tools', 'display', 'connection']) {
                await page.locator(`[data-scp-category="${category}"]`).click();
                const errors = await page.evaluate(visible => {
                    const pane = document.querySelector('.scp-ext-pane:not([hidden])');
                    const errors = [];
                    const top = n => n.getBoundingClientRect().top;
                    const check = (a, b, name) => { if (a && b && Math.abs(top(a) - top(b)) > 1) errors.push(name + ': ' + top(a) + ' / ' + top(b)); };
                    for (const grid of pane.querySelectorAll('.scp-ext-options')) {
                        const labels = [...grid.children].filter(n => n.matches('label'));
                        for (let i = 0; i + 1 < labels.length; i += 2) {
                            const [a, b] = labels.slice(i, i + 2);
                            check(a.querySelector('input'), b.querySelector('input'), 'checkbox row');
                            check(a.querySelector(':scope > span'), b.querySelector(':scope > span'), 'title row');
                            if (visible) check(a.querySelector('.scp-setting-detail'), b.querySelector('.scp-setting-detail'), 'help row');
                        }
                    }
                    for (const grid of pane.querySelectorAll('.scp-ext-grid')) {
                        const fields = [...grid.children].filter(n => n.matches('.scp-ext-field'));
                        for (let i = 0; i + 1 < fields.length; i += 2) {
                            const [a, b] = fields.slice(i, i + 2);
                            check(a.querySelector('label'), b.querySelector('label'), 'field title row');
                            check(a.querySelector('input,select'), b.querySelector('input,select'), 'input row');
                            if (visible) check(a.querySelector('.scp-setting-detail'), b.querySelector('.scp-setting-detail'), 'field help row');
                        }
                    }
                    if (pane.id === 'scp-ext-pane-connection') {
                        check(pane.querySelector('#scp-max-tokens'), pane.querySelector('#scp-st-stream-auto'), 'connection control row');
                    }
                    for (const help of pane.querySelectorAll('.scp-setting-detail')) {
                        if (getComputedStyle(help).fontSize !== '9px') errors.push('help font must be 9px');
                    }
                    return errors;
                }, visible);
                assert.deepEqual(errors, [], `${width}px ${category} help=${visible}: aligned rows`);
                if (width === 390 && category === 'editing') await page.screenshot({ path: path.join(temp, `aligned-editing-${visible}.png`), fullPage: true });
            }
        }
    }
    await page.evaluate(() => {
        const toggle = document.getElementById('scp-show-descriptions');
        toggle.checked = true; toggle.dispatchEvent(new Event('change', { bubbles: true }));
    });
    // Help changes only visibility, synchronizes both surfaces and survives a settings refresh.
    await page.locator('[data-scp-category="basic"]').click();
    assert.equal(await page.locator('#scp-show-descriptions').isChecked(), true);
    assert(await page.locator('#scp-enabled-detail').isVisible());
    const helpCount = await page.locator('.scp-setting-detail').count();
    assert(helpCount > 100, 'drawer, overlay and session fields have explanations');
    await page.locator('#scp-show-descriptions').uncheck();
    assert.equal(await page.evaluate(() => app.getSettings().showDetailedDescriptions), false);
    assert.equal(await page.locator('#scp-sp-show-descriptions').isChecked(), false);
    assert.equal(await page.locator('.scp-setting-detail:visible').count(), 0);
    await page.evaluate(() => { app.updateSettingsUI(); app.syncSPFromSettings(); });
    assert.equal(await page.locator('#scp-show-descriptions').isChecked(), false);
    assert.equal(await page.locator('.scp-setting-detail').count(), helpCount, 'refresh must not duplicate help');
    // Exercise the overlay toggle even while this fixture isolates the extension drawer.
    await page.evaluate(() => {
        const box = document.getElementById('scp-sp-show-descriptions');
        box.checked = true; box.dispatchEvent(new Event('change', { bubbles: true }));
    });
    assert.equal(await page.locator('#scp-show-descriptions').isChecked(), true);
    assert(await page.locator('#scp-enabled-detail').isVisible());
    assert.equal(await page.locator('#scp-sp-enabled-detail').evaluate(n => getComputedStyle(n).display), 'block');
    assert.equal(await page.locator('#scp-sp-changelog-auto').count(), 0);
    // Release notes remain explicitly available without the removed startup preference.
    await page.evaluate(() => {
        app.setupChangelogListeners();
        document.getElementById('scp-sp-open-changelog').click();
    });
    await page.waitForFunction(() => document.getElementById('scp-changelog-modal').style.display === 'flex');
    assert.match(await page.locator('#scp-changelog-modal').textContent(), /3\.0\.10/);
    await page.evaluate(() => document.getElementById('scp-changelog-close').click());
    assert.equal(await page.locator('#scp-changelog-modal').evaluate(n => n.style.display), 'none');
    // Changing categories must retain unsaved input text and existing change handlers.
    await page.locator('[data-scp-category="connection"]').click();
    await page.locator('#scp-max-tokens').fill('4096');
    await page.locator('#scp-max-tokens').dispatchEvent('change');
    await page.locator('[data-scp-category="basic"]').click();
    await page.locator('[data-scp-category="connection"]').click();
    assert.equal(await page.locator('#scp-max-tokens').inputValue(),'4096');
    assert.equal(await page.evaluate(()=>app.getSettings().maxTokens),4096);
    // Keyboard navigation follows ARIA tab semantics and never exposes two panels.
    await page.locator('[data-scp-category="connection"]').focus();
    await page.keyboard.press('ArrowRight');
    assert.equal(await page.locator('.scp-ext-tab[aria-selected="true"]').getAttribute('data-scp-category'),'context');
    await page.keyboard.press('End');
    assert.equal(await page.locator('.scp-ext-tab[aria-selected="true"]').getAttribute('data-scp-category'),'storage');
    await page.keyboard.press('Home');
    assert.equal(await page.locator('.scp-ext-tab[aria-selected="true"]').getAttribute('data-scp-category'),'basic');
    console.log('Help toggle/manual release notes passed. Extension settings passed: seven categories, keyboard navigation, retained values, no overflow at 320/390/900px.');
}
