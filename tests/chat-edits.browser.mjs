import assert from 'node:assert/strict';

export async function runChatEditScenarios(page) {
    const result = await page.evaluate(async () => {
        const originalFetch = window.fetch, originalChat = ctx.chat, originalSave = ctx.saveChat;
        const originalCommand = ctx.executeSlashCommandsWithOptions, originalName = ctx.chatMetadata.name;
        const disk = storageTestState.disk, file = storageTestState.id;
        window.fetch = async (url, options) => {
            if (url === '/api/files/upload') {
                const body = JSON.parse(options.body);
                disk.set(body.name, JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(body.data), c => c.charCodeAt(0)))));
                return Response.json({ path: '/user/files/' + body.name });
            }
            return originalFetch(url, options);
        };
        await app.commitBucketChanges(true);
        const session = app.getActiveSession(false);
        let writes = 0, failSave = false, midSave = null;
        ctx.saveChat = async () => { writes++; if (midSave) await midSave(); if (failSave) throw new Error('simulated host failure'); };
        ctx.chatMetadata.name = 'Snapshot fixture';
        const msg = (n, text = `message ${n}`) => ({ mes: text, name: 'Fixture', send_date: n, is_user: false, extra: { keep: n }, swipes: [text] });
        const legacy = { identity: JSON.parse(app.getChatStorageIdentity()).slice(0, 3), before: { name: ctx.chatMetadata.name, messages: [msg(0), msg(1)] }, after: { name: ctx.chatMetadata.name, messages: [msg(0), msg(1, 'legacy edit')] } };
        let serial = 0;
        const register = change => {
            change.proposalId = 'chat-test-' + (++serial);
            app.recordChangeProposalEvent(session, { id: change.proposalId, source: 'chat-edit', sourceMessageId: 'fixture-msg', target: 'fixture', preview: 'fixture' });
            if (!app.claimChangeProposalOperations(session, [{ proposalId: change.proposalId, owner: change }])) throw new Error('claim failed');
            return change;
        };
        const run = async change => {
            register(change);
            try {
                if (!await app.prepareChangeProposalEvent(session, change.proposalId, { applyPending: true, operationOwner: change, submittedChange: change })) throw new Error('intent failed');
                const outcomes = await app.applyChatChanges([change], null, { journaled: true, deferReport: true });
                const data = structuredClone(app.getChangeJournal(session).find(e => e.id === change.proposalId).undoData);
                await app.transitionChangeProposalEvent(session, change.proposalId, outcomes.some(x => x.outcome) ? 'failed' : 'applied', { operationOwner: change });
                return { data, outcomes };
            } finally { app.releaseChangeProposalOperation(session, change.proposalId, change); }
        };
        const checks = {};
        const nativeSet = Storage.prototype.setItem;
        let blocked = false, failOutcome = null;
        const cryptoDescriptor = Object.getOwnPropertyDescriptor(Crypto.prototype, 'subtle');
        Storage.prototype.setItem = function(key, value) {
            if (String(key).startsWith('st-copilot:journal:') && (String(value).length > 250000 || (blocked && String(value).includes('"undoData"')))) throw new DOMException('Fixture quota', 'QuotaExceededError');
            if (failOutcome && String(key).startsWith('st-copilot:journal:') && JSON.parse(value).entries.some(e => e.id === failOutcome && e.undoData?.after)) throw new DOMException('Outcome fixture quota', 'QuotaExceededError');
            return nativeSet.call(this, key, value);
        };
        try {
            ctx.chat = Array.from({ length: 3000 }, (_, i) => msg(i, `large-${i}-` + 'x'.repeat(2500)));
            ctx.chat[2984] = msg(2984, 'the old sentence');
            const edited = await run({ action: 'replace', msg_index: 2984, patches: [{ search: 'old', replace: 'new' }] });
            checks.targetChanged = ctx.chat[2984].mes === 'the new sentence';
            checks.bytes = JSON.stringify(edited.data).length;
            checks.targets = [edited.data.before.targets.length, edited.data.after.targets.length];
            checks.inspectAfterReload = app.inspectChatProposal(JSON.parse(JSON.stringify(edited.data)));
            await app.commitBucketChanges(true);
            checks.fileHasCompact = disk.get(file).bucket.sessions[0].changeJournal.some(e => e.id === 'chat-test-1' && e.undoData?.format === 'chat-targets-v1');
            ctx.chat[0].mes = 'independent'; ctx.chat.push(msg(3000));
            const undo = await app.undoChatProposal(edited.data);
            checks.undo = undo.status; checks.unrelatedPreserved = ctx.chat[0].mes === 'independent' && ctx.chat.length === 3001;
            const redo = { ...edited.data, before: edited.data.after, after: edited.data.before };
            checks.redo = (await app.undoChatProposal(redo)).status;
            ctx.chat[2984].mes = 'a later edit'; const count = writes;
            checks.conflict = (await app.undoChatProposal(edited.data)).status;
            checks.conflictNoWrite = count === writes;

            // Old full snapshots remain byte-for-byte intact and use the old adapter.
            const preserved = JSON.stringify(legacy); ctx.chat = structuredClone(legacy.after.messages); ctx.chat.push(msg(2));
            checks.legacy = (await app.undoChatProposal(legacy)).status;
            checks.legacyAppend = ctx.chat.length === 3 && ctx.chat[1].mes === 'message 1';
            checks.legacyUnchanged = preserved === JSON.stringify(legacy);

            ctx.chat = [msg(0), msg(1), msg(2), msg(3)];
            const multi = await run({ action: 'append', msg_indices: [0, 2], content: ' plus' });
            checks.multiTargets = multi.data.before.targets.length;
            checks.multiUndo = (await app.undoChatProposal(multi.data)).status;
            const bulk = await run({ action: 'bulk_replace', replacements: [{ search: 'message 1', replace: 'replaced' }] });
            checks.bulkTargets = bulk.data.before.targets.map(t => t.index);
            checks.bulkUndo = (await app.undoChatProposal(bulk.data)).status;
            const regex = await run({ action: 'regex', regex: '/message [23]/g', replace: 'regex result' });
            checks.regexTargets = regex.data.before.targets.map(t => t.index);
            checks.regexUndo = (await app.undoChatProposal(regex.data)).status;
            ctx.executeSlashCommandsWithOptions = async command => {
                const match = command.match(/^\/(hide|unhide) (\d+)-(\d+)$/);
                for (let i = +match[2]; i <= +match[3]; i++) ctx.chat[i].is_system = match[1] === 'hide';
                await ctx.saveChat();
            };
            const hidden = await run({ action: 'hide', msg_indices: [1, 2] });
            checks.hideUndo = (await app.undoChatProposal(hidden.data)).status;
            Object.defineProperty(Crypto.prototype, 'subtle', { configurable: true, get: () => undefined });
            const deleted = await run({ action: 'delete', msg_indices: [1, 3] });
            checks.deleteTargets = [deleted.data.before.targets.length, deleted.data.after.targets.length];
            checks.deleteUndo = (await app.undoChatProposal(deleted.data)).status;
            const added = await run({ action: 'add', msg_index: 1, content: 'new message', role: 'assistant' });
            checks.addTargets = [added.data.before.targets.length, added.data.after.targets.length];
            checks.addUndo = (await app.undoChatProposal(added.data)).status;
            if (cryptoDescriptor) Object.defineProperty(Crypto.prototype, 'subtle', cryptoDescriptor);

            const legacySplice = { identity: legacy.identity, before: { messages: [msg(0),msg(1),msg(2)], name: ctx.chatMetadata.name }, after: { messages: [msg(0),msg(2)], name: ctx.chatMetadata.name } };
            ctx.chat = structuredClone(legacySplice.after.messages);
            checks.legacyDeleteUndo = (await app.undoChatProposal(legacySplice)).status;
            checks.legacyDeleteRestored = ctx.chat[1].mes === 'message 1';

            // No save is attempted when the compact before-image cannot be stored.
            const failing = register({ action: 'overwrite', msg_index: 1, content: 'must not apply' });
            const oldText = ctx.chat[1].mes, beforeWrites = writes;
            blocked = true;
            try { await app.applyChatChanges([failing], null, { journaled: true, deferReport: true }); } catch (e) { checks.preSaveFailure = /복구 사본/.test(e.message); }
            blocked = false; app.releaseChangeProposalOperation(session, failing.proposalId, failing);
            checks.preSaveProtected = ctx.chat[1].mes === oldText && writes === beforeWrites;

            // A failed host save restores memory and is explicitly marked uncertain.
            failSave = true;
            const failed = await run({ action: 'overwrite', msg_index: 1, content: 'failed write' });
            checks.hostFailure = failed.outcomes[0]?.outcome;
            checks.hostRollback = ctx.chat[1].mes === oldText;
            failSave = false;
            const toUndo = await run({ action: 'overwrite', msg_index: 1, content: 'saved edit' });
            failSave = true;
            checks.undoSaveFailure = (await app.undoChatProposal(toUndo.data)).status;
            checks.undoRollback = ctx.chat[1].mes === 'saved edit';
            failSave = false;
            // Preserve the durable before-image if recording the outcome fails after a host save.
            const outcomeFail = register({ action: 'overwrite', msg_index: 1, content: 'host saved but journal failed' });
            failOutcome = outcomeFail.proposalId;
            try { await app.applyChatChanges([outcomeFail], null, { journaled: true, deferReport: true }); } catch (e) { checks.outcomeFailure = /결과의 기록/.test(e.message); }
            failOutcome = null;
            const outcomeEntry = app.getChangeJournal(session).find(e => e.id === outcomeFail.proposalId);
            checks.beforeImageRetained = outcomeEntry.undoData.after === null && outcomeEntry.undoData.before.targets[0].message.mes === 'saved edit';
            checks.outcomeNotRetried = ctx.chat[1].mes === 'host saved but journal failed';
            app.releaseChangeProposalOperation(session, outcomeFail.proposalId, outcomeFail);

            // A partial multi-edit can be undone without rewriting its unaffected neighbors.
            let partialSaves = 0; midSave = () => { if (++partialSaves === 2) throw new Error('second target failed'); };
            const partial = await run({ action: 'append', msg_indices: [0,2], content: ' partial' });
            checks.partial = partial.outcomes[0]?.outcome;
            midSave = null;
            checks.partialUndo = (await app.undoChatProposal(partial.data)).status;
            // Concurrent changes after a write must not become this operation's undo data.
            midSave = () => { ctx.chat[1].mes = 'concurrent third value'; };
            try { await run({ action: 'overwrite', msg_index: 1, content: 'own value' }); } catch (e) { checks.concurrentBlocked = /다시 바뀌어/.test(e.message); }
            checks.concurrentPreserved = ctx.chat[1].mes === 'concurrent third value';
        } finally {
            if (cryptoDescriptor) Object.defineProperty(Crypto.prototype, 'subtle', cryptoDescriptor);
            Storage.prototype.setItem = nativeSet; ctx.chat = originalChat; ctx.saveChat = originalSave;
            ctx.executeSlashCommandsWithOptions = originalCommand; ctx.chatMetadata.name = originalName;
            window.fetch = originalFetch;
        }
        return checks;
    });
    assert.equal(result.targetChanged, true); assert(result.bytes < 1500); assert.deepEqual(result.targets, [1, 1]);
    assert.equal(result.inspectAfterReload, 'after'); assert.equal(result.fileHasCompact, true);
    for (const name of ['undo', 'redo', 'legacy', 'multiUndo', 'bulkUndo', 'regexUndo', 'hideUndo', 'deleteUndo', 'addUndo', 'legacyDeleteUndo', 'partialUndo']) assert.equal(result[name], 'undone', name);
    for (const name of ['unrelatedPreserved','conflictNoWrite','legacyAppend','legacyUnchanged','preSaveFailure','preSaveProtected','hostRollback','undoRollback','concurrentBlocked','concurrentPreserved','legacyDeleteRestored','outcomeFailure','beforeImageRetained','outcomeNotRetried']) assert.equal(result[name], true, name);
    assert.equal(result.conflict, 'conflict'); assert.equal(result.multiTargets, 2);
    assert.deepEqual(result.bulkTargets, [1]); assert.deepEqual(result.regexTargets, [2,3]);
    assert.deepEqual(result.deleteTargets, [2,0]); assert.deepEqual(result.addTargets, [0,1]);
    assert.equal(result.partial, 'uncertain'); assert.equal(result.hostFailure, 'uncertain'); assert.equal(result.undoSaveFailure, 'unconfirmed');
    console.log('Chat-edit scenarios passed:', JSON.stringify(result));
}
