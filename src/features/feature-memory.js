import { EXT_DISPLAY, DEFAULT_MEMORY_PROMPT, MEMORY_FORMAT_BLOCK } from '../constants.js';
import { getSettings, saveSettings, getCurrentSession, getBindingKey, getChangeJournal, recordChangeProposalEvent, persistLocalJournalNow, getChatStorageIdentity, getSessionActivationToken, expandReadOnlyPromptMacros } from '../session.js';
import { _dbgAdd } from '../utils/util-debug.js';
import { escHtml, showCustomDialog } from '../utils/util-dom.js';
import { _ensureWrapped, promptHash } from '../utils/util-text.js';
import { canonical, clone, el, action, input, field, toggle, modal, select } from '../ui/ui-expansion.js';
import { multiSelectDropdown } from '../ui/ui-multi-select.js';
import { openTextDiffModal } from '../utils/util-diff.js';
import { createId } from '../utils/util-id.js';

export function genMemoryId() {
    return 'mem_' + createId();
}

export function getMemories() {
    const s = getSettings();
    if (!s.memories || typeof s.memories !== 'object') s.memories = {};
    return s.memories;
}

export function getVisibleMemories() {
    expireTemporaryMemories();
    const { charId, chatId } = getBindingKey();
    const sessionId = getCurrentSession()?.id;
    const all = Object.values(getMemories());

    const debugDump = {
        currentContext: { charId, chatId, sessionId },
        totalStored: all.length,
        itemsProcessed: []
    };

    return all.filter(m => {
        if (m.disabled) return false;
        if (m.scope === 'global') return true;
        if (m.scope === 'character') return m.charId === charId;
        if (m.scope === 'chat') return m.charId === charId && m.chatId === chatId;
        if (m.scope === 'session') return m.charId === charId && m.chatId === chatId && m.sessionId === sessionId;
        return m.charId === charId; // fallback
    });
}

export function addMemory(key, value, scope = 'character', options = {}) {
    if(options.actor==='ai'&&getSettings().requireMemoryApproval)throw new Error("기억 승인이 필요합니다. 기억 변경을 제안하세요.");
    const { charId, chatId } = getBindingKey();
    const ctx = SillyTavern.getContext();
    const charName = ctx.characters?.[charId]?.name || charId || "알 수 없는 캐릭터";
    const chatName = chatId || "알 수 없는 채팅";
    const sessionObj = getCurrentSession();
    const sessionId = sessionObj?.id;
    const sessionName = sessionObj?.name || sessionId || "알 수 없는 세션";

    const id = genMemoryId();
    const memory = {
        id, key: key.trim(), value: value.trim(),
        createdAt: Date.now(),
        scope: ['global', 'character', 'chat', 'session'].includes(scope) ? scope : 'character',
        charId, charName,
        chatId, chatName,
        sessionId, sessionName,
        disabled: false, actor: options.actor || 'user', sourceMessageId: options.sourceMessageId || null,
        locked: !!options.locked,
        ...(Number.isInteger(options.ttlMessages)&&options.ttlMessages>0?{temporary:true,expiryChat:memoryClockKey(),expiresAtCount:memoryClock()+options.ttlMessages,ttlMessages:options.ttlMessages}:{})
    };
    auditMemoryChange(null,memory,options);
    getMemories()[id] = memory;
    saveSettings();
    updateMemoryDot();
    return id;
}

export function updateMemory(id, key, value, options = {}) {
    if(options.actor==='ai'&&getSettings().requireMemoryApproval)throw new Error("기억 승인이 필요합니다. 기억 변경을 제안하세요.");
    const mem = getMemories()[id];
    if (!mem) return;
    if(options.actor==='ai'&&mem.locked)throw new Error("사용자가 잠근 기억입니다.");
    const next={...structuredClone(mem),...options.patch,key:key.trim(),value:value.trim(),updatedAt:Date.now()};
    auditMemoryChange(mem,next,options);
    Object.assign(mem,next);
    saveSettings();
}

export function deleteMemory(id, options = {}) {
    if(options.actor==='ai'&&getSettings().requireMemoryApproval)throw new Error("기억 승인이 필요합니다. 기억 변경을 제안하세요.");
    _dbgAdd('MEM_DELETE', { id });
    const memory=getMemories()[id];if(!memory)return;
    if(options.actor==='ai'&&memory.locked)throw new Error("사용자가 잠근 기억입니다.");
    auditMemoryChange(memory,null,options);
    delete getMemories()[id];
    saveSettings();
    updateMemoryDot();
}

export function clearAllMemories() {
    _dbgAdd('MEM_CLEAR_ALL');
    for(const id of Object.keys(getMemories()))deleteMemory(id);
    saveSettings();
    updateMemoryDot();
}

export function updateMemoryDot() {
    const has = Object.keys(getMemories()).length > 0;
    document.getElementById('scp-sp-memory-dot')?.style.setProperty('display', has ? '' : 'none');
}

export function buildMemoryContextBlock(settings) {
    const s = settings || getSettings();
    if (!s.memoryEnabled || !s.memoryInject) return '';
    const mems = getVisibleMemories();
    if (!mems.length) return '';

    const lines = mems.map(m => `- [${m.scope.toUpperCase()}]${m.locked?'[LOCKED — AI must preserve]':''}${m.temporary?'[TEMPORARY]':''}[${m.key}]: ${m.value}`).join('\n');
    return `\n\n<persistent_memory>\nThese are facts about the user that you should remember and reference when relevant:\n${lines}\n</persistent_memory>`;
}

export function buildMemoryAIInstructions(settings, { previewState = null } = {}) {
    const s = settings || getSettings();
    if (!s.memoryEnabled) return '';
    const rawPrompt = s.memoryManagePrompt
        ? expandReadOnlyPromptMacros(s.memoryManagePrompt, { settings: s, previewState })
        : DEFAULT_MEMORY_PROMPT;

    const mems = getVisibleMemories();
    let memsText = "없음";
    if (mems.length > 0) {
        const grouped = {};
        for (const m of mems) {
            if (!grouped[m.scope]) grouped[m.scope] = [];
            grouped[m.scope].push(`"${m.key}"`);
        }
        memsText = Object.entries(grouped)
            .map(([scope, keys]) => `- ${scope.toUpperCase()}: "${keys.join('", ')}`)
            .join('\n');
    }

    const finalPrompt = rawPrompt
        .replace('{{memory_format}}', MEMORY_FORMAT_BLOCK)
        .replace('{{current_memories}}', memsText);

    const policy=`\nMemory policy: ${s.requireMemoryApproval?'Every AI memory add/edit/delete/consolidation is a proposal requiring user approval. Pending proposals are not saved memories.':'AI memory updates may apply automatically.'} Locked memories cannot be modified or deleted by AI. Use ttl_messages (positive integer) for temporary memories; their expiration is automatic. Keep scopes unchanged unless requested. To consolidate duplicates use {"action":"consolidate","scope":"character","keys":["key 1","key 2"],"reason":"why related"} in a memory-update array. Consolidation preserves all unique lines and requires identical ownership and expiration.\n`;
    return '\n\n' + _ensureWrapped(finalPrompt + '\n<memory_policy>' + policy + '</memory_policy>', 'memory_system');
}

