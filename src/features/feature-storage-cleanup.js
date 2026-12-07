import { EXT_DISPLAY } from '../constants.js';
import { getCurrentSessionFileId, SESSION_FILE_RE, readSessionFile, isSessionFileProtected, deleteUnusedSessionFile,
    getCurrentSession, captureChatStorageBinding, isChatStorageBindingCurrent, previewJournalCleanup, cleanupCompletedJournal } from '../session.js';
import { el, action, select, field, modal } from '../ui/ui-expansion.js';
import { _dbgAdd } from '../utils/util-debug.js';
import { showCustomDialog } from '../utils/util-dom.js';

const MAX_LIST_ROWS = 30;

function _collectSessionFileNames(node, out = new Set(), depth = 0) {
    if (depth > 8 || node == null) return out;
    if (typeof node === 'string') {
        const base = node.split(/[\\/]/).pop();
        if (SESSION_FILE_RE.test(base)) out.add(base);
    } else if (Array.isArray(node)) {
        for (const value of node) _collectSessionFileNames(value, out, depth + 1);
    } else if (typeof node === 'object') {
        for (const value of Object.values(node)) _collectSessionFileNames(value, out, depth + 1);
    }
    return out;
}

async function _listSessionFilesOnDisk(ctx) {
    const headers = { ...ctx.getRequestHeaders(), 'Content-Type': 'application/json' };
    const res = await fetch('/api/data-maid/report', { method: 'POST', headers, body: JSON.stringify({}) });
    if (!res.ok || res.redirected) throw new Error(`Data Maid report failed: HTTP ${res.status}`);
    const data = await res.json();
    const names = _collectSessionFileNames(data.report ?? data);
    if (data.token) { try { await fetch('/api/data-maid/finalize', { method: 'POST', headers, body: JSON.stringify({ token: data.token }) }); } catch (_) {} }
    return names;
}

export async function discoverSessionFileCandidates() {
    return [...await _listSessionFilesOnDisk(SillyTavern.getContext())].slice(0, MAX_LIST_ROWS);
}

async function _collectReferencedIds(ctx) {
    const referenced = new Set();
    const addMeta = meta => { const id = meta?.st_copilot?.file_id; if (id) referenced.add(id); };
    const res = await fetch('/api/chats/recent', {
        method: 'POST', headers: { ...ctx.getRequestHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ metadata: true }),
    });
    if (!res.ok) throw new Error(`Chat list failed: HTTP ${res.status}`);
    const chats = await res.json();
    if (!Array.isArray(chats)) throw new Error("채팅 목록이 올바르지 않습니다");
    for (const chat of chats) {
        addMeta(chat.chat_metadata);
        const chatId = String(chat.file_name ?? chat.chat_id ?? '').replace(/\.jsonl$/i, '');
        if (chatId) referenced.add(`copilot_sess_${chatId.replace(/[^a-zA-Z0-9_-]/g, '_')}.json`);
    }
    addMeta(ctx.chatMetadata);
    const current = getCurrentSessionFileId();
    if (current) referenced.add(current);
    return referenced;
}

