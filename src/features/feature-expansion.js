import { icon } from '../ui/ui-icons.js';
import { getSettings, saveSettings, getCurrentSession, getChatBucket } from '../session.js';
import {
    openContextPins,
    pinRoleplayMessage,
    addContextPin,
    getContextPins,
    toggleRoleplayPin,
    syncMessageContextPins,
    syncPinButton,
} from './feature-context-pins.js';
import { openMemoryManager, expireTemporaryMemories } from './feature-memory.js';
import { openJournalHistory } from './feature-journal-history.js';
import { openSessionOrganizer } from './feature-session-organizer.js';
import { openCommandPalette, setupCommandPalette } from '../ui/ui-command-palette.js';
import { action, el, toggle } from '../ui/ui-expansion.js';

export function setupExpansion() {
    const refreshContextCount = () => import('../ui/ui-chat.js').then(ui => ui.updateMsgCount(getCurrentSession()));
    for (const event of ['scp-settings-updated', 'scp-context-pins-updated', 'scp-session-updated'])
        document.addEventListener(event, refreshContextCount);
    const menu = document.getElementById('scp-menu-panel');
    const groups = {};
    for (const [key, title] of [
        ['managers', "매니저"],
        ['context', "컨텍스트와 세계관"],
        ['history', "기록과 작업"],
    ]) {
        const group = el('section', null, 'scp-menu-section');
        group.append(el('div', title, 'scp-menu-section-title'));
        groups[key] = group;
    }
    const existing = (id, label, name, group) => {
        const button = document.getElementById(id);
        if (!button) return;
        button.replaceChildren(icon(name), el('span', label));
        groups[group].append(button);
    };
    existing('scp-menu-char-item', "캐릭터 매니저", 'user', 'managers');
    existing('scp-menu-lb-item', "로어북 매니저", 'book', 'managers');
    existing('scp-menu-journal-item', "변경 기록", 'history', 'history');
    const addMenu = (label, name, group, run) => {
        const button = action(
            '',
            async () => {
                menu?.classList.remove('open');
                document.getElementById('scp-menu-trigger')?.classList.remove('active');
                await run();
            },
            'scp-menu-item',
        );
        button.append(icon(name), el('span', label));
        groups[group].append(button);
    };
    addMenu("기억 매니저", 'memory', 'managers', () => openMemoryManager());
    existing('scp-menu-prompt-item', "프롬프트 매니저", 'file', 'managers');
    addMenu("로어북 관계도", 'graph', 'context', () =>
        import('./feature-lorebook-graph.js').then((m) => m.openLorebookGraph()),
    );
    addMenu("활성화 검사기", 'activity', 'context', () =>
        import('./feature-activation-inspector.js').then((m) => m.openActivationInspector()),
    );
    addMenu("고정 컨텍스트", 'pin', 'context', () => openContextPins());
    addMenu("명령 팔레트", 'terminal', 'history', () => openCommandPalette());
    addMenu("세션과 태그", 'tag', 'history', () => openSessionOrganizer());

    if (menu) menu.replaceChildren(...Object.values(groups));
    const menuTrigger = document.getElementById('scp-menu-trigger');
    menu?.setAttribute('role', 'menu');
    menuTrigger?.setAttribute('aria-haspopup', 'menu');
    menuTrigger?.setAttribute('aria-expanded', 'false');
    if (menu)
        new MutationObserver(() =>
            menuTrigger?.setAttribute('aria-expanded', String(menu.classList.contains('open'))),
        ).observe(menu, { attributes: true, attributeFilter: ['class'] });
    for (const button of menu?.querySelectorAll('button') || []) button.setAttribute('role', 'menuitem');
    menuTrigger?.addEventListener('click', (event) => {
        const bounds = menuTrigger.getBoundingClientRect(),
            windowBounds = menuTrigger.closest('.scp-window')?.getBoundingClientRect();
        if (menu)
            menu.style.maxHeight =
                Math.max(
                    120,
                    Math.min(
                        innerHeight - bounds.bottom - 14,
                        (windowBounds?.bottom || innerHeight) - bounds.bottom - 12,
                    ),
                ) + 'px';
        menuTrigger.setAttribute('aria-expanded', String(menu?.classList.contains('open')));
        if (event.detail === 0 && menu?.classList.contains('open')) menu.querySelector('button')?.focus();
    });
    menu?.addEventListener('keydown', (event) => {
        const buttons = [...menu.querySelectorAll('button')],
            index = buttons.indexOf(document.activeElement);
        if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
            event.preventDefault();
            buttons[
                event.key === 'Home'
                    ? 0
                    : event.key === 'End'
                      ? buttons.length - 1
                      : (index + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length
            ]?.focus();
        }
        if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            menu.classList.remove('open');
            menuTrigger?.classList.remove('active');
            menuTrigger?.setAttribute('aria-expanded', 'false');
            menuTrigger?.focus();
        }
    });
    document
        .getElementById('scp-new-sess-btn')
        ?.after(
            action("세션 정리", () => openSessionOrganizer(), 'scp-sess-new-btn'),
        );
    const mobile = document.getElementById('extensionsMenu');
    if (mobile && !document.getElementById('scp-palette-global')) {
        const button = action(
            "코파일럿 검색과 명령",
            () => openCommandPalette(),
            'list-group-item flex-container flexGap5',
        );
        button.prepend(icon('terminal'));
        button.id = 'scp-palette-global';
        mobile.append(button);
    }
    const memoryPane = document.getElementById('scp-sp-pane-memory');
    if (memoryPane) {
        memoryPane.prepend(
            action("기억 매니저 열기", () => openMemoryManager()),
        );
    }
    const updateViewport = () => {
        const viewport = window.visualViewport;
        document.documentElement.style.setProperty(
            '--scp-viewport-height',
            (viewport?.height || window.innerHeight) + 'px',
        );
        document.documentElement.style.setProperty('--scp-viewport-top', (viewport?.offsetTop || 0) + 'px');
    };
    window.visualViewport?.addEventListener('resize', updateViewport);
    window.visualViewport?.addEventListener('scroll', updateViewport);
    window.addEventListener('resize', updateViewport);
    updateViewport();
    let scheduled = false;
    const addPins = () => {
        scheduled = false;
        for (const message of document.querySelectorAll('#chat .mes[mesid]')) {
            const controls = message.querySelector('.mes_buttons');
            if (!controls) continue;
            const old = controls.querySelector('.scp-rp-pin');
            const record = SillyTavern.getContext().chat?.[Number(message.getAttribute('mesid'))];
            const pinned = getContextPins().some(
                (pin) =>
                    pin.type === 'roleplay' &&
                    record &&
                    (pin.source.stamp
                        ? String(record.send_date ?? '') === pin.source.stamp &&
                          record.name === pin.source.name
                        : record.mes === pin.source.original && record.name === pin.source.name),
            );
            if (old) {
                syncPinButton(old, pinned);
                continue;
            }
            const button = action(
                '',
                () => {
                    const pinned = toggleRoleplayPin(Number(message.getAttribute('mesid')));
                    globalThis.toastr?.success(pinned ? "메시지를 코파일럿 컨텍스트에 고정했습니다." : "메시지 고정을 해제했습니다.");
                },
                'mes_button scp-rp-pin',
            );
            syncPinButton(button, pinned);
            controls.append(button);
        }
    };
    document.addEventListener('scp-context-pins-updated', () => {
        addPins();
        const pins = getContextPins(), session = getCurrentSession();
        for (const button of document.querySelectorAll('.scp-copilot-pin')) {
            const pinned = pins.some(pin => pin.type === 'copilot' && pin.source.sessionId === session?.id && pin.source.messageId === button.dataset.messageId);
            syncPinButton(button, pinned);
        }
        for (const button of document.querySelectorAll('.scp-picker-pin')) {
            const record = SillyTavern.getContext().chat?.[Number(button.dataset.index)];
            syncPinButton(button, !!record && pins.some(pin => pin.type === 'roleplay' && (pin.source.stamp
                ? pin.source.stamp === String(record.send_date ?? '') && pin.source.name === record.name
                : pin.source.original === record.mes && pin.source.name === record.name)));
        }
    });
    document.addEventListener('scp-session-updated', () => syncMessageContextPins());
    const chat = document.getElementById('chat');
    if (chat) {
        new MutationObserver(() => {
            if (!scheduled) {
                scheduled = true;
                requestAnimationFrame(addPins);
            }
        }).observe(chat, { childList: true, subtree: true });
        addPins();
    }
    const ctx = SillyTavern.getContext(),
        types = ctx.event_types || ctx.eventTypes || {};
    for (const name of ['MESSAGE_RECEIVED', 'MESSAGE_SENT', 'MESSAGE_DELETED', 'MESSAGE_EDITED', 'MESSAGE_UPDATED', 'MESSAGE_SWIPED', 'CHAT_CHANGED'])
        if (types[name])
            ctx.eventSource?.on(types[name], (index) => {
                try {
                    syncMessageContextPins(name === 'MESSAGE_SWIPED' ? { roleplaySwipedIndex: Number(index) } : {});
                    expireTemporaryMemories();
                    addPins();
                } catch (error) {
                    console.warn("ST-Copilot: 기억 만료를 기록하지 못했습니다", error);
                }
            });
    setupCommandPalette();
}