export function parseMemoryBlockFromText(text) {
    const re = new RegExp('```memory-update\\s*([\\s\\S]*?)```', 'i');
    const m = text.match(re);
    if (!m) return null;
    try { return JSON.parse(m[1].trim()); } catch(_) {}
    try { const fixed = m[1].trim().replace(/,\s*]/g, ']').replace(/,\s*}/g, '}'); return JSON.parse(fixed); }
    catch(_) {
        _dbgAdd('MEM_AI_UPDATE_BLOCK_FAILED', { raw: m[1] });
        return null;
    }
}

export function stripMemoryBlock(text) {
    return text.replace(/```memory-update[\s\S]*?```/gi, '').trim();
}

export function processMemoryUpdates(text, msgId) {
    const s = getSettings();
    if (!s.memoryEnabled) return;
    const changes = parseMemoryBlockFromText(text);
    if (!changes?.length) return;
    return processMemoryChangeList(changes,msgId);
}

export function processMemoryChangeList(changes,msgId) {
    const s=getSettings();if(!s.memoryEnabled)return;
    if(s.requireMemoryApproval){
        stageMemoryProposals(changes,msgId);return;
    }
    const applied = [];
    for (const ch of changes) {
        if(ch.action==='consolidate'){
            const entry=stageMemoryConsolidation(ch,msgId);if(entry){applyMemoryProposal(entry);applied.push({action:'update',key:entry.target,value:"중복 기억 통합 완료"});}continue;
        }
        if (ch.action === 'add' && ch.key && ch.value) {
            const targetScope = ['global', 'character', 'chat', 'session'].includes(ch.scope) ? ch.scope : 'character';
            const mem = getVisibleMemories().find(m => m.scope === targetScope && m.key === ch.key);

            if (mem) {
                const newVal = mem.value + '\n' + ch.value;
                if(mem.locked)continue;
                updateMemory(mem.id, ch.key, newVal,{actor:'ai',sourceMessageId:msgId});
                applied.push({ action: 'update', key: ch.key, value: newVal });
            } else {
                addMemory(ch.key, ch.value, ch.scope,{actor:'ai',sourceMessageId:msgId,ttlMessages:ch.ttl_messages});
                applied.push({ action: 'add', key: ch.key, value: ch.value });
            }
        } else if ((ch.action === 'edit' || ch.action === 'update') && ch.scope && ch.key && ch.value) {
            const mem = getVisibleMemories().find(m => m.scope === ch.scope && m.key === ch.key);
            if (mem) {
                if(mem.locked)continue;
                updateMemory(mem.id, ch.key, ch.value,{actor:'ai',sourceMessageId:msgId});
                applied.push({ action: 'update', key: ch.key, value: ch.value });
            }
        } else if (ch.action === 'delete' && ch.scope && ch.key) {
            const mem = getVisibleMemories().find(m => m.scope === ch.scope && m.key === ch.key);
            if (mem&&!mem.locked) { applied.push({ action: 'delete', key: mem.key }); deleteMemory(mem.id,{actor:'ai',sourceMessageId:msgId}); }
        } else {
            if (ch.action && !['add', 'edit', 'update', 'delete'].includes(ch.action)) {
                _dbgAdd('MEM_AI_ACTION_UNKNOWN', { action: ch.action });
            } else if (ch.scope && !['global', 'character', 'chat', 'session'].includes(ch.scope)) {
                _dbgAdd('MEM_SCOPE_INVALID', { scope: ch.scope });
            }
        }
    }
    if (applied.length) {
        if (s.memoryNotify) showMemoryToast(applied);
        if (document.getElementById('scp-sp-pane-memory')?.style.display !== 'none') renderMemoryList();
    }
}

export function showMemoryToast(applied) {
    const existing = document.querySelector('.scp-memory-toast');
    if (existing) existing.remove();
    const toast = document.createElement('div');
    toast.className = 'scp-memory-toast';
    const icons = { add: '✦', update: '✎', delete: '✕' };
    const lines = applied.slice(0, 3).map(a => `${icons[a.action] || '·'} ${escHtml(a.key)}: ${escHtml((a.value || '(deleted)').slice(0, 60))}`).join("\n");
    const linesHtml = lines.split("\n").join("<br>");
    toast.innerHTML = `<span class="scp-memory-toast-icon"><i class="fa-solid fa-brain"></i></span><div class="scp-memory-toast-body"><div class="scp-memory-toast-title">기억 갱신 (${applied.length})</div><div class="scp-memory-toast-text">${linesHtml}</div></div>`;
    document.body.appendChild(toast);
    toast.style.cursor = 'pointer';
    toast.addEventListener('click', () => {
        _dbgAdd('MEM_TOAST_DISMISS', { reason: 'click' });
        toast.remove();
    });
    setTimeout(() => {
        toast.style.animation = 'scp-toast-out 0.25s ease forwards';
        setTimeout(() => {
            _dbgAdd('MEM_TOAST_DISMISS', { reason: 'timeout' });
            toast.remove();
        }, 260);
    }, 12000);
}

