import {
    getChatBucket,
    getCurrentSession,
    getChangeJournal,
    getAcknowledgedChangeJournal,
    getChatStorageIdentity,
    getSessionActivationToken,
    persistLocalJournalNow,
} from '../session.js';
import { createLocalJournalStore, journalText, journalObjectId } from './feature-local-journal.js';
import { openTextDiffModal } from '../utils/util-diff.js';
import { showCustomDialog } from '../utils/util-dom.js';
import { el, action, input, select, modal, clone, canonical } from '../ui/ui-expansion.js';

export function historicalSnapshots(entry) {
    if (entry.historical && Object.hasOwn(entry.historical, 'before') && Object.hasOwn(entry.historical, 'after'))
        return clone(entry.historical);
    if (!['applied', 'undone'].includes(entry.status)) return null;
    const data = entry.undoData || entry.diffData;
    if (data) {
        const before = entry.source === 'lorebook' ? data.beforeEntry : (data.beforeSettings ?? data.before),
            after = entry.source === 'lorebook' ? data.afterEntry : (data.afterSettings ?? data.after);
        if (before !== undefined && after !== undefined) return { before: clone(before), after: clone(after) };
    }
    return null;
}
export { journalObjectId } from './feature-local-journal.js';

export async function undoCopilotMessageEdit(data, isCurrent = () => true) {
    if (
        !data ||
        !['sessionId', 'messageId', 'swipeId', 'before', 'after'].every((key) => typeof data[key] === 'string') ||
        !Number.isInteger(data.swipeIndex) ||
        data.swipeIndex < 0
    ) {
        return { status: 'non-revertible', reason: 'This message edit has incomplete or unsupported snapshots.' };
    }
    const storage = await import('../session.js');
    if (!isCurrent()) return { status: 'conflict', reason: "현재 채팅 또는 세션이 바뀌었습니다." };
    const session = getChatBucket().sessions.find((item) => item.id === data.sessionId);
    const message = session?.messages.find((item) => item.id === data.messageId);
    const swipe = message?.swipes?.[data.swipeIndex];
    if (
        !message ||
        message._streamPending ||
        (message.swipeIndex || 0) !== data.swipeIndex ||
        (swipe?.journalId || 'original') !== data.swipeId ||
        message.content !== data.after ||
        (swipe && swipe.content !== data.after)
    ) {
        return {
            status: 'conflict',
            reason: 'The message or its active swipe changed, or its source session was deleted. Later edits were preserved.',
        };
    }
    message.content = data.before;
    if (swipe) swipe.content = data.before;
    storage.saveSessionsToMetadata();
    if (session === getCurrentSession()) {
        const chatUI = await import('../ui/ui-chat.js');
        if (isCurrent() && session === getCurrentSession()) chatUI.renderSession(session);
    }
    return { status: 'undone' };
}