/** Loose-file candidates are not proof of abandonment: show contents and require explicit deletion. */
export async function runOrphanCleanup() {
    const ctx = SillyTavern.getContext();
    const view = modal('scp-storage-cleanup', '보관 기록 / 저장파일 정리');
    view.body.append(el('p', '현재 채팅의 대화는 수정 이력 정리로 삭제되지 않습니다. 파일 삭제는 해당 파일의 대화까지 지웁니다.'));
    view.body.append(action('현재 세션의 수정 이력 정리', () => openJournalCleanup()));
    const note = el('p', '파일 검색을 누르면 저장파일을 확인합니다. 다른 기기·탭에서 코파일럿을 사용 중이면 파일 삭제를 피해주세요.', 'scp-x-muted');
    const list = el('div');
    view.body.append(note, action('저장파일 검색', async () => {
        note.textContent = '검색 중…';list.replaceChildren();
        try {
            const [onDisk, referenced] = await Promise.all([_listSessionFilesOnDisk(ctx), _collectReferencedIds(ctx)]);
            if (!view.overlay.isConnected) return;
            const candidates = [...onDisk].filter(id => !referenced.has(id) && !isSessionFileProtected(id));
            note.textContent = `미연결 후보 ${candidates.length}개. 검색이 모든 채팅을 확인하지 못할 수 있습니다. 내용 확인 후 필요 없는 파일만 삭제하세요.`;
            for (const fileId of candidates) {
                const row = el('div', null, 'scp-x-card');
                const name = el('code', fileId);name.style.overflowWrap = 'anywhere';
                row.append(name, action('내용 확인 / 삭제', async () => {
                    const loaded = await readSessionFile(fileId, { requireExactIdentity: true });
                    if (loaded.kind !== 'file' || isSessionFileProtected(fileId)) throw new Error('사용 중이거나 안전하게 읽을 수 없는 파일입니다.');
                    const sessions = loaded.payload.bucket.sessions;
                    const messages = sessions.reduce((n, s) => n + (s.messages?.length || 0), 0);
                    const bytes = new Blob([JSON.stringify(loaded.payload)]).size;
                    const summary = `파일: ${fileId}\n소유 대상: ${loaded.payload.owner?.id || '알 수 없음'}\n마지막 저장: ${loaded.payload.updated_at ? new Date(loaded.payload.updated_at).toLocaleString() : '알 수 없음'}\n채팅: ${loaded.payload.chat_id_reference}\n세션 ${sessions.length}개 · 메시지 ${messages}개 · ${(bytes / 1024).toFixed(1)} KB\n세션 이름: ${sessions.map(s => s.name).join(', ')}\n\n이 파일에 담긴 코파일럿 대화와 수정 이력을 영구 삭제합니다. 검색에서 누락된 채팅이 이 파일을 사용 중일 수도 있습니다. 삭제할까요?`;
                    if (!await showCustomDialog({ type: 'confirm', title: '선택한 저장파일 영구 삭제', message: summary })) return;
                    // Recheck references and exact contents after the confirmation.
                    const nowReferenced = await _collectReferencedIds(ctx);
                    if (nowReferenced.has(fileId) || !await deleteUnusedSessionFile(fileId, loaded.payload))
                        throw new Error('파일이 변경되었거나 사용 중이거나 삭제를 확인하지 못했습니다. 다시 검색해주세요.');
                    row.replaceChildren(el('span', fileId + ' · 삭제 완료'));
                }));
                list.append(row);
            }
        } catch (error) { note.textContent = '파일 검색 실패: ' + error.message; }
    }), list);
}

export function openJournalCleanup() {
    const binding = captureChatStorageBinding();
    const session = getCurrentSession();
    binding.sessionId = session?.id;
    const view = modal('scp-journal-cleanup', '완료된 수정 이력 정리', { isCurrent: () => isChatStorageBindingCurrent(binding) });
    const source = select([['character', '캐릭터 수정'], ['all', '모든 수정 종류']], 'character');
    const age = select([['30', '30일 이전'], ['7', '7일 이전'], ['all', '기간 제한 없음']], '30');
    const status = el('p');
    const options = () => ({ source: source.value, before: age.value === 'all' ? Infinity : Date.now() - Number(age.value) * 86400000 });
    const refresh = () => {
        status.textContent = `정리 가능한 기록 ${previewJournalCleanup(options()).count}개. 대화와 현재 적용된 내용은 유지됩니다.`;
    };
    view.body.append(el('p', `대상: 현재 코파일럿 세션 (${session?.name || '없음'}). 완료된 작업의 이전 내용·비교용 사본을 지웁니다. 정리한 작업은 되돌리기와 전후 비교를 할 수 없습니다. 처리 완료 표시는 남습니다.`),
        field('수정 종류', source), field('보관 기간', age), status,
        action('대상 확인 후 정리', async () => {
            const chosen = options(), plan = previewJournalCleanup(chosen), count = plan.count;
            if (!count) { refresh();return; }
            if (!await showCustomDialog({ type: 'confirm', title: '수정 이력 정리', message: `${count}개 기록의 이전 내용을 삭제할까요? 대화와 현재 캐릭터·로어북 내용은 유지되지만, 해당 작업의 되돌리기와 전후 비교는 사용할 수 없게 됩니다.` })) return;
            const result = await cleanupCompletedJournal(chosen, binding, plan.expected);
            status.textContent = result.saved ? `${result.count}개 기록 정리 및 저장 완료.` : '정리한 내용을 서버에 저장하지 못했습니다. 새로고침하지 말고 세션 파일에서 저장을 재시도해주세요.';
        }));
    source.addEventListener('change', refresh);age.addEventListener('change', refresh);refresh();
}