export function renderMemoryList() {
    const listEl = document.getElementById('scp-sp-memory-list');
    const emptyEl = document.getElementById('scp-sp-memory-empty');
    if (!listEl) return;

    const allMems = Object.values(getMemories()).sort((a,b) => (b.createdAt||0) - (a.createdAt||0));
    listEl.innerHTML = '';

    if (!allMems.length) {
        if (emptyEl) emptyEl.style.display = '';
        return;
    }
    if (emptyEl) emptyEl.style.display = 'none';

    const tree = { global: [], characters: {} };

    allMems.forEach(m => {
        if (m.scope === 'global' || !m.scope) {
            tree.global.push(m);
        } else {
            const charId = m.charId || 'unknown';
            if (!tree.characters[charId]) {
                tree.characters[charId] = { name: m.charName || charId, memories: [], chats: {} };
            }
            const charNode = tree.characters[charId];

            if (m.scope === 'character') {
                charNode.memories.push(m);
            } else {
                const chatId = m.chatId || 'unknown';
                if (!charNode.chats[chatId]) {
                    charNode.chats[chatId] = { name: m.chatName || chatId, memories: [], sessions: {} };
                }
                const chatNode = charNode.chats[chatId];

                if (m.scope === 'chat') {
                    chatNode.memories.push(m);
                } else if (m.scope === 'session') {
                    const sessionId = m.sessionId || 'unknown';
                    if (!chatNode.sessions[sessionId]) {
                        chatNode.sessions[sessionId] = { name: m.sessionName || sessionId, memories: [] };
                    }
                    chatNode.sessions[sessionId].memories.push(m);
                }
            }
        }
    });

    const createMemEl = (mem) => {
        const item = document.createElement('div');
        item.className = 'scp-memory-item';
        if (mem.disabled) item.style.opacity = '0.5';
        item.dataset.id = mem.id;

        const isNew = (Date.now() - (mem.createdAt || 0)) < 5000;
        if (isNew) {
            const dot = document.createElement('div');
            dot.className = 'scp-memory-new-badge';
            item.appendChild(dot);
        }

        const timeStr = mem.updatedAt
            ? `수정: ${new Date(mem.updatedAt).toLocaleString()}`
            : `추가됨 ${new Date(mem.createdAt || 0).toLocaleString()}`;

        item.innerHTML += `
            <div class="scp-memory-item-body">
                <div class="scp-memory-item-key">${escHtml(mem.key)}</div>
                <div class="scp-memory-item-val-ph"></div>
                <div class="scp-memory-item-meta">${escHtml(timeStr)}</div>
            </div>
            <div class="scp-memory-item-actions">
                <button class="scp-memory-item-toggle" title="${mem.disabled ? "기억 켜기" : "기억 끄기"}">
                    <i class="fa-solid ${mem.disabled ? 'fa-toggle-off' : 'fa-toggle-on'}"></i>
                </button>
                <button class="scp-memory-item-edit" title="수정:"><i class="fa-solid fa-pen"></i></button>
                <button class="scp-memory-item-del" title="삭제"><i class="fa-solid fa-trash"></i></button>
            </div>
        `;
        const valEl = document.createElement('div');
        valEl.className = 'scp-memory-item-val';
        const isLong = mem.value.length > 120;
        valEl.textContent = isLong ? mem.value.slice(0, 120) + '…' : mem.value;
        if (isLong) {
            valEl.style.cursor = 'pointer';
            valEl.title = "클릭하여 펼치기";
            let expanded = false;
            valEl.addEventListener('click', e => {
                e.stopPropagation();
                expanded = !expanded;
                valEl.textContent = expanded ? mem.value : mem.value.slice(0, 120) + '…';
                valEl.title = expanded ? "클릭하여 접기" : "클릭하여 펼치기";
            });
        }
        item.querySelector('.scp-memory-item-val-ph').replaceWith(valEl);

        item.querySelector('.scp-memory-item-toggle').addEventListener('click', e => {
            e.stopPropagation();
            updateMemory(mem.id,mem.key,mem.value,{patch:{disabled:!mem.disabled}});
            _dbgAdd('MEM_TOGGLE_DISABLE', { id: mem.id, disabled: mem.disabled });
            saveSettings();
            renderMemoryList();
        });

        item.querySelector('.scp-memory-item-edit').addEventListener('click', async e => {
            e.stopPropagation();
            await editMemoryDialog(mem.id);
        });

        item.querySelector('.scp-memory-item-del').addEventListener('click', async e => {
            e.stopPropagation();
            const ok = await showCustomDialog({ type: 'confirm', title: "기억 삭제", message: `Delete memory "${mem.key}"?` });
            if (!ok) return;
            deleteMemory(mem.id);
            renderMemoryList();
        });
        return item;
    };

    const buildDetails = (title, icon, contentEls, open = false) => {
        if (!contentEls || contentEls.length === 0) return null;
        const det = document.createElement('details');
        det.className = 'scp-mem-tree-details';
        if (open) det.open = true;
        const sum = document.createElement('summary');
        sum.className = 'scp-mem-tree-summary';
        sum.innerHTML = `<i class="fa-solid fa-${icon}"></i> ${escHtml(title)}`;
        const content = document.createElement('div');
        content.className = 'scp-mem-tree-content';
        contentEls.forEach(el => content.appendChild(el));
        det.appendChild(sum);
        det.appendChild(content);
        return det;
    };

    if (tree.global.length > 0) {
        const globDet = buildDetails("전체", 'globe', tree.global.map(createMemEl), true);
        if (globDet) listEl.appendChild(globDet);
    }

    const charKeys = Object.keys(tree.characters);
    if (charKeys.length > 0) {
        const charContent = [];

        charKeys.forEach(charId => {
            const cNode = tree.characters[charId];
            const nodeContent = [];

            cNode.memories.forEach(m => nodeContent.push(createMemEl(m)));

            const chatKeys = Object.keys(cNode.chats);
            if (chatKeys.length > 0) {
                const chatsWrapper = [];
                chatKeys.forEach(chatId => {
                    const chatNode = cNode.chats[chatId];
                    const chatContent = [];
                    chatNode.memories.forEach(m => chatContent.push(createMemEl(m)));

                    const sessKeys = Object.keys(chatNode.sessions);
                    if (sessKeys.length > 0) {
                        const sessWrapper = [];
                        sessKeys.forEach(sessId => {
                            const sNode = chatNode.sessions[sessId];
                            const sEls = sNode.memories.map(createMemEl);
                            const sDet = buildDetails(sNode.name, 'bolt', sEls);
                            if (sDet) sessWrapper.push(sDet);
                        });
                        if (sessWrapper.length > 0) {
                            const sMainDet = buildDetails("세션", 'layer-group', sessWrapper);
                            if (sMainDet) chatContent.push(sMainDet);
                        }
                    }

                    const cDet = buildDetails(chatNode.name, 'comments', chatContent);
                    if (cDet) chatsWrapper.push(cDet);
                });

                if (chatsWrapper.length > 0) {
                    const cMainDet = buildDetails("채팅", 'folder', chatsWrapper);
                    if (cMainDet) nodeContent.push(cMainDet);
                }
            }

            const charDet = buildDetails(cNode.name, 'user', nodeContent, true);
            if (charDet) charContent.push(charDet);
        });

        const charsMainDet = buildDetails("캐릭터", 'users', charContent, true);
        if (charsMainDet) listEl.appendChild(charsMainDet);
    }
}