export async function beginManualJournalChange(source, target, undoData) {
    const session = getCurrentSession(),
        identity = getChatStorageIdentity(),
        activation = getSessionActivationToken();
    const storage = await import('../session.js');
    if (
        session !== getCurrentSession() ||
        identity !== getChatStorageIdentity() ||
        activation !== getSessionActivationToken()
    )
        throw new Error('The active chat or session changed before the edit. Reopen its editor.');
    const entry = storage.recordChangeProposalEvent(session, {
        id: 'manual_' + createId(),
        source,
        target,
        preview: "코파일럿에서 직접 수정",
        reversible: true,
    });
    entry.actor = 'user';
    entry.sessionName = session.name;
    entry.undoData = clone(undoData);
    entry.applyPending = true;
    entry.updatedAt = Date.now();
    persistLocalJournalNow(session);
    return {
        session,
        entry,
        current: () => getChatStorageIdentity() === identity && getSessionActivationToken() === activation,
    };
}
export function finishManualJournalChange(receipt, applied, reason = '') {
    const { entry, session } = receipt;
    delete entry.applyPending;
    entry.status = applied ? 'applied' : 'failed';
    entry.reason = reason;
    entry.updatedAt = Date.now();
    if (applied) {
        const data = entry.undoData;
        entry.historical = {
            before: clone(entry.source === 'lorebook' ? data.beforeEntry : (data.beforeSettings ?? data.before)),
            after: clone(entry.source === 'lorebook' ? data.afterEntry : (data.afterSettings ?? data.after)),
        };
    }
    entry.history.push({ id: createId(), status: entry.status, timestamp: entry.updatedAt });
    persistLocalJournalNow(session);
}
export function allChatJournalRecords() {
    const records = [],
        seen = new Set(),
        identity = JSON.parse(getChatStorageIdentity()).slice(0, 3),
        prefix = 'st-copilot:journal:v1:';
    for (const session of getChatBucket().sessions) {
        for (const entry of getAcknowledgedChangeJournal(session)) {
            const id = JSON.stringify([session.id, entry.id]);
            if (seen.has(id)) continue;
            seen.add(id);
            records.push({ entry, session, sessionId: session.id, save: () => persistLocalJournalNow(session) });
        }
    }
    const storage = globalThis.localStorage;
    if (!storage) return records;
    for (let i = 0; i < storage.length; i++) {
        const key = storage.key(i);
        if (!key?.startsWith(prefix)) continue;
        try {
            const owner = JSON.parse(key.slice(prefix.length));
            if (JSON.stringify(owner.slice(0, 3)) !== JSON.stringify(identity)) continue;
            const store = createLocalJournalStore(storage, key),
                entries = store.read() || [];
            for (const entry of entries) {
                const id = JSON.stringify([owner[3], entry.id]);
                if (seen.has(id)) continue;
                seen.add(id);
                records.push({ entry, sessionId: owner[3], save: () => store.write(entries) });
            }
        } catch (error) {
            records.push({
                entry: {
                    id: key,
                    target: "로컬 변경 기록을 읽을 수 없음",
                    source: 'unknown',
                    status: 'failed',
                    reason: error.message,
                    history: [],
                    readOnly: true,
                },
                save: () => {
                    throw error;
                },
            });
        }
    }
    return records.sort((a, b) => (b.entry.createdAt || 0) - (a.entry.createdAt || 0));
}
export async function replayJournalRecord(record, redo = false) {
    const { entry } = record;
    if (
        entry.readOnly ||
        entry.persistence ||
        entry.applyPending ||
        entry.undoPending ||
        entry.replayPending ||
        !entry.undoData
    )
        throw new Error("이 변경을 안전하게 다시 적용할 수 없습니다.");
    if (redo ? entry.status !== 'undone' : entry.status !== 'applied') throw new Error("변경 기록의 상태가 바뀌었습니다.");
    const identity = getChatStorageIdentity(),
        activation = getSessionActivationToken();
    const current = () => getChatStorageIdentity() === identity && getSessionActivationToken() === activation;
    const data = clone(entry.undoData);
    if (redo) {
        for (const [before, after] of [
            ['before', 'after'],
            ['beforeEntry', 'afterEntry'],
            ['beforeSettings', 'afterSettings'],
            ['beforeOrder', 'afterOrder'],
        ])
            if (Object.hasOwn(data, before) && Object.hasOwn(data, after))
                [data[before], data[after]] = [data[after], data[before]];
    }
    entry.replayPending = redo ? 'redo' : 'undo';
    entry.updatedAt = Date.now();
    record.save();
    let result;
    try {
        let adapter;
        if (entry.source === 'memory') adapter = (await import('./feature-memory.js')).undoMemoryProposal;
        else if (entry.source === 'lorebook') adapter = (await import('./feature-lorebook-ui.js')).undoLorebookProposal;
        else if (entry.source === 'character')
            adapter = (await import('./feature-character-ui.js')).undoCharacterProposal;
        else if (entry.source === 'chat-edit')
            adapter = (await import('./feature-chatedit-engine.js')).undoChatProposal;
        else if (entry.source === 'native-prompt')
            adapter = (await import('./feature-prompt-cards.js')).undoNativePrompt;
        else if (entry.source === 'copilot-message') adapter = undoCopilotMessageEdit;
        if (!current())
            throw new Error('The active chat/session changed before replay. No target write was attempted.');
        result = adapter
            ? await adapter(data, current)
            : { status: 'non-revertible', reason: 'This legacy change has no replay adapter.' };
    } catch (error) {
        result = { status: 'failed', reason: error.message };
    }
    if (!current()) throw new Error('The active chat/session changed. The recorded operation needs verification.');
    delete entry.replayPending;
    if (result.status === 'undone') {
        entry.status = redo ? 'applied' : 'undone';
        entry.reapplied = redo;
        entry.conflict = false;
        entry.reason = '';
        entry.reversible = true;
    } else {
        entry.conflict = result.status === 'conflict';
        entry.reason =
            result.reason ||
            "충돌: 현재 내용이 저장된 사본과 다릅니다. 이후 변경 사항은 보존했습니다.";
    }
    entry.updatedAt = Date.now();
    entry.history ||= [];
    entry.history.push({
        id: createId(),
        status: result.status === 'undone' ? (redo ? 'reapplied' : 'undone') : result.status,
        timestamp: Date.now(),
    });
    record.save();
    return result;
}
export async function recoverJournalReplay(record, { confirmedNative = false } = {}) {
    const { entry } = record;
    if (!entry.replayPending || !entry.undoData || entry.readOnly)
        throw new Error('This change has no recoverable interrupted replay.');
    const identity = getChatStorageIdentity(),
        activation = getSessionActivationToken();
    const current = () => identity === getChatStorageIdentity() && activation === getSessionActivationToken();
    const data = clone(entry.undoData);
    let inspect;
    if (entry.source === 'memory') {
        const memory = await import('./feature-memory.js');
        inspect = () => {
            const value =
                data.kind === 'batch'
                    ? Object.fromEntries(data.ids.map((id) => [id, memory.getMemories()[id] || null]))
                    : memory.getMemories()[data.id] || null;
            return canonical(value) === canonical(data.after)
                ? 'after'
                : canonical(value) === canonical(data.before)
                  ? 'before'
                  : 'conflict';
        };
    } else if (entry.source === 'lorebook')
        inspect = (await import('./feature-lorebook-ui.js')).inspectLorebookProposal;
    else if (entry.source === 'character')
        inspect = (await import('./feature-character-ui.js')).inspectCharacterProposal;
    else if (entry.source === 'chat-edit') inspect = (await import('./feature-chatedit-engine.js')).inspectChatProposal;
    else if (entry.source === 'native-prompt')
        inspect = (await import('./feature-prompt-cards.js')).inspectNativePrompt;
    else if (entry.source === 'copilot-message')
        inspect = () => {
            const session = getChatBucket().sessions.find((item) => item.id === data.sessionId),
                message = session?.messages.find((item) => item.id === data.messageId),
                swipe = message?.swipes?.[data.swipeIndex];
            if (
                !message ||
                message._streamPending ||
                (message.swipeIndex || 0) !== data.swipeIndex ||
                (swipe?.journalId || 'original') !== data.swipeId
            )
                return 'conflict';
            const matches = (text) => message.content === text && (!swipe || swipe.content === text);
            return matches(data.after) ? 'after' : matches(data.before) ? 'before' : 'conflict';
        };
    if (!current()) throw new Error('The active context changed before inspection. Reopen the Journal.');
    const observed = inspect ? await inspect(data) : 'unavailable';
    if (!current()) throw new Error('The active context changed while inspecting. No target write was attempted.');
    if (observed === 'unavailable')
        return {
            status: 'unavailable',
            reason: 'The target is unavailable. Open its original character, chat or preset, then retry recovery. No target was changed.',
        };
    if (entry.source === 'native-prompt' && ['before', 'after'].includes(observed) && !confirmedNative)
        return {
            status: 'manual-verification',
            observed,
            reason:
                'SillyTavern exposes a cached preset. Reopen the saved preset in SillyTavern and verify that it matches ' +
                (observed === 'before' ? "변경 전" : "변경 후") +
                ' in this historical Diff before confirming. Recovery changes the Journal receipt only.',
        };
    const pending = entry.replayPending;
    delete entry.replayPending;
    entry.conflict = observed === 'conflict';
    if (observed === 'before') {
        entry.status = 'undone';
        entry.reapplied = false;
        entry.reversible = true;
        entry.reason = 'Interrupted replay recovered: the target matches historical Before.';
    } else if (observed === 'after') {
        entry.status = 'applied';
        entry.reapplied = pending === 'redo' || !!entry.reapplied;
        entry.reversible = true;
        entry.reason = 'Interrupted replay recovered: the target matches historical After.';
    } else
        entry.reason =
            'Recovery found neither historical snapshot. Later edits were preserved. Review the historical Diff and current object before retrying; Undo/Redo will still require an exact match.';
    entry.updatedAt = Date.now();
    entry.history ||= [];
    entry.history.push({ id: createId(), status: 'replay-recovered-' + observed, timestamp: entry.updatedAt });
    record.save();
    return { status: observed };
}

