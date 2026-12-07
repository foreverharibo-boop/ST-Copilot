import assert from 'node:assert/strict';
import test from 'node:test';
import { beginChatTargetSnapshot, finishChatTargetSnapshot, inspectChatTargetSnapshot, planChatTargetUndo, rollbackChatTargetUndo } from '../src/features/feature-chat-snapshots.js';
const msg = (id, mes = `message ${id}`) => ({ mes, send_date: id, extra: { preserved: true }, swipes: [mes], is_user: false });
const complete = (snap, messages) => finishChatTargetSnapshot(snap, messages, 'chat');
const reverse = data => ({ ...data, before: data.after, after: data.before });

test('a 3,000-message chat stores only selected messages, preserving their full metadata', () => {
    const chat = Array.from({ length: 3000 }, (_, i) => msg(i, 'unrelated-' + i + '-'.repeat(5000)));
    chat[2984] = msg(2984, 'old sentence');
    const snapshot = beginChatTargetSnapshot(chat, [2984], 'chat');
    chat[2984].mes = 'new sentence';
    const data = complete(snapshot, chat);
    assert(JSON.stringify(data).length < 1000);
    assert(!JSON.stringify(data).includes('unrelated-'));
    assert.equal(snapshot.data.after, null, 'the durable before-image is never mutated in place');
    assert.deepEqual(data.before.targets[0].message.swipes, ['old sentence']);
    const plan = planChatTargetUndo(data, chat, 'chat');
    assert.equal(plan.messages[2984].mes, 'old sentence');
    assert.equal(plan.messages[2983], chat[2983]);
    assert.equal(chat[2984].mes, 'new sentence', 'preview is read-only');
});

test('edit undo/redo preserves unrelated edits and later appends after serialization', () => {
    const chat = [msg(1), msg(2), msg(3)];
    const snap = beginChatTargetSnapshot(chat, [1], 'chat');
    chat[1].mes = 'edited';
    const data = JSON.parse(JSON.stringify(complete(snap, chat)));
    chat[0].mes = 'independent edit'; chat.push(msg(4));
    const undo = planChatTargetUndo(data, chat, 'chat');
    assert.equal(undo.messages[0].mes, 'independent edit');
    assert.equal(undo.messages[3], chat[3]);
    assert.equal(inspectChatTargetSnapshot(data, undo.messages, 'chat'), 'before');
    const redo = planChatTargetUndo(reverse(data), undo.messages, 'chat');
    assert.equal(redo.messages[1].mes, 'edited');
    chat.unshift(msg(0));
    assert.equal(planChatTargetUndo(data, chat, 'chat').messages[2].mes, 'message 2');
});

test('changed, missing, ambiguous and malformed targets never produce an undo plan', () => {
    const chat = [msg(1), msg(2)];
    const snap = beginChatTargetSnapshot(chat, [1], 'chat'); chat[1].mes = 'edited';
    const data = complete(snap, chat);
    for (const current of [[msg(1)], [msg(1), msg(2, 'newer edit')], [msg(1), structuredClone(chat[1]), structuredClone(chat[1])]]) {
        assert.equal(inspectChatTargetSnapshot(data, current, 'chat'), 'conflict');
        assert.throws(() => planChatTargetUndo(data, current, 'chat'));
    }
    assert.equal(inspectChatTargetSnapshot({ ...data, mode: 'future' }, chat, 'chat'), 'unavailable');
    const invalid = structuredClone(data); invalid.before.targets.push(invalid.before.targets[0]);
    assert.equal(inspectChatTargetSnapshot(invalid, chat, 'chat'), 'unavailable');
    assert.equal(inspectChatTargetSnapshot(data, chat, 'renamed'), 'conflict');
});

test('delete undo/redo stores only deleted messages and guards unrelated content', () => {
    const chat = Array.from({ length: 8 }, (_, i) => msg(i));
    const original = structuredClone(chat);
    const snap = beginChatTargetSnapshot(chat, [1, 2, 6], 'chat', true);
    for (const i of [6, 2, 1]) chat.splice(i, 1);
    const data = JSON.parse(JSON.stringify(complete(snap, chat)));
    assert.equal(data.before.targets.length, 3); assert.equal(data.after.targets.length, 0);
    assert(!JSON.stringify(data).includes('message 7'));
    const undo = planChatTargetUndo(data, chat, 'chat');
    assert.deepEqual(undo.messages, original);
    assert.deepEqual(planChatTargetUndo(reverse(data), undo.messages, 'chat').messages, chat);
    chat[0].extra.preserved = false;
    assert.equal(inspectChatTargetSnapshot(data, chat, 'chat'), 'conflict');
});

test('insert and partial deletion remain reversible without storing adjacent messages', () => {
    for (const insertAt of [0, 1, 3]) {
        const chat = [msg(0), msg(1), msg(2)], original = structuredClone(chat);
        const snap = beginChatTargetSnapshot(chat, [], 'chat', true), added = msg(100);
        chat.splice(insertAt, 0, added); snap.refs.push(added);
        const data = complete(snap, chat);
        assert.equal(data.before.targets.length, 0); assert.equal(data.after.targets.length, 1);
        assert.deepEqual(planChatTargetUndo(data, chat, 'chat').messages, original);
        assert.deepEqual(planChatTargetUndo(reverse(data), original, 'chat').messages, chat);
        chat.push(msg(200)); assert.throws(() => planChatTargetUndo(data, chat, 'chat'));
    }
    const chat = [msg(0), msg(1), msg(2)];
    const snap = beginChatTargetSnapshot(chat, [0, 2], 'chat', true);
    chat.splice(2, 1); // The later target failed to save; only one deletion reached the host.
    const data = complete(snap, chat);
    assert.deepEqual(planChatTargetUndo(data, chat, 'chat').messages, [msg(0), msg(1), msg(2)]);
});

test('structural outcome rejects concurrent edits and works without Web Crypto', () => {
    const chat = [msg(0), msg(1)];
    const snap = beginChatTargetSnapshot(chat, [1], 'chat', true);
    chat.pop(); chat[0].mes = 'concurrent';
    assert.throws(() => complete(snap, chat));
    assert.equal(snap.data.after, null);
});

test('rollback restores own writes only and preserves concurrent mutations', () => {
    const chat = [msg(0), msg(1), msg(2)];
    const snap = beginChatTargetSnapshot(chat, [1], 'chat'); chat[1].mes = 'edited';
    const data = complete(snap, chat), previous = [...chat], plan = planChatTargetUndo(data, chat, 'chat');
    chat[1] = plan.replacements[0].replacement; chat.push(msg(3));
    rollbackChatTargetUndo(plan, previous, chat, data, 'chat');
    assert.equal(chat[1].mes, 'edited'); assert.equal(chat.length, 4);
    const again = planChatTargetUndo(data, chat, 'chat'); chat[1] = again.replacements[0].replacement;
    chat[1].mes = 'concurrent';
    rollbackChatTargetUndo(again, [...previous, chat[3]], chat, data, 'chat');
    assert.equal(chat[1].mes, 'concurrent');
});