export async function editMemoryDialog(id) {
    const activation=getSessionActivationToken(),identity=getChatStorageIdentity(),before=clone(id?getMemories()[id]:null);
    const mem = id ? getMemories()[id] : null;
    const isNew = !id;
    const result = await new Promise(resolve => {
        const overlay = document.createElement('div');
        overlay.className = 'scp-dialog-overlay scp-memory-editor-overlay';

        const scopeOptions = [
            {val: 'global', text: "전체 (모든 채팅)"},
            {val: 'character', text: "캐릭터 (이 캐릭터의 모든 채팅)"},
            {val: 'chat', text: "채팅 (이 채팅만)"},
            {val: 'session', text: "세션 (이 코파일럿 세션만)"}
        ];
        const currentScope = mem?.scope || 'character';

        const scopeHtml = scopeOptions.map(o => `<option value="${o.val}" ${currentScope === o.val ? 'selected' : ''}>${o.text}</option>`).join('');

        overlay.innerHTML = `<div class="scp-dialog-box">
<div class="scp-dialog-title">${isNew ? "기억 추가" : "기억 수정"}</div>
<div class="scp-dialog-msg">기억을 쉽게 알아볼 수 있는 짧은 제목을 입력하세요.</div>
<label for="scp-mem-key-inp" class="scp-dialog-msg">제목</label>
<input type="text" class="scp-dialog-input" id="scp-mem-key-inp" placeholder="예: 취향, 자기소개, 직업…" value="${escHtml(mem?.key || '')}">
<label for="scp-mem-val-inp" class="scp-dialog-msg">코파일럿이 무엇을 기억하면 될까요?</label>
<textarea class="scp-dialog-input" id="scp-mem-val-inp" rows="10" placeholder="사실, 취향 또는 유용한 정보를 입력하세요…">${escHtml(mem?.value || '')}</textarea>
<label for="scp-mem-scope-inp" class="scp-dialog-msg">연결 대상</label>
<select class="scp-dialog-input" id="scp-mem-scope-inp" style="margin-bottom:20px;">
${scopeHtml}
</select>
<div class="scp-memory-binding-hint"></div>
<div class="scp-memory-editor-error" role="alert"></div>
<div class="scp-dialog-btns">
<button class="scp-dialog-btn scp-dialog-cancel">취소</button>
<button class="scp-dialog-btn scp-dialog-ok">${isNew ? "추가" : "저장"}</button>
</div></div>`;
        document.body.appendChild(overlay);
        const keyInp = overlay.querySelector('#scp-mem-key-inp');
        const valInp = overlay.querySelector('#scp-mem-val-inp');
        const scopeInp = overlay.querySelector('#scp-mem-scope-inp');
        const okBtn = overlay.querySelector('.scp-dialog-ok');
        const cancelBtn = overlay.querySelector('.scp-dialog-cancel');
        overlay.querySelector('.scp-dialog-box').setAttribute('role','dialog');
        overlay.querySelector('.scp-dialog-box').setAttribute('aria-modal','true');
        overlay.querySelector('.scp-dialog-box').setAttribute('aria-label',isNew?"기억 추가":"기억 수정");
        const previous = document.activeElement;
        let closed = false;
        const close = val => { if(closed)return;closed=true;overlay.classList.remove('visible'); setTimeout(() => overlay.remove(), 150); previous?.focus?.();resolve(val); };
        const bindingHint = () => {
            const sameBinding = mem && mem.scope === scopeInp.value;
            const { charId, chatId } = getBindingKey();
            const character = sameBinding ? mem.charName || mem.charId : SillyTavern.getContext().characters?.[charId]?.name || charId;
            overlay.querySelector('.scp-memory-binding-hint').textContent = scopeInp.value === 'global'
                ? "모든 캐릭터와 채팅에서 사용합니다."
                : `${sameBinding ? "기존 연결 유지" : "현재 컨텍스트에 연결"}: ${[character, ['chat','session'].includes(scopeInp.value) ? sameBinding ? mem.chatName || mem.chatId : chatId : '', scopeInp.value === 'session' ? sameBinding ? mem.sessionName || mem.sessionId : getCurrentSession()?.name : ''].filter(Boolean).join(' / ') || "활성 컨텍스트 없음"}`;
        };
        scopeInp.addEventListener('change',bindingHint);bindingHint();
        keyInp.focus();
        const submit = () => {
            if(!keyInp.value.trim() || !valInp.value.trim()) {
                overlay.querySelector('.scp-memory-editor-error').textContent="제목과 기억 내용을 입력한 뒤 저장하세요.";
                (!keyInp.value.trim()?keyInp:valInp).focus();return;
            }
            if((isNew || scopeInp.value!==mem.scope) && scopeInp.value!=='global' && (getBindingKey().charId==='global' || scopeInp.value==='session'&&!getCurrentSession())) {
                overlay.querySelector('.scp-memory-editor-error').textContent="연결할 캐릭터와 코파일럿 세션을 여세요.";return;
            }
            close({ key: keyInp.value, value: valInp.value, scope: scopeInp.value });
        };
        okBtn.addEventListener('click', submit);
        cancelBtn.addEventListener('click', () => close(null));
        overlay.addEventListener('click', e => { if (e.target === overlay) close(null); });
        overlay.addEventListener('keydown', e => {
            if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close(null);}
            if((e.ctrlKey||e.metaKey)&&e.key==='Enter'){e.preventDefault();submit();}
            if(e.key==='Tab'){
                const controls=[keyInp,valInp,scopeInp,cancelBtn,okBtn];
                if(e.shiftKey&&document.activeElement===keyInp){e.preventDefault();okBtn.focus();}
                else if(!e.shiftKey&&document.activeElement===okBtn){e.preventDefault();keyInp.focus();}
            }
        });
        requestAnimationFrame(() => overlay.classList.add('visible'));
    });

    if (!result?.key?.trim() || !result?.value?.trim()) return;
    if(activation!==getSessionActivationToken()||identity!==getChatStorageIdentity()||id&&canonical(getMemories()[id])!==canonical(before))throw new Error("컨텍스트 또는 기억이 바뀌었습니다. 기억 편집창을 다시 여세요.");

    _dbgAdd(isNew ? 'MEM_CREATE_MANUAL' : 'MEM_EDIT_MANUAL', { key: result.key, scope: result.scope });

    if (isNew) { addMemory(result.key, result.value, result.scope); }
    else {
        const { charId, chatId } = getBindingKey();
        const ctx = SillyTavern.getContext();
        const bindingPatch = result.scope === mem.scope ? {} : {charId,charName:ctx.characters?.[charId]?.name||charId,chatId,chatName:chatId,sessionId:getCurrentSession()?.id,sessionName:getCurrentSession()?.name};
        updateMemory(id,result.key,result.value,{patch:{scope:result.scope,...bindingPatch}});
    }
    renderMemoryList();
}

