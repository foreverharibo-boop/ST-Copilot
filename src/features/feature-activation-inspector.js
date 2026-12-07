import { canvasThemeResolver, observeHostTheme } from '../ui/ui-theme.js';
import { icon, decorateAction } from '../ui/ui-icons.js';
import { activationViewModel, activationId, activationAncestors, ACTIVATION_TYPES } from './feature-activation-view.js';
import { createReadOnlyRegexTransform } from './feature-activation-regex.js';
import { evaluateNativeLorebook } from './feature-native-activation.js';
import { ST_WorldInfo } from '../index.js';
import { state } from '../state.js';
import {
    getSettings,
    saveSettings,
    getCurrentSession,
    getBindingKey,
    getChatStorageIdentity,
    getSessionActivationToken,
} from '../session.js';
import {
    getActiveLorebookNames,
    getBookSourceType,
    fetchWorldInfoBook,
    wiEntriesToArray,
    externalLorebookActivations,
    getEntryOverrideKey,
} from './feature-lorebook-engine.js';
import { getUserPersona } from '../utils/util-st.js';
import { el, action, input, select, field, modal } from '../ui/ui-expansion.js';
import { multiSelectDropdown } from '../ui/ui-multi-select.js';

export let lastActivationResult = null;
export function seededRandom(seed = 1) {
    return () => {
        seed |= 0;
        seed = (seed + 0x6d2b79f5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
export async function evaluateLorebooks(
    books,
    {
        session = getCurrentSession(),
        testText,
        preview = false,
        publish = false,
        settings = getSettings(),
        seed = 1,
        trigger = 'normal',
    } = {},
) {
    const identity = getChatStorageIdentity(),
        activation = getSessionActivationToken();
    const ctx = SillyTavern.getContext(),
        native = { ...ST_WorldInfo?.getWorldInfoSettings?.() };
    if (Number.isInteger(settings.lorebookSTScanDepth) && settings.lorebookSTScanDepth >= 0)
        native.world_info_depth = settings.lorebookSTScanDepth;
    const entries = [];
    const strategy = Number(native.world_info_character_strategy ?? 1);
    const sourceType = (name) =>
        (ST_WorldInfo?.selected_world_info || []).includes(name)
            ? 'global'
            : ctx.chatMetadata?.[ST_WorldInfo?.METADATA_KEY || 'world_info'] === name
              ? 'chat'
              : ctx.powerUserSettings?.persona_description_lorebook === name
                ? 'persona'
                : getBookSourceType(name);
    const priority = (name) => {
        const source = sourceType(name);
        return source === 'chat'
            ? 0
            : source === 'persona'
              ? 1
              : source === 'character' || source === 'embedded'
                ? strategy === 2
                    ? 3
                    : 2
                : source === 'global'
                  ? strategy === 2
                      ? 2
                      : 3
                  : 4;
    };
    const names = Object.keys(books).sort((a, b) => priority(a) - priority(b));
    for (const name of names)
        for (const { uid, ...rest } of Object.values(books[name].entries || {}))
            entries.push({ uid, world: name, ...rest });
    entries.sort((a, b) => {
        const pa = priority(a.world),
            pb = priority(b.world);
        return (strategy === 0 && pa >= 2 && pb >= 2 ? 0 : pa - pb) || (b.order ?? 100) - (a.order ?? 100);
    });
    let regexModule = null,
        chatsModule = null,
        reasoningModule = null,
        hostModule = null;
    if (ST_WorldInfo?.worldInfoCache) {
        try {
            const regexPath = '/scripts/extensions/regex/engine.js',
                chatsPath = '/scripts/chats.js',
                reasoningPath = '/scripts/reasoning.js';
            const hostPath = '/script.js';
            [regexModule, chatsModule, reasoningModule, hostModule] = await Promise.all([
                import(regexPath),
                import(chatsPath),
                import(reasoningPath),
                import(hostPath),
            ]);
        } catch (_) {}
    }
    const char = ctx.characters?.[ctx.characterId],
        data = char?.data || char || {},
        deferred = [];
    const substitute = (text, postProcess = (value) => value, characterOverride) => {
        if (!preview && testText === undefined && typeof ctx.substituteParams === 'function')
            return ctx.substituteParams(text, {
                postProcessFn: postProcess,
                name2Override: characterOverride,
            });
        return String(text).replace(/\{\{([^{}]+)\}\}/g, (token, name) => {
            const known = {
                char: characterOverride || char?.name || ctx.name2 || '',
                user: ctx.name1 || '',
                description: data.description || '',
                personality: data.personality || '',
                scenario: data.scenario || '',
                persona: getUserPersona({ expand: false }),
            };
            if (Object.hasOwn(known, name.toLowerCase())) return postProcess(known[name.toLowerCase()]);
            const variable = /^(getvar|getglobalvar)::(.+)$/i.exec(name);
            if (variable)
                return postProcess(
                    String(
                        (variable[1].toLowerCase() === 'getvar'
                            ? ctx.chatMetadata?.variables
                            : ctx.extensionSettings?.variables?.global)?.[variable[2]] ?? '',
                    ),
                );
            if (!deferred.includes(token)) deferred.push(token);
            return token;
        });
    };
    const regexTransform =
        preview || testText !== undefined
            ? createReadOnlyRegexTransform(regexModule, ctx.extensionSettings, substitute)
            : regexModule?.getRegexedString;
    const picked = session?.pickedChatIndices?.length ? new Set(session.pickedChatIndices) : null;
    const core = (ctx.chat || [])
        .map((message, index) => ({ message, index }))
        .filter(({ message, index }) => !message.is_system && (!picked || picked.has(index)));
    const processed = await Promise.all(
        core.map(async ({ message, index }, position) => {
            let text = message.mes || '';
            if (regexModule && regexTransform)
                text = regexTransform(
                    text,
                    message.is_user
                        ? regexModule.regex_placement.USER_INPUT
                        : regexModule.regex_placement.AI_OUTPUT,
                    { isPrompt: true, depth: core.length - position - 1 },
                );
            if (chatsModule) text = await chatsModule.appendFileContent(structuredClone(message), text);
            const titles = [
                message.extra?.append_title && message.extra?.title,
                ...(message.extra?.media || []).map((item) => item.append_title && item.title),
            ].filter(Boolean);
            if (titles.length) text += '\n\n' + titles.join('\n\n');
            return { text, message, index };
        }),
    );
    if (preview || testText !== undefined) {
        const reasoning = ctx.powerUserSettings?.reasoning;
        if (reasoning?.add_to_prompts) {
            let count = 0;
            for (let i = processed.length - 1; i >= 0 && count < reasoning.max_additions; i--) {
                const row = processed[i];
                let value = String(row.message.extra?.reasoning || '');
                if (!value || value === (reasoningModule?.PromptReasoning.REASONING_PLACEHOLDER || '\u200B'))
                    continue;
                value = regexTransform(value, regexModule?.regex_placement.REASONING, {
                    isPrompt: true,
                    depth: processed.length - i - 1,
                });
                if (!value) continue;
                row.text =
                    substitute(reasoning.prefix || '') +
                    value +
                    substitute(reasoning.suffix || '') +
                    substitute(reasoning.separator || '') +
                    row.text;
                count++;
            }
        }
    } else if (reasoningModule) {
        const reasoning = Object.assign(Object.create(reasoningModule.PromptReasoning.prototype), {
            counter: 0,
            prefixLength: -1,
            prefixReasoning: '',
            prefixReasoningFormatted: '',
            prefixDuration: null,
            prefixIncomplete: false,
        });
        for (let i = processed.length - 1; i >= 0; i--) {
            const row = processed[i];
            row.text = reasoning.addToMessage(
                row.text,
                regexModule.getRegexedString(
                    String(row.message.extra?.reasoning || ''),
                    regexModule.regex_placement.REASONING,
                    { isPrompt: true, depth: processed.length - i - 1 },
                ),
                false,
                row.message.extra?.reasoning_duration,
            );
            if (reasoning.isLimitReached()) break;
        }
    }
    const stMessages = processed
        .map(({ text, message, index }) => ({
            text: (native.world_info_include_names && message.name ? message.name + ': ' : '') + text,
            label: "RP 메시지 #" + index,
        }))
        .reverse();
    const copilotDepth = Math.max(0, settings.lorebookCopilotScanDepth ?? 6);
    const copilot = copilotDepth
        ? (session?.messages || [])
              .filter((m) => !m.isLBHistory && !m._streamPending)
              .slice(-copilotDepth)
              .map((m) => m.content)
              .join('\n')
        : '';
    const extraPrompts = structuredClone(ctx.extensionPrompts || {});
    if (copilot && testText === undefined) extraPrompts.copilot = { value: copilot, scan: true };
    let tokenize = async (text) => Math.ceil(text.length / 3.5);
    if (typeof ctx.getTokenCountAsync === 'function') tokenize = ctx.getTokenCountAsync;
    else {
        try {
            const path = '/scripts/tokenizers.js';
            const nativeTokens = await import(path);
            tokenize = nativeTokens.getTokenCountAsync;
        } catch (_) {}
    }
    const capturedScanData = {
        trigger,
        personaDescription: substitute(getUserPersona({ expand: false }) || ''),
        characterDescription: substitute(data.description || ''),
        characterPersonality: substitute(data.personality || ''),
        characterDepthPrompt: substitute(data.extensions?.depth_prompt?.prompt || ''),
        scenario: substitute(data.scenario || ''),
        creatorNotes: substitute(data.creator_notes || ''),
    };
    const clonedMetadata = structuredClone(ctx.chatMetadata || {});
    if (testText !== undefined) {
        clonedMetadata.timedWorldInfo = { sticky: {}, cooldown: {} };
    }
    const result = await evaluateNativeLorebook({
        entries,
        messages: testText === undefined ? stMessages.map((m) => m.text) : [String(testText)],
        sourceLabels: testText === undefined ? stMessages.map((m) => m.label) : ["테스트 문구"],
        settings: native,
        externalActivations: testText === undefined ? [...externalLorebookActivations.values()] : [],
        context: {
            characterId: ctx.characterId,
            characters: ctx.characters,
            groupId: ctx.groupId,
            groups: ctx.groups,
            characterFilename: char?.avatar?.replace(/\.[^.]+$/, ''),
            tagMap: ctx.tagMap,
            extensionPrompts: testText === undefined ? extraPrompts : {},
        },
        metadata: clonedMetadata,
        globalScanData: capturedScanData,
        chatLength:
            testText === undefined ? (ctx.chat || []).filter((message) => !message.is_system).length : 1,
        disableKeywordMatching: settings.lorebookAutoKeyword === false,
        maxContext:
            hostModule?.getMaxPromptTokens?.() ||
            ctx.chatCompletionSettings?.openai_max_context ||
            ctx.maxContext ||
            8192,
        tokenize,
        substitute,
        random: preview || testText !== undefined ? seededRandom(seed) : Math.random,
        regexTransform,
    });
    const entriesByKey = new Map(entries.map((entry) => [`${entry.world}\0${String(entry.uid)}`, entry]));
    const excludedBooksSet = new Set(settings.lorebookExcludedBooks || []);
    const selectedBooksSet = new Set(settings.lorebookSelectedBooks || []);
    const overridesMap = settings.lorebookEntryOverrides || {};
    for (const row of result.trace) {
        const entry = entriesByKey.get(`${row.world}\0${String(row.uid)}`),
            override = entry && overridesMap[getEntryOverrideKey(row.world, entry)];
        row.nativeActivated = row.activated;
        if (excludedBooksSet.has(row.world) || override === false) {
            row.activated = false;
            row.reason = "사용자 설정으로 코파일럿 컨텍스트에서 제외됨";
        } else if (override === true || selectedBooksSet.has(row.world)) {
            row.activated = true;
            row.reason = "코파일럿 컨텍스트에 수동으로 포함됨. 실리태번 활성화 설정은 바뀌지 않습니다";
        }
    }
    result.sourceSnapshots = Object.fromEntries([
        ...(testText === undefined
            ? stMessages.map((message) => [message.label, message.text])
            : [["테스트 문구", String(testText)]]),
        ...Object.entries(capturedScanData).filter(([key]) => key !== 'trigger'),
        ...(testText === undefined
            ? Object.entries(extraPrompts)
                  .filter(([, prompt]) => prompt.scan)
                  .map(([name, prompt]) => ["확장 프롬프트: " + name, String(prompt.value || '')])
            : []),
    ]);
    result.conditions = {
        seed: preview || testText !== undefined ? seed : null,
        tokenizer:
            tokenize === ctx.getTokenCountAsync
                ? 'SillyTavern'
                : "가능하면 실리태번 토크나이저를 사용하고, 아니면 텍스트 길이로 추정합니다",
        deferredMacros: deferred,
        settings: native,
        externalListeners: "실리태번 검색 과정과 분리되어 실행됩니다",
        capturedAt: Date.now(),
        identity,
        activation,
        sessionId: session?.id,
    };
    if (
        publish &&
        testText === undefined &&
        identity === getChatStorageIdentity() &&
        activation === getSessionActivationToken()
    )
    {
        lastActivationResult = result;
        document.dispatchEvent?.(new Event('scp-activation-result'));
    }
    return result;
}
export async function loadActivationBooks() {
    const books = {};
    await Promise.all(
        getActiveLorebookNames().map(async (name) => {
            const book = await fetchWorldInfoBook(name);
            if (book) books[name] = book;
        }),
    );
    return books;
}
export async function openActivationInspector({ test = false } = {}) {
    const identity = getChatStorageIdentity(),
        activation = getSessionActivationToken();
    let stopThemeWatch = null;
    let closed = false,
        result,
        model,
        generation = 0,
        selectedId = null,
        diagramLimit = Math.max(1, Math.min(5000, Number(getSettings().activationPathLimit) || 50)),
        displayMode = 'context',
        refreshTimer,
        searchTimer,
        diagramObserver,
        listObserver,
        diagramRaf = 0,
        diagramRedraw = null,
        removeListeners = [];
    const view = modal('scp-activation-modal', "로어북 활성화 검사기", {
        wide: true,
        isCurrent: () => identity === getChatStorageIdentity() && activation === getSessionActivationToken(),
        onClose: () => {
            closed = true;
            stopThemeWatch?.();
            generation++;
            clearTimeout(refreshTimer);
            clearTimeout(searchTimer);
            if (diagramRaf) cancelAnimationFrame(diagramRaf);
            diagramObserver?.disconnect();
            listObserver?.disconnect();
            for (const remove of removeListeners) remove();
        },
    });
    const isCurrent = () =>
        !closed &&
        view.overlay.isConnected &&
        identity === getChatStorageIdentity() &&
        activation === getSessionActivationToken();
    stopThemeWatch = observeHostTheme(() => diagramRedraw?.());
    const redrawAfterModalLayout = () => diagramRedraw?.();
    for (const eventName of ['transitionend', 'animationend']) {
        view.dialog.addEventListener(eventName, redrawAfterModalLayout);
        removeListeners.push(() => view.dialog.removeEventListener(eventName, redrawAfterModalLayout));
    }
    const intro = el(
        'p',
        "어떤 원문과 키워드가 각 항목을 활성화했는지 확인합니다. 로컬 테스트는 AI를 호출하거나 RP를 변경하지 않습니다.",
        'scp-x-intro',
    );
    const search = input('', 'search');
    search.placeholder = "항목, 키워드, 판정 검색…";
    search.setAttribute('aria-label', "활성화 결과 검색");
    const filter = multiSelectDropdown("항목 상태", [
            ['active', "활성화됨"],
            ['inactive', "비활성"],
            ['recursive', "재귀"],
            ['restricted', "제한됨"],
        ], { allLabel: "모든 상태" }),
        bookFilter = multiSelectDropdown("로어북", [], { allLabel: "모든 로어북" });
    const controls = el('div', null, 'scp-x-toolbar'),
        overview = el('div', null, 'scp-activation-overview'),
        modeLabel = el('div', null, 'scp-activation-mode');
    const testPanel = el('details', null, 'scp-activation-test'),
        testSummary = el('summary');
    testSummary.append(icon('activity'), el('span', "로컬 활성화 테스트"));
    testPanel.append(testSummary);
    testPanel.open = test;
    const testExplain = el(
        'p',
        "아래에 채팅 예시를 입력하면 어떤 로어북 항목이 활성화될지 확인할 수 있습니다. 별도로 실행되며 AI 호출, 채팅 수정, 유지·대기 효과 변경은 하지 않습니다.",
        'scp-x-muted scp-activation-test-help',
    );
    const testText = el('textarea', null, 'scp-sp-textarea');
    testText.rows = 3;
    testText.placeholder = "활성화될 항목을 확인할 메시지를 입력하거나 붙여넣으세요…";
    const seed = input(1, 'number'),
        trigger = select(['normal', 'continue', 'impersonate', 'swipe', 'regenerate', 'quiet'], 'normal'),
        rerollSeed = action("다시 뽑기", () => {
            seed.value = String(Math.floor(Math.random() * 99999) + 1);
            if (displayMode === 'test') run(true);
        }),
        seedRow = el('div', null, 'scp-activation-seed-row'),
        testFields = el('div', null, 'scp-activation-test-grid');
    seed.min = '1';
    seed.step = '1';
    seedRow.append(seed, rerollSeed);
    const seedField = field("확률 추첨 시드", seedRow);
    seedField.append(
        el(
            'small',
            "활성화 확률이 100% 미만이거나 가중치가 있는 그룹에만 적용됩니다. 같은 숫자는 같은 추첨 결과를 내며, 다시 뽑기를 누르면 결과가 바뀝니다.",
            'scp-x-muted',
        ),
    );
    const triggerField = field("생성 동작", trigger);
    triggerField.append(
        el(
            'small',
            "스와이프나 조용한 생성 등 특정 동작에만 반응하는 항목의 검색 조건을 재현합니다.",
            'scp-x-muted',
        ),
    );
    testFields.append(triggerField, seedField);
    testPanel.append(testExplain, field("테스트 메시지", testText), testFields);
    const testActions = el('div', null, 'scp-x-toolbar');
    const testButton = decorateAction(
        action("로컬 테스트 실행", () => run(true)),
        'activity',
    );
    testButton.classList.add('scp-activation-run-btn');
    const exitTestInline = action("테스트 종료 후 실제 채팅으로", () => run(false));
    exitTestInline.hidden = true;
    testActions.append(testButton, exitTestInline);
    testPanel.append(testActions);
    const refresh = action("실제 컨텍스트 새로고침", () => run(false));
    controls.append(search, filter.element, bookFilter.element, refresh);
    const workspace = el('div', null, 'scp-activation-workspace'),
        diagram = el('section', null, 'scp-activation-diagram'),
        inspector = el('aside', null, 'scp-activation-detail'),
        list = el('div', null, 'scp-activation-cards');
    diagram.setAttribute('aria-label', "활성화 근거 관계도");
    workspace.append(diagram, inspector);
    const resultsTitle = el('div', null, 'scp-activation-results-title');
    resultsTitle.append(icon('layers'), el('strong', "항목별 판정"));
    view.body.append(intro, modeLabel, overview, testPanel, controls, workspace, resultsTitle, list);
    const typeBadge = (row) => {
        const badge = el('span', null, 'scp-activation-badge scp-activation-' + row.kind);
        badge.append(icon(ACTIVATION_TYPES[row.kind].icon), el('span', ACTIVATION_TYPES[row.kind].label));
        return badge;
    };
    const openEntry = async (row) => {
        const ui = await import('./feature-lorebook-ui.js');
        if (!isCurrent()) return;
        const data = await fetchWorldInfoBook(row.world);
        if (!isCurrent()) return;
        const entry = wiEntriesToArray(data).find((entry) => String(entry.uid) === String(row.uid));
        if (!entry) throw new Error("삭제된 항목입니다.");
        view.close();
        await ui.openLorebookManager();
        await ui.viewLorebookEntries(row.world);
        ui.showEntryDetail(entry, row.world);
    };
    const locateSourceButton = (source) =>
        decorateAction(
            action(source, async () => {
                const index = /^(?:Roleplay message #|RP 메시지 #)(\d+)$/.exec(source)?.[1];
                if (index !== undefined) {
                    const node = document.querySelector('#chat .mes[mesid="' + index + '"]');
                    if (node) {
                        node.scrollIntoView({ block: 'center', behavior: 'smooth' });
                        view.status.textContent = "찾은 위치: " + source + ' in the roleplay.';
                    } else {
                        (await import('../ui/ui-chat.js')).openChatPicker();
                    }
                    return;
                }
                if (source === "테스트 문구") {
                    testPanel.open = true;
                    testText.focus();
                    return;
                }
                if (/persona|character|scenario|creator|페르소나|캐릭터|상황|제작자/i.test(source)) {
                    (await import('./feature-character-manager-ui.js')).openCharacterManager();
                    return;
                }
                view.status.textContent = "검색 원문: " + source;
            }),
            'chat',
        );
    const sourceButton = (source) =>
        decorateAction(
            action(source, () => {
                const preview = modal('scp-activation-source', "활성화 원문", { isCurrent });
                preview.body.append(
                    el('strong', source),
                    el('small', "이 진단에서 사용한 원문의 사본입니다.", 'scp-x-muted'),
                    el(
                        'pre',
                        result.sourceSnapshots?.[source] ??
                            "이전 검색에는 정확한 원문이 저장되지 않았습니다. 컨텍스트를 새로고침하세요.",
                        'scp-activation-source-text',
                    ),
                );
                if (
                    /^(?:Roleplay message #|RP 메시지 #)\d+$/.test(source) ||
                    source === "테스트 문구" ||
                    /persona|character|scenario|creator|페르소나|캐릭터|상황|제작자/i.test(source)
                ) {
                    const locate = locateSourceButton(source);
                    locate.replaceChildren(icon('link'), el('span', "원문 위치로 이동"));
                    locate.addEventListener('click', () => {
                        preview.close();
                        if (/^(?:Roleplay message #|RP 메시지 #)\d+$/.test(source)) view.close();
                        if (source === "테스트 문구") testText.focus();
                    });
                    preview.body.append(locate);
                }
            }),
            'chat',
        );
    const restrictions = (row) => {
        const wrap = el('div', null, 'scp-activation-restrictions');
        for (const [flag, label] of [
            ['excludeRecursion', "재귀 제외: 재귀 검색에서 일치 여부를 확인하지 않습니다"],
            [
                'preventRecursion',
                "재귀 중단: 이 본문을 다음 재귀 검색에 추가하지 않습니다",
            ],
            [
                'delayUntilRecursion',
                "재귀 지연: 활성화 가능 단계 " + Number(row.delayUntilRecursion || 0),
            ],
        ])
            if (row[flag]) {
                const item = el('span');
                item.append(icon('lock'), el('span', label));
                wrap.append(item);
            }
        return wrap;
    };
    const choose = (id) => {
        selectedId = id;
        renderDiagram();
        renderDetail();
        for (const card of list.children)
            card.classList.toggle('scp-selected', card.dataset.activationId === id);
    };
    function renderDetail() {
        inspector.replaceChildren();
        const row = model?.byId.get(selectedId);
        if (!row) {
            inspector.append(
                icon('activity'),
                el('strong', "활성화 경로 살펴보기"),
                el(
                    'p',
                    "노드나 항목을 선택하여 일치한 키워드, 원문 메시지, 실리태번 판정을 확인하세요.",
                    'scp-x-muted',
                ),
            );
            return;
        }
        inspector.append(
            typeBadge(row),
            el('h3', row.name),
            el(
                'small',
                row.world + ' · Scan pass ' + (row.loop || '—') + ' · ≈ ' + row.tokens + ' tokens',
                'scp-x-muted',
            ),
            el('p', row.reason),
            restrictions(row),
        );
        const incoming = model.incomingByTo?.get(row.id) || model.links.filter((link) => link.to === row.id),
            outgoing = model.outgoingByFrom?.get(row.id) || model.links.filter((link) => link.from === row.id);
        if (incoming.length) {
            inspector.append(el('strong', "일치 근거"));
            for (const link of incoming) {
                const item = el('div', null, 'scp-activation-evidence');
                item.append(
                    el('code', link.keyword),
                    el('small', "검색 단계 " + link.loop + (link.candidate ? ' · candidate, not admitted' : '')),
                );
                if (link.source) item.append(sourceButton(link.source));
                else
                    item.append(
                        action(model.byId.get(link.from)?.name || "상위 항목", () => choose(link.from)),
                    );
                inspector.append(item);
            }
        } else
            inspector.append(
                el(
                    'p',
                    row.kind === 'constant'
                        ? "상시 활성 조건에 해당하지만 다른 실리태번 검사도 적용됩니다."
                        : row.kind === 'manual'
                          ? "실리태번 활성화 경로가 아닌 코파일럿 설정으로 포함되었습니다."
                          : "이 판정의 정확한 키워드 원문이 기록되지 않았습니다.",
                    'scp-x-muted',
                ),
            );
        if (outgoing.length) {
            inspector.append(el('strong', "이후 검색 단계에서 일치"));
            for (const link of outgoing)
                inspector.append(
                    action(model.byId.get(link.to).name + ' · ' + link.keyword, () => choose(link.to)),
                );
        }
        const details = el('details'),
            summary = el('summary', "실리태번 판정 과정");
        details.append(summary, el('pre', JSON.stringify(row.events, null, 2)));
        inspector.append(
            details,
            decorateAction(
                action("로어북 항목 열기", () => openEntry(row)),
                'book',
            ),
        );
    }
    const visibleRows = () => {
        const states = filter.getSelected(),
            books = bookFilter.getSelected(),
            query = search.value.trim().toLocaleLowerCase();
        if (!model) return [];
        const out = [];
        for (const row of model.rows) {
            const matchState =
                (states.has('active') && row.activated) ||
                (states.has('inactive') && !row.activated) ||
                (states.has('recursive') && row.kind === 'recursive') ||
                (states.has('restricted') && row.kind === 'restricted');
            if (!matchState || !books.has(row.world)) continue;
            if (query && !(row._searchText || '').includes(query)) continue;
            out.push(row);
        }
        return out;
    };
    function renderDiagram() {
        diagramObserver?.disconnect();
        if (diagramRaf) {
            cancelAnimationFrame(diagramRaf);
            diagramRaf = 0;
        }
        diagramRedraw = null;
        diagram.replaceChildren();
        if (!model) return;
        const heading = el('div', null, 'scp-activation-diagram-heading');
        heading.append(
            icon('graph'),
            el('strong', "활성화 경로"),
            el('small', "기록된 일치 결과 · 화살표는 추정 관계가 아닌 실제 근거를 나타냅니다", 'scp-x-muted'),
        );
        const full = decorateAction(action(view.dialog.classList.contains('scp-activation-dialog-fullscreen') ? "전체 화면 종료" : "관계도 전체 화면", () => {
            view.dialog.classList.toggle('scp-activation-dialog-fullscreen');
            renderDiagram();
        }), 'expand');
        full.setAttribute('aria-pressed', String(view.dialog.classList.contains('scp-activation-dialog-fullscreen')));
        const count = input(diagramLimit, 'number'); count.min = '1'; count.max = '5000'; count.step = '1';
        count.setAttribute('aria-label', "표시할 경로 항목 수");
        count.addEventListener('change', () => {
            diagramLimit = Math.max(1, Math.min(5000, Math.trunc(Number(count.value) || 50)));
            getSettings().activationPathLimit = diagramLimit; saveSettings(); renderDiagram();
        });
        heading.append(field("표시할 경로 항목 수", count), full);
        diagram.append(heading);
        const related = activationAncestors(model, selectedId);
        const rows = visibleRows(),
            admitted = rows.filter((row) => row.activated || row.matches.length || row.kind === 'restricted');
        const shown = selectedId
            ? model.rows.filter((row) => related.has(row.id))
            : admitted.slice(0, diagramLimit);
        if (!shown.length) {
            diagram.append(
                el('p', "조건에 맞는 활성화 경로가 없습니다. 아래에서 항목별 판정을 확인하세요.", 'scp-x-empty'),
            );
            return;
        }
        const columns = el('div', null, 'scp-activation-columns'),
            passes = new Map();
        for (const row of shown) {
            const pass = row.events?.find((event) => event.activated)?.loop || row.loop || 0;
            if (!passes.has(pass)) passes.set(pass, []);
            passes.get(pass).push(row);
        }
        const elements = new Map();
        const shownIds = new Set(shown.map((row) => row.id));
        const sourceSet = new Set();
        const boundaryParentSet = new Set();
        for (const id of shownIds) {
            for (const link of model.incomingByTo?.get(id) || []) {
                if (link.source) sourceSet.add(link.source);
                else if (link.from && !shownIds.has(link.from)) boundaryParentSet.add(link.from);
            }
        }
        const sources = [...sourceSet];
        const boundaryParents = [...boundaryParentSet];
        const colFrag = document.createDocumentFragment();
        if (sources.length) {
            const column = el('div', null, 'scp-activation-column');
            column.append(el('div', "최초 원문", 'scp-activation-pass'));
            for (const source of sources) {
                const node = action(
                    '',
                    () => {
                        inspector.replaceChildren(
                            icon('chat'),
                            el('h3', source),
                            el(
                                'p',
                                "이 원문이 아래 키워드와 일치했습니다. 대상을 선택하여 활성화 경로를 따라가세요.",
                            ),
                            sourceButton(source),
                        );
                        const srcLinks = model.linksBySource?.get(source) || [];
                        const frag = document.createDocumentFragment();
                        for (const link of srcLinks.slice(0, 120))
                            frag.append(
                                action(model.byId.get(link.to)?.name + ' · ' + link.keyword, () =>
                                    choose(link.to),
                                ),
                            );
                        if (srcLinks.length > 120)
                            frag.append(el('small', `+ ${srcLinks.length - 120} 추가 일치`, 'scp-x-muted'));
                        inspector.append(frag);
                    },
                    'scp-activation-node scp-activation-constant',
                );
                node.append(icon('chat'), el('strong', source), el('small', "기록된 검색 원문"));
                column.append(node);
                elements.set('source:' + source, node);
            }
            colFrag.append(column);
        }
        if (boundaryParents.length) {
            const column = el('div', null, 'scp-activation-column');
            column.append(el('div', "앞선 경로의 항목", 'scp-activation-pass'));
            for (const id of boundaryParents) {
                const row = model.byId.get(id); if (!row) continue;
                const node = action('', () => choose(id), 'scp-activation-node scp-activation-' + row.kind);
                node.append(typeBadge(row), el('strong', row.name), el('small', "현재 필터 또는 표시 개수 밖의 항목"));
                column.append(node); elements.set(id, node);
            }
            colFrag.append(column);
        }
        for (const [pass, entries] of [...passes].sort((a, b) => a[0] - b[0])) {
            const column = el('div', null, 'scp-activation-column');
            column.append(el('div', pass ? "검색 단계 " + pass : "포함되지 않음", 'scp-activation-pass'));
            for (const row of entries) {
                const node = action(
                    '',
                    () => choose(row.id),
                    'scp-activation-node scp-activation-' +
                        row.kind +
                        (row.id === selectedId ? ' scp-selected' : ''),
                );
                node.setAttribute('aria-pressed', String(row.id === selectedId));
                node.dataset.activationId = row.id;
                node.append(typeBadge(row), el('strong', row.name), el('small', row.world));
                const incoming = model.incomingByTo?.get(row.id) || [];
                const keys = [...new Set(incoming.map((link) => link.keyword))];
                if (keys.length) node.append(el('code', keys.slice(0, 3).join(' · ')));
                const rowSources = [
                    ...new Set(incoming.filter((link) => link.source).map((link) => link.source)),
                ];
                for (const source of rowSources.slice(0, 2))
                    node.append(el('span', source, 'scp-activation-source'));
                if (!incoming.length)
                    node.append(
                        el(
                            'small',
                            row.kind === 'constant'
                                ? "상시 활성"
                                : row.kind === 'manual'
                                  ? "수동으로 컨텍스트에 포함"
                                  : "실리태번 판정 보기",
                        ),
                    );
                if (row.preventRecursion) {
                    const stop = el('span', null, 'scp-activation-stop');
                    stop.append(icon('stop'), el('span', "재귀 중단"));
                    node.append(stop);
                }
                column.append(node);
                elements.set(row.id, node);
            }
            colFrag.append(column);
        }
        columns.append(colFrag);
        const map = el('div', null, 'scp-activation-map');
        map.append(columns);
        diagram.append(map);

        const visualEdgeMap = new Map();
        for (const id of shownIds) {
            for (const link of model.incomingByTo?.get(id) || []) {
                const fromKey = link.source ? 'source:' + link.source : link.from;
                if (!fromKey || fromKey === link.to || !elements.has(fromKey) || !elements.has(link.to)) continue;
                const pairKey = fromKey + '\0' + link.to + '\0' + (link.candidate ? '1' : '0');
                let edge = visualEdgeMap.get(pairKey);
                if (!edge) {
                    edge = {
                        fromKey,
                        toKey: link.to,
                        from: link.from,
                        candidate: !!link.candidate,
                        keywords: [],
                        loop: link.loop,
                    };
                    visualEdgeMap.set(pairKey, edge);
                }
                if (edge.keywords.length < 4 && !edge.keywords.includes(link.keyword)) edge.keywords.push(link.keyword);
            }
        }
        const visualEdges = [...visualEdgeMap.values()];
        const useCanvas = visualEdges.length > 120;

        let lineLayer;
        if (useCanvas) {
            lineLayer = document.createElement('canvas');
            lineLayer.className = 'scp-activation-lines';
            lineLayer.setAttribute('aria-hidden', 'true');
        } else {
            lineLayer = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
            lineLayer.setAttribute('class', 'scp-activation-lines');
            lineLayer.setAttribute('aria-hidden', 'true');
        }
        map.prepend(lineLayer);

        const drawLinks = () => {
            diagramRaf = 0;
            if (!isCurrent() || !map.isConnected) return;
            const origin = lineLayer.getBoundingClientRect(),
                columnsRect = columns.getBoundingClientRect(),
                mapWidth = Math.ceil(Math.max(columns.scrollWidth, columnsRect.width, map.clientWidth)),
                mapHeight = Math.ceil(Math.max(columns.scrollHeight, columnsRect.height, map.clientHeight));
            if (!mapWidth || !mapHeight) return;

            const rectMap = new Map();
            for (const [k, nodeEl] of elements) {
                rectMap.set(k, nodeEl.getBoundingClientRect());
            }

            if (useCanvas) {
                const dpr = Math.min(window.devicePixelRatio || 1, 2);
                const pxW = Math.min(8192, Math.ceil(mapWidth * dpr));
                const pxH = Math.min(8192, Math.ceil(mapHeight * dpr));
                const scaleX = pxW / mapWidth;
                const scaleY = pxH / mapHeight;
                if (lineLayer.width !== pxW || lineLayer.height !== pxH) {
                    lineLayer.width = pxW;
                    lineLayer.height = pxH;
                }
                lineLayer.style.width = mapWidth + 'px';
                lineLayer.style.height = mapHeight + 'px';
                const themeColor = canvasThemeResolver(lineLayer);
                const ctx2d = lineLayer.getContext('2d');
                if (!ctx2d) return;
                ctx2d.setTransform(scaleX, 0, 0, scaleY, 0, 0);
                ctx2d.clearRect(0, 0, mapWidth, mapHeight);
                ctx2d.lineWidth = 1.5;

                const drawArrow = (tx, ty) => {
                    ctx2d.beginPath();
                    ctx2d.moveTo(tx, ty);
                    ctx2d.lineTo(tx - 6, ty - 3);
                    ctx2d.lineTo(tx - 6, ty + 3);
                    ctx2d.closePath();
                    ctx2d.fill();
                };

                for (const passActive of [false, true]) {
                    ctx2d.strokeStyle = themeColor('var(--scp-accent)');
                    ctx2d.fillStyle = themeColor('var(--scp-accent)');
                    ctx2d.globalAlpha = passActive ? 1 : 0.55;
                    ctx2d.lineWidth = passActive ? 2.2 : 1.3;
                    for (const edge of visualEdges) {
                        const isAct = Boolean(selectedId && (edge.from === selectedId || edge.toKey === selectedId));
                        if (isAct !== passActive) continue;
                        const ar = rectMap.get(edge.fromKey),
                            br = rectMap.get(edge.toKey);
                        if (!ar || !br) continue;
                        const x = ar.right - origin.left,
                            y = ar.top + ar.height / 2 - origin.top,
                            tx = br.left - origin.left,
                            ty = br.top + br.height / 2 - origin.top;
                        ctx2d.setLineDash(edge.candidate ? [4, 4] : []);
                        ctx2d.beginPath();
                        ctx2d.moveTo(x, y);
                        ctx2d.bezierCurveTo(x + 30, y, tx - 30, ty, tx, ty);
                        ctx2d.stroke();
                        drawArrow(tx, ty);
                    }
                }
                ctx2d.setLineDash([]);
                return;
            }

            lineLayer.setAttribute('width', mapWidth);
            lineLayer.setAttribute('height', mapHeight);
            lineLayer.style.width = mapWidth + 'px';
            lineLayer.style.height = mapHeight + 'px';
            lineLayer.style.maxWidth = 'none';
            lineLayer.style.maxHeight = 'none';
            lineLayer.setAttribute('viewBox', `0 0 ${mapWidth} ${mapHeight}`);

            let invMatrix = null;
            let svgPt = null;
            try {
                const matrix = lineLayer.getScreenCTM?.();
                if (matrix) {
                    invMatrix = matrix.inverse();
                    svgPt = lineLayer.createSVGPoint();
                }
            } catch {   }
            const toSvgPoint = (clientX, clientY) => {
                if (invMatrix && svgPt) {
                    svgPt.x = clientX;
                    svgPt.y = clientY;
                    const local = svgPt.matrixTransform(invMatrix);
                    return { x: local.x, y: local.y };
                }
                return { x: clientX - origin.left, y: clientY - origin.top };
            };

            const frag = document.createDocumentFragment();
            const defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
            defs.innerHTML =
                "<marker id=\"scp-activation-arrow\" markerWidth=\"6\" markerHeight=\"6\" refX=\"5\" refY=\"3\" orient=\"auto\"><path d=\"M0 0 6 3 0 6\" fill=\"var(--scp-accent)\"/></marker>";
            frag.append(defs);

            for (const edge of visualEdges) {
                const ar = rectMap.get(edge.fromKey),
                    br = rectMap.get(edge.toKey);
                if (!ar || !br) continue;
                const { x, y } = toSvgPoint(ar.right, ar.top + ar.height / 2),
                    { x: tx, y: ty } = toSvgPoint(br.left, br.top + br.height / 2);
                const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
                path.setAttribute('d', `M${x} ${y} C${x + 30} ${y},${tx - 30} ${ty},${tx} ${ty}`);
                path.setAttribute('marker-end', 'url(#scp-activation-arrow)');
                if (edge.candidate) path.setAttribute('stroke-dasharray', '4 4');
                if (selectedId && (edge.from === selectedId || edge.toKey === selectedId))
                    path.classList.add('active');
                const title = document.createElementNS('http://www.w3.org/2000/svg', 'title');
                title.textContent = "일치: " + edge.keywords.map((k) => '“' + k + '”').join(', ') + ' in pass ' + edge.loop;
                path.append(title);
                frag.append(path);
            }
            lineLayer.replaceChildren(frag);
        };
        const scheduleDraw = () => {
            if (!diagramRaf) diagramRaf = requestAnimationFrame(drawLinks);
        };
        diagramRedraw = scheduleDraw;
        scheduleDraw();
        diagramObserver = new ResizeObserver(scheduleDraw);
        diagramObserver.observe(columns);
        diagramObserver.observe(map);
        document.fonts?.ready?.then(() => {
            if (isCurrent() && map.isConnected) scheduleDraw();
        });
        if (selectedId)
            diagram.append(
                action("모든 경로 보기", () => {
                    selectedId = null;
                    renderDiagram();
                    renderDetail();
                }),
            );
        diagram.append(
            el(
                'small',
                selectedId
                    ? "선택한 항목과 기록된 직접 연결을 표시합니다. 다른 노드를 선택하면 그 경로를 따라갑니다."
                    : shown.length +
                          ' of ' +
                          admitted.length +
                          ' path entries (' +
                          visualEdges.length +
                          ' connections' +
                          (useCanvas ? ' · accelerated canvas mode' : '') +
                          '). Search or select a node to focus a large chain.',
                'scp-x-muted',
            ),
        );
    }
    const PAGE_SIZE = 60;
    function render() {
        if (!model) return;
        listObserver?.disconnect();
        overview.replaceChildren();
        overview.hidden = model.total === 0;
        const activity = el('div', null, 'scp-activation-distribution');
        activity.setAttribute('aria-label', `${model.active} 활성, ${model.total - model.active} 비활성, ${model.total} 전체 항목`);
        for (const [count, name, label] of [[model.active, 'direct', "활성"], [model.total - model.active, 'inactive', "비활성"]]) if (count) {
            const segment = el('span', `${label} ${count}`, 'scp-activation-' + name);
            segment.style.width = count / Math.max(1, model.total) * 100 + '%'; segment.title = `${label}: ${count}`;
            activity.append(segment);
        }
        overview.append(activity);
        const distribution = el('div', null, 'scp-activation-distribution');
        for (const [kind, count] of Object.entries(model.counts))
            if (count) {
                const segment = el('span', null, 'scp-activation-' + kind);
                segment.style.width = (count / Math.max(1, model.total)) * 100 + '%';
                segment.title = ACTIVATION_TYPES[kind].label + ': ' + count;
                distribution.append(segment);
            }
        overview.append(distribution);
        const legend = el('div', null, 'scp-activation-type-legend');
        for (const [kind, count] of Object.entries(model.counts))
            if (count) {
                const badge = typeBadge({ kind });
                badge.append(el('b', count));
                legend.append(badge);
            }
        overview.append(
            legend,
            el(
                'small',
                '≈ ' +
                    model.tokens.toLocaleString() +
                    ' active entry tokens · state categories in the bar are disjoint.',
                'scp-x-muted',
            ),
        );
        list.replaceChildren();
        const filteredRows = visibleRows();
        if (!filteredRows.length) {
            list.append(el('p', model.total ? "조건에 맞는 항목이 없습니다." : "활성 로어북이 없습니다. 실리태번에서 로어북을 연결한 뒤 새로고침하세요.", 'scp-x-empty'));
        } else {
            let renderedCount = 0;
            let sentinel = null;
            const buildCard = (row) => {
                const card = el('details', null, 'scp-x-card scp-activation-card scp-activation-' + row.kind),
                    summary = el('summary');
                card.dataset.activationId = row.id;
                if (row.id === selectedId) card.classList.add('scp-selected');
                summary.append(
                    typeBadge(row),
                    el('strong', row.name),
                    el('small', row.world + ' · ≈ ' + row.tokens + ' tokens'),
                );
                card.append(summary, el('p', row.reason), restrictions(row));
                const cardControls = el('div', null, 'scp-x-toolbar');
                cardControls.append(
                    decorateAction(
                        action("활성화 경로 따라가기", () => {
                            choose(row.id);
                            diagram.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
                        }),
                        'graph',
                    ),
                    decorateAction(
                        action("로어북 항목 열기", () => openEntry(row)),
                        'book',
                    ),
                );
                card.append(cardControls);
                return card;
            };
            const appendNextChunk = () => {
                if (sentinel) {
                    sentinel.remove();
                    sentinel = null;
                }
                const end = Math.min(filteredRows.length, renderedCount + PAGE_SIZE);
                const frag = document.createDocumentFragment();
                for (let i = renderedCount; i < end; i++) {
                    frag.append(buildCard(filteredRows[i]));
                }
                renderedCount = end;
                list.append(frag);
                if (renderedCount < filteredRows.length) {
                    sentinel = el('div', null, 'scp-activation-load-more');
                    const remaining = filteredRows.length - renderedCount;
                    const loadBtn = action(`항목 더 보기 (${renderedCount} of ${filteredRows.length} 표시, ${remaining} 남음)`, appendNextChunk);
                    sentinel.append(loadBtn);
                    list.append(sentinel);
                    if (typeof IntersectionObserver !== 'undefined') {
                        listObserver?.disconnect();
                        listObserver = new IntersectionObserver((entries) => {
                            if (entries.some((e) => e.isIntersecting)) appendNextChunk();
                        }, { rootMargin: '240px' });
                        listObserver.observe(sentinel);
                    }
                }
            };
            appendNextChunk();
        }
        renderDiagram();
        renderDetail();
    }
    const showResult = (next, label) => {
        const position = diagram.querySelector('.scp-activation-columns');
        const scroll = position ? { left: position.scrollLeft, top: position.scrollTop } : null;
        const openCards = new Set([...list.querySelectorAll('details[open]')].map(card => card.dataset.activationId));
        result = next;
        model = activationViewModel(result);
        if (!model.byId.has(selectedId)) selectedId = null;
        bookFilter.setOptions([...new Set(model.rows.map((row) => row.world))].map(name => [name, name]));
        exitTestInline.hidden = displayMode !== 'test';
        modeLabel.classList.toggle('scp-activation-mode-test', displayMode === 'test');
        modeLabel.classList.toggle('scp-activation-mode-live', displayMode !== 'test');
        if (displayMode === 'test') {
            const snippet = (testText.value || '').trim().replace(/\s+/g, ' ').slice(0, 72);
            const infoWrap = el('div', null, 'scp-activation-mode-info');
            infoWrap.append(
                el('strong', `로컬 테스트 모드 — ${model.active} of ${model.total} 개 항목 활성화`),
                el(
                    'small',
                    `${result.loops.length} 검색 단계${result.loops.length === 1 ? '' : 'es'} · 생성 동작: ${trigger.value} · 시드: ${result.conditions.seed}${snippet ? ` · 문구: “${snippet}${snippet.length >= 72 ? '…' : ''}”` : ' · (empty test text)'}. 종료할 때까지 실제 채팅 자동 갱신을 멈춥니다.`,
                ),
            );
            const modeActions = el('div', null, 'scp-activation-mode-actions');
            modeActions.append(
                action("테스트 수정", () => {
                    testPanel.open = true;
                    testText.focus();
                }),
                decorateAction(
                    action("테스트 종료 후 실제 채팅으로", () => run(false)),
                    'close',
                ),
            );
            modeLabel.replaceChildren(icon('activity'), infoWrap, modeActions);
            modeLabel.hidden = false;
        } else {
            modeLabel.replaceChildren();
            modeLabel.hidden = true;
        }
        view.status.textContent =
            (displayMode === 'test'
                ? `로컬 테스트 완료: ${model.active} of ${model.total} 개 항목 활성화 (시드 ${result.conditions.seed}). 실제 컨텍스트를 보려면 테스트 종료를 누르세요.`
                : (label.startsWith("저장된 검색 결과") ? "저장된 실제 검색 결과" : "실제 컨텍스트 모의 검색") +
                  ` · ${model.active} of ${model.total} 개 항목 활성화 · 실리태번 메타데이터 유지`) +
            (result.conditions.deferredMacros.length
                ? ' · Deferred macros: ' + result.conditions.deferredMacros.join(', ')
                : '');
        render();
        for (const card of list.querySelectorAll('details')) if (openCards.has(card.dataset.activationId)) card.open = true;
        if (scroll) {
            const nextPosition = diagram.querySelector('.scp-activation-columns');
            if (nextPosition) { nextPosition.scrollLeft = scroll.left; nextPosition.scrollTop = scroll.top; }
        }
    };
    async function run(isTest) {
        displayMode = isTest ? 'test' : 'context';
        const mine = ++generation;
        refresh.disabled = testButton.disabled = true;
        view.status.textContent = isTest
            ? "별도의 로컬 활성화 테스트 실행 중…"
            : "현재 채팅의 활성화 조건 확인 중…";
        try {
            const books = await loadActivationBooks();
            if (!isCurrent() || mine !== generation) return;
            const next = await evaluateLorebooks(books, {
                preview: true,
                trigger: isTest ? trigger.value : 'normal',
                ...(isTest ? { testText: testText.value, seed: Number(seed.value) || 1 } : {}),
            });
            if (!isCurrent() || mine !== generation) return;
            showResult(next, isTest ? "로컬 테스트" : "실제 채팅 컨텍스트");
            if (isTest) {
                testPanel.open = false;
                modeLabel.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
            }
        } catch (error) {
            if (isCurrent()) view.status.textContent = "활성화 여부를 확인하지 못했습니다: " + error.message;
        } finally {
            if (mine === generation) {
                refresh.disabled = testButton.disabled = false;
            }
        }
    }
    const actual =
        lastActivationResult?.conditions.identity === identity &&
        lastActivationResult?.conditions.activation === activation
            ? lastActivationResult
            : null;
    for (const control of [search])
        control.addEventListener('input', () => {
            clearTimeout(searchTimer);
            searchTimer = setTimeout(() => {
                selectedId = null;
                render();
            }, 120);
        });
    for (const control of [filter, bookFilter]) control.onChange(() => { selectedId = null; render(); });
    if (actual && !test)
        showResult(
            actual,
            "저장된 검색 · " + new Date(actual.conditions.capturedAt).toLocaleTimeString(),
        );
    else await run(false);
    if (!isCurrent()) return view;
    const scheduleRefresh = () => {
        if (!isCurrent()) {
            view.status.textContent = "채팅 또는 세션이 바뀌었습니다. 검사기를 다시 열어 현재 컨텍스트를 확인하세요.";
            return;
        }
        if (displayMode === 'test') return;
        clearTimeout(refreshTimer);
        refreshTimer = setTimeout(() => { if (isCurrent()) run(false); }, 350);
    };
    const ctx = SillyTavern.getContext(), types = ctx.event_types || ctx.eventTypes || {};
    for (const name of ['MESSAGE_SENT', 'MESSAGE_RECEIVED', 'MESSAGE_EDITED', 'MESSAGE_UPDATED', 'MESSAGE_DELETED', 'CHAT_CHANGED', 'CHARACTER_EDITED', 'WORLDINFO_UPDATED', 'WORLDINFO_SETTINGS_UPDATED']) {
        if (!types[name] || !ctx.eventSource?.on) continue;
        ctx.eventSource.on(types[name], scheduleRefresh);
        removeListeners.push(() => ctx.eventSource.removeListener?.(types[name], scheduleRefresh));
    }
    const receiveScan = () => {
        if (displayMode !== 'test' && isCurrent() && lastActivationResult?.conditions.identity === identity) {
            generation++;
            showResult(lastActivationResult, "저장된 검색 · " + new Date(lastActivationResult.conditions.capturedAt).toLocaleTimeString());
            refresh.disabled = testButton.disabled = false;
        }
    };
    document.addEventListener('scp-activation-result', receiveScan);
    removeListeners.push(() => document.removeEventListener('scp-activation-result', receiveScan));
    const revision = () => {
        const settings = getSettings(), session = getCurrentSession(), depth = Math.max(0, settings.lorebookCopilotScanDepth ?? 6);
        return JSON.stringify([ctx.chatCompletionSettings?.openai_max_context, ctx.maxContext, settings.lorebookSTScanDepth, depth, settings.lorebookAutoKeyword, settings.lorebookSelectedBooks, settings.lorebookExcludedBooks, settings.lorebookEntryOverrides, session?.pickedChatIndices, depth ? session?.messages?.filter(message => !message.isLBHistory && !message._streamPending).slice(-depth).map(message => [message.role, message.content]) : []]);
    };
    let currentRevision = revision();
    const checkRevision = () => {
        const next = revision();
        if (next !== currentRevision) { currentRevision = next; scheduleRefresh(); }
    };
    for (const name of ['scp-settings-updated', 'scp-session-updated']) {
        document.addEventListener(name, checkRevision);
        removeListeners.push(() => document.removeEventListener(name, checkRevision));
    }
    if (types.SETTINGS_UPDATED && ctx.eventSource?.on) {
        ctx.eventSource.on(types.SETTINGS_UPDATED, checkRevision);
        removeListeners.push(() => ctx.eventSource.removeListener?.(types.SETTINGS_UPDATED, checkRevision));
    }
    if (test) testText.focus();
    return view;
}
