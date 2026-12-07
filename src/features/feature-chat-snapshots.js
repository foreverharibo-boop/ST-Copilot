import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';

export const CHAT_TARGET_FORMAT = 'chat-targets-v1';
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const clone = value => structuredClone(value);

// Structural edits need a whole-chat conflict guard, not a whole-chat backup.
// Stream one message at a time into SHA-256; works on HTTP origins without SubtleCrypto.
function remainderHash(messages, targets) {
    const omitted = new Set(targets.map(target => target.index));
    const hash = sha256.create();
    for (let i = 0; i < messages.length; i++) {
        if (omitted.has(i)) continue;
        const bytes = utf8ToBytes(JSON.stringify(messages[i]));
        hash.update(utf8ToBytes(bytes.length + ':'));
        hash.update(bytes);
    }
    return bytesToHex(hash.digest());
}

function side(messages, refs, name, structural) {
    const targets = refs.flatMap((message, slot) => {
        const index = messages.indexOf(message);
        if (index < 0) {
            if (!structural) throw new Error('수정 대상 메시지가 이동하거나 교체되어 결과를 확인할 수 없습니다. 변경 기록을 확인하세요.');
            return [];
        }
        return [{ slot, index, message: clone(message) }];
    });
    return { name, targets, ...(structural ? { total: messages.length, remainderHash: remainderHash(messages, targets) } : {}) };
}

export function beginChatTargetSnapshot(messages, indices, name, structural = false) {
    if (!Array.isArray(messages) || indices.some(i => !Number.isInteger(i) || i < 0 || i >= messages.length)) throw new Error('수정 대상 메시지 번호가 올바르지 않습니다.');
    const refs = [...new Set(indices)].map(i => messages[i]);
    const data = { format: CHAT_TARGET_FORMAT, mode: structural ? 'splice' : 'edit', before: side(messages, refs, name, structural), after: null };
    return { data, refs };
}

export function finishChatTargetSnapshot(snapshot, messages, name) {
    const { data, refs } = snapshot;
    const after = side(messages, refs, name, data.mode === 'splice');
    // Do not attribute unrelated concurrent edits to this operation or make them undoable.
    if (name !== data.before.name || (data.mode === 'splice' && after.remainderHash !== data.before.remainderHash)) {
        throw new Error('저장하는 동안 다른 채팅 내용도 바뀌어 결과를 확정하지 못했습니다. 변경 기록을 확인하세요.');
    }
    return { ...data, after };
}

function validSide(value, structural) {
    if (!value || !Object.hasOwn(value, 'name') || !Array.isArray(value.targets)) return false;
    const slots = new Set(), indices = new Set();
    for (const t of value.targets) {
        if (!t || !Number.isInteger(t.slot) || t.slot < 0 || slots.has(t.slot) || !Number.isInteger(t.index) || t.index < 0 || indices.has(t.index) || !t.message || typeof t.message !== 'object' || Array.isArray(t.message)) return false;
        slots.add(t.slot); indices.add(t.index);
    }
    return !structural || (Number.isInteger(value.total) && value.total >= 0 && value.targets.every(t => t.index < value.total) && /^[a-f0-9]{64}$/.test(value.remainderHash));
}

export function isValidChatTargetSnapshot(data) {
    if (data?.format !== CHAT_TARGET_FORMAT || !['edit', 'splice'].includes(data.mode) || !validSide(data.before, data.mode === 'splice')) return false;
    if (data.after == null) return true;
    if (!validSide(data.after, data.mode === 'splice')) return false;
    if (data.before.name !== data.after.name) return false;
    if (data.mode === 'splice') return data.before.remainderHash === data.after.remainderHash && data.before.total - data.before.targets.length === data.after.total - data.after.targets.length;
    return data.before.targets.length === data.after.targets.length && data.before.targets.every(t => data.after.targets.some(a => a.slot === t.slot));
}

function locateTargets(targets, messages) {
    const wanted = new Map();
    const positions = new Map(targets.map(t => [t.slot, []]));
    for (const target of targets) {
        const text = JSON.stringify(target.message);
        if (!wanted.has(text)) wanted.set(text, []);
        wanted.get(text).push(target.slot);
    }
    messages.forEach((message, index) => {
        for (const slot of wanted.get(JSON.stringify(message)) || []) positions.get(slot).push(index);
    });
    if ([...positions.values()].some(indices => indices.length !== 1)) return null;
    const indices = [...positions.values()].map(list => list[0]);
    if (new Set(indices).size !== indices.length) return null;
    return new Map([...positions].map(([slot, indices]) => [slot, indices[0]]));
}

export function chatTargetSideMatches(data, value, messages, name) {
    if (!isValidChatTargetSnapshot(data) || !value || !Array.isArray(messages) || value.name !== name) return false;
    if (data.mode === 'edit') return locateTargets(value.targets, messages) !== null;
    return messages.length === value.total && value.targets.every(t => same(messages[t.index], t.message)) && remainderHash(messages, value.targets) === value.remainderHash;
}

export function inspectChatTargetSnapshot(data, messages, name) {
    if (!isValidChatTargetSnapshot(data)) return 'unavailable';
    return chatTargetSideMatches(data, data.after, messages, name) ? 'after'
        : chatTargetSideMatches(data, data.before, messages, name) ? 'before' : 'conflict';
}

// Returns a plan without touching live messages. Untargeted objects retain their identity.
export function planChatTargetUndo(data, messages, name) {
    if (!data?.after || inspectChatTargetSnapshot(data, messages, name) !== 'after') throw new Error('채팅 대상이 바뀌었습니다. 이후 변경을 보호하기 위해 되돌리기를 막았습니다.');
    let result;
    const replacements = [];
    if (data.mode === 'edit') {
        result = [...messages];
        const positions = locateTargets(data.after.targets, messages);
        for (const target of data.before.targets) {
            const index = positions.get(target.slot), replacement = clone(target.message);
            replacements.push({ index, previous: messages[index], replacement, expected: JSON.stringify(replacement) });
            result[index] = replacement;
        }
    } else {
        const removed = new Set(data.after.targets.map(t => t.index));
        result = messages.filter((_, index) => !removed.has(index));
        for (const target of [...data.before.targets].sort((a, b) => a.index - b.index)) result.splice(target.index, 0, clone(target.message));
    }
    if (!chatTargetSideMatches(data, data.before, result, data.before.name)) throw new Error('이 기록의 복구 위치를 안전하게 확인할 수 없습니다.');
    return { messages: result, name: data.before.name, replacements };
}

export function rollbackChatTargetUndo(plan, previous, messages, data, name) {
    if (data.mode === 'edit') {
        for (const change of plan.replacements) {
            const index = messages.indexOf(change.replacement);
            if (index >= 0 && JSON.stringify(messages[index]) === change.expected) messages[index] = change.previous;
        }
    } else if (messages.length === plan.messages.length && messages.every((message, i) => message === plan.messages[i]) && chatTargetSideMatches(data, data.before, messages, name)) {
        messages.splice(0, messages.length, ...previous);
    }
}