export function setupMemorySettingsUI() {
    const s = getSettings();

    const bindCheck = (id, key) => {
        const el = document.getElementById(id); if (!el) return;
        const newEl = el.cloneNode(true);
        el.parentNode.replaceChild(newEl, el);
        newEl.checked = !!s[key];
        newEl.addEventListener('change', () => {
            getSettings()[key] = newEl.checked;
            saveSettings();

            const stMap = {
                'memoryEnabled': 'scp-memory-enabled',
                'memoryInject': 'scp-memory-inject'
            };
            if (stMap[key]) {
                const stEl = document.getElementById(stMap[key]);
                if (stEl) stEl.checked = newEl.checked;
            }
        });
    };

    bindCheck('scp-sp-memory-enabled', 'memoryEnabled');
    bindCheck('scp-sp-memory-inject', 'memoryInject');
    bindCheck('scp-sp-memory-notify', 'memoryNotify');

    const promptEl = document.getElementById('scp-sp-memory-prompt');
    if (promptEl) {
        promptEl.value = s.memoryManagePrompt || DEFAULT_MEMORY_PROMPT;
        const newPromptEl = promptEl.cloneNode(true);
        promptEl.parentNode.replaceChild(newPromptEl, promptEl);
        newPromptEl.addEventListener('input', () => {
            getSettings().memoryManagePrompt = newPromptEl.value.trim() === DEFAULT_MEMORY_PROMPT.trim() ? '' : newPromptEl.value;
            saveSettings();
            const stEl = document.getElementById('scp-memory-prompt');
            if (stEl) stEl.value = newPromptEl.value;
        });
    }

    const resetBtn = document.getElementById('scp-sp-reset-memory-prompt');
    if (resetBtn) {
        const newResetBtn = resetBtn.cloneNode(true);
        resetBtn.parentNode.replaceChild(newResetBtn, resetBtn);
        newResetBtn.addEventListener('click', async () => {
            const ok = await showCustomDialog({ type: 'confirm', title: "프롬프트 초기화", message: "기억 프롬프트를 기본값으로 되돌릴까요?" });
            if (!ok) return;
            getSettings().memoryManagePrompt = '';
            saveSettings();
            const el = document.getElementById('scp-sp-memory-prompt'); if (el) el.value = DEFAULT_MEMORY_PROMPT;
            const stEl = document.getElementById('scp-memory-prompt'); if (stEl) stEl.value = DEFAULT_MEMORY_PROMPT;
            toastr.success("프롬프트 초기화 완료", EXT_DISPLAY);
        });
    }

    const addBtn = document.getElementById('scp-sp-memory-add-btn');
    if (addBtn) {
        const newAddBtn = addBtn.cloneNode(true);
        addBtn.parentNode.replaceChild(newAddBtn, addBtn);
        newAddBtn.addEventListener('click', async () => {
            await editMemoryDialog(null);
        });
    }

    const clearBtn = document.getElementById('scp-sp-memory-clear-all');
    if (clearBtn) {
        const newClearBtn = clearBtn.cloneNode(true);
        clearBtn.parentNode.replaceChild(newClearBtn, clearBtn);
        newClearBtn.addEventListener('click', async () => {
            const count = Object.keys(getMemories()).length;
            if (!count) { toastr.info("삭제할 기억이 없습니다.", EXT_DISPLAY); return; }
            const ok = await showCustomDialog({ type: 'confirm', title: "모든 기억 삭제", message: `모두 삭제 ${count} 개의 기억을 삭제할까요? 되돌릴 수 없습니다.`, delayConfirm: 2 });
            if (!ok) return;
            clearAllMemories();
            renderMemoryList();
            toastr.success("모든 기억을 삭제했습니다.", EXT_DISPLAY);
        });
    }

    renderMemoryList();
    updateMemoryDot();
}


