import { test } from 'node:test';
import assert from 'node:assert/strict';
import { actionAppearance } from '../src/ui/ui-icons.js';
import { xmlAttribute, readXmlAttribute } from '../src/utils/util-xml.js';
import { canvasThemeResolver, observeHostTheme } from '../src/ui/ui-theme.js';

test('Korean proposal buttons retain their action icons and destructive cues', () => {
    for (const [label, icon, tone] of [
        ['모두 적용', 'check', 'success'], ['저장', 'check', 'success'],
        ['모두 거절', 'trash', 'danger'], ['삭제', 'trash', 'danger'],
        ['되돌리기', 'history', undefined], ['복사', 'copy', undefined],
    ]) assert.deepEqual(actionAppearance(label)?.slice(1), tone ? [icon, tone] : [icon]);
});

test('Korean quick prompts round-trip quoted XML attributes without changing user content', () => {
    for (const text of ['한글 이름', '그남의 "대사" & <설정>', `따옴표 "와 '`, '&amp; 그대로']) {
        assert.equal(readXmlAttribute(` name=${xmlAttribute(text)}`, 'name'), text);
    }
});

test('canvas colors refresh between paints and theme observer disconnects on close', () => {
    let color = '#866588', disconnected = false, callback;
    const roots = [{}, {}], watched = [];
    globalThis.getComputedStyle = () => ({ getPropertyValue: () => color, color });
    globalThis.document = { documentElement: roots[0], body: roots[1] };
    globalThis.MutationObserver = class {
        constructor(cb) { callback = cb; }
        observe(root, options) { watched.push([root, options]); }
        disconnect() { disconnected = true; }
    };
    let redraws = 0;
    const stop = observeHostTheme(() => redraws++);
    assert.equal(canvasThemeResolver({})('var(--scp-accent)'), color);
    color = '#86beb0';callback();
    assert.equal(canvasThemeResolver({})('var(--scp-accent)'), color);
    assert.equal(redraws, 1);assert.equal(watched.length, 2);
    stop();assert.equal(disconnected, true);
    delete globalThis.getComputedStyle;delete globalThis.document;delete globalThis.MutationObserver;
});
