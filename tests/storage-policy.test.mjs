import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compactCompletedJournal } from '../src/features/feature-storage-policy.js';
const row = (overrides = {}) => ({ id: 'old', source: 'character', status: 'applied', updatedAt: 10,
    target: '캐릭터', preview: '수정', reversible: true, history: [], undoData: { before: '이전', after: '현재' }, ...overrides });
test('cleanup drops only requested old snapshots and keeps decision identities', () => {
    const rows = [row(), row({ id: 'new', updatedAt: 50 }), row({ id: 'book', source: 'lorebook' })];
    const before = structuredClone(rows);
    const plan = compactCompletedJournal(rows, { source: 'character', before: 30 });
    assert.equal(plan.count, 1);assert.deepEqual(rows, before);
    assert.equal(plan.entries[0].id, 'old');assert.equal(plan.entries[0].status, 'applied');
    assert.equal(plan.entries[0].undoData, undefined);assert.equal(plan.entries[0].readOnly, true);
    assert.deepEqual(plan.entries.slice(1), rows.slice(1));
    assert.equal(compactCompletedJournal(plan.entries, { before: 30 }).count, 0);
});
test('pending, failed, uncertain and in-flight operations retain their recovery data', () => {
    const rows = [{ status:'pending' }, {status:'failed'}, {applyPending:true}, {undoPending:true},
        {replayPending:true}, {outcomeUnconfirmed:true}, {persistence:'unconfirmed'}, {manualApplyRequested:true}].map(row);
    assert.equal(compactCompletedJournal(rows, {source:'all'}).count, 0);
    assert.deepEqual(compactCompletedJournal(rows, {source:'all'}).entries, rows);
});