export const memoryClockKey = () => JSON.stringify(JSON.parse(getChatStorageIdentity()).slice(0,3));
export function memoryClock() {
    const s=getSettings(),key=memoryClockKey(),length=SillyTavern.getContext().chat?.length||0;
    const clocks=s.memoryChatClocks||={};const clock=clocks[key]||={count:length,length};
    if(clock.length!==length){clock.count+=Math.max(0,length-clock.length);clock.length=length;saveSettings();}
    return clock.count;
}
export function expireTemporaryMemories() {
    const key=memoryClockKey(),count=memoryClock();
    for(const memory of Object.values(getMemories()))if(memory.temporary&&memory.expiryChat===key&&Number.isFinite(memory.expiresAtCount)&&memory.expiresAtCount<=count)deleteMemory(memory.id,{actor:'expiration',reason:"임시 기억 만료"});
}
export function auditMemoryChange(before,after,options={}) {
    const session=getCurrentSession();if(!session)return;
    const memory=after||before,id='memory_'+genMemoryId();
    const entry=recordChangeProposalEvent(session,{id,source:'memory',sourceMessageId:options.sourceMessageId||'',target:"기억 / "+memory.key,preview:(options.reason||options.actor||'user')+': '+(after?after.value:"삭제됨"),reversible:true});
    entry.status='applied';entry.actor=options.actor||'user';entry.objectId=memory.id;entry.sessionName=session.name;
    entry.undoData={id:memory.id,before:clone(before),after:clone(after)};entry.historical={before:clone(before),after:clone(after)};
    entry.history.push({id:genMemoryId(),status:'applied',timestamp:Date.now()});entry.updatedAt=Date.now();persistLocalJournalNow(session);
}
export function stageMemoryProposals(changes,sourceMessageId) {
    const session=getCurrentSession();if(!session)return [];
    const staged=[];
    for(const change of changes){
        if(change?.action==='consolidate'){const entry=stageMemoryConsolidation(change,sourceMessageId);if(entry)staged.push(entry);continue;}
        if(!['add','edit','update','delete'].includes(change?.action)||typeof change.key!=='string')continue;
        const scope=['global','character','chat','session'].includes(change.scope)?change.scope:'character';
        const before=getVisibleMemories().find(memory=>memory.scope===scope&&memory.key===change.key);
        if(before?.locked){globalThis.toastr?.info("잠긴 기억 보존: "+before.key);continue;}
        if(change.action!=='add'&&!before)continue;
        if(change.action!=='delete'&&(typeof change.value!=='string'||!change.value.trim()))continue;
        const identity=getBindingKey(),id=before?.id||genMemoryId(),key='memory_proposal_'+promptHash(JSON.stringify([session.id,sourceMessageId,change]));
        if(getChangeJournal(session).some(entry=>entry.id===key))continue;
        const after=change.action==='delete'?null:{...(before?clone(before):{id,scope,charId:identity.charId,chatId:identity.chatId,sessionId:session.id,sessionName:session.name,createdAt:Date.now(),disabled:false}),key:change.key,value:change.action==='add'&&before?before.value+'\n'+change.value:change.value,updatedAt:Date.now(),actor:'ai',sourceMessageId:sourceMessageId||null};
        if(after&&!before&&Number.isInteger(change.ttl_messages)&&change.ttl_messages>0)Object.assign(after,{temporary:true,ttlMessages:change.ttl_messages,expiryChat:memoryClockKey(),expiresAtCount:memoryClock()+change.ttl_messages});
        const entry=recordChangeProposalEvent(session,{id:key,source:'memory',sourceMessageId:sourceMessageId||'',target:"기억 / "+change.key,preview:change.reason||change.value||"기억 삭제",reversible:true});
        entry.actor='ai';entry.objectId=id;entry.submittedChange=clone(change);entry.undoData={id,before:clone(before||null),after};entry.diffData=clone(entry.undoData);entry.sessionName=session.name;staged.push(entry);
    }
    if(staged.length){persistLocalJournalNow(session);globalThis.toastr?.info(staged.length+' proposed memory change(s) await approval.');}
    return staged;
}
export function applyMemoryProposal(entry) {
    const session=getCurrentSession(),data=entry.undoData;
    if(!getChangeJournal(session).includes(entry)||entry.status!=='pending'||!data)throw new Error("사용할 수 없는 제안입니다.");
    if(data.kind==='batch'){
        const current=Object.fromEntries(data.ids.map(id=>[id,getMemories()[id]||null]));
        if(canonical(current)!==canonical(data.before))throw new Error("충돌: 선택한 기억이 바뀌었습니다.");
        if(entry.actor==='ai'&&data.ids.some(id=>getMemories()[id]?.locked))throw new Error("선택한 기억이 잠겨 있습니다.");
        entry.historical={before:clone(data.before),after:clone(data.after)};entry.status='applied';entry.updatedAt=Date.now();entry.history.push({id:genMemoryId(),status:'applied',timestamp:Date.now()});persistLocalJournalNow(session);
        for(const id of data.ids){if(data.after[id])getMemories()[id]=clone(data.after[id]);else delete getMemories()[id];}saveSettings();updateMemoryDot();return;
    }
    if(canonical(getMemories()[data.id]||null)!==canonical(data.before))throw new Error("충돌: 제안 이후 기억이 바뀌었습니다. 새 제안을 검토하세요.");
    if(getMemories()[data.id]?.locked)throw new Error("AI 변경을 적용하려면 먼저 기억의 잠금을 해제하세요.");
    const after=clone(data.after);if(after?.temporary&&!data.before){after.expiryChat=memoryClockKey();after.expiresAtCount=memoryClock()+after.ttlMessages;}
    entry.undoData.after=clone(after);entry.historical={before:clone(data.before),after:clone(after)};entry.status='applied';entry.updatedAt=Date.now();entry.history.push({id:genMemoryId(),status:'applied',timestamp:Date.now()});persistLocalJournalNow(session);
    if(after)getMemories()[data.id]=after;else delete getMemories()[data.id];saveSettings();updateMemoryDot();
}
export function undoMemoryProposal(data) {
    if(data?.kind==='batch'){
        if(canonical(Object.fromEntries(data.ids.map(id=>[id,getMemories()[id]||null])))!==canonical(data.after))return {status:'conflict',reason:"통합할 기억 중 하나가 바뀌었습니다."};
        for(const id of data.ids){if(data.before[id])getMemories()[id]=clone(data.before[id]);else delete getMemories()[id];}saveSettings();updateMemoryDot();return {status:'undone'};
    }
    if(!data||canonical(getMemories()[data.id]||null)!==canonical(data.after))return {status:'conflict',reason:"이 변경 기록 밖에서 기억이 바뀌었습니다."};
    if(data.before)getMemories()[data.id]=clone(data.before);else delete getMemories()[data.id];saveSettings();updateMemoryDot();return {status:'undone'};
}
export async function consolidateMemories(ids) {
    const activation=getSessionActivationToken(),identity=getChatStorageIdentity();
    const selected=ids.map(id=>getMemories()[id]).filter(Boolean);if(selected.length<2)throw new Error("기억을 두 개 이상 선택하세요.");
    if(selected.some(memory=>memory.locked))throw new Error("통합하기 전에 선택한 기억의 잠금을 해제하세요.");
    const first=selected[0],scopeKey=memory=>JSON.stringify([memory.scope,memory.scope!=='global'&&memory.charId,['chat','session'].includes(memory.scope)&&memory.chatId,memory.scope==='session'&&memory.sessionId,memory.temporary,memory.expiryChat,memory.expiresAtCount]);
    if(selected.some(memory=>scopeKey(memory)!==scopeKey(first)))throw new Error("같은 범위, 소유자, 임시 유지 기간의 기억만 통합할 수 있습니다.");
    const facts=[...new Set(selected.flatMap(memory=>memory.value.split('\n')).map(line=>line.trim()).filter(Boolean))].join('\n');
    const view=modal('scp-memory-consolidation',"기억 통합 검토",{isCurrent:()=>activation===getSessionActivationToken()&&identity===getChatStorageIdentity()}),text=el('textarea',null,'scp-sp-textarea');text.rows=12;text.value=facts;
    const snapshots=selected.map(clone);view.body.append(el('p',"중복되지 않은 줄은 모두 유지됩니다. 원래 기억을 대체하기 전에 합친 내용을 검토하세요."),text,action("통합",()=>{
        if(!text.value.trim())throw new Error("합친 기억은 비워둘 수 없습니다.");
        if(snapshots.some(memory=>canonical(memory)!==canonical(getMemories()[memory.id])))throw new Error("선택한 기억이 바뀌었습니다. 통합창을 다시 여세요.");
        const entry=stageMemoryConsolidation({ids:selected.map(memory=>memory.id),reason:"사용자가 검토한 통합",value:text.value},null,'user');
        if(entry)applyMemoryProposal(entry);view.close();openMemoryManager();
    }));
}
export function renderProposedMemoryChanges(container,sourceMessageId) {
    container.querySelectorAll('.scp-memory-pending').forEach(card=>card.remove());
    const session=getCurrentSession(),activation=getSessionActivationToken(),identity=getChatStorageIdentity();
    const current=()=>session===getCurrentSession()&&activation===getSessionActivationToken()&&identity===getChatStorageIdentity();
    const entries=getChangeJournal(session).filter(entry=>entry.source==='memory'&&entry.status==='pending'&&(!sourceMessageId||entry.sourceMessageId===sourceMessageId));
    for(const entry of entries){
        const card=el('article',null,'scp-x-card scp-memory-pending scp-lb-proposal-card');card.dataset.memoryProposal=entry.id;
        card._scpContextCheck=current;
        const next=entry.undoData.kind==='batch'?Object.values(entry.undoData.after).find(Boolean):entry.undoData.after,text=el('textarea',null,'scp-sp-textarea');text.rows=4;text.value=next?.value||'';
        const source=next||entry.undoData.before||{};card.dataset.memoryScope=source.scope||'';card.dataset.memorySearch=[entry.target,entry.preview,source.key,source.value,source.scope].join(' ').toLocaleLowerCase();
        card.append(el('strong',"기억 변경 제안 · "+entry.target),el('small',entry.preview),el('div',(next||entry.undoData.before)?.scope+' scope'));
        if(next){const key=input(next.key);card.append(field("열쇠",key),field("값",text));
            const saveDraft=()=>{if(!current()||entry.status!=='pending')return;next.key=key.value;next.value=text.value;entry.updatedAt=Date.now();persistLocalJournalNow(session);};
            key.addEventListener('change',saveDraft);text.addEventListener('change',saveDraft);
            let draftTimer;const queueDraft=()=>{clearTimeout(draftTimer);draftTimer=setTimeout(saveDraft,180);};
            key.addEventListener('input',queueDraft);text.addEventListener('input',queueDraft);
        }
        const controls=el('div',null,'scp-x-toolbar');controls.append(action("변경 비교",()=>openTextDiffModal(entry.target,JSON.stringify(entry.undoData.before,null,2),JSON.stringify(entry.undoData.after,null,2))),action("적용",()=>{if(next&&(!next.value.trim()||!next.key.trim()))throw new Error("제목과 내용은 필수입니다.");applyMemoryProposal(entry);card.remove();}),action("거절",()=>{entry.status='rejected';entry.updatedAt=Date.now();entry.history.push({id:genMemoryId(),status:'rejected',timestamp:Date.now()});persistLocalJournalNow(session);card.remove();}));card.append(controls);container.append(card);
    }
    return entries.length;
}
export async function openMemoryManager({focusId,pendingOnly=false}={}) {
    expireTemporaryMemories();
    const activation=getSessionActivationToken(), identity=getChatStorageIdentity();
    const view=modal('scp-memory-manager',"기억 매니저",{wide:true,animate:true,isCurrent:()=>activation===getSessionActivationToken()&&identity===getChatStorageIdentity()});
    const search=input('','search');search.placeholder="기억, 캐릭터 또는 세션 검색…";search.setAttribute('aria-label',"기억 검색");
    const scopes=multiSelectDropdown("범위",[['global',"전체"],['character',"캐릭터"],['chat',"RP 채팅"],['session',"코파일럿 세션"]],{allLabel:"모든 범위"});
    const states=multiSelectDropdown("상태",[['locked',"잠김"],['temporary',"임시"],['permanent',"영구"],['pending',"대기 중인 제안"]],{selected:pendingOnly?['pending']:['locked','temporary','permanent'],allLabel:"모든 상태"});
    const availability=select([['all',"모든 연결 대상"],['current',"현재 컨텍스트에서 사용 중"],['disabled',"꺼진 기억"]],'all');availability.setAttribute('aria-label',"기억 사용 범위");
    const toolbar=el('div',null,'scp-x-toolbar scp-memory-toolbar'),summary=el('div',null,'scp-memory-summary'),list=el('div',null,'scp-memory-groups'),checked=new Set();
    const consolidate=action("선택한 기억 통합",async()=>{await consolidateMemories([...checked]);checked.clear();render();});
    consolidate.disabled=true;consolidate.title="범위와 유지 기간이 같은 기억을 두 개 이상 선택하세요.";
    toolbar.append(search,scopes.element,states.element,availability,action("기억 추가",()=>editMemoryDialog().then(render)),consolidate);
    view.body.append(el('p',"기억할 만한 정보를 모아두는 공간입니다. 기억은 연결된 대상별로 묶입니다.",'scp-x-intro'),summary,toolbar,list);
    const render=()=>{
        list.replaceChildren();
        const allMemories=Object.values(getMemories()),activeIds=new Set(getVisibleMemories().map(memory=>memory.id));
        summary.textContent=allMemories.length+' saved · '+activeIds.size+' active here · '+allMemories.filter(memory=>memory.locked).length+' locked';
        for(const id of checked)if(!getMemories()[id])checked.delete(id);
        consolidate.disabled=checked.size<2;
        const selectedScopes=scopes.getSelected(),selectedStates=states.getSelected(),query=search.value.toLocaleLowerCase().trim(),groups=new Map();let shown=0;
        if(selectedStates.has('pending')){
            const pending=el('section',null,'scp-memory-pending-group');renderProposedMemoryChanges(pending);
            for(const card of pending.querySelectorAll('.scp-memory-pending'))if(!selectedScopes.has(card.dataset.memoryScope)||!card.dataset.memorySearch?.includes(query))card.remove();
            if(pending.querySelector('.scp-memory-pending')){pending.prepend(el('h3',"대기 중인 제안"));list.append(pending);}
        }
        const order=['global','character','chat','session'];
        for(const memory of allMemories.sort((a,b)=>order.indexOf(a.scope)-order.indexOf(b.scope)||(b.updatedAt||b.createdAt||0)-(a.updatedAt||a.createdAt||0))){
            const stateMatch=(memory.locked&&selectedStates.has('locked'))||(memory.temporary&&selectedStates.has('temporary'))||(!memory.temporary&&selectedStates.has('permanent'));
            if(!selectedScopes.has(memory.scope)||!stateMatch||!JSON.stringify(memory).toLocaleLowerCase().includes(query))continue;
            if(availability.value==='current'&&!activeIds.has(memory.id)||availability.value==='disabled'&&!memory.disabled)continue;
            const attachment=memory.scope==='global'?"모든 캐릭터와 채팅":[memory.charName||memory.charId||"알 수 없는 캐릭터",['chat','session'].includes(memory.scope)?memory.chatName||memory.chatId||"알 수 없는 채팅":'',memory.scope==='session'?memory.sessionName||memory.sessionId||"알 수 없는 세션":''].filter(Boolean).join(' / ');
            const groupKey=JSON.stringify([memory.scope,memory.scope==='global'?'':memory.charId,['chat','session'].includes(memory.scope)?memory.chatId:'',memory.scope==='session'?memory.sessionId:'']);
            if(!groups.has(groupKey)){
                const section=el('section',null,'scp-memory-group'),heading=el('div',null,'scp-memory-group-heading'),count=el('span','0','scp-memory-group-count');
                section.dataset.scope=memory.scope;
                heading.append(el('span',({global:"전체",character:"캐릭터",chat:"RP 채팅",session:"코파일럿 세션"})[memory.scope]||memory.scope,'scp-memory-scope'),el('strong',attachment),count);
                section.append(heading);list.append(section);groups.set(groupKey,{section,count,total:0});
            }
            const group=groups.get(groupKey);group.count.textContent=String(++group.total);shown++;
            const card=el('article',null,'scp-x-card scp-memory-card'+(memory.locked?' scp-memory-locked':'')+(memory.disabled?' scp-memory-disabled':'')),controls=el('div',null,'scp-x-toolbar scp-memory-card-actions');card.dataset.memoryId=memory.id;
            const box=input('','checkbox');box.checked=checked.has(memory.id);box.setAttribute('aria-label',"선택: "+memory.key);
            box.addEventListener('change',()=>{box.checked?checked.add(memory.id):checked.delete(memory.id);consolidate.disabled=checked.size<2;view.status.textContent=shown+' saved memories shown · '+checked.size+' selected';});
            controls.append(box,toggle("잠김",memory.locked,value=>{updateMemory(memory.id,memory.key,memory.value,{patch:{locked:value}});render();}),toggle("활성화",!memory.disabled,value=>{updateMemory(memory.id,memory.key,memory.value,{patch:{disabled:!value}});render();}),action("수정",()=>editMemoryDialog(memory.id).then(render)),action("이력",async()=>{(await import('./feature-journal-history.js')).openJournalHistory({objectId:memory.id});}),action("삭제",async()=>{if(await showCustomDialog({type:'confirm',title:"기억을 삭제할까요?",message:memory.key})){deleteMemory(memory.id);render();}}));
            const heading=el('div',null,'scp-memory-card-heading');heading.append(el('strong',memory.key),el('span',memory.disabled?"비활성화":activeIds.has(memory.id)?"여기서 사용 중":"다른 컨텍스트",'scp-memory-state'));
            card.append(heading,el('div',memory.value,'scp-memory-content'),el('small',(memory.updatedAt?"수정: ":"생성: ")+new Date(memory.updatedAt||memory.createdAt||0).toLocaleString()+' · '+(memory.actor==='ai'?"코파일럿이 저장":"사용자가 저장"),'scp-x-muted'));
            if(memory.temporary)card.append(el('div',memory.expiryChat===memoryClockKey()?"임시 · "+Math.max(0,memory.expiresAtCount-memoryClock())+' roleplay messages remaining':"임시 · 원본 채팅의 메시지 수에 따라 만료",'scp-memory-expiry'));
            const lifetimeDetails=el('details',null,'scp-memory-lifetime');lifetimeDetails.append(el('summary',"유지 기간 설정"));
            const lifetime=input(memory.temporary?memory.ttlMessages||1:'','number');lifetime.min='1';lifetime.setAttribute('aria-label',"RP 메시지 수 기준 유지 기간");lifetime.placeholder="RP 메시지 수";
            lifetimeDetails.append(lifetime,action("임시 유지 기간 설정",()=>{const ttl=Number(lifetime.value);if(!Number.isInteger(ttl)||ttl<1)throw new Error("1 이상의 정수를 입력하세요.");if(memory.scope!=='global'&&memory.charId!==getBindingKey().charId||['chat','session'].includes(memory.scope)&&memory.chatId!==getBindingKey().chatId)throw new Error("유지 기간을 바꾸려면 원래 채팅을 여세요.");updateMemory(memory.id,memory.key,memory.value,{patch:{temporary:true,ttlMessages:ttl,expiryChat:memoryClockKey(),expiresAtCount:memoryClock()+ttl}});render();}));
            if(memory.temporary)lifetimeDetails.append(action("영구 보관",()=>{updateMemory(memory.id,memory.key,memory.value,{patch:{temporary:false,ttlMessages:null,expiryChat:null,expiresAtCount:null}});render();}));card.append(lifetimeDetails);
            if(memory.sourceMessageId)controls.append(action("출처",async()=>{const session=(await import('../session.js')).getChatBucket().sessions.find(s=>s.id===memory.sessionId);if(!session)throw new Error("원본 세션을 사용할 수 없습니다.");view.close();await (await import('./feature-session-organizer.js')).showSession(session,memory.sourceMessageId);}));
            card.append(controls);group.section.append(card);
        }
        if(!list.childNodes.length)list.append(el('p',selectedStates.has('pending')&&selectedStates.size===1?"조건에 맞는 대기 중인 제안이 없습니다.":"조건에 맞는 기억이 없습니다. 기억을 추가하거나 다른 검색어를 사용하세요.",'scp-x-empty'));
        view.status.textContent=shown+' saved memories shown'+(checked.size?' · '+checked.size+' selected':'');
        if(focusId){const id=focusId;focusId=null;requestAnimationFrame(()=>[...list.querySelectorAll('[data-memory-id]')].find(node=>node.dataset.memoryId===id)?.scrollIntoView({block:'center'}));}
    };
    search.addEventListener('input',render);availability.addEventListener('change',render);scopes.onChange(render);states.onChange(render);render();return view;
}

