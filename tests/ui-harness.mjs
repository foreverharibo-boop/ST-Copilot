export { getSettings } from '../src/session.js';
export { buildThemeEditor, updateSettingsUI, setupSettingsHandlers, setupSettingsPanelListeners, syncSPFromSettings, openSettingsPanel } from '../src/ui/ui-settings.js';
export { restoreWindowState, setGhostMode, toggleGhostMode, applyCustomTheme, applyWindowBackground } from '../src/ui/ui-window.js';
export { renderQuickPromptsBar, setupChangelogListeners } from '../src/ui/ui-widgets.js';
export { setupExpansion } from '../src/features/feature-expansion.js';
export { showCustomDialog } from '../src/utils/util-dom.js';
export { renderStatsPane } from '../src/features/feature-stats.js';
export { canvasThemeResolver, observeHostTheme } from '../src/ui/ui-theme.js';
export { actionAppearance } from '../src/ui/ui-icons.js';

export { initChatBucket, getChatBucket, getActiveSession, getSessionRecoveryStatus, commitBucketChanges, setActiveSession, saveSessionsToMetadata, captureChatStorageBinding, previewJournalCleanup, cleanupCompletedJournal, deleteUnusedSessionFile, isSessionFileProtected, readSessionFile } from '../src/session.js';
export { openJournalCleanup, runOrphanCleanup } from '../src/features/feature-storage-cleanup.js';

export { setupDepthClickEdit } from '../src/ui/ui-chat.js';
export { applyChatChanges, inspectChatProposal, previewChatUndo, undoChatProposal } from '../src/features/feature-chatedit-engine.js';
export { getChatStorageIdentity, getChangeJournal, recordChangeProposalEvent, claimChangeProposalOperations, releaseChangeProposalOperation, prepareChangeProposalEvent, transitionChangeProposalEvent } from '../src/session.js';
