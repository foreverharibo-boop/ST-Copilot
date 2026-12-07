import assert from 'node:assert/strict';
import path from 'node:path';

export async function inspectExtensionSettings(page, temp) {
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
    console.log('Extension settings passed: seven categories, keyboard navigation, retained values, no overflow at 320/390/900px.');
}