export function stageMemoryConsolidation(change,sourceMessageId,actor='ai') {
    const session=getCurrentSession(),visible=getVisibleMemories();
    const selected=Array.isArray(change.ids)?change.ids.map(id=>getMemories()[id]).filter(Boolean):visible.filter(memory=>memory.scope===(change.scope||'character')&&(change.keys||[]).includes(memory.key));
    if(selected.length<2)return null;
    if(selected.some(memory=>memory.locked))throw new Error("잠긴 기억은 통합할 수 없습니다. 먼저 잠금을 해제하세요.");
    const first=selected[0],scopeKey=memory=>canonical([memory.scope,memory.scope!=='global'&&memory.charId,['chat','session'].includes(memory.scope)&&memory.chatId,memory.scope==='session'&&memory.sessionId,!!memory.temporary,memory.expiryChat,memory.expiresAtCount]);
    if(selected.some(memory=>scopeKey(memory)!==scopeKey(first)))throw new Error("같은 범위, 소유자, 유지 기간의 기억만 통합할 수 있습니다.");
    const id='memory_merge_'+promptHash(canonical([session.id,sourceMessageId,selected.map(memory=>[memory.id,memory.updatedAt||memory.createdAt]),change.value]));
    const existing=getChangeJournal(session).find(entry=>entry.id===id);if(existing)return existing.status==='pending'?existing:null;
    const before=Object.fromEntries(selected.map(memory=>[memory.id,clone(memory)])),after=Object.fromEntries(selected.map(memory=>[memory.id,null]));
    after[first.id]={...clone(first),value:actor==='user'?change.value:[...new Set(selected.flatMap(memory=>memory.value.split('\n')).map(line=>line.trim()).filter(Boolean))].join('\n'),updatedAt:Date.now(),actor,consolidatedFrom:selected.map(memory=>memory.id)};
    const entry=recordChangeProposalEvent(session,{id,source:'memory',sourceMessageId:sourceMessageId||'',target:"기억 통합 / "+first.key,preview:change.reason||"고유한 내용을 보존하면서 중복 사실 합치기",reversible:true});
    entry.actor=actor;entry.objectId=first.id;entry.undoData={kind:'batch',ids:selected.map(memory=>memory.id),before,after};entry.diffData=clone(entry.undoData);entry.sessionName=session.name;persistLocalJournalNow(session);return entry;
}
