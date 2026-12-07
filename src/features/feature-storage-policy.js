/** Preserve decision identities so old proposal cards cannot be applied again. */
export function compactCompletedJournal(entries, { source = 'character', before = Infinity } = {}) {
    let count = 0;
    const result = entries.map(entry => {
        if (!['applied', 'undone', 'rejected'].includes(entry.status) || entry.cleanedAt ||
            entry.applyPending || entry.undoPending || entry.replayPending || entry.outcomeUnconfirmed ||
            (entry.persistence && entry.persistence !== 'confirmed') || entry.manualApplyRequested ||
            (source !== 'all' && entry.source !== source) ||
            (before !== Infinity && !(Number(entry.updatedAt || entry.createdAt) < before))) return entry;
        if (!['undoData', 'diffData', 'historical', 'submittedChange'].some(key => entry[key] !== undefined)) return entry;
        const next = { ...entry, reversible: false, readOnly: true, cleanedAt: Date.now(), updatedAt: Date.now(),
            reason: '사용자가 이전 내용 보관을 정리했습니다. 이 작업은 되돌릴 수 없습니다.' };
        for (const key of ['undoData', 'diffData', 'historical', 'submittedChange']) delete next[key];
        count++;
        return next;
    });
    return { entries: result, count };
}
