import assert from 'node:assert/strict';

export async function runStorageScenarios(page) {
    const result = await page.evaluate(async () => {
        const originalFetch = window.fetch;
        const id = 'copilot_sess_fixture.json';
        const journal = { id:'j1',source:'character',status:'applied',target:'설명',preview:'수정',
            reversible:true,createdAt:1,updatedAt:1,history:[],undoData:{before:'이전 시트',after:'현재 시트'},historical:{before:'이전 시트',after:'현재 시트'} };
        const payload = { _version:4, file_id:id, owner:{type:'character',id:'fixture.png'}, chat_id_reference:'fixture',
            updated_at:1, bucket:{activeSessionId:'s1',sessions:[
                {id:'s1',name:'첫 세션',messages:[{id:'m1',role:'user',content:'보존할 대화'}],changeJournal:[journal]},
                {id:'s2',name:'둘째 세션',messages:[{id:'m2',role:'assistant',content:'다른 대화'}]},
            ]} };
        const disk = new Map([[id,structuredClone(payload)]]);
        let uploads=0,deletes=0,failUpload=false;
        window.fetch = async (url, options = {}) => {
            if (url === '/api/files/upload') {
                uploads++;
                if (failUpload) return new Response('{}',{status:500});
                const body=JSON.parse(options.body);
                disk.set(body.name,JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(body.data), c=>c.charCodeAt(0)))));
                return Response.json({path:'/user/files/'+body.name});
            }
            if (url === '/api/files/delete') { const name=JSON.parse(options.body).path.split('/').pop();disk.delete(name);deletes++;return Response.json({}); }
            if (String(url).startsWith('/user/files/')) {
                const item=disk.get(decodeURIComponent(String(url).split('/').pop()));
                return item ? Response.json(item) : new Response('',{status:404});
            }
            if (String(url).startsWith('/api/chats/')) return Response.json([{file_name:'fixture.jsonl',avatar:'fixture.png',chat_metadata:ctx.chatMetadata}]);
            return originalFetch(url,options);
        };
        Object.assign(ctx,{chatId:'fixture',characterId:0,characters:[{avatar:'fixture.png',name:'Fixture'}],
            chatMetadata:{st_copilot:{format:'v4',file_id:id,chat_id:'fixture'}},getRequestHeaders:()=>({}),saveMetadata:async()=>{}});
        await app.initChatBucket();
        if (!app.getActiveSession(false)) throw new Error('Fixture failed to load: '+JSON.stringify(app.getSessionRecoveryStatus()));
        await app.commitBucketChanges(true);
        const same=uploads;
        app.setActiveSession('s2');
        await new Promise(resolve=>setTimeout(resolve,1150));
        const switched=uploads;
        app.setActiveSession('s1');
        const session=app.getActiveSession(false);
        session.messages[0].content='보존할 수정 대화';
        await Promise.all([app.commitBucketChanges(true),app.commitBucketChanges(true),app.commitBucketChanges(true)]);
        const changed=uploads;
        const heldJournalEntry=session.changeJournal[0];
        const plan=app.previewJournalCleanup({source:'character',before:Infinity});
        const binding={...app.captureChatStorageBinding(),sessionId:'s1'};
        const cleaned=await app.cleanupCompletedJournal({source:'character',before:Infinity},binding,plan.expected);
        const saved=structuredClone(disk.get(id));
        const protectedDelete=await app.deleteUnusedSessionFile(id,saved);
        const loose='copilot_sess_unused.json';const loosePayload={...structuredClone(payload),file_id:loose};disk.set(loose,loosePayload);
        const stale=structuredClone(loosePayload);disk.get(loose).updated_at=2;
        const staleDelete=await app.deleteUnusedSessionFile(loose,stale);
        const validDelete=await app.deleteUnusedSessionFile(loose,structuredClone(disk.get(loose)));
        // A changed confirmation target must not clean a different active session.
        app.setActiveSession('s2');let switchedCleanupBlocked=false;
        try { await app.cleanupCompletedJournal({source:'all'},binding,plan.expected); } catch { switchedCleanupBlocked=true; }
        app.setActiveSession('s1');
        // Insecure LAN origins have no SubtleCrypto; exact fallback comparison still deduplicates.
        const cryptoDescriptor=Object.getOwnPropertyDescriptor(Crypto.prototype,'subtle');
        Object.defineProperty(Crypto.prototype,'subtle',{configurable:true,get:()=>undefined});
        session.messages[0].reasoning='HTTP 환경 저장';const beforeFallback=uploads;
        await app.commitBucketChanges(true);await app.commitBucketChanges(true);
        const fallbackUploads=uploads-beforeFallback;
        if(cryptoDescriptor)Object.defineProperty(Crypto.prototype,'subtle',cryptoDescriptor);
        // A temporary session really is removed and its deletion must reach disk.
        app.getChatBucket().sessions.find(s=>s.id==='s2').isTemporary=true;
        app.setActiveSession('s2');await app.commitBucketChanges(true);
        const beforeTemp=uploads;app.setActiveSession('s1');
        await new Promise(resolve=>setTimeout(resolve,1150));
        const temporarySaved=uploads>beforeTemp && disk.get(id).bucket.sessions.length===1;
        session.messages[0].content='저장 실패해도 남아야 할 초안';failUpload=true;
        const failed=await app.commitBucketChanges(true);
        const recovery=app.getSessionRecoveryStatus();
        const draftRetained=session.messages[0].content;
        window.storageTestState={disk,session,id};
        window.openCleanupForTest=()=>app.openJournalCleanup();
        return {same,switched,changed,cleaned,saved,protectedDelete,staleDelete,validDelete,deletes,switchedCleanupBlocked,failed,recovery,draftRetained,fallbackUploads,temporarySaved,heldUndoCleared:heldJournalEntry.readOnly && !heldJournalEntry.undoData};
    });
    assert.equal(result.same,0,'unchanged loaded files must not be uploaded');
    assert.equal(result.switched,0,'switching normal sessions must not rewrite conversations');
    assert.equal(result.changed,1,'concurrent equal saves should upload once');
    assert.equal(result.heldUndoCleared,true);
    assert.equal(result.cleaned.count,1);assert.equal(result.cleaned.saved,true);
    assert.equal(result.saved.bucket.sessions[0].messages[0].content,'보존할 수정 대화');
    assert.equal(result.saved.bucket.sessions[1].messages[0].content,'다른 대화');
    assert.equal(result.saved.bucket.sessions[0].changeJournal[0].undoData,undefined);
    assert.equal(result.saved.bucket.sessions[0].changeJournal[0].status,'applied');
    assert.equal(result.protectedDelete,false);assert.equal(result.staleDelete,false);
    assert.equal(result.validDelete,true);assert.equal(result.deletes,1);
    assert.equal(result.fallbackUploads,1);assert.equal(result.temporarySaved,true);
    assert.equal(result.switchedCleanupBlocked,true);assert.equal(result.failed,false);
    assert(result.recovery);assert.equal(result.draftRetained,'저장 실패해도 남아야 할 초안');
    console.log('Storage scenarios passed: dedup, selection, journal cleanup, deletion guards, failed-save draft retention.');
}