export function openJournalHistory({ objectId, query = '', pendingOnly = false } = {}) {
    const identity = getChatStorageIdentity(),
        activation = getSessionActivationToken();
    const view = modal('scp-journal-history', "변경 기록", {
            wide: true,
            isCurrent: () => identity === getChatStorageIdentity() && activation === getSessionActivationToken(),
        }),
        search = input(query, 'search'),
        source = select(
            [['all',"모든 출처"],['lorebook',"로어북"],['character',"캐릭터"],['native-prompt',"실리태번 프롬프트"],['chat-edit',"RP 수정"],['memory',"기억"],['copilot-message',"코파일럿 메시지"]],
            'all',
        ),
        status = select(
            [
                ['all', "모든 상태"],
                ['pending', "대기 중"],
                ['applied', "적용됨"],
                ['undone', "되돌림"],
                ['reapplied', "다시 적용됨"],
                ['conflict', "충돌"],
                ['rejected', "거절됨"],
            ],
            pendingOnly ? 'pending' : 'all',
        );
    const controls = el('div', null, 'scp-x-toolbar'),
        list = el('div', null, 'scp-x-body');
    let objectModeLabel = objectId || '', allObjectsScrollTop = 0;
    search.placeholder = "변경 사항, 속성, 대상 검색…";
    controls.append(
        search,
        source,
        status,
        action("새로고침", render),
    );
    view.body.append(controls, list);
    const objectMode = el('div', null, 'scp-journal-object-mode');
    const backToJournal = action("변경 기록으로 돌아가기", () => {
        objectId = null;
        objectModeLabel = '';
        render();
        list.scrollTop = allObjectsScrollTop;
    });
    const objectModeTitle = el('strong', "대상의 변경 이력");
    objectMode.append(backToJournal, objectModeTitle);
    if (objectId) view.body.prepend(objectMode);
    function render() {
        list.replaceChildren();
        if (objectId) {
            if (!objectMode.isConnected) view.body.insertBefore(objectMode, controls);
            objectModeTitle.textContent = `대상 변경 이력 · ${objectModeLabel || objectId}`;
        } else objectMode.remove();
        const currentSession = getCurrentSession();
        const currentSessionId = currentSession?.id;
        const rows = allChatJournalRecords().filter(
            (record) => {
                const { entry } = record;
                if (currentSessionId && record.sessionId && record.sessionId !== currentSessionId) return false;
                return (
                    (!objectId || journalObjectId(entry) === objectId) &&
                    (source.value === 'all' || entry.source === source.value) &&
                    (status.value === 'all' ||
                        (status.value === 'conflict'
                            ? entry.conflict
                            : status.value === 'reapplied'
                              ? entry.reapplied && entry.status === 'applied'
                              : entry.status === status.value)) &&
                    JSON.stringify(entry).toLocaleLowerCase().includes(search.value.toLocaleLowerCase())
                );
            },
        );
        const groups = new Map();
        for (const record of rows) {
            const key = journalObjectId(record.entry);
            if (!groups.has(key)) groups.set(key, []);
            groups.get(key).push(record);
        }
        for (const records of groups.values()) {
            const group = el('details', null, 'scp-journal-group');
            group.open = true;
            group.append(
                el(
                    'summary',
                    records[0].entry.target +
                        ' — ' +
                        records.length +
                        ' change' +
                        (records.length === 1 ? '' : 's'),
                ),
            );
            for (const record of records) {
                const { entry } = record,
                    snapshots = historicalSnapshots(entry),
                    card = el('article', null, 'scp-x-card scp-journal-entry');
                card.dataset.status = entry.conflict ? 'conflict' : entry.status;
                const statusText = entry.conflict
                    ? "충돌"
                    : entry.replayPending
                      ? "중단됨 · 확인 필요"
                      : entry.reapplied && entry.status === 'applied'
                        ? "다시 적용됨"
                        : entry.status;
                const row = el('div', null, 'scp-journal-row'),
                    main = el('div', null, 'scp-journal-main'),
                    head = el('div', null, 'scp-journal-head');
                head.append(
                    el('strong', entry.target, 'scp-journal-title'),
                    el('span', statusText, 'scp-journal-badge'),
                    el(
                        'small',
                        entry.source +
                            ' · ' +
                            (entry.updatedAt ? new Date(entry.updatedAt).toLocaleString() : "날짜 알 수 없음"),
                        'scp-journal-meta',
                    ),
                );
                main.append(head);
                if (entry.reason) main.append(el('p', entry.reason, 'scp-journal-reason'));
                const actions = el('div', null, 'scp-journal-actions');
                const diff = action("변경 비교", () =>
                    openTextDiffModal(
                        "이전 변경: " + entry.target,
                        journalText(snapshots.before),
                        journalText(snapshots.after),
                    ),
                );
                diff.disabled = !snapshots;
                diff.title = snapshots
                    ? "저장 당시 변경 전 → 변경 후"
                    : "이전 버전의 변경에는 전후 사본이 없습니다.";
                actions.append(
                    diff,
                    action("대상 변경 이력", () => {
                        if (!objectId) allObjectsScrollTop = list.scrollTop;
                        objectId = journalObjectId(entry);
                        objectModeLabel = entry.target || entry.source;
                        render();
                    }),
                );
                if (entry.replayPending && !entry.readOnly)
                    actions.append(
                        action("중단된 다시 적용 복구", async () => {
                            let outcome = await recoverJournalReplay(record);
                            if (outcome.status === 'manual-verification') {
                                if (
                                    !(await showCustomDialog({
                                        type: 'confirm',
                                        title: "저장된 실리태번 프리셋 확인",
                                        message: outcome.reason,
                                    }))
                                )
                                    return;
                                if (identity !== getChatStorageIdentity() || activation !== getSessionActivationToken())
                                    return;
                                outcome = await recoverJournalReplay(record, { confirmedNative: true });
                            }
                            if (outcome.status === 'unavailable') globalThis.toastr?.info(outcome.reason);
                            render();
                        }),
                    );
                if (
                    snapshots &&
                    entry.undoData &&
                    (entry.reversible || entry.status === 'undone') &&
                    !entry.readOnly &&
                    !entry.persistence &&
                    !entry.replayPending &&
                    ['applied', 'undone'].includes(entry.status)
                )
                    actions.append(
                        action(entry.status === 'undone' ? "다시 적용" : "되돌리기", async () => {
                            const redo = entry.status === 'undone';
                            if (
                                !(await showCustomDialog({
                                    type: 'confirm',
                                    title: redo ? "이 변경을 다시 적용할까요?" : "이 변경을 되돌릴까요?",
                                    message:
                                        "현재 내용이 저장된 사본과 같은지 확인합니다. 이후에 수정한 내용과 충돌하면 보존합니다.",
                                }))
                            )
                                return;
                            await replayJournalRecord(record, redo);
                            render();
                        }),
                    );
                if (entry.source === 'memory' && entry.status === 'pending')
                    actions.append(
                        action("제안 검토", async () => {
                            view.close();
                            (await import('./feature-memory.js')).openMemoryManager({ pendingOnly: true });
                        }),
                    );
                if (entry.sourceMessageId && record.session)
                    actions.append(
                        action("원본 메시지", async () => {
                            const organizer = await import('./feature-session-organizer.js');
                            if (!record.session.messages.some(message => message.id === entry.sourceMessageId)) throw new Error("원본 메시지는 없지만 변경 당시 사본은 보관되어 있습니다.");
                            view.close();
                            await organizer.showSession(record.session, entry.sourceMessageId);
                        }),
                    );
                const eventsLog = el(
                    'pre',
                    entry.history
                        ?.map((event) => new Date(event.timestamp || 0).toLocaleString() + ' · ' + event.status)
                        .join('\n') || "자세한 기록 없음",
                    'scp-journal-events-log',
                );
                eventsLog.hidden = true;
                const historyBtn = action("이력", () => {
                    eventsLog.hidden = !eventsLog.hidden;
                    historyBtn.setAttribute('aria-expanded', String(!eventsLog.hidden));
                });
                historyBtn.setAttribute('aria-expanded', 'false');
                actions.append(historyBtn);
                row.append(main, actions);
                card.append(row, eventsLog);
                group.append(card);
            }
            list.append(group);
        }
        if (!rows.length) list.append(el('p', "조건에 맞는 변경 기록이 없습니다.", 'scp-x-empty'));
        view.status.textContent =
            rows.length + ' changes · Historical snapshots stay available after messages or sessions are deleted.';
    }
    search.addEventListener('input', render);
    source.addEventListener('change', render);
    status.addEventListener('change', render);
    render();
    return view;
}
import { createId } from '../utils/util-id.js';
