import {
    getSettings,
    saveSettings,
    getCurrentSession,
    getActiveSession,
    getChatBucket,
    createSession,
    getChatStorageIdentity,
    getSessionActivationToken,
} from '../session.js';
import { state } from '../state.js';
import { el, action, input, field, modal } from './ui-expansion.js';
import { getSessionTags, openSessionOrganizer, showSession } from '../features/feature-session-organizer.js';
import {
    getActiveLorebookNames,
    fetchWorldInfoBook,
    wiEntriesToArray,
} from '../features/feature-lorebook-engine.js';
import { getMemories, openMemoryManager } from '../features/feature-memory.js';
import { readNativePromptProfile } from '../features/feature-native-prompts.js';
import { getContextPins, openContextPins, openPinSource } from '../features/feature-context-pins.js';
import { allChatJournalRecords, openJournalHistory } from '../features/feature-journal-history.js';
import { icon } from './ui-icons.js';

export function fuzzyScore(query, text) {
    query = query.toLocaleLowerCase();
    text = text.toLocaleLowerCase();
    if (!query) return 1;
    if (text.includes(query)) return 100 - query.length * 0.01;
    let position = -1,
        score = 0;
    for (const char of query) {
        const next = text.indexOf(char, position + 1);
        if (next < 0) return 0;
        score += next === position + 1 ? 3 : 1;
        position = next;
    }
    return score / text.length;
}
async function openSettings(tab) {
    const ui = await import('./ui-settings.js');
    ui.openSettingsPanel();
    if (tab) document.querySelector(`[data-sptab="${tab}"]`)?.click();
}
async function openPrompt(id) {
    const ui = await import('./ui-prompt-manager.js');
    ui.openPromptManager(id);
}
async function openEntry(book, uid) {
    const ui = await import('../features/feature-lorebook-ui.js');
    await ui.openLorebookManager();
    await ui.viewLorebookEntries(book);
    const entry = wiEntriesToArray(await fetchWorldInfoBook(book)).find((e) => String(e.uid) === String(uid));
    if (!entry) throw new Error("더 이상 사용할 수 없는 항목입니다.");
    ui.showEntryDetail(entry, book);
}
function commands() {
    const session = getActiveSession(false);
    return [
        [
            'open',
            "코파일럿: 창 열기",
            'open показать открыть',
            async () => {
                (await import('./ui-window.js')).showWindow();
            },
        ],
        [
            'close',
            "코파일럿: 창 닫기",
            'hide закрыть',
            async () => {
                (await import('./ui-window.js')).hideWindow();
            },
        ],
        [
            'toggle',
            "코파일럿: 창 열기 / 닫기",
            'window окно',
            async () => {
                (await import('./ui-window.js')).toggleVisibility();
            },
            'Alt+Shift+C',
        ],
        [
            'input',
            "코파일럿: 입력창으로 이동",
            'write message ввод сообщение',
            async () => {
                (await import('./ui-window.js')).showWindow();
                document.getElementById('scp-input')?.focus();
            },
        ],
        ['settings', "코파일럿: 설정 열기", 'preferences настройки', () => openSettings()],
        [
            'session-new',
            "세션: 새 세션 만들기",
            'new создать сессию',
            async () => {
                (await import('./ui-window.js')).showWindow();
                document.getElementById('scp-new-sess-btn')?.click();
            },
        ],
        [
            'sessions',
            "세션: 전환 / 검색",
            'session switch поиск сессии',
            () => openSessionOrganizer(),
        ],
        [
            'session-pinned',
            "세션: 고정한 세션 열기",
            'favorite избранное',
            () => openSessionOrganizer({ pinnedOnly: true }),
        ],
        [
            'session-pin',
            session?.pinned ? "세션: 현재 세션 고정 해제" : "세션: 현재 세션 고정",
            'pin закрепить',
            () => {
                if (!session) throw new Error("활성 세션이 없습니다.");
                session.pinned = !session.pinned;
                return import('../session.js').then((m) => m.saveSessionsToMetadata());
            },
        ],
        [
            'session-tags',
            "세션: 태그 관리",
            'tags теги группировка',
            () => openSessionOrganizer({ tagsOnly: true }),
        ],
        [
            'session-rename',
            "세션: 현재 세션 이름 변경",
            'rename переименовать',
            () => openSessionOrganizer(),
        ],
        ['session-branch', "세션: 메시지에서 대화 분기", 'branch ответвление', () => chooseBranch()],
        ['prompts', "프롬프트 매니저 열기", 'prompt system промпты', () => openPrompt()],
        [
            'characters',
            "캐릭터 매니저 열기",
            'characters персонажи',
            async () => {
                (await import('../features/feature-character-manager-ui.js')).openCharacterManager();
            },
        ],
        [
            'lorebooks',
            "로어북 매니저 열기",
            'world info лорбук',
            async () => {
                (await import('../features/feature-lorebook-ui.js')).openLorebookManager();
            },
        ],
        ['memory', "기억 매니저 열기", 'memory memories память', () => openMemoryManager()],
        ['journal', "변경 기록 열기", 'history undo redo история', () => openJournalHistory()],
        ['pins', "고정 컨텍스트 열기", 'context pin контекст закрепления', () => openContextPins()],
        [
            'graph',
            "로어북 관계도 열기",
            'graph связи граф',
            async () => {
                return (await import('../features/feature-lorebook-graph.js')).openLorebookGraph();
            },
        ],
        [
            'activation',
            "로어북 활성화 검사기 열기",
            'activation inspect активация',
            async () => {
                return (
                    await import('../features/feature-activation-inspector.js')
                ).openActivationInspector();
            },
        ],
        [
            'test-activation',
            "로어북 활성화 테스트",
            'test activation проверить',
            async () => {
                return (await import('../features/feature-activation-inspector.js')).openActivationInspector({
                    test: true,
                });
            },
        ],
        [
            'search-lorebook',
            "로어북 항목 검색",
            'find lorebook поиск лорбука',
            () => openCommandPalette('# '),
        ],
        ['focus-graph', "로어북 항목을 관계도에서 보기", 'graph node узел', () => chooseGraphNode()],
        [
            'context',
            "전송 컨텍스트 원본 확인",
            'raw payload tokens контекст токены',
            async () => {
                return (await import('./ui-widgets.js')).openInspector();
            },
        ],
        [
            'search-roleplay',
            "RP 대화 내역 검색",
            'roleplay chat messages история ролевой',
            async () => {
                (await import('./ui-window.js')).showWindow();
                (await import('./ui-chat.js')).openChatPicker();
            },
        ],
        [
            'pending',
            "대기 중인 변경 검토",
            'proposal proposed pending изменения предложения',
            () => openJournalHistory({ pendingOnly: true }),
        ],
        [
            'pending-lorebook',
            "로어북 수정 제안 열기",
            'proposals lorebook изменения лорбука',
            () => openJournalHistory({ query: 'lorebook', pendingOnly: true }),
        ],
        [
            'pending-memory',
            "기억 변경 제안 열기",
            'proposed memory память предложения',
            () => openMemoryManager({ pendingOnly: true }),
        ],
        [
            'model',
            "AI: 모델 / 연결 변경",
            'model api profile модель профиль',
            () => openSettings('global'),
        ],
        ['quick-run', "AI: 빠른 프롬프트 실행", 'quick prompt быстрые промпты', () => openCommandPalette('! ')],
        ['quick-manage', "AI: 빠른 프롬프트 관리", 'quick settings быстрые', () => openSettings('prompts')],
        [
            'shortcuts',
            "키보드 단축키 설정",
            'keyboard hotkeys сочетания',
            () => configurePaletteHotkey(),
        ],
        [
            'memory-approval',
            "기억 저장 전 승인 설정",
            'approve memory подтверждение памяти',
            () => {
                return openSettings('memory');
            },
        ],
    ].map(([id, label, keywords, run, shortcut]) => ({
        id,
        label,
        keywords,
        run,
        shortcut,
        type: "명령",
        disabled: !session && ['session-pin', 'session-rename', 'session-branch'].includes(id),
        ...(!session && ['session-pin', 'session-rename', 'session-branch'].includes(id)
            ? { detail: "사용할 수 없음: 활성 코파일럿 세션이 없습니다." }
            : {}),
    }));
}
async function chooseBranch() {
    const view = modal('scp-branch-select', "분기할 메시지 선택"),
        session = getCurrentSession();
    if (!session?.messages.length) {
        view.body.append(el('p', "이 세션에 메시지가 없습니다."));
        return;
    }
    for (const message of session.messages) {
        if (!['user', 'assistant'].includes(message.role) || message._streamPending) continue;
        view.body.append(
            action(message.role + ': ' + message.content.slice(0, 180), async () => {
                view.close();
                await (
                    await import('../features/feature-session-organizer.js')
                ).branchFromMessage(message.id);
            }),
        );
    }
}
async function chooseGraphNode() {
    const view = modal('scp-graph-node-select', "관계도 항목 선택"),
        search = input('', 'search'),
        list = el('div', null, 'scp-x-body'),
        rows = [];
    view.body.append(search, list);
    for (const book of getActiveLorebookNames()) {
        const data = await fetchWorldInfoBook(book);
        for (const entry of wiEntriesToArray(data)) rows.push({ book, entry });
    }
    const updateSelection = () => {
        for (const item of list.querySelectorAll('[role=option]')) {
            const active = item.id === 'scp-palette-result-' + selection;
            item.classList.toggle('active', active);
            item.setAttribute('aria-selected', String(active));
        }
        if (current.length) box.setAttribute('aria-activedescendant', 'scp-palette-result-' + selection);
        else box.removeAttribute('aria-activedescendant');
    };
    const render = () => {
        list.replaceChildren();
        for (const { book, entry } of rows
            .filter((row) =>
                (row.entry.comment + ' ' + row.book)
                    .toLocaleLowerCase()
                    .includes(search.value.toLocaleLowerCase()),
            )
            .slice(0, 100))
            list.append(
                action((entry.comment || entry.uid) + ' · ' + book, async () => {
                    view.close();
                    const graph = await import('../features/feature-lorebook-graph.js');
                    graph.openLorebookGraph({ focusId: graph.graphNodeId(book, entry.uid) });
                }),
            );
    };
    search.addEventListener('input', render);
    render();
}
export async function localSearchRecords(mode = '') {
    const rows = [],
        add = (type, label, detail, run, id) =>
            rows.push({ type, label, detail, keywords: detail, run, id: id || type + ':' + label }),
        ctx = SillyTavern.getContext();
    if (!mode || mode === '@')
        for (const char of ctx.characters || [])
            add(
                "캐릭터",
                char.name,
                char.data?.description || char.description || '',
                async () => {
                    (await import('../features/feature-character-manager-ui.js')).openCharacterManagerAt(
                        char.avatar,
                    );
                },
                'char:' + char.avatar,
            );
    if (!mode || mode === '#')
        for (const book of getActiveLorebookNames()) {
            const data = await fetchWorldInfoBook(book);
            for (const entry of wiEntriesToArray(data))
                add(
                    "로어북 항목",
                    entry.comment || '#' + entry.uid,
                    book + ' · ' + (entry.key || []).join(', ') + ' · ' + entry.content,
                    () => openEntry(book, entry.uid),
                    'entry:' + book + entry.uid,
                );
        }
    if (!mode || mode === '$')
        for (const memory of Object.values(getMemories()))
            add(
                "기억",
                memory.key,
                memory.scope + ' · ' + memory.value,
                () => openMemoryManager({ focusId: memory.id }),
                'memory:' + memory.id,
            );
    if (!mode || mode === '!')
        for (const prompt of getSettings().quickPrompts || [])
            add(
                "빠른 프롬프트",
                prompt.label,
                prompt.text,
                async () => {
                    if (state.generating) throw new Error("생성이 끝날 때까지 기다려주세요.");
                    const ui = await import('./ui-window.js');
                    ui.showWindow();
                    const box = document.getElementById('scp-input');
                    if (box) {
                        box.value = prompt.text;
                        box.dispatchEvent(new Event('input', { bubbles: true }));
                        box.focus();
                    }
                    document.getElementById('scp-send-btn')?.click();
                },
                'qp:' + prompt.id,
            );
    if (mode) return rows;
    for (const prompt of readNativePromptProfile().rows)
        add("프롬프트", prompt.name, prompt.content, () => openPrompt(prompt.id), 'prompt:' + prompt.id);
    for (const session of getChatBucket().sessions) {
        const tags = (session.tags || [])
            .map((id) => getSessionTags()[id]?.name)
            .filter(Boolean)
            .join(', ');
        add(
            "세션",
            session.name,
            tags + ' · ' + session.messages.length + ' messages',
            () => showSession(session),
            'session:' + session.id,
        );
        for (const message of session.messages)
            add(
                "코파일럿 메시지",
                session.name + ' · ' + message.role,
                message.content,
                () => showSession(session, message.id),
                'message:' + message.id,
            );
    }
    for (let index = 0; index < (ctx.chat || []).length; index++) {
        const message = ctx.chat[index];
        add(
            "RP 대화 내역",
            '#' + index + ' · ' + (message.name || ''),
            message.mes || '',
            async () => {
                const node = document.querySelector('#chat .mes[mesid="' + index + '"]');
                if (node) node.scrollIntoView({ block: 'center', behavior: 'smooth' });
                else {
                    (await import('./ui-chat.js')).openChatPicker();
                    const search = document.getElementById('scp-picker-search');
                    if (search) {
                        search.value = message.mes.slice(0, 60);
                        search.dispatchEvent(new Event('input', { bubbles: true }));
                    }
                }
            },
            'rp:' + index,
        );
    }
    for (const { entry } of allChatJournalRecords())
        add(
            "변경 기록",
            entry.target,
            entry.status + ' · ' + entry.preview,
            () => openJournalHistory({ objectId: entry.objectId, query: entry.target }),
            'journal:' + entry.id,
        );
    for (const pin of getContextPins())
        add("고정 컨텍스트", pin.label, pin.text, () => openPinSource(pin), 'pin:' + pin.id);
    return rows;
}
export function configurePaletteHotkey() {
    return openSettings('global');
}
let paletteRevision = 0;
export function openCommandPalette(initial = '') {
    const revision = ++paletteRevision,
        view = modal('scp-command-palette', "검색 및 명령 팔레트", { animate: true }),
        identity = getChatStorageIdentity(),
        activation = getSessionActivationToken();
    view.overlay.classList.add('scp-palette');
    const box = input(initial);
    box.classList.add('scp-palette-input');
    box.placeholder = "통합 검색 또는 > @ # $ !";
    box.setAttribute('role', 'combobox');
    box.setAttribute('aria-expanded', 'true');
    box.setAttribute('aria-controls', 'scp-palette-results');
    box.setAttribute('aria-autocomplete', 'list');
    const hint = el('div', null, 'scp-palette-modes'),
        list = el('div', null, 'scp-palette-results');
    for (const [prefix, label] of [
        ['', "전체"],
        ['>', "명령"],
        ['@', "캐릭터"],
        ['#', "로어북"],
        ['$', "기억"],
        ['!', "빠른 프롬프트"],
    ]) {
        const modeButton = action(
            label,
            () => {
                box.value = prefix ? prefix + ' ' : '';
                update();
                box.focus();
            },
            'scp-palette-mode',
        );
        modeButton.dataset.prefix = prefix;
        hint.append(modeButton);
    }
    list.id = 'scp-palette-results';
    list.setAttribute('role', 'listbox');
    view.body.append(box, hint, list);
    let current = [],
        selection = 0,
        timer,
        generation = 0,
        recordsPromise = null;
    const highlighted = (text, query) => {
        const span = el('span', null, 'scp-palette-label');
        const lower = text.toLocaleLowerCase(),
            term = query.toLocaleLowerCase();
        const index = term ? lower.indexOf(term) : -1;
        if (index < 0) {
            const found = new Set();
            let position = -1;
            for (const char of term) {
                position = lower.indexOf(char, position + 1);
                if (position < 0) {
                    found.clear();
                    break;
                }
                found.add(position);
            }
            for (let i = 0; i < text.length; i++)
                span.append(found.has(i) ? el('mark', text[i]) : document.createTextNode(text[i]));
        } else
            span.append(
                document.createTextNode(text.slice(0, index)),
                el('mark', text.slice(index, index + term.length)),
                document.createTextNode(text.slice(index + term.length)),
            );
        return span;
    };
    const typeIcons = {
        'Recent commands': 'history',
        Commands: 'terminal',
        Characters: 'user',
        'Lorebook entries': 'book',
        Memories: 'memory',
        'Quick Prompts': 'ai',
        Prompts: 'file',
        Sessions: 'chat',
        'Copilot messages': 'chat',
        'Roleplay history': 'chat',
        Journal: 'history',
        'Context Pins': 'pin',
    };
    const updateSelection = () => {
        for (const item of list.querySelectorAll('[role=option]')) {
            const active = item.id === 'scp-palette-result-' + selection;
            item.classList.toggle('active', active);
            item.setAttribute('aria-selected', String(active));
        }
        if (current.length) box.setAttribute('aria-activedescendant', 'scp-palette-result-' + selection);
        else box.removeAttribute('aria-activedescendant');
    };
    const render = () => {
        list.replaceChildren();
        let group = '';
        current.forEach((row, index) => {
            if (row.type !== group) {
                group = row.type;
                const heading = el('div', null, 'scp-palette-group');
                heading.append(icon(typeIcons[group]), el('span', group));
                list.append(heading);
            }
            const button = action(
                '',
                () => execute(row),
                'scp-palette-result' + (index === selection ? ' active' : ''),
            );
            const labelRow = el('span', null, 'scp-palette-result-heading');
            labelRow.append(
                icon(typeIcons[row.type]),
                highlighted(row.label, box.value.trim().replace(/^[>@#$!]\s*/, '')),
            );
            if ((getSettings().recentCommands || []).includes(row.id))
                labelRow.append(el('small', "최근", 'scp-palette-recent'));
            button.append(labelRow);
            button.addEventListener('pointerenter', () => {
                selection = index;
                for (const item of list.querySelectorAll('[role=option]')) {
                    const active = item === button;
                    item.classList.toggle('active', active);
                    item.setAttribute('aria-selected', String(active));
                }
                box.setAttribute('aria-activedescendant', button.id);
            });
            button.disabled = !!row.disabled;
            button.id = 'scp-palette-result-' + index;
            button.setAttribute('role', 'option');
            button.setAttribute('aria-selected', String(index === selection));
            if (row.detail) button.append(el('small', row.detail.slice(0, 200), 'scp-x-muted'));
            if (row.shortcut) button.append(el('kbd', row.shortcut));
            list.append(button);
        });
        if (!current.length)
            list.append(el('p', "일치하는 결과가 없습니다. 다른 검색어나 접두사를 사용하세요.", 'scp-x-empty'));
        updateSelection();
    };
    const execute = async (row) => {
        if (row.disabled) throw new Error(row.detail);
        if (identity !== getChatStorageIdentity() || activation !== getSessionActivationToken())
            throw new Error("채팅 또는 세션이 바뀌었습니다. 팔레트를 다시 여세요.");
        const recent = (getSettings().recentCommands ||= []);
        getSettings().recentCommands = [row.id, ...recent.filter((id) => id !== row.id)].slice(0, 20);
        saveSettings();
        view.close();
        await row.run();
    };
    const update = async () => {
        const mine = ++generation,
            text = box.value.trim(),
            mode = /^[>@#$!]/.test(text) ? text[0] : '',
            query = mode ? text.slice(1).trim() : text;
        for (const control of hint.children)
            control.classList.toggle('active', control.dataset.prefix === mode);
        view.status.textContent =
            mode === '>'
                ? "명령"
                : mode === '@'
                  ? "캐릭터"
                  : mode === '#'
                    ? "로어북 항목"
                    : mode === '$'
                      ? "기억"
                      : mode === '!'
                        ? "빠른 프롬프트"
                        : "통합 검색 · 현재 채팅과 코파일럿 세션";
        let rows = commands();
        if (mode !== '>') {
            view.status.textContent += ' · Searching locally…';
            if (!recordsPromise) recordsPromise = localSearchRecords();
            const records = await recordsPromise;
            rows = mode
                ? records.filter(
                      (row) =>
                          ({
                              '@': "캐릭터",
                              '#': "로어북 항목",
                              $: "기억",
                              '!': "빠른 프롬프트",
                          })[mode] === row.type,
                  )
                : [...rows, ...records];
        }
        if (mine !== generation || revision !== paletteRevision || !view.overlay.isConnected) return;
        const recent = getSettings().recentCommands || [];
        current = rows
            .map((row) => ({ ...row, score: fuzzyScore(query, row.label + ' ' + (row.keywords || '')) }))
            .filter((row) => row.score > 0)
            .sort(
                (a, b) =>
                    b.score - a.score ||
                    (recent.indexOf(a.id) < 0 ? 999 : recent.indexOf(a.id)) -
                        (recent.indexOf(b.id) < 0 ? 999 : recent.indexOf(b.id)),
            )
            .slice(0, 80);
        if (!query)
            current = current.map((row) =>
                row.type === "명령" && recent.includes(row.id)
                    ? { ...row, type: "최근 명령" }
                    : row,
            );
        current.sort(
            (a, b) =>
                Number(b.type === "최근 명령") - Number(a.type === "최근 명령") ||
                a.type.localeCompare(b.type),
        );
        selection = 0;
        render();
        view.status.textContent = view.status.textContent.replace(' · Searching locally…', '');
    };
    box.addEventListener('input', () => {
        clearTimeout(timer);
        timer = setTimeout(() => update().catch((error) => (view.status.textContent = error.message)), 120);
    });
    box.addEventListener('keydown', (event) => {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            event.stopPropagation();
            selection =
                (selection + (event.key === 'ArrowDown' ? 1 : -1) + current.length) %
                Math.max(1, current.length);
            updateSelection();
            document.getElementById('scp-palette-result-' + selection)?.scrollIntoView({ block: 'nearest' });
        }
        if (event.key === 'Enter') {
            event.preventDefault();
            event.stopPropagation();
            if (current[selection])
                execute(current[selection]).catch((error) => globalThis.toastr?.error(error.message));
        }
    });
    update().catch((error) => (view.status.textContent = error.message));
    requestAnimationFrame(() => box.focus());
    return view;
}
export function setupCommandPalette() {
    document.addEventListener(
        'keydown',
        (event) => {
            if (event.isComposing || event.repeat) return;
            if (getSettings().commandPaletteHotkeyEnabled === false) return;
            const binding = (getSettings().commandPaletteHotkey || 'Alt+Shift+P').toLowerCase().split('+'),
                key = binding.pop();
            if (
                event.key.toLowerCase() !== key ||
                event.ctrlKey !== binding.includes('ctrl') ||
                event.altKey !== binding.includes('alt') ||
                event.shiftKey !== binding.includes('shift') ||
                event.metaKey !== binding.includes('meta')
            )
                return;
            event.preventDefault();
            event.stopPropagation();
            openCommandPalette();
        },
        true,
    );
}
