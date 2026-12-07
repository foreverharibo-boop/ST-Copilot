import { setupSettingDescriptions, updateSettingDescriptions } from './ui-setting-descriptions.js';
import { setupExtensionSettingsTabs } from './ui-extension-settings.js';
import { CHANGELOG, THEME_PRESETS, THEME_VAR_DEFS, THEME_CSS_MAP, EXT_DISPLAY, DEFAULT_SYSTEM_PROMPT, DEFAULT_CHAR_EDIT_DIRECTIVE, DEFAULT_LB_MANAGE_PROMPT, DEFAULT_CHAT_EDIT_DIRECTIVE, TOOL_DEFINITIONS, DEFAULT_TOOLS_PROMPT, DEFAULT_MEMORY_PROMPT, I, DEFAULT_QP_ICON, getQPIconLabel, renderQPIcon } from '../constants.js';
import { mountSupporters } from '../features/feature-supporters.js';
import { companionExpressionIcon } from './ui-companion-controls.js';
import { companionArtwork, aboutArtwork } from './ui-artwork.js';
import { state } from '../state.js';
import { DEFAULT_CONTEXT_ACKNOWLEDGEMENT, getSettings, saveSettings, getEffectiveSettings, setSessionOverride, clearAllSessionOverrides, getBindingKey, hasSessionOverrides, saveSessionsToMetadata, getCurrentSession, getSessionOverrides, getChatBucket, initChatBucket, captureChatStorageBinding, isChatStorageBindingCurrent, getSessionActivationToken, isActiveSessionReady } from '../session.js';
import { showCustomDialog, escHtml } from '../utils/util-dom.js';
import { applyCustomTheme, bringWindowToFront } from './ui-window.js';
import { showColorPicker } from '../utils/util-colorpicker.js';
import { _dbgAdd } from '../utils/util-debug.js';
import { DEFAULT_PROMPT_EDITING_INSTRUCTIONS } from '../features/feature-prompt-defaults.js';
import { modal, el, action } from './ui-expansion.js';
import { copyText } from '../utils/util-dom.js';
import { renderDiffSplit } from '../utils/util-diff.js';
import { defaultPromptRevision, markDefaultPromptSeen } from '../features/feature-default-prompt-versions.js';

function setupDefaultPromptPreviews() {
    const prompts = [
        ['reset-prompt',"시스템 프롬프트",DEFAULT_SYSTEM_PROMPT],
        ['reset-char-edit-prompt',"캐릭터 수정",DEFAULT_CHAR_EDIT_DIRECTIVE],
        ['reset-lb-prompt',"로어북 수정",DEFAULT_LB_MANAGE_PROMPT],
        ['reset-chat-edit-prompt',"채팅 수정",DEFAULT_CHAT_EDIT_DIRECTIVE],
        ['reset-memory-prompt',"기억 관리 지시문",DEFAULT_MEMORY_PROMPT],
        ['reset-prompt-editing',"프롬프트 수정 지시문",DEFAULT_PROMPT_EDITING_INSTRUCTIONS],
        ['tools-reset',"도구 지시문",DEFAULT_TOOLS_PROMPT],
        ['reset-context-ack',"컨텍스트 확인 메시지",DEFAULT_CONTEXT_ACKNOWLEDGEMENT],
    ];
    const settings = getSettings();
    let changed = false;
    for (const [suffix, title, text] of prompts) {
        const result = defaultPromptRevision(settings, suffix, text);
        changed ||= result.changed;
        const { revision } = result;
        for (const prefix of ['scp-', 'scp-sp-']) {
            const reset = document.getElementById(prefix + suffix);
            if (!reset || reset.parentElement.querySelector(`[data-preview-for="${prefix + suffix}"]`)) continue;
            const preview = action("기본값 미리보기", () => {
                const view = modal('scp-default-prompt-preview', "기본값 · " + title, { wide: true, animate: true });
                view.body.append(el('p', "이전 기본값과 현재 기본값을 비교합니다. 기본값으로 되돌리기를 선택하기 전까지 저장한 프롬프트는 유지됩니다.", 'scp-x-intro'));
                const diff = el('div', null, 'scp-default-prompt-diff');
                diff.innerHTML = renderDiffSplit(revision.previous, revision.current);
                const headings = diff.querySelectorAll('th');
                if (headings[0]) headings[0].textContent = "이전 기본값";
                if (headings[1]) headings[1].textContent = "현재 기본값";
                view.body.append(diff, action("기본값 복사", () => copyText(text)));
                markDefaultPromptSeen(settings, suffix);
                saveSettings();
                document.querySelectorAll('[data-default-prompt]').forEach(button => {
                    if (button.dataset.defaultPrompt !== suffix) return;
                    button.querySelector('.scp-default-update')?.remove();
                    button.setAttribute('aria-label', "기본값 미리보기 · " + title);
                });
            }, 'scp-action-btn scp-default-prompt-preview');
            preview.prepend(Object.assign(document.createElement('i'), { className: 'fa-regular fa-eye' }));
            preview.dataset.previewFor = prefix + suffix;
            preview.dataset.defaultPrompt = suffix;
            preview.setAttribute('aria-label', "기본값 미리보기 · " + title + (!revision.seen ? ' · Updated default available' : ''));
            if (!revision.seen) {
                const badge = el('span', "업데이트됨", 'scp-default-update');
                badge.title = "내장 기본값이 바뀌었습니다. 변경 비교에서 새 내용을 확인하세요.";
                preview.append(badge);
            }
            reset.before(preview);
        }
    }
    if (changed) saveSettings();
}

// ─── Settings Registry ────────────────────────────────────────────────────────
//
// FIELDS:
//   key             — key in the settings object
//   stId            — element id in the ST-drawer (null if none)
//   spId            — element id in the overlay (null if none)
//   type            — 'checkbox' | 'input' | 'textarea' | 'select' | 'slider'
//   toVal           — transforms el.value before saving (optional)
//   fromSetting     — s => val, how to read from settings for display (optional)
//   stValId/spValId — ID of the display span for sliders
//   valFmt          — v => string, formatting for slider values
//   onChange        — (val) => void, side effect after saving
//   updCtx          — update token counter
//   profileKey      — include in configuration profiles

const _SETTINGS_DEF = [
    // ── General ──────────────────────────────────────────────────────────────
    { key: 'enabled', stId: 'scp-enabled', spId: 'scp-sp-enabled', type: 'checkbox',
      onChange: val => {
          const btn = document.getElementById('scp-wand-btn');
          if (btn) btn.style.display = val ? '' : 'none';
          if (!val) import('./ui-window.js').then(m => m.hideWindow());
          import('./ui-window.js').then(m => {
              m.updateIconVisibility(document.getElementById('scp-dock-icon'));
              m.setupHotkey();
          });
      }
    },
    { key: 'hotkeyEnabled',        stId: 'scp-hotkey-enabled',        spId: 'scp-sp-hotkey-enabled',        type: 'checkbox' },
    { key: 'hotkey',               stId: 'scp-hotkey',                spId: 'scp-sp-hotkey',                type: 'input',
      onChange: () => import('./ui-window.js').then(m => m.setupHotkey()) },
    { key: 'commandPaletteHotkeyEnabled', stId: 'scp-palette-hotkey-enabled', spId: 'scp-sp-palette-hotkey-enabled', type: 'checkbox' },
    { key: 'commandPaletteHotkey', stId: 'scp-palette-hotkey', spId: 'scp-sp-palette-hotkey', type: 'input' },
    { key: 'searchHotkeyEnabled',  stId: 'scp-search-hotkey-enabled', spId: 'scp-sp-search-hotkey-enabled', type: 'checkbox',
      onChange: () => import('./ui-chat.js').then(m => m.setupSearchHotkey()) },
    { key: 'searchHotkey',         stId: 'scp-search-hotkey',         spId: 'scp-sp-search-hotkey',         type: 'input',
      onChange: () => import('./ui-chat.js').then(m => m.setupSearchHotkey()) },
    { key: 'floatingIconPersistent', stId: 'scp-icon-persistent', spId: 'scp-sp-icon-persistent', type: 'checkbox',
      onChange: () => import('./ui-window.js').then(m => m.updateIconVisibility(document.getElementById('scp-dock-icon'))) },
    { key: 'wobbleWindow',   stId: 'scp-wobble-window',  spId: 'scp-sp-wobble-window', type: 'checkbox', fromSetting: s => s.wobbleWindow !== false },
    { key: 'performanceMode', stId: 'scp-perf-mode', spId: 'scp-sp-perf-mode', type: 'checkbox',
      onChange: () => import('./ui-window.js').then(m => m.applyCustomTheme(getSettings().customTheme || THEME_PRESETS.default)) },


    { key: 'showDetailedDescriptions', stId: 'scp-show-descriptions', spId: 'scp-sp-show-descriptions', type: 'checkbox',
      onChange: updateSettingDescriptions },
    { key: 'includeSummaryception', stId: 'scp-include-summaryception', spId: 'scp-sp-include-summaryception', type: 'checkbox', fromSetting: s => s.includeSummaryception !== false },
    { key: 'useAspectEvolutia',    stId: 'scp-use-aspect-evolutia',    spId: 'scp-sp-use-aspect-evolutia',    type: 'checkbox', fromSetting: s => s.useAspectEvolutia !== false },
    { key: 'autoExpandMacros',     stId: 'scp-auto-expand-macros',     spId: 'scp-sp-auto-expand-macros',     type: 'checkbox' },
    { key: 'includeHiddenMessages', stId: 'scp-include-hidden-msgs',   spId: 'scp-sp-include-hidden-msgs',    type: 'checkbox', updCtx: true },
    { key: 'completionSoundOnlyWhenUnfocused', stId: 'scp-sound-unfocused', spId: 'scp-sp-sound-unfocused',  type: 'checkbox' },

    // ── Sliders ───────────────────────────────────────────────────────────────



    // ── Connection ────────────────────────────────────────────────────────────
    { key: 'connectionSource',  stId: 'scp-conn-source',  spId: 'scp-sp-conn-source',  type: 'select', profileKey: true, onChange: _applyConnectionSourceVisibility },
    { key: 'connectionProfileId', stId: 'scp-conn-profile', spId: 'scp-sp-conn-profile', type: 'select', profileKey: true },
    { key: 'customUrl',   stId: 'scp-custom-url',   spId: 'scp-sp-custom-url',   type: 'input', profileKey: true },
    { key: 'customKey',   stId: 'scp-custom-key',   spId: 'scp-sp-custom-key',   type: 'input', profileKey: true },
    { key: 'customModel', stId: 'scp-custom-model', spId: 'scp-sp-custom-model', type: 'input', profileKey: true },
    { key: 'maxTokens',   stId: 'scp-max-tokens',   spId: 'scp-sp-max-tokens',   type: 'input', toVal: Number, profileKey: true },

    // ── Context ───────────────────────────────────────────────────────────────
    { key: 'contextDepth', stId: 'scp-depth-slider', spId: 'scp-sp-depth-slider', type: 'slider', toVal: Number,
      stValId: 'scp-depth-val', spValId: 'scp-sp-depth-val', updCtx: true, profileKey: true },
    { key: 'contextAcknowledgementEnabled', stId: null, spId: 'scp-sp-context-ack-enabled', type: 'checkbox', updCtx: true, profileKey: true,
      onChange: () => _resetOvElToEffective('contextAcknowledgementEnabled') },
    { key: 'contextAcknowledgementText', stId: null, spId: 'scp-sp-context-ack-text', type: 'textarea', updCtx: true, profileKey: true,
      onChange: () => _resetOvElToEffective('contextAcknowledgementText') },
    { key: 'localHistoryLimit',   stId: 'scp-history-limit',    spId: 'scp-sp-history-limit',    type: 'input',    toVal: Number, updCtx: true, profileKey: true },
    { key: 'includeUserPersonality', stId: 'scp-include-persona', spId: 'scp-sp-include-persona', type: 'checkbox', updCtx: true, profileKey: true },
    { key: 'includeAlternateSwipes', stId: 'scp-include-alt-swipes', spId: 'scp-sp-include-alt-swipes', type: 'checkbox', updCtx: true, profileKey: true },
    { key: 'applyRegexToContext', stId: 'scp-apply-regex', spId: 'scp-sp-apply-regex', type: 'checkbox', updCtx: true, profileKey: true },
    { key: 'reasoningTrimStrings', stId: 'scp-reasoning-trim', spId: 'scp-sp-reasoning-trim', type: 'textarea', profileKey: true },

    { key: 'includeSystemPrompt', stId: 'scp-import-default', spId: 'scp-sp-import-default', type: 'checkbox', profileKey: true, updCtx: true },
    { key: 'nativePromptProposals', stId: 'scp-native-proposals', spId: 'scp-sp-native-proposals', type: 'checkbox', profileKey: true, updCtx: true },
    { key: 'promptProposalGuidance', stId: 'scp-proposal-guidance', spId: 'scp-sp-proposal-guidance', type: 'textarea', profileKey: true, updCtx: true,
      fromSetting: s => s.promptProposalGuidance || DEFAULT_PROMPT_EDITING_INSTRUCTIONS,
      toVal: v => v.trim() === DEFAULT_PROMPT_EDITING_INSTRUCTIONS.trim() ? '' : v },
    { key: 'requireMemoryApproval', stId: 'scp-memory-approval', spId: 'scp-sp-memory-approval', type: 'checkbox', updCtx: true },

    // ── Prompts ───────────────────────────────────────────────────────────────
    { key: 'systemPrompt', stId: 'scp-sysprompt', spId: 'scp-sp-sysprompt', type: 'textarea', updCtx: true, profileKey: true,
      fromSetting: s => s.systemPrompt || DEFAULT_SYSTEM_PROMPT,
      toVal: v => v.trim() === DEFAULT_SYSTEM_PROMPT.trim() ? '' : v },

    // ── Character Edit ────────────────────────────────────────────────────────
    { key: 'charEditAIEnabled', stId: 'scp-char-edit-enabled', spId: 'scp-sp-char-edit-enabled', type: 'checkbox', updCtx: true, profileKey: true },
    { key: 'charEditPrompt', stId: 'scp-char-edit-prompt', spId: 'scp-sp-char-edit-prompt', type: 'textarea', updCtx: true, profileKey: true,
      fromSetting: s => s.charEditPrompt || DEFAULT_CHAR_EDIT_DIRECTIVE.trim(),
      toVal: v => v.trim() === DEFAULT_CHAR_EDIT_DIRECTIVE.trim() ? '' : v },

    // ── Lorebook ──────────────────────────────────────────────────────────────
    { key: 'lorebookAIManageEnabled', stId: 'scp-lb-ai-enabled-st', spId: 'scp-sp-lb-ai-enabled', type: 'checkbox', profileKey: true },
    { key: 'lorebookAutoKeyword', stId: 'scp-lb-auto-kw-st', spId: 'scp-sp-lb-auto-kw', type: 'checkbox', profileKey: true,
      onChange: () => {
          const s = getSettings();
          import('../features/feature-lorebook-engine.js').then(async m => {
              await m.buildLorebookContextBlock(s);
              import('../features/feature-lorebook-ui.js').then(ui => {
                  ui.updateLBFooterInfo();
                  if (state.lbActiveBook) ui.renderEntryList(state.lbActiveBook, state.lbSearchQuery);
              });
          });
      }
    },
    { key: 'lorebookManagePrompt', stId: 'scp-lb-manage-prompt', spId: 'scp-sp-lb-manage-prompt', type: 'textarea', profileKey: true,
      fromSetting: s => s.lorebookManagePrompt || DEFAULT_LB_MANAGE_PROMPT,
      toVal: v => v.trim() === DEFAULT_LB_MANAGE_PROMPT.trim() ? '' : v },
    { key: 'lorebookSTScanDepth',     stId: 'scp-lb-st-scan-depth',      spId: 'scp-sp-lb-st-scan-depth',      type: 'input', toVal: Number, profileKey: true },
    { key: 'lorebookCopilotScanDepth', stId: 'scp-lb-copilot-scan-depth', spId: 'scp-sp-lb-copilot-scan-depth', type: 'input', toVal: Number, profileKey: true },

    // ── Chat Edit ─────────────────────────────────────────────────────────────
    { key: 'chatEditAIEnabled', stId: 'scp-chat-edit-enabled-st', spId: 'scp-sp-chat-edit-enabled', type: 'checkbox', updCtx: true, profileKey: true },
    { key: 'chatEditPrompt', stId: 'scp-chat-edit-prompt-st', spId: 'scp-sp-chat-edit-prompt', type: 'textarea', updCtx: true, profileKey: true,
      fromSetting: s => s.chatEditPrompt || DEFAULT_CHAT_EDIT_DIRECTIVE.trim(),
      toVal: v => v.trim() === DEFAULT_CHAT_EDIT_DIRECTIVE.trim() ? '' : v },

    // ── Memory ────────────────────────────────────────────────────────────────
    { key: 'memoryEnabled',      stId: 'scp-memory-enabled', spId: 'scp-sp-memory-enabled', type: 'checkbox', updCtx: true },
    { key: 'memoryInject',       stId: 'scp-memory-inject',  spId: 'scp-sp-memory-inject',  type: 'checkbox', updCtx: true },
    { key: 'memoryNotify',       stId: null,                 spId: 'scp-sp-memory-notify',  type: 'checkbox' },
    { key: 'memoryManagePrompt', stId: 'scp-memory-prompt',  spId: 'scp-sp-memory-prompt',  type: 'textarea', updCtx: true,
      fromSetting: s => s.memoryManagePrompt || DEFAULT_MEMORY_PROMPT,
      toVal: v => v.trim() === DEFAULT_MEMORY_PROMPT.trim() ? '' : v },

    // ── Tools ─────────────────────────────────────────────────────────────────
    { key: 'toolsEnabled', stId: 'scp-tools-enabled', spId: 'scp-sp-tools-enabled', type: 'checkbox', updCtx: true },

    // ── Misc ──────────────────────────────────────────────────────────────────
    { key: 'pickerPreviewLines',     stId: 'scp-picker-lines',      spId: 'scp-sp-picker-lines',      type: 'input', toVal: v => parseInt(v) || 1 },
    { key: 'pickerPreviewLastLines', stId: 'scp-picker-last-lines', spId: 'scp-sp-picker-last-lines', type: 'input', toVal: v => parseInt(v) || 0 },
    { key: 'imageAnalysisMode',      stId: 'scp-image-mode',        spId: 'scp-sp-image-mode',        type: 'select' },
];

// charEditFields
const _CE_FIELDS_DEF = [
    { fk: 'creator_notes', stId: 'scp-ce-creator-notes', spId: 'scp-sp-ce-creator-notes', ovId: 'scp-sp-ov-ce-creator-notes' },
    { fk: 'tags',                      stId: 'scp-ce-tags',           spId: 'scp-sp-ce-tags',           ovId: 'scp-sp-ov-ce-tags' },
    { fk: 'description',               stId: 'scp-ce-description',    spId: 'scp-sp-ce-description',    ovId: 'scp-sp-ov-ce-description' },
    { fk: 'personality',               stId: 'scp-ce-personality',    spId: 'scp-sp-ce-personality',    ovId: 'scp-sp-ov-ce-personality' },
    { fk: 'scenario',                  stId: 'scp-ce-scenario',       spId: 'scp-sp-ce-scenario',       ovId: 'scp-sp-ov-ce-scenario' },
    { fk: 'first_mes',                 stId: 'scp-ce-first-mes',      spId: 'scp-sp-ce-first-mes',      ovId: 'scp-sp-ov-ce-first-mes' },
    { fk: 'mes_example',               stId: 'scp-ce-mes-example',    spId: 'scp-sp-ce-mes-example',    ovId: 'scp-sp-ov-ce-mes-example' },
    { fk: 'authors_note',              stId: 'scp-ce-authors-note',   spId: 'scp-sp-ce-authors-note',   ovId: 'scp-sp-ov-ce-authors-note' },
    { fk: 'system_prompt',             stId: 'scp-ce-system-prompt',  spId: 'scp-sp-ce-system-prompt',  ovId: 'scp-sp-ov-ce-system-prompt' },
    { fk: 'post_history_instructions', stId: 'scp-ce-post-history',   spId: 'scp-sp-ce-post-history',   ovId: 'scp-sp-ov-ce-post-history' },
    { fk: 'alternate_greetings',       stId: 'scp-ce-alt-greetings',  spId: 'scp-sp-ce-alt-greetings',  ovId: 'scp-sp-ov-ce-alt-greetings', altGreetingPicker: true },
];

// Acknowledgement overrides stay explicit until the user clears them, even when they match global settings.
const _EXPLICIT_OVERRIDE_KEYS = new Set([
    'contextAcknowledgementEnabled', 'contextAcknowledgementText',
    'systemPrompt', 'charEditPrompt', 'lorebookManagePrompt', 'chatEditPrompt', 'promptProposalGuidance',
]);

// Mapping override keys to elements (for the override reset button)
const _OV_EL_MAP = {
    contextDepth: ['scp-sp-ov-depth-slider', 'scp-sp-ov-depth-val'],
    contextAcknowledgementEnabled: ['scp-sp-ov-context-ack-enabled'],
    contextAcknowledgementText: ['scp-sp-ov-context-ack-text'],
    maxTokens: ['scp-sp-ov-max-tokens'],           localHistoryLimit: ['scp-sp-ov-history-limit'],
    reasoningTrimStrings: ['scp-sp-ov-reasoning-trim'], systemPrompt: ['scp-sp-ov-sysprompt'],
    connectionSource: ['scp-sp-ov-conn-source'],   customUrl: ['scp-sp-ov-custom-url'],
    customKey: ['scp-sp-ov-custom-key'],           customModel: ['scp-sp-ov-custom-model'],
    connectionProfileId: ['scp-sp-ov-conn-profile'],
    includeUserPersonality: ['scp-sp-ov-include-persona'],
    includeAlternateSwipes: ['scp-sp-ov-include-alt-swipes'], applyRegexToContext: ['scp-sp-ov-apply-regex'],
    charEditAIEnabled: ['scp-sp-ov-char-edit-enabled'], charEditPrompt: ['scp-sp-ov-char-edit-prompt'],
    lorebookAIManageEnabled: ['scp-sp-ov-lb-ai-enabled'], lorebookManagePrompt: ['scp-sp-ov-lb-manage-prompt'],
    lorebookAutoKeyword: ['scp-sp-ov-lb-auto-kw'], chatEditAIEnabled: ['scp-sp-ov-chat-edit-enabled'],
    chatEditPrompt: ['scp-sp-ov-chat-edit-prompt'],
    includeSystemPrompt: ['scp-sp-ov-import-default'],
    nativePromptProposals: ['scp-sp-ov-native-proposals'],
    promptProposalGuidance: ['scp-sp-ov-proposal-guidance'],
    charField_creator_notes: ['scp-sp-ov-ce-creator-notes'],
    charField_tags: ['scp-sp-ov-ce-tags'],                 charField_description: ['scp-sp-ov-ce-description'],
    charField_personality: ['scp-sp-ov-ce-personality'],   charField_scenario: ['scp-sp-ov-ce-scenario'],
    charField_first_mes: ['scp-sp-ov-ce-first-mes'],       charField_mes_example: ['scp-sp-ov-ce-mes-example'],
    charField_authors_note: ['scp-sp-ov-ce-authors-note'], charField_system_prompt: ['scp-sp-ov-ce-system-prompt'],
    charField_post_history_instructions: ['scp-sp-ov-ce-post-history'],
    charField_alternate_greetings: ['scp-sp-ov-ce-alt-greetings'],
    forceStreaming: [],
};

// Profile keys
const _PROFILE_KEYS = [
    ..._SETTINGS_DEF.filter(d => d.profileKey).map(d => d.key),
    'includeAuthorsNote', 'includeCharacterCard', 'stPromptControls'
];

// ─── Configuration Profiles ───────────────────────────────────────────────────

let _profileSnapshot = null;

export function _takeProfileSnapshot() {
    const s = getSettings();
    _profileSnapshot = {};
    for (const k of _PROFILE_KEYS) _profileSnapshot[k] = JSON.stringify(s[k]);
    _profileSnapshot._charEditFields = JSON.stringify(s.charEditFields || {});
}

export function isConfigProfileDirty() {
    if (!_profileSnapshot) return false;
    const s = getSettings();
    for (const k of _PROFILE_KEYS) { if (JSON.stringify(s[k]) !== _profileSnapshot[k]) return true; }
    if (JSON.stringify(s.charEditFields || {}) !== _profileSnapshot._charEditFields) return true;
    return false;
}

export function _markDirty(type) {
    if (type === 'config') state.configDirty = isConfigProfileDirty();
    if (type === 'theme') state.themeDirty = isThemeDirty();
    _updateDirtyDots();
}

export function _clearDirty(type) {
    if (type === 'config') { state.configDirty = false; _takeProfileSnapshot(); }
    if (type === 'theme') state.themeDirty = false;
    _updateDirtyDots();
}

export function _updateDirtyDots() {
    const dot = '<span class="scp-save-dirty-dot"></span>';
    ['scp-profile-save', 'scp-sp-profile-save'].forEach(id => {
        const btn = document.getElementById(id); if (!btn) return;
        btn.querySelectorAll('.scp-save-dirty-dot').forEach(d => d.remove());
        if (state.configDirty) btn.insertAdjacentHTML('beforeend', dot);
    });
    document.querySelectorAll('#scp-theme-save').forEach(btn => {
        btn.querySelectorAll('.scp-save-dirty-dot').forEach(d => d.remove());
        if (state.themeDirty) btn.insertAdjacentHTML('beforeend', dot);
    });
}

export function saveProfile(name) {
    const s = getSettings(); const p = {};
    for (const k of _PROFILE_KEYS) p[k] = k === 'stPromptControls' ? structuredClone(s[k]) : s[k];
    p.charEditFields = JSON.parse(JSON.stringify(s.charEditFields || {}));
    s.profiles[name] = p; s.activeProfile = name; saveSettings();
}

export function loadProfile(name) {
    const s = getSettings(); const p = s.profiles[name]; if (!p) return;
    for (const k of _PROFILE_KEYS) {
        if (k === 'stPromptControls') s[k] = structuredClone(p[k] || {});
        else if (p[k] !== undefined) s[k] = p[k];
    }
    if (p.charEditFields) s.charEditFields = JSON.parse(JSON.stringify(p.charEditFields));
    s.activeProfile = name; saveSettings();
    if (typeof updateSettingsUI === 'function') updateSettingsUI();
    _takeProfileSnapshot(); state.configDirty = false; _updateDirtyDots();
    _pruneMatchingOverrides();
    _resetOvElToEffective('contextAcknowledgementEnabled');
    _resetOvElToEffective('contextAcknowledgementText');
}

export function deleteProfile(name) {
    const s = getSettings(); delete s.profiles[name];
    if (s.activeProfile === name) s.activeProfile = '';
    for (const k in s.profileBindings) { if (s.profileBindings[k] === name) delete s.profileBindings[k]; }
    saveSettings();
}

export function refreshProfilesDropdown() {
    const sel = document.getElementById('scp-profile-select'); if (!sel) return;
    const s = getSettings();
    if (!Object.keys(s.profiles).length) {
        s.profiles['Default'] = { systemPrompt: '', includeSystemPrompt: true, includeAuthorsNote: true, includeCharacterCard: true, includeUserPersonality: true, contextDepth: 15, localHistoryLimit: 50, connectionSource: 'default', connectionProfileId: '', maxTokens: 8200, applyRegexToContext: true };
        s.activeProfile = 'Default'; saveSettings();
    }
    sel.innerHTML = ''; let hasActive = false;
    for (const name of Object.keys(s.profiles)) {
        const opt = document.createElement('option'); opt.value = name; opt.textContent = name;
        if (name === s.activeProfile) { opt.selected = true; hasActive = true; }
        sel.appendChild(opt);
    }
    if (!hasActive && Object.keys(s.profiles).length > 0) { loadProfile(Object.keys(s.profiles)[0]); sel.value = Object.keys(s.profiles)[0]; }
    updateBindingSection();
}

export function updateBindingSection() {
    const sel = document.getElementById('scp-profile-select');
    const section = document.getElementById('scp-binding-section');
    if (!section) return;
    section.style.display = sel?.value ? '' : 'none'; if (!sel?.value) return;
    const s = getSettings(); const { charId, chatId } = getBindingKey();
    document.getElementById('scp-bind-char')?.classList.toggle('active', s.profileBindings[`char_${charId}`] === sel.value);
    document.getElementById('scp-bind-chat')?.classList.toggle('active', s.profileBindings[`chat_${charId}_${chatId}`] === sel.value);
}

export function autoLoadBoundProfile() {
    const s = getSettings(); const { charId, chatId } = getBindingKey();
    const name = s.profileBindings[`chat_${charId}_${chatId}`] || s.profileBindings[`char_${charId}`];
    if (name && s.profiles[name]) { loadProfile(name); const sel = document.getElementById('scp-profile-select'); if (sel) sel.value = name; }
    else if (name && !s.profiles[name]) _dbgAdd('PROFILE_LOAD_BINDING_MISSING', { name });
}

export async function updateProfilesList() {
    const profSel = document.getElementById('scp-conn-profile'); if (!profSel) return;
    const ctx = SillyTavern.getContext(); const s = getSettings(); let currentVal = s.connectionProfileId || '';
    let service = ctx.ConnectionManagerRequestService, profiles = [];
    try { profiles = service?.getSupportedProfiles?.() ?? ctx.extensionSettings?.connectionManager?.profiles ?? []; }
    catch { service = null; }
    if (service?.handleDropdown && (!currentVal || profiles.some(p => p.id === currentVal))) { service.handleDropdown(profSel); if (currentVal && Array.from(profSel.options).some(o => o.value === currentVal)) profSel.value = currentVal; return; }
    profSel.innerHTML = "<option value=\"\">-- 프로필 선택 --</option>";
    if (currentVal && !profiles.some(p => p.id === currentVal)) { const o = document.createElement('option'); o.value = currentVal; o.textContent = "사용할 수 없는 프로필 · 다른 프로필을 선택하세요"; profSel.append(o); }
    profiles.forEach(p => { const o = document.createElement('option'); o.value = p.id; o.textContent = p.name; profSel.appendChild(o); });
    if (Array.from(profSel.options).some(o => o.value === currentVal)) profSel.value = currentVal;
}

export async function updateSPConnProfileList() {
    const selIds = ['scp-sp-conn-profile', 'scp-sp-ov-conn-profile'];
    const s = getSettings(); const eff = getEffectiveSettings();
    const ctx = SillyTavern.getContext(); const service = ctx.ConnectionManagerRequestService;
    let profiles = [];
    try { profiles = service?.getSupportedProfiles?.() ?? ctx.extensionSettings?.connectionManager?.profiles ?? []; } catch {}
    selIds.forEach(sid => {
        const sel = document.getElementById(sid); if (!sel) return;
        const isOv = sid === 'scp-sp-ov-conn-profile';
        let targetVal = isOv ? (eff.connectionProfileId || '') : (s.connectionProfileId || '');
        sel.innerHTML = "<option value=\"\">-- 프로필 선택 --</option>";
        if (targetVal && !profiles.some(p => p.id === targetVal)) { const o = document.createElement('option'); o.value = targetVal; o.textContent = "사용할 수 없는 프로필 · 다른 프로필을 선택하세요"; sel.append(o); }
        profiles.forEach(p => { const o = document.createElement('option'); o.value = p.id; o.textContent = p.name; sel.appendChild(o); });
        if (Array.from(sel.options).some(o => o.value === targetVal)) sel.value = targetVal;
    });
}

export function refreshSPProfilesDropdown() {
    const sel = document.getElementById('scp-sp-profile-select'); if (!sel) return;
    const s = getSettings();
    if (!Object.keys(s.profiles).length) {
        s.profiles['Default'] = { systemPrompt: '', includeSystemPrompt: true, includeAuthorsNote: true, includeCharacterCard: true, includeUserPersonality: true, contextDepth: 15, localHistoryLimit: 50, connectionSource: 'default', connectionProfileId: '', maxTokens: 8200, applyRegexToContext: true };
        s.activeProfile = 'Default'; saveSettings();
    }
    sel.innerHTML = '';
    for (const name of Object.keys(s.profiles)) {
        const opt = document.createElement('option'); opt.value = name; opt.textContent = name;
        if (name === s.activeProfile) opt.selected = true;
        sel.appendChild(opt);
    }
    updateSPBindingSection();
}

export function updateSPBindingSection() {
    const sel = document.getElementById('scp-sp-profile-select');
    const section = document.getElementById('scp-sp-binding-section');
    if (!section) return;
    section.style.display = sel?.value ? '' : 'none'; if (!sel?.value) return;
    const s = getSettings(); const { charId, chatId } = getBindingKey();
    document.getElementById('scp-sp-bind-char')?.classList.toggle('active', s.profileBindings[`char_${charId}`] === sel.value);
    document.getElementById('scp-sp-bind-chat')?.classList.toggle('active', s.profileBindings[`chat_${charId}_${chatId}`] === sel.value);
}

// ─── Theme Editor ─────────────────────────────────────────────────────────────

const _COLOR_KEYS = new Set(['bg','text','textMuted','accent','accentDim','accentBg','headerBg','toolbarBg','msgUserBg','msgAiBg','inputBg','codeBg','danger','success']);

export function isThemeDirty() {
    return false;
}

export function buildThemeEditor(containerOverride) {
    const container = containerOverride || document.getElementById('scp-theme-section');
    if (container) container.textContent = '실리태번 테마의 색상을 자동으로 사용합니다. 창 배경은 항상 불투명하게 표시됩니다.';
}

// ─── Settings Engine ──────────────────────────────────────────────────────────

function _applyConnectionSourceVisibility(val) {
    [['scp-profile-group', 'scp-custom-profile-group'],
     ['scp-sp-global-profile-group', 'scp-sp-custom-profile-group']].forEach(([pId, cId]) => {
        const pEl = document.getElementById(pId); const cEl = document.getElementById(cId);
        if (pEl) pEl.style.display = val === 'profile' ? '' : 'none';
        if (cEl) cEl.style.display = val === 'custom' ? '' : 'none';
    });
    if (val === 'profile') updateSPConnProfileList();
}

function _pruneMatchingOverrides() {
    const s = getSettings(); const bucket = getChatBucket(); let changed = false;

    if (bucket && bucket.sessions) {
        bucket.sessions.forEach(sess => {
            if (!sess.overrides) return;
            for (const key of Object.keys(sess.overrides)) {
                if (_EXPLICIT_OVERRIDE_KEYS.has(key) || key === 'stPromptControls' || key === 'includeSystemPrompt') continue;
                const globalVal = key.startsWith('charField_') ? (s.charEditFields || {})[key.replace('charField_', '')] !== false : s[key];
                const isEqual = typeof globalVal === 'boolean' ? sess.overrides[key] === globalVal : String(sess.overrides[key]) === String(globalVal);
                if (isEqual) { delete sess.overrides[key]; changed = true; }
            }
        });
        if (changed) { saveSessionsToMetadata(); updateSessionOverrideIndicator(); }
    }

    let charChanged = false;
    if (s.charMgrFieldOverrides) {
        for (const charId of Object.keys(s.charMgrFieldOverrides)) {
            const ovs = s.charMgrFieldOverrides[charId];
            for (const key of Object.keys(ovs)) {
                const globalVal = (s.charEditFields || {})[key] !== false;
                if (ovs[key] === globalVal) {
                    delete ovs[key];
                    charChanged = true;
                }
            }
            if (Object.keys(ovs).length === 0) {
                delete s.charMgrFieldOverrides[charId];
            }
        }
    }
    if (charChanged) saveSettings();

    document.querySelectorAll('.scp-char-ov-row').forEach(row => {
        if (typeof row._refreshOverride === 'function') row._refreshOverride();
    });
}

function _readFromSettings(def) {
    const s = getSettings();
    return def.fromSetting ? def.fromSetting(s) : s[def.key];
}

function _writeToEl(el, def, val) {
    if (!el) return;
    if (def.type === 'checkbox') el.checked = !!val;
    else el.value = val ?? '';
}

function _bindSetting(def) {
    const stEl = def.stId ? document.getElementById(def.stId) : null;
    const spEl = def.spId ? document.getElementById(def.spId) : null;
    if (!stEl && !spEl) return;

    const apply = raw => {
        const val = def.toVal ? def.toVal(raw) : raw;
        getSettings()[def.key] = val; saveSettings();
        _markDirty('config'); _pruneMatchingOverrides();
        if (def.onChange) def.onChange(val, getSettings());
        if (def.updCtx) import('./ui-chat.js').then(m => m.updateMsgCount(getCurrentSession()));
        if (['includeSystemPrompt','nativePromptProposals','promptProposalGuidance'].includes(def.key)) import('./ui-prompt-manager.js').then(m => m.refreshPromptManager());
    };

    if (def.type === 'slider') {
        const setDisplayVal = (valId, v) => { const el = document.getElementById(valId); if (el) el.textContent = def.valFmt ? def.valFmt(v) : String(v); };
        stEl?.addEventListener('input', () => setDisplayVal(def.stValId, stEl.value));
        spEl?.addEventListener('input', () => setDisplayVal(def.spValId, spEl.value));
        stEl?.addEventListener('change', () => {
            const v = def.toVal ? def.toVal(stEl.value) : stEl.value;
            _writeToEl(spEl, def, v); setDisplayVal(def.stValId, v); setDisplayVal(def.spValId, v); apply(stEl.value);
        });
        spEl?.addEventListener('change', () => {
            const v = def.toVal ? def.toVal(spEl.value) : spEl.value;
            _writeToEl(stEl, def, v); setDisplayVal(def.stValId, v); setDisplayVal(def.spValId, v); apply(spEl.value);
        });
    } else {
        const ev = (def.type === 'input' || def.type === 'textarea') ? 'input' : 'change';
        stEl?.addEventListener(ev, () => { const raw = def.type === 'checkbox' ? stEl.checked : stEl.value; _writeToEl(spEl, def, raw); apply(raw); });
        spEl?.addEventListener(ev, () => { const raw = def.type === 'checkbox' ? spEl.checked : spEl.value; _writeToEl(stEl, def, raw); apply(raw); });
    }
}

function _bindCeField(ceDef) {
    const stEl = document.getElementById(ceDef.stId);
    const spEl = document.getElementById(ceDef.spId);
    const apply = val => {
        const s = getSettings(); if (!s.charEditFields) s.charEditFields = {};
        s.charEditFields[ceDef.fk] = val; saveSettings(); _markDirty('config'); _pruneMatchingOverrides();
        import('./ui-chat.js').then(m => m.updateMsgCount(getCurrentSession()));
        if (ceDef.altGreetingPicker) {
            ['scp-ce-alt-greetings-picker', 'scp-sp-ce-alt-greetings-picker'].forEach(id => { const el = document.getElementById(id); if (el) el.style.display = val ? '' : 'none'; });
            import('../features/feature-character-ui.js').then(m => m.refreshAltGreetingsPickers());
        }
    };
    stEl?.addEventListener('change', () => { if (spEl) spEl.checked = stEl.checked; apply(stEl.checked); });
    spEl?.addEventListener('change', () => { if (stEl) stEl.checked = spEl.checked; apply(spEl.checked); });
}

function _bindAllSettings() {
    _SETTINGS_DEF.forEach(_bindSetting);
    _CE_FIELDS_DEF.forEach(_bindCeField);
}

function _syncOvToGlobal(key, newVal) {
    const s = getSettings();
    const globalVal = key.startsWith('charField_') ? (s.charEditFields || {})[key.replace('charField_', '')] !== false : s[key];
    const matchesGlobal = typeof globalVal === 'boolean' ? newVal === globalVal : String(newVal) === String(globalVal);
    const inheritsGlobal = !_EXPLICIT_OVERRIDE_KEYS.has(key) && matchesGlobal;
    setSessionOverride(key, inheritsGlobal ? undefined : newVal);
    updateSPOverrideIndicators();
    import('./ui-chat.js').then(m => m.updateMsgCount(getCurrentSession()));
}

function _resetOvElToEffective(key) {
    const eff = getEffectiveSettings();
    (_OV_EL_MAP[key] || []).forEach(id => {
        const el = document.getElementById(id); if (!el) return;
        if (id.endsWith('-depth-val') || (id.endsWith('-val') && !id.endsWith('slider'))) {
            el.textContent = eff.contextDepth ?? 15; return;
        }
        if (el.type === 'checkbox') {
            el.checked = key.startsWith('charField_') ? (getSettings().charEditFields || {})[key.replace('charField_', '')] !== false : !!eff[key];
        } else if (el.type === 'range') {
            el.value = eff[key] ?? 15;
        } else if (key === 'promptProposalGuidance') {
            el.value = '';
        } else {
            el.value = eff[key] ?? '';
        }
    });
    if (key === 'includeSystemPrompt' || key === 'nativePromptProposals') {
        import('./ui-prompt-manager.js').then(m => m.refreshPromptManager?.());
    }
    if (key === 'connectionSource') {
        const val = eff.connectionSource ?? 'default';
        const pg = document.getElementById('scp-sp-ov-profile-group'); const cg = document.getElementById('scp-sp-ov-custom-profile-group');
        if (pg) pg.style.display = val === 'profile' ? '' : 'none';
        if (cg) cg.style.display = val === 'custom' ? '' : 'none';
    }
    if (key === 'forceStreaming') {
        const val = eff.forceStreaming === true ? 'on' : (eff.forceStreaming === false ? 'auto' : (eff.forceStreaming || 'auto'));
        document.querySelectorAll('.scp-ov-stream-btn').forEach(b => {
            const active = b.dataset.stream === val; b.classList.toggle('active', active);
            b.style.color = active ? 'var(--scp-accent)' : ''; b.style.borderColor = active ? 'var(--scp-accent-dim)' : ''; b.style.background = active ? 'var(--scp-accent-bg)' : '';
        });
    }
}

// ─── UI Sync ──────────────────────────────────────────────────────────────────

export function syncOverlayUI(key, val) {
    const def = _SETTINGS_DEF.find(d => d.key === key);
    if (def?.spId) {
        _writeToEl(document.getElementById(def.spId), def, val);
        if (def.type === 'slider' && def.spValId) { const el = document.getElementById(def.spValId); if (el) el.textContent = def.valFmt ? def.valFmt(val) : String(val ?? ''); }
    }
    if (key === 'forceStreaming') {
        const sv = val === true ? 'on' : (val === false ? 'auto' : (val || 'auto'));
        document.querySelectorAll('.scp-stream-btn:not(.scp-ov-stream-btn)').forEach(b => b.classList.toggle('active', b.dataset.stream === sv));
        if (!('forceStreaming' in getSessionOverrides())) document.querySelectorAll('.scp-ov-stream-btn').forEach(b => b.classList.toggle('active', b.dataset.stream === sv));
        return;
    }
    if (key === 'connectionSource') { _applyConnectionSourceVisibility(val); return; }
    if (key === 'contextDepth') { const dv = document.getElementById('scp-sp-depth-val'); if (dv) dv.textContent = val ?? 15; }
    if (key in getSessionOverrides()) return;
    if (key.startsWith('charField_')) {
        const ceDef = _CE_FIELDS_DEF.find(d => d.fk === key.replace('charField_', ''));
        if (ceDef) { const el = document.getElementById(ceDef.ovId); if (el) el.checked = !!val; }
        return;
    }
    if (_OV_EL_MAP[key]) _resetOvElToEffective(key);
}

export function updateSettingsUI() {
    const s = getSettings();
    updateSettingDescriptions(s.showDetailedDescriptions);
    for (const def of _SETTINGS_DEF) {
        const val = _readFromSettings(def);
        if (def.stId) _writeToEl(document.getElementById(def.stId), def, val);
        if (def.spId) _writeToEl(document.getElementById(def.spId), def, val);
        if (def.type === 'slider') {
            const fmt = def.valFmt ? def.valFmt(val) : String(val ?? '');
            [def.stValId, def.spValId].forEach(id => { if (!id) return; const el = document.getElementById(id); if (el) el.textContent = fmt; });
        }
    }
    for (const ceDef of _CE_FIELDS_DEF) {
        const val = (s.charEditFields || {})[ceDef.fk] !== false;
        if (ceDef.stId) { const el = document.getElementById(ceDef.stId); if (el) el.checked = val; }
        if (ceDef.spId) { const el = document.getElementById(ceDef.spId); if (el) el.checked = val; }
    }
    const fsVal = s.forceStreaming === true ? 'on' : (s.forceStreaming === false ? 'auto' : (s.forceStreaming || 'auto'));
    document.querySelectorAll('#scp-st-stream-auto, #scp-st-stream-on, #scp-st-stream-off').forEach(b => {
        const active = b.dataset.stream === fsVal; b.classList.toggle('active', active);
        b.style.color = active ? 'var(--SmartThemeQuoteColor,#a99bfb)' : ''; b.style.borderColor = active ? 'rgba(124,109,250,0.5)' : ''; b.style.background = active ? 'rgba(124,109,250,0.12)' : '';
    });
    _applyConnectionSourceVisibility(s.connectionSource ?? 'default');
    const agPicker = document.getElementById('scp-ce-alt-greetings-picker');
    if (agPicker) agPicker.style.display = s.charEditFields?.alternate_greetings ? '' : 'none';
    refreshProfilesDropdown(); buildThemeEditor();
    import('./ui-window.js').then(m => m._setupBgUpload('scp-bg-upload-btn', 'scp-bg-url', () => _syncBgToOverlay()));
    import('./ui-widgets.js').then(m => m.buildSoundSettingsUI(document.getElementById('scp-sound-settings')));
    import('../features/feature-character-ui.js').then(m => m.refreshAltGreetingsPickers());
}

export function syncSPFromSettings() {
    const s = getSettings(); const ov = getSessionOverrides(); const eff = getEffectiveSettings();
    updateSettingDescriptions(s.showDetailedDescriptions);
    import('./ui-chat.js').then(m => { if (m.updateDepthSlidersMax) m.updateDepthSlidersMax(); });

    for (const def of _SETTINGS_DEF) {
        if (!def.spId) continue;
        const val = _readFromSettings(def);
        _writeToEl(document.getElementById(def.spId), def, val);
        if (def.type === 'slider' && def.spValId) { const el = document.getElementById(def.spValId); if (el) el.textContent = def.valFmt ? def.valFmt(val) : String(val ?? ''); }
    }
    for (const ceDef of _CE_FIELDS_DEF) {
        const val = (s.charEditFields || {})[ceDef.fk] !== false;
        const el = document.getElementById(ceDef.spId); if (el) el.checked = val;
    }

    const streamVal = s.forceStreaming === true ? 'on' : (s.forceStreaming === false ? 'auto' : (s.forceStreaming || 'auto'));
    document.querySelectorAll('.scp-stream-btn:not(.scp-ov-stream-btn)').forEach(b => { b.classList.toggle('active', b.dataset.stream === streamVal); b.style.color = ''; b.style.borderColor = ''; b.style.background = ''; });
    _applyConnectionSourceVisibility(s.connectionSource ?? 'default');
    refreshSPProfilesDropdown(); updateSPConnProfileList();

    // ── Session Override UI ──
    const g  = (id, val) => { const el = document.getElementById(id); if (el) el.value = val ?? ''; };
    const gC = (id, val) => { const el = document.getElementById(id); if (el) el.checked = !!val; };

    const ovDs = document.getElementById('scp-sp-ov-depth-slider'); const ovDv = document.getElementById('scp-sp-ov-depth-val');
    if (ovDs) ovDs.value = eff.contextDepth ?? 15; if (ovDv) ovDv.textContent = eff.contextDepth ?? 15;

    g('scp-sp-ov-conn-source', eff.connectionSource ?? 'default');
    const ovPg = document.getElementById('scp-sp-ov-profile-group'); const ovCus = document.getElementById('scp-sp-ov-custom-profile-group');
    if (ovPg) ovPg.style.display = eff.connectionSource === 'profile' ? '' : 'none';
    if (ovCus) ovCus.style.display = eff.connectionSource === 'custom' ? '' : 'none';
    g('scp-sp-ov-conn-profile', eff.connectionProfileId ?? '');

    const ovi = (id, key) => { const el = document.getElementById(id); if (el) el.value = key in ov ? (ov[key] ?? '') : ''; };
    ovi('scp-sp-ov-custom-url', 'customUrl'); ovi('scp-sp-ov-custom-key', 'customKey'); ovi('scp-sp-ov-custom-model', 'customModel');
    ovi('scp-sp-ov-max-tokens', 'maxTokens'); ovi('scp-sp-ov-history-limit', 'localHistoryLimit');
    ovi('scp-sp-ov-reasoning-trim', 'reasoningTrimStrings'); ovi('scp-sp-ov-sysprompt', 'systemPrompt');
    ovi('scp-sp-ov-char-edit-prompt', 'charEditPrompt'); ovi('scp-sp-ov-lb-manage-prompt', 'lorebookManagePrompt'); ovi('scp-sp-ov-chat-edit-prompt', 'chatEditPrompt');
    ovi('scp-sp-ov-proposal-guidance', 'promptProposalGuidance');

    gC('scp-sp-ov-include-persona', eff.includeUserPersonality);
    gC('scp-sp-ov-include-alt-swipes', eff.includeAlternateSwipes); gC('scp-sp-ov-apply-regex', eff.applyRegexToContext);
    gC('scp-sp-ov-context-ack-enabled', eff.contextAcknowledgementEnabled);
    g('scp-sp-ov-context-ack-text', eff.contextAcknowledgementText);
    gC('scp-sp-ov-char-edit-enabled',  'charEditAIEnabled'        in ov ? ov.charEditAIEnabled        : s.charEditAIEnabled);
    gC('scp-sp-ov-lb-ai-enabled',      'lorebookAIManageEnabled'  in ov ? ov.lorebookAIManageEnabled  : s.lorebookAIManageEnabled);
    gC('scp-sp-ov-chat-edit-enabled',  'chatEditAIEnabled'        in ov ? ov.chatEditAIEnabled        : s.chatEditAIEnabled);
    gC('scp-sp-ov-lb-auto-kw',         'lorebookAutoKeyword'      in ov ? ov.lorebookAutoKeyword      : s.lorebookAutoKeyword);
    gC('scp-sp-ov-import-default',     'includeSystemPrompt'      in ov ? ov.includeSystemPrompt      : s.includeSystemPrompt);
    gC('scp-sp-ov-native-proposals',   'nativePromptProposals'    in ov ? ov.nativePromptProposals    : s.nativePromptProposals);

    const ovStreamVal = eff.forceStreaming === true ? 'on' : (eff.forceStreaming === false ? 'auto' : (eff.forceStreaming || 'auto'));
    document.querySelectorAll('.scp-ov-stream-btn').forEach(b => {
        const active = b.dataset.stream === ovStreamVal; b.classList.toggle('active', active);
        b.style.color = active ? 'var(--scp-accent)' : ''; b.style.borderColor = active ? 'var(--scp-accent-dim)' : ''; b.style.background = active ? 'var(--scp-accent-bg)' : '';
    });
    for (const ceDef of _CE_FIELDS_DEF) {
        const ovKey = 'charField_' + ceDef.fk;
        const val = ovKey in ov ? !!ov[ovKey] : (s.charEditFields || {})[ceDef.fk] !== false;
        const el = document.getElementById(ceDef.ovId); if (el) el.checked = val;
    }
    const altGrOvEl = document.getElementById('scp-sp-ov-ce-alt-greetings');
    if (altGrOvEl) {
        const picker = document.getElementById('scp-sp-ov-ce-alt-greetings-picker');
        if (picker) picker.style.display = altGrOvEl.checked ? '' : 'none';
        import('../features/feature-character-ui.js').then(m => m.refreshAltGreetingsPickers());
    }
    updateSPOverrideIndicators();
    buildThemeEditor(document.getElementById('scp-sp-theme-section'));
    buildBackgroundSettingsUI(document.getElementById('scp-sp-bg-settings'));
    import('./ui-window.js').then(m => m._setupBgUpload('scp-sp-bg-upload-btn', 'scp-sp-bg-url', () => _syncBgToOverlay()));
    import('../features/feature-memory.js').then(m => m.updateMemoryDot());
}

export function updateSPOverrideIndicators() {
    const ov = getSessionOverrides();
    document.querySelectorAll('.scp-sp-ov-label[data-ovkey]').forEach(l => l.classList.toggle('has-override', l.dataset.ovkey in ov));
    document.querySelectorAll('.scp-sp-ov-clear[data-ovkey]').forEach(btn => {
        const active = btn.dataset.ovkey in ov; btn.classList.toggle('active', active); btn.disabled = !active;
    });
}

export function updateSessionOverrideIndicator() {
    const has = hasSessionOverrides();
    const dot = document.getElementById('scp-sp-override-dot'); if (dot) dot.style.display = has ? '' : 'none';
    const gearDot = document.getElementById('scp-gear-ov-dot'); if (gearDot) gearDot.style.display = has ? '' : 'none';
    document.getElementById('scp-ext-settings-btn')?.classList.toggle('scp-has-overrides', has);
    updateSPOverrideIndicators();
    const info = document.getElementById('scp-sp-footer-info');
    if (info) { const count = Object.keys(getSessionOverrides()).length; info.textContent = count ? `${count} 세션별 설정${count !== 1 ? 's' : ''} active` : ''; }
    const ov = getSessionOverrides(); const hasDepthOv = 'contextDepth' in ov;
    document.getElementById('scp-depth-slider')?.classList.toggle('scp-slider-overridden', hasDepthOv);
    document.getElementById('scp-depth-val')?.classList.toggle('scp-depth-val-overridden', hasDepthOv);
}

// ─── Panel Open/Close ─────────────────────────────────────────────────────────

export function openSettingsPanel(tab = 'global') {
    const overlay = document.getElementById('scp-settings-overlay'); if (!overlay) return;
    import('./ui-window.js').then(m => m.applyCustomTheme(getSettings().customTheme || THEME_PRESETS.default));
    syncSPFromSettings(); buildThemeEditor(document.getElementById('scp-sp-theme-section')); _updateDirtyDots();
    import('./ui-widgets.js').then(mod => {
        mod.buildSoundSettingsUI(document.getElementById('scp-sp-sound-settings'));
        buildQPSettingsUI(document.getElementById('scp-sp-qp-container'));
        mod.buildQPSetManager(document.getElementById('scp-sp-qp-set-manager'), () => buildQPSettingsUI(document.getElementById('scp-sp-qp-container')));
        const mkPresetMgr = (containerId, getTextId, dictKey) => mod.buildPromptPresetManager(
            document.getElementById(containerId),
            () => document.getElementById(getTextId)?.value || '',
            text => { const ta = document.getElementById(getTextId); if (ta) { ta.value = text; ta.dispatchEvent(new Event('input', { bubbles: true })); } },
            dictKey
        );
        mkPresetMgr('scp-sp-prompt-preset-manager',      'scp-sp-ov-sysprompt',       undefined);
        mkPresetMgr('scp-sp-ov-char-preset-manager',     'scp-sp-ov-char-edit-prompt', 'charEditPromptPresets');
        mkPresetMgr('scp-sp-ov-lb-preset-manager',       'scp-sp-ov-lb-manage-prompt', 'lbEditPromptPresets');
        mkPresetMgr('scp-sp-ov-chat-preset-manager',     'scp-sp-ov-chat-edit-prompt', 'chatEditPromptPresets');
        mkPresetMgr('scp-sp-ov-prompt-edit-preset-manager', 'scp-sp-ov-proposal-guidance', 'promptEditPromptPresets');
    }).catch(() => {});
    import('../features/feature-character-ui.js').then(m => m.refreshAltGreetingsPickers());
    overlay.style.display = 'flex'; updateSessionOverrideIndicator();
    bringWindowToFront(overlay);
    import('../features/feature-memory.js').then(m => m.updateMemoryDot());
    selectSettingsTab(tab);
}

let _activeSettingsTab = 'global';
let _searchLazyInitPromise = null;

const _TAB_LABELS = {
    global: "전체",
    prompts: "빠른 프롬프트",
    session: "세션",
    memory: "기억",
    tools: "도구",
    stats: "통계",
    about: "소개",
};

const _ABOUT_WAIFU_POSES = [
    { file: 'waifu_present.png', label: "소개" },
    { file: 'waifu_wave.png', label: "인사" },
    { file: 'waifu_confident.png', label: "자신감" },
    { file: 'waifu_think.png', label: "생각 중" },
    { file: 'waifu_thumbs.png', label: "응원" },
    { file: 'waifu_excited.png', label: "기쁨" },
];
let _aboutPoseIndex = _ABOUT_WAIFU_POSES.findIndex(pose => pose.label === "기쁨");
let _aboutHydrated = false;

function _hydrateAboutTab() {
    const pane = document.getElementById('scp-sp-pane-about');
    if (!pane) return;
    mountSupporters(document.getElementById('scp-about-supporters'));
    const extVersion = CHANGELOG[0]?.version;
    const verEl = document.getElementById('scp-about-version');
    if (verEl && extVersion && extVersion !== '?') {
        verEl.textContent = extVersion.startsWith('v') ? extVersion : `v${extVersion}`;
    }
    const artBg = document.getElementById('scp-about-art-bg');
    if (artBg && !artBg.dataset.loaded) {
        artBg.style.backgroundImage = `url("${aboutArtwork.backdrop}")`;
        artBg.dataset.loaded = '1';
    }
    const supportWaifu = document.getElementById('scp-about-support-waifu');
    if (supportWaifu && !supportWaifu.dataset.loaded) {
        supportWaifu.src = companionArtwork.wave;
        supportWaifu.dataset.loaded = '1';
    }
    const applyPose = (idx, animate = false) => {
        const pose = _ABOUT_WAIFU_POSES[idx % _ABOUT_WAIFU_POSES.length];
        const img = document.getElementById('scp-about-waifu-img');
        const lbl = document.getElementById('scp-about-pose-label');
        if (lbl) lbl.textContent = pose.label;
        const poseButton = document.getElementById('scp-about-pose-btn');
        if (poseButton) { poseButton.title = "표정 변경 · " + pose.label; poseButton.setAttribute('aria-label', poseButton.title); }
        const poseIcon = document.getElementById('scp-about-pose-icon');
        if (poseIcon) poseIcon.innerHTML = companionExpressionIcon(pose.file.replace('waifu_', '').replace('.png', ''));
        if (!img) return;
        const nextSrc = companionArtwork[pose.file.replace('waifu_', '').replace('.png', '')];
        if (!animate || !img.getAttribute('src')) {
            img.src = nextSrc;
            return;
        }
        img.classList.add('is-switching');
        setTimeout(() => {
            img.src = nextSrc;
            const done = () => img.classList.remove('is-switching');
            if (img.complete) requestAnimationFrame(done);
            else img.addEventListener('load', done, { once: true });
        }, 180);
    };
    applyPose(_aboutPoseIndex, false);
    if (!_aboutHydrated) {
        _aboutHydrated = true;
        document.getElementById('scp-about-pose-btn')?.addEventListener('click', () => {
            _aboutPoseIndex = (_aboutPoseIndex + 1) % _ABOUT_WAIFU_POSES.length;
            applyPose(_aboutPoseIndex, true);
        });
        document.getElementById('scp-about-changelog-btn')?.addEventListener('click', () => {
            closeSettingsPanel();
            import('./ui-widgets.js').then(m => m.openChangelog?.());
        });
    }
}

function _clearSearchHighlights(root) {
    for (const mark of root.querySelectorAll('mark.scp-sp-hl')) {
        const parent = mark.parentNode;
        if (!parent) continue;
        parent.replaceChild(document.createTextNode(mark.textContent || ''), mark);
        parent.normalize();
    }
}

function _highlightMatches(el, tokens) {
    if (!el || !tokens.length) return;
    const escaped = tokens.map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).filter(Boolean);
    if (!escaped.length) return;
    const re = new RegExp('(' + escaped.join('|') + ')', 'gi');
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null);
    const textNodes = [];
    let node;
    while ((node = walker.nextNode())) {
        if (!node.nodeValue || !node.nodeValue.trim()) continue;
        const tag = node.parentElement?.tagName;
        if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'TEXTAREA' || tag === 'OPTION' || tag === 'MARK') continue;
        if (node.parentElement?.classList?.contains('scp-sp-search-tab-badge')) continue;
        if (re.test(node.nodeValue)) {
            re.lastIndex = 0;
            textNodes.push(node);
        }
    }
    for (const textNode of textNodes) {
        const text = textNode.nodeValue;
        const frag = document.createDocumentFragment();
        let last = 0;
        re.lastIndex = 0;
        let m;
        while ((m = re.exec(text)) !== null) {
            if (m.index > last) frag.appendChild(document.createTextNode(text.slice(last, m.index)));
            const mark = document.createElement('mark');
            mark.className = 'scp-sp-hl';
            mark.textContent = m[0];
            frag.appendChild(mark);
            last = m.index + m[0].length;
        }
        if (last < text.length) frag.appendChild(document.createTextNode(text.slice(last)));
        textNode.parentNode?.replaceChild(frag, textNode);
    }
}

function _itemSearchHaystack(el) {
    let text = el.textContent || '';
    if (el.title) text += ' ' + el.title;
    for (const ctrl of el.querySelectorAll('input, textarea, select, button')) {
        if (ctrl.placeholder) text += ' ' + ctrl.placeholder;
        if (ctrl.title) text += ' ' + ctrl.title;
        if (ctrl.getAttribute('aria-label')) text += ' ' + ctrl.getAttribute('aria-label');
    }
    return text.toLocaleLowerCase();
}

function _applySettingsSearch(query) {
    const overlay = document.getElementById('scp-settings-overlay');
    if (!overlay) return;
    const body = overlay.querySelector('.scp-sp-body');
    const clearBtn = document.getElementById('scp-sp-search-clear');
    const rawQ = (query || '').trim();
    const tokens = rawQ.toLocaleLowerCase().split(/\s+/).filter(Boolean);
    if (clearBtn) clearBtn.hidden = !rawQ;

    body?.querySelector('.scp-sp-search-banner')?.remove();
    body?.querySelector('.scp-sp-search-empty')?.remove();
    overlay.querySelectorAll('.scp-sp-search-tab-badge').forEach(b => b.remove());
    overlay.querySelectorAll('.scp-sp-search-hidden').forEach(el => el.classList.remove('scp-sp-search-hidden'));
    if (body) _clearSearchHighlights(body);
    overlay.classList.toggle('scp-sp-searching', tokens.length > 0);

    const panes = [...overlay.querySelectorAll('.scp-sp-tab-pane')];
    if (!tokens.length) {
        for (const pane of panes) {
            pane.style.display = pane.id === `scp-sp-pane-${_activeSettingsTab}` ? '' : 'none';
        }
        return;
    }

    if (!_searchLazyInitPromise) {
        _searchLazyInitPromise = Promise.all([
            import('../features/feature-memory.js').then(m => m.setupMemorySettingsUI?.()).catch(() => {}),
            import('../features/feature-tools-ui.js').then(m => m.setupToolsSettingsUI?.()).catch(() => {}),
        ]).then(() => {
            const currentVal = document.getElementById('scp-sp-search')?.value || '';
            if (currentVal.trim()) _applySettingsSearch(currentVal);
        });
    }

    const matchesAll = (hay) => tokens.every(t => hay.includes(t));
    let matchedItems = 0;
    let matchedTabs = 0;

    for (const pane of panes) {
        const tabKey = pane.id.replace('scp-sp-pane-', '');
        const tabLabel = _TAB_LABELS[tabKey] || tabKey;
        const tabLabelLower = tabLabel.toLocaleLowerCase();
        const groups = [...pane.querySelectorAll(':scope > .scp-sp-group')];
        if (!groups.length) {
            const hit = matchesAll((pane.textContent || '').toLocaleLowerCase() + ' ' + tabLabelLower);
            pane.style.display = hit ? '' : 'none';
            if (hit) {
                matchedTabs++;
                matchedItems++;
                _highlightMatches(pane, tokens);
            }
            continue;
        }

        let paneHasMatch = false;
        for (const group of groups) {
            const titleEl = group.querySelector(':scope > .scp-sp-group-title');
            const titleText = (titleEl?.textContent || '').toLocaleLowerCase();
            const groupHay = tabLabelLower + ' ' + titleText;
            const titleMatched = matchesAll(groupHay);

            const children = [...group.children].filter(ch => ch !== titleEl);
            let groupHasItemMatch = false;

            if (titleMatched) {
                groupHasItemMatch = true;
                matchedItems += Math.max(1, children.length);
            } else {
                for (const child of children) {
                    const childHay = groupHay + ' ' + _itemSearchHaystack(child);
                    if (matchesAll(childHay)) {
                        groupHasItemMatch = true;
                        matchedItems++;
                        const subChecks = [...child.querySelectorAll(':scope > .scp-sp-check')];
                        if (subChecks.length > 2) {
                            const childLabel = (child.querySelector(':scope > .scp-sp-label')?.textContent || '').toLocaleLowerCase();
                            if (!matchesAll(groupHay + ' ' + childLabel)) {
                                for (const sub of subChecks) {
                                    if (!matchesAll(groupHay + ' ' + childLabel + ' ' + _itemSearchHaystack(sub))) {
                                        sub.classList.add('scp-sp-search-hidden');
                                    }
                                }
                            }
                        }
                    } else {
                        child.classList.add('scp-sp-search-hidden');
                    }
                }
            }

            if (groupHasItemMatch) {
                paneHasMatch = true;
                if (titleEl) {
                    const badge = document.createElement('span');
                    badge.className = 'scp-sp-search-tab-badge';
                    badge.textContent = tabLabel;
                    titleEl.appendChild(badge);
                }
                _highlightMatches(group, tokens);
            } else {
                group.classList.add('scp-sp-search-hidden');
            }
        }

        pane.style.display = paneHasMatch ? '' : 'none';
        if (paneHasMatch) matchedTabs++;
    }

    if (body) {
        if (matchedTabs > 0) {
            const banner = document.createElement('div');
            banner.className = 'scp-sp-search-banner';
            banner.innerHTML = `<span>찾음 <strong>${matchedItems}</strong> 개 설정 일치${matchedItems === 1 ? '' : 's'} 검색 범위: <strong>${matchedTabs}</strong> tab${matchedTabs === 1 ? '' : 's'}</span>`;
            const resetBtn = document.createElement('button');
            resetBtn.type = 'button';
            resetBtn.className = 'scp-sp-search-banner-clear';
            resetBtn.textContent = "지우기";
            resetBtn.addEventListener('click', () => {
                const inp = document.getElementById('scp-sp-search');
                if (inp) { inp.value = ''; inp.focus(); }
                _applySettingsSearch('');
            });
            banner.appendChild(resetBtn);
            body.prepend(banner);
            body.scrollTop = 0;
        } else {
            const empty = document.createElement('div');
            empty.className = 'scp-sp-search-empty';
            empty.textContent = `일치하는 설정 없음: "${rawQ}". 매크로, 로어북, 단축키, 기억, 스트리밍, 테마 등으로 검색해 보세요.`;
            body.prepend(empty);
        }
    }
}

export function selectSettingsTab(pane) {
    const overlay = document.getElementById('scp-settings-overlay');
    if (!overlay) return;
    _activeSettingsTab = pane;
    const searchInput = document.getElementById('scp-sp-search');
    if (searchInput && searchInput.value) {
        searchInput.value = '';
        _applySettingsSearch('');
    }
    overlay.querySelectorAll('.scp-sp-tab').forEach(t => {
        const isActive = t.dataset.sptab === pane;
        t.classList.toggle('active', isActive);
        t.setAttribute('aria-selected', String(isActive));
        if (isActive && typeof t.scrollIntoView === 'function') {
            t.scrollIntoView({ inline: 'nearest', block: 'nearest', behavior: 'smooth' });
        }
    });
    overlay.querySelectorAll('.scp-sp-tab-pane').forEach(p => { p.style.display = p.id === `scp-sp-pane-${pane}` ? '' : 'none'; });
    if (pane === 'stats') import('../features/feature-stats.js').then(m => { const c = document.getElementById('scp-sp-stats-container'); if (c) m.renderStatsPane(c); });
    if (pane === 'memory') return import('../features/feature-memory.js').then(m => m.setupMemorySettingsUI());
    if (pane === 'tools') return import('../features/feature-tools-ui.js').then(m => m.setupToolsSettingsUI());
    if (pane === 'about') _hydrateAboutTab();

}

export function closeSettingsPanel() {
    const overlay = document.getElementById('scp-settings-overlay'); if (overlay) overlay.style.display = 'none';
    import('./ui-widgets.js').then(m => m.closeQPIconPicker());
}

// ─── Background Sync Helper ───────────────────────────────────────────────────

export function _syncBgToOverlay() {
    const s = getSettings(); const bgId = s.windowBg || 'none';
    ['scp-sp-bg-type', 'scp-bg-type'].forEach(id => { const el = document.getElementById(id); if (el) el.value = bgId; });
    const dim = s.windowBgDim ?? 50;
    ['scp-sp-bg-dim', 'scp-bg-dim'].forEach(id => { const el = document.getElementById(id); if (el) el.value = dim; });
    ['scp-sp-bg-dim-val', 'scp-bg-dim-val'].forEach(id => { const el = document.getElementById(id); if (el) el.textContent = `${dim}%`; });
}

// ─── Main Setup Functions ─────────────────────────────────────────────────────

export async function clearCurrentChatSessions(source, confirm = showCustomDialog) {
    const binding = captureChatStorageBinding();
    const ok = await confirm({ type: 'confirm', title: "모든 세션 비우기", message: "이 채팅의 코파일럿 세션을 모두 삭제할까요? 되돌릴 수 없습니다.", delayConfirm: 3 });
    if (!ok) return { status: 'cancelled' };
    const { charId, chatId } = binding;
    if (!isChatStorageBindingCurrent(binding)) {
        toastr.warning("확인 전에 채팅이 바뀌어 세션을 삭제하지 않았습니다.", EXT_DISPLAY);
        return { status: 'stale' };
    }
    _dbgAdd('SESSION_CLEAR_REQUESTED', { source, charId, chatId });
    try {
        const result = await initChatBucket({ forceReset: true, expectedStorage: binding });
        if (result?.status === 'stale') {
            toastr.warning("확인 전에 채팅이 바뀌어 세션을 삭제하지 않았습니다.", EXT_DISPLAY);
            return result;
        }
        if (result?.status !== 'cleared' && result?.status !== 'cleared-unconfirmed') {
            _dbgAdd('SESSION_CLEAR_UNCONFIRMED', { source, charId, chatId });
            toastr.warning("세션 삭제를 확인하지 못했습니다. 현재 채팅은 보존했습니다.", EXT_DISPLAY);
            return { status: 'unconfirmed' };
        }
        _dbgAdd('SESSION_CLEAR_DONE', { source, charId, chatId });
        const activation = getSessionActivationToken();
        Promise.all([import('./ui-chat.js'), import('../index.js')]).then(([chat, app]) => {
            if (activation !== getSessionActivationToken() || !isActiveSessionReady()) return;
            chat.renderSession?.(getCurrentSession()); app.refreshSessionDropdown?.();
        });
        if (result.status === 'cleared-unconfirmed') toastr.warning("세션은 로컬에서 비웠지만 채팅 연결 저장은 확인하지 못했습니다. 새로고침 뒤 연결 복구가 필요할 수 있습니다.", EXT_DISPLAY);
        else toastr.success("세션을 비웠습니다.", EXT_DISPLAY);
        return result;
    } catch (e) {
        _dbgAdd('SESSION_CLEAR_FAILED', { source, charId, chatId, error: e?.message || String(e), stack: e?.stack });
        toastr.error(`세션을 비우지 못했습니다: ${e.message}`, EXT_DISPLAY);
        return { status: 'failed' };
    }
}

export function setupSettingsHandlers() {
    setupExtensionSettingsTabs();
    setupSettingDescriptions(_SETTINGS_DEF, _CE_FIELDS_DEF, _OV_EL_MAP);
    updateSettingDescriptions(getSettings().showDetailedDescriptions);
    setupDefaultPromptPreviews();
    for (const id of ['scp-reset-prompt-editing', 'scp-sp-reset-prompt-editing']) document.getElementById(id)?.addEventListener('click', () =>
        _resetPrompt('promptProposalGuidance', DEFAULT_PROMPT_EDITING_INSTRUCTIONS, 'scp-proposal-guidance', 'scp-sp-proposal-guidance', "프롬프트 수정 지시문"));
    _bindAllSettings();

    // ── forceStreaming button group ──
    document.querySelectorAll('#scp-st-stream-auto, #scp-st-stream-on, #scp-st-stream-off').forEach(btn => {
        btn.addEventListener('click', () => {
            const val = btn.dataset.stream; getSettings().forceStreaming = val; saveSettings();
            syncOverlayUI('forceStreaming', val); _markDirty('config');
        });
    });

    // ── Reset buttons ──
    const _resetPrompt = async (key, defaultVal, stId, spId, label) => {
        const ok = await showCustomDialog({ type: 'confirm', title: `초기화 ${label}`, message: `기본값으로 되돌릴까요?` }); if (!ok) return;
        getSettings()[key] = '';   // '' = use the built-in default
        saveSettings(); _markDirty('config');
        const displayVal = defaultVal || (key === 'charEditPrompt' ? DEFAULT_CHAR_EDIT_DIRECTIVE.trim() : key === 'chatEditPrompt' ? DEFAULT_CHAT_EDIT_DIRECTIVE.trim() : key === 'lorebookManagePrompt' ? DEFAULT_LB_MANAGE_PROMPT : key === 'memoryManagePrompt' ? DEFAULT_MEMORY_PROMPT : DEFAULT_SYSTEM_PROMPT);
        [stId, spId].forEach(id => { const el = document.getElementById(id); if (el) el.value = displayVal; });
        import('./ui-chat.js').then(m => m.updateMsgCount(getCurrentSession()));
        toastr.success(`${label} 초기화 완료.`, EXT_DISPLAY);
    };
    document.getElementById('scp-reset-prompt')?.addEventListener('click', () => _resetPrompt('systemPrompt', DEFAULT_SYSTEM_PROMPT, 'scp-sysprompt', 'scp-sp-sysprompt', "시스템 프롬프트"));
    document.getElementById('scp-reset-char-edit-prompt')?.addEventListener('click', async () => {
        const ok = await showCustomDialog({ type: 'confirm', title: "캐릭터 수정 프롬프트 초기화", message: "내장 기본값으로 되돌릴까요?" }); if (!ok) return;
        getSettings().charEditPrompt = ''; saveSettings(); _markDirty('config');
        ['scp-char-edit-prompt', 'scp-sp-char-edit-prompt'].forEach(id => { const el = document.getElementById(id); if (el) el.value = DEFAULT_CHAR_EDIT_DIRECTIVE.trim(); });
        import('./ui-chat.js').then(m => m.updateMsgCount(getCurrentSession())); toastr.success("캐릭터 수정 프롬프트 초기화 완료", EXT_DISPLAY);
    });
    document.getElementById('scp-reset-lb-prompt')?.addEventListener('click', async () => {
        const ok = await showCustomDialog({ type: 'confirm', title: "로어북 프롬프트 초기화", message: "기본값으로 되돌릴까요?" }); if (!ok) return;
        getSettings().lorebookManagePrompt = ''; saveSettings();
        ['scp-lb-manage-prompt', 'scp-sp-lb-manage-prompt'].forEach(id => { const el = document.getElementById(id); if (el) el.value = DEFAULT_LB_MANAGE_PROMPT; });
        toastr.success("로어북 프롬프트 초기화 완료", EXT_DISPLAY);
    });
    document.getElementById('scp-reset-memory-prompt')?.addEventListener('click', async () => {
        const ok = await showCustomDialog({ type: 'confirm', title: "프롬프트 초기화", message: "기억 프롬프트를 기본값으로 되돌릴까요?" }); if (!ok) return;
        getSettings().memoryManagePrompt = ''; saveSettings();
        ['scp-memory-prompt', 'scp-sp-memory-prompt'].forEach(id => { const el = document.getElementById(id); if (el) el.value = DEFAULT_MEMORY_PROMPT; });
        import('./ui-chat.js').then(m => m.updateMsgCount(getCurrentSession())); toastr.success("프롬프트 초기화 완료", EXT_DISPLAY);
    });

    // ── Profile management (ST drawer) ──
    document.getElementById('scp-profile-select')?.addEventListener('change', async () => {
        const sel = document.getElementById('scp-profile-select'); const name = sel.value;
        if (isConfigProfileDirty()) {
            const ok = await showCustomDialog({ type: 'confirm', title: "저장하지 않은 설정", message: "저장하지 않은 변경이 있습니다. 그래도 바꿀까요?" });
            if (!ok) { sel.value = getSettings().activeProfile || ''; return; }
        }
        if (name) loadProfile(name); updateBindingSection();
    });
    document.getElementById('scp-profile-save')?.addEventListener('click', async () => {
        const sel = document.getElementById('scp-profile-select'); let name = sel?.value;
        if (!name) { name = await showCustomDialog({ type: 'prompt', title: "설정 저장", message: "설정 이름을 입력하세요:", placeholder: "내 설정" }); if (!name?.trim()) return; name = name.trim(); }
        saveProfile(name); refreshProfilesDropdown(); if (sel) sel.value = name;
        updateBindingSection(); toastr.success(`저장: "${name}"`, EXT_DISPLAY); _clearDirty('config');
    });
    document.getElementById('scp-profile-create-new')?.addEventListener('click', async () => {
        const name = await showCustomDialog({ type: 'prompt', title: "새 설정", message: "새 기본 프로필 이름을 입력하세요:", placeholder: "새 설정" }); if (!name?.trim()) return;
        const n = name.trim(); const s = getSettings();
        s.profiles[n] = { systemPrompt: '', includeSystemPrompt: true, includeAuthorsNote: true, includeCharacterCard: true, includeUserPersonality: true, contextDepth: 15, localHistoryLimit: 50, connectionSource: 'default', connectionProfileId: '', maxTokens: 8200 };
        saveSettings(); refreshProfilesDropdown(); loadProfile(n);
        const sel = document.getElementById('scp-profile-select'); if (sel) sel.value = n;
        updateBindingSection(); toastr.success(`생성: "${n}"`, EXT_DISPLAY);
    });
    document.getElementById('scp-profile-duplicate')?.addEventListener('click', async () => {
        const sel = document.getElementById('scp-profile-select'); if (!sel?.value) return toastr.info("선택한 설정이 없습니다.", EXT_DISPLAY);
        const newName = await showCustomDialog({ type: 'prompt', title: "설정 복제", message: "새 프로필 이름:", defaultValue: sel.value + ' (Copy)' }); if (!newName?.trim()) return;
        const n = newName.trim(); const s = getSettings(); const p = s.profiles[sel.value]; if (!p) return;
        s.profiles[n] = JSON.parse(JSON.stringify(p)); saveSettings(); refreshProfilesDropdown(); refreshSPProfilesDropdown(); loadProfile(n);
        const newSel = document.getElementById('scp-profile-select'); if (newSel) newSel.value = n;
        updateBindingSection(); toastr.success(`복제: "${n}"`, EXT_DISPLAY);
    });
    document.getElementById('scp-profile-rename')?.addEventListener('click', async () => {
        const sel = document.getElementById('scp-profile-select'); if (!sel?.value) return toastr.info("선택한 설정이 없습니다.", EXT_DISPLAY);
        const newName = await showCustomDialog({ type: 'prompt', title: "설정 이름 변경", message: "새 이름:", defaultValue: sel.value }); if (!newName?.trim() || newName.trim() === sel.value) return;
        const s = getSettings(); const p = s.profiles[sel.value]; if (!p) return;
        s.profiles[newName.trim()] = p; delete s.profiles[sel.value];
        if (s.activeProfile === sel.value) s.activeProfile = newName.trim();
        for (const k in s.profileBindings) { if (s.profileBindings[k] === sel.value) s.profileBindings[k] = newName.trim(); }
        saveSettings(); refreshProfilesDropdown();
        const newSel = document.getElementById('scp-profile-select'); if (newSel) newSel.value = newName.trim();
        updateBindingSection(); toastr.success('Renamed.', EXT_DISPLAY);
    });
    document.getElementById('scp-profile-delete')?.addEventListener('click', async () => {
        const sel = document.getElementById('scp-profile-select'); if (!sel?.value) return;
        const s = getSettings(); if (Object.keys(s.profiles).length <= 1) { toastr.warning("마지막 남은 설정 프로필은 삭제할 수 없습니다.", EXT_DISPLAY); return; }
        const ok = await showCustomDialog({ type: 'confirm', title: "설정 삭제", message: `Delete "${sel.value}"?` }); if (!ok) return;
        deleteProfile(sel.value); refreshProfilesDropdown(); updateBindingSection(); toastr.success('Deleted.', EXT_DISPLAY);
    });
    document.getElementById('scp-bind-char')?.addEventListener('click', () => {
        const sel = document.getElementById('scp-profile-select'); if (!sel?.value) return;
        const s = getSettings(); const { charId } = getBindingKey(); const key = `char_${charId}`;
        if (s.profileBindings[key] === sel.value) delete s.profileBindings[key]; else s.profileBindings[key] = sel.value;
        _dbgAdd(s.profileBindings[key] ? 'PROFILE_BIND' : 'PROFILE_UNBIND', { target: 'char', profile: sel.value }); saveSettings(); updateBindingSection();
    });
    document.getElementById('scp-bind-chat')?.addEventListener('click', () => {
        const sel = document.getElementById('scp-profile-select'); if (!sel?.value) return;
        const s = getSettings(); const { charId, chatId } = getBindingKey(); const key = `chat_${charId}_${chatId}`;
        if (s.profileBindings[key] === sel.value) delete s.profileBindings[key]; else s.profileBindings[key] = sel.value;
        _dbgAdd(s.profileBindings[key] ? 'PROFILE_BIND' : 'PROFILE_UNBIND', { target: 'chat', profile: sel.value }); saveSettings(); updateBindingSection();
    });

    // ── Misc buttons ──
    document.getElementById('scp-cleanup-files')?.addEventListener('click', () => import('../features/feature-storage-cleanup.js').then(m => m.runOrphanCleanup()));
    document.getElementById('scp-open-window')?.addEventListener('click', () => import('./ui-window.js').then(m => m.showWindow()));
    document.getElementById('scp-download-debug')?.addEventListener('click', () => import('../utils/util-debug.js').then(m => m.dbgDownload()));
    document.getElementById('scp-open-memory-settings')?.addEventListener('click', () => { openSettingsPanel(); setTimeout(() => document.querySelector('[data-sptab="memory"]')?.click(), 80); });
    document.getElementById('scp-open-tools-settings')?.addEventListener('click', () => { openSettingsPanel(); setTimeout(() => document.querySelector('[data-sptab="tools"]')?.click(), 80); });
    document.getElementById('scp-clear-sessions')?.addEventListener('click', () => clearCurrentChatSessions('st-drawer'));

    buildBackgroundSettingsUI(document.getElementById('scp-bg-settings'));
    import('./ui-window.js').then(m => m._setupBgUpload('scp-bg-upload-btn', 'scp-bg-url', () => _syncBgToOverlay()));

    refreshProfilesDropdown();
}

export function setupSettingsPanelListeners() {
    setupDefaultPromptPreviews();
    const overlay = document.getElementById('scp-settings-overlay'); if (!overlay) return;

    document.getElementById('scp-sp-close')?.addEventListener('click', () => closeSettingsPanel());
    let _spMD = null;
    overlay.addEventListener('mousedown', e => { _spMD = e.target; });
    overlay.addEventListener('click', e => { if (e.target === overlay && _spMD === overlay) closeSettingsPanel(); });

    overlay.querySelectorAll('.scp-sp-tab').forEach(tab => {
        tab.addEventListener('click', () => selectSettingsTab(tab.dataset.sptab));
    });
    const searchInput = document.getElementById('scp-sp-search');
    const searchClear = document.getElementById('scp-sp-search-clear');
    searchInput?.addEventListener('input', () => _applySettingsSearch(searchInput.value));
    searchClear?.addEventListener('click', () => {
        if (!searchInput) return;
        searchInput.value = '';
        _applySettingsSearch('');
        searchInput.focus();
    });
    searchInput?.addEventListener('keydown', e => {
        if (e.key === 'Escape' && searchInput.value) {
            e.stopPropagation();
            searchInput.value = '';
            _applySettingsSearch('');
        }
    });

    // ── SP forceStreaming ──
    document.querySelectorAll('.scp-stream-btn:not(.scp-ov-stream-btn)').forEach(btn => {
        btn.addEventListener('click', () => {
            const val = btn.dataset.stream; getSettings().forceStreaming = val; saveSettings();
            syncOverlayUI('forceStreaming', val); _markDirty('config');
        });
    });

    // ── SP Profile management ──
    document.getElementById('scp-sp-profile-select')?.addEventListener('change', async () => {
        const sel = document.getElementById('scp-sp-profile-select'); if (!sel?.value) return;
        if (isConfigProfileDirty()) {
            const ok = await showCustomDialog({ type: 'confirm', title: "저장하지 않은 설정", message: "저장하지 않은 변경이 있습니다. 그래도 바꿀까요?" });
            if (!ok) { sel.value = getSettings().activeProfile || ''; return; }
        }
        loadProfile(sel.value); syncSPFromSettings(); updateSettingsUI(); updateSPBindingSection();
    });
    document.getElementById('scp-sp-profile-save')?.addEventListener('click', async () => {
        const sel = document.getElementById('scp-sp-profile-select'); let name = sel?.value;
        if (!name) { name = await showCustomDialog({ type: 'prompt', title: "설정 저장", message: "프로필 이름:", placeholder: "내 설정" }); if (!name?.trim()) return; name = name.trim(); }
        saveProfile(name); refreshSPProfilesDropdown(); refreshProfilesDropdown(); if (sel) sel.value = name;
        updateSPBindingSection(); toastr.success(`저장: "${name}"`, EXT_DISPLAY); _clearDirty('config');
    });
    document.getElementById('scp-sp-profile-create')?.addEventListener('click', async () => {
        const name = await showCustomDialog({ type: 'prompt', title: "새 설정", message: "이름:", placeholder: "새 설정" }); if (!name?.trim()) return;
        const n = name.trim(); const s = getSettings();
        s.profiles[n] = { systemPrompt: '', includeSystemPrompt: true, includeAuthorsNote: true, includeCharacterCard: true, includeUserPersonality: true, contextDepth: 15, localHistoryLimit: 50, connectionSource: 'default', connectionProfileId: '', maxTokens: 8200, applyRegexToContext: true };
        saveSettings(); refreshSPProfilesDropdown(); refreshProfilesDropdown(); loadProfile(n); syncSPFromSettings(); updateSettingsUI();
        const sel = document.getElementById('scp-sp-profile-select'); if (sel) sel.value = n;
        updateSPBindingSection(); toastr.success(`생성: "${n}"`, EXT_DISPLAY);
    });
    document.getElementById('scp-sp-profile-duplicate')?.addEventListener('click', async () => {
        const sel = document.getElementById('scp-sp-profile-select'); if (!sel?.value) return toastr.info("선택한 설정이 없습니다.", EXT_DISPLAY);
        const newName = await showCustomDialog({ type: 'prompt', title: "설정 복제", message: "새 프로필 이름:", defaultValue: sel.value + ' (Copy)' }); if (!newName?.trim()) return;
        const n = newName.trim(); const s = getSettings(); const p = s.profiles[sel.value]; if (!p) return;
        s.profiles[n] = JSON.parse(JSON.stringify(p)); saveSettings(); refreshSPProfilesDropdown(); refreshProfilesDropdown(); loadProfile(n); syncSPFromSettings(); updateSettingsUI();
        const newSel = document.getElementById('scp-sp-profile-select'); if (newSel) newSel.value = n;
        updateSPBindingSection(); toastr.success(`복제: "${n}"`, EXT_DISPLAY);
    });
    document.getElementById('scp-sp-profile-rename')?.addEventListener('click', async () => {
        const sel = document.getElementById('scp-sp-profile-select'); if (!sel?.value) return;
        const newName = await showCustomDialog({ type: 'prompt', title: "이름 변경", message: "새 이름:", defaultValue: sel.value }); if (!newName?.trim() || newName.trim() === sel.value) return;
        const s = getSettings(); const p = s.profiles[sel.value]; if (!p) return;
        s.profiles[newName.trim()] = p; delete s.profiles[sel.value];
        if (s.activeProfile === sel.value) s.activeProfile = newName.trim();
        for (const k in s.profileBindings) { if (s.profileBindings[k] === sel.value) s.profileBindings[k] = newName.trim(); }
        saveSettings(); refreshSPProfilesDropdown(); refreshProfilesDropdown();
        const newSel = document.getElementById('scp-sp-profile-select'); if (newSel) newSel.value = newName.trim();
        updateSPBindingSection(); toastr.success('Renamed.', EXT_DISPLAY);
    });
    document.getElementById('scp-sp-profile-delete')?.addEventListener('click', async () => {
        const sel = document.getElementById('scp-sp-profile-select'); if (!sel?.value) return;
        const s = getSettings(); if (Object.keys(s.profiles).length <= 1) { toastr.warning("마지막 프로필은 삭제할 수 없습니다.", EXT_DISPLAY); return; }
        const ok = await showCustomDialog({ type: 'confirm', title: "프로필 삭제", message: `Delete "${sel.value}"?` }); if (!ok) return;
        deleteProfile(sel.value); refreshSPProfilesDropdown(); refreshProfilesDropdown(); updateSPBindingSection(); toastr.success('Deleted.', EXT_DISPLAY);
    });
    document.getElementById('scp-sp-bind-char')?.addEventListener('click', () => {
        const sel = document.getElementById('scp-sp-profile-select'); if (!sel?.value) return;
        const s = getSettings(); const { charId } = getBindingKey(); const key = `char_${charId}`;
        if (s.profileBindings[key] === sel.value) delete s.profileBindings[key]; else s.profileBindings[key] = sel.value;
        saveSettings(); updateSPBindingSection(); document.getElementById('scp-sp-bind-char')?.classList.toggle('active', s.profileBindings[key] === sel.value);
    });
    document.getElementById('scp-sp-bind-chat')?.addEventListener('click', () => {
        const sel = document.getElementById('scp-sp-profile-select'); if (!sel?.value) return;
        const s = getSettings(); const { charId, chatId } = getBindingKey(); const key = `chat_${charId}_${chatId}`;
        if (s.profileBindings[key] === sel.value) delete s.profileBindings[key]; else s.profileBindings[key] = sel.value;
        saveSettings(); updateSPBindingSection(); document.getElementById('scp-sp-bind-chat')?.classList.toggle('active', s.profileBindings[key] === sel.value);
    });

    // ── SP conn profile ──
    document.getElementById('scp-sp-conn-profile')?.addEventListener('change', e => {
        getSettings().connectionProfileId = e.target.value; saveSettings(); syncOverlayUI('connectionProfileId', e.target.value); _markDirty('config');
    });

    // ── SP Reset buttons ──
    document.getElementById('scp-sp-reset-context-ack')?.addEventListener('click', async () => {
        const text = document.getElementById('scp-sp-context-ack-text');
        if (!text || text.value === DEFAULT_CONTEXT_ACKNOWLEDGEMENT) return;
        const ok = await showCustomDialog({ type: 'confirm', title: "기본 확인 메시지 복원", message: "전체 설정의 확인 메시지를 바꿀까요?" });
        if (!ok) return;
        text.value = DEFAULT_CONTEXT_ACKNOWLEDGEMENT;
        text.dispatchEvent(new Event('input', { bubbles: true }));
    });
    document.getElementById('scp-sp-reset-prompt')?.addEventListener('click', async () => {
        const ok = await showCustomDialog({ type: 'confirm', title: "시스템 프롬프트 초기화", message: "기본값으로 되돌릴까요?" }); if (!ok) return;
        getSettings().systemPrompt = ''; saveSettings(); _markDirty('config');
        ['scp-sp-sysprompt', 'scp-sysprompt'].forEach(id => { const el = document.getElementById(id); if (el) el.value = DEFAULT_SYSTEM_PROMPT; });
        import('./ui-chat.js').then(m => m.updateMsgCount(getCurrentSession())); toastr.success("시스템 프롬프트 초기화 완료", EXT_DISPLAY);
    });
    document.getElementById('scp-sp-reset-lb-prompt')?.addEventListener('click', async () => {
        const ok = await showCustomDialog({ type: 'confirm', title: "로어북 프롬프트 초기화", message: "기본값으로 되돌릴까요?" }); if (!ok) return;
        getSettings().lorebookManagePrompt = ''; saveSettings(); _markDirty('config');
        ['scp-sp-lb-manage-prompt', 'scp-lb-manage-prompt'].forEach(id => { const el = document.getElementById(id); if (el) el.value = DEFAULT_LB_MANAGE_PROMPT; });
        toastr.success("로어북 프롬프트 초기화 완료", EXT_DISPLAY);
    });
    document.getElementById('scp-sp-reset-char-edit-prompt')?.addEventListener('click', async () => {
        const ok = await showCustomDialog({ type: 'confirm', title: "캐릭터 수정 프롬프트 초기화", message: "내장 기본값으로 되돌릴까요?" }); if (!ok) return;
        getSettings().charEditPrompt = ''; saveSettings(); _markDirty('config');
        ['scp-sp-char-edit-prompt', 'scp-char-edit-prompt'].forEach(id => { const el = document.getElementById(id); if (el) el.value = DEFAULT_CHAR_EDIT_DIRECTIVE.trim(); });
        import('./ui-chat.js').then(m => m.updateMsgCount(getCurrentSession())); toastr.success("캐릭터 수정 프롬프트 초기화 완료", EXT_DISPLAY);
    });
    document.getElementById('scp-sp-reset-chat-edit-prompt')?.addEventListener('click', async () => {
        const ok = await showCustomDialog({ type: 'confirm', title: "채팅 수정 프롬프트 초기화", message: "기본값으로 되돌릴까요?" }); if (!ok) return;
        getSettings().chatEditPrompt = ''; saveSettings(); _markDirty('config');
        ['scp-sp-chat-edit-prompt', 'scp-chat-edit-prompt-st'].forEach(id => { const el = document.getElementById(id); if (el) el.value = DEFAULT_CHAT_EDIT_DIRECTIVE.trim(); });
        import('./ui-chat.js').then(m => m.updateMsgCount(getCurrentSession())); toastr.success("채팅 수정 프롬프트 초기화 완료", EXT_DISPLAY);
    });
    document.getElementById('scp-sp-reset-memory-prompt')?.addEventListener('click', async () => {
        const ok = await showCustomDialog({ type: 'confirm', title: "프롬프트 초기화", message: "기억 프롬프트를 기본값으로 되돌릴까요?" }); if (!ok) return;
        getSettings().memoryManagePrompt = ''; saveSettings();
        ['scp-sp-memory-prompt', 'scp-memory-prompt'].forEach(id => { const el = document.getElementById(id); if (el) el.value = DEFAULT_MEMORY_PROMPT; });
        toastr.success("프롬프트 초기화 완료", EXT_DISPLAY);
    });
    document.getElementById('scp-sp-tools-reset')?.addEventListener('click', async () => {
        const ok = await showCustomDialog({ type: 'confirm', title: "프롬프트 초기화", message: "도구 프롬프트를 기본값으로 되돌릴까요?" }); if (!ok) return;
        getSettings().toolsSystemPrompt = ''; saveSettings();
        const ta = document.getElementById('scp-sp-tools-prompt'); if (ta) ta.value = DEFAULT_TOOLS_PROMPT;
        toastr.success("도구 프롬프트 초기화 완료", EXT_DISPLAY);
    });

    // ── Misc SP ──
    document.getElementById('scp-sp-cleanup-files')?.addEventListener('click', () => import('../features/feature-storage-cleanup.js').then(m => m.runOrphanCleanup()));
    document.getElementById('scp-sp-open-changelog')?.addEventListener('click', () => { closeSettingsPanel(); import('./ui-widgets.js').then(m => m.openChangelog()); });
    document.getElementById('scp-sp-download-debug')?.addEventListener('click', () => import('../utils/util-debug.js').then(m => m.dbgDownload()));
    document.getElementById('scp-sp-clear-sessions')?.addEventListener('click', () => clearCurrentChatSessions('settings-overlay'));
    document.getElementById('scp-sp-reset-all-overrides')?.addEventListener('click', async () => {
        if (!hasSessionOverrides()) { toastr.info("적용 중인 세션별 설정이 없습니다.", EXT_DISPLAY); return; }
        const ok = await showCustomDialog({ type: 'confirm', title: "세션별 설정 초기화", message: "이 세션의 개별 설정을 모두 해제할까요?" }); if (!ok) return;
        clearAllSessionOverrides(); syncSPFromSettings();
        import('./ui-chat.js').then(m => m.updateMsgCount(getCurrentSession())); toastr.success("세션별 설정을 해제했습니다.", EXT_DISPLAY);
    });

    // ── Session Override bindings ──
    const bindOv = (id, key, isCheckbox = false, toVal = null) => {
        const el = document.getElementById(id); if (!el) return;
        el.addEventListener(isCheckbox ? 'change' : 'input', () => {
            const raw = isCheckbox ? el.checked : el.value;
            _syncOvToGlobal(key, (raw === '' || raw === undefined) ? undefined : (toVal ? toVal(raw) : raw));
        });
    };
    const bindOvSel = (id, key) => { const el = document.getElementById(id); if (!el) return; el.addEventListener('change', () => _syncOvToGlobal(key, el.value || undefined)); };

    const ovDs = document.getElementById('scp-sp-ov-depth-slider'); const ovDv = document.getElementById('scp-sp-ov-depth-val');
    if (ovDs) { ovDs.addEventListener('input', () => { if (ovDv) ovDv.textContent = ovDs.value; }); ovDs.addEventListener('change', () => _syncOvToGlobal('contextDepth', parseInt(ovDs.value))); }

    document.getElementById('scp-sp-ov-conn-source')?.addEventListener('change', e => {
        _syncOvToGlobal('connectionSource', e.target.value);
        const pg = document.getElementById('scp-sp-ov-profile-group'); const cg = document.getElementById('scp-sp-ov-custom-profile-group');
        if (pg) pg.style.display = e.target.value === 'profile' ? '' : 'none';
        if (cg) cg.style.display = e.target.value === 'custom' ? '' : 'none';
        if (e.target.value === 'profile') updateSPConnProfileList();
    });
    bindOv('scp-sp-ov-custom-url', 'customUrl'); bindOv('scp-sp-ov-custom-key', 'customKey'); bindOv('scp-sp-ov-custom-model', 'customModel');
    bindOvSel('scp-sp-ov-conn-profile', 'connectionProfileId');
    bindOv('scp-sp-ov-max-tokens', 'maxTokens', false, Number); bindOv('scp-sp-ov-history-limit', 'localHistoryLimit', false, Number);
    bindOv('scp-sp-ov-reasoning-trim', 'reasoningTrimStrings'); bindOv('scp-sp-ov-char-edit-prompt', 'charEditPrompt');
    bindOv('scp-sp-ov-lb-manage-prompt', 'lorebookManagePrompt'); bindOv('scp-sp-ov-chat-edit-prompt', 'chatEditPrompt');
    document.getElementById('scp-sp-ov-sysprompt')?.addEventListener('input', e => _syncOvToGlobal('systemPrompt', e.target.value || undefined));
    bindOv('scp-sp-ov-include-persona',    'includeUserPersonality',   true);
    bindOv('scp-sp-ov-include-alt-swipes', 'includeAlternateSwipes',   true);
    bindOv('scp-sp-ov-context-ack-enabled', 'contextAcknowledgementEnabled', true);
    document.getElementById('scp-sp-ov-context-ack-text')?.addEventListener('input', e => {
        _syncOvToGlobal('contextAcknowledgementText', e.target.value);
    });
    bindOv('scp-sp-ov-apply-regex',        'applyRegexToContext',      true);
    bindOv('scp-sp-ov-char-edit-enabled',  'charEditAIEnabled',        true);
    bindOv('scp-sp-ov-lb-ai-enabled',      'lorebookAIManageEnabled',  true);
    bindOv('scp-sp-ov-chat-edit-enabled',  'chatEditAIEnabled',        true);
    bindOv('scp-sp-ov-lb-auto-kw',         'lorebookAutoKeyword',      true);
    bindOv('scp-sp-ov-proposal-guidance',  'promptProposalGuidance');
    const bindOvPmCheck = (id, key) => {
        const el = document.getElementById(id); if (!el) return;
        el.addEventListener('change', () => {
            _syncOvToGlobal(key, el.checked);
            import('./ui-prompt-manager.js').then(m => m.refreshPromptManager?.());
        });
    };
    bindOvPmCheck('scp-sp-ov-import-default', 'includeSystemPrompt');
    bindOvPmCheck('scp-sp-ov-native-proposals', 'nativePromptProposals');


    // Override streaming buttons
    document.querySelectorAll('.scp-ov-stream-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const val = btn.dataset.stream; _syncOvToGlobal('forceStreaming', val);
            document.querySelectorAll('.scp-ov-stream-btn').forEach(b => {
                const active = b.dataset.stream === val; b.classList.toggle('active', active);
                b.style.color = active ? 'var(--scp-accent)' : ''; b.style.borderColor = active ? 'var(--scp-accent-dim)' : ''; b.style.background = active ? 'var(--scp-accent-bg)' : '';
            });
        });
    });

    // CE override fields
    _CE_FIELDS_DEF.forEach(ceDef => {
        bindOv(ceDef.ovId, 'charField_' + ceDef.fk, true);
        if (ceDef.altGreetingPicker) {
            document.getElementById(ceDef.ovId)?.addEventListener('change', e => {
                const picker = document.getElementById('scp-sp-ov-ce-alt-greetings-picker');
                if (picker) picker.style.display = e.target.checked ? '' : 'none';
                import('../features/feature-character-ui.js').then(m => m.refreshAltGreetingsPickers());
            });
        }
    });

    // Override clear buttons
    document.querySelectorAll('.scp-sp-ov-clear[data-ovkey]').forEach(btn => {
        btn.addEventListener('click', () => {
            setSessionOverride(btn.dataset.ovkey, undefined);
            _resetOvElToEffective(btn.dataset.ovkey);
            updateSPOverrideIndicators();
            import('./ui-chat.js').then(m => m.updateMsgCount(getCurrentSession()));
        });
    });

    // ── SP background ──
    import('./ui-window.js').then(m => m._setupBgUpload('scp-sp-bg-upload-btn', 'scp-sp-bg-url', () => _syncBgToOverlay()));
}

// ─── Background Settings UI ───────────────────────────────────────────────────

export function buildBackgroundSettingsUI(container) {
    if (container) container.textContent = '배경은 실리태번 테마 색상으로 고정됩니다.';
}

// ─── Quick Prompts Settings UI ────────────────────────────────────────────────

export function buildQPSettingsUI(container) {
    if (!container) return;
    container.innerHTML = '';
    const list = document.createElement('div'); list.className = 'scp-qp-settings-list';

    const renderList = () => {
        list.innerHTML = '';
        const prompts = getSettings().quickPrompts || [];
        if (!prompts.length) { list.innerHTML = `<div style="font-size:11px;color:var(--scp-text-muted);text-align:center;padding:10px 0">빠른 프롬프트가 없습니다. 아래에서 추가하세요.</div>`; }
        prompts.forEach((qp, idx) => {
            const row = document.createElement('div'); row.className = 'scp-qp-settings-row';
            const iconBtn = document.createElement('button');
            iconBtn.type = 'button';
            iconBtn.className = 'scp-qp-settings-icon-btn';
            iconBtn.setAttribute('aria-expanded', 'false');
            const updateIcon = () => {
                const label = `아이콘 변경: ${getQPIconLabel(qp.icon)}`;
                iconBtn.innerHTML = renderQPIcon(qp.icon);
                iconBtn.title = label;
                iconBtn.setAttribute('aria-label', label);
            };
            updateIcon();
            iconBtn.addEventListener('click', async e => {
                e.stopPropagation();
                const mod = await import('./ui-widgets.js');
                if (!iconBtn.isConnected) return;
                mod.showQPIconPicker(iconBtn, qp.icon, icon => {
                    if (!getSettings().quickPrompts.includes(qp)) return;
                    qp.icon = icon;
                    saveSettings();
                    updateIcon();
                    mod.renderQuickPromptsBar();
                });
            });
            const labelInput = document.createElement('input'); labelInput.type = 'text'; labelInput.className = 'scp-qp-settings-label-input scp-sp-input'; labelInput.placeholder = "이름"; labelInput.value = qp.label || '';
            labelInput.addEventListener('input', () => { getSettings().quickPrompts[idx].label = labelInput.value; saveSettings(); import('./ui-widgets.js').then(m => m.renderQuickPromptsBar()); });
            const moveUpBtn = document.createElement('button'); moveUpBtn.className = 'scp-qp-settings-move'; moveUpBtn.textContent = '↑'; moveUpBtn.title = "위로 이동"; moveUpBtn.disabled = idx === 0;
            moveUpBtn.addEventListener('click', () => { if (idx === 0) return; const arr = getSettings().quickPrompts; [arr[idx-1], arr[idx]] = [arr[idx], arr[idx-1]]; saveSettings(); renderList(); import('./ui-widgets.js').then(m => m.renderQuickPromptsBar()); });
            const moveDnBtn = document.createElement('button'); moveDnBtn.className = 'scp-qp-settings-move'; moveDnBtn.textContent = '↓'; moveDnBtn.title = "아래로 이동"; moveDnBtn.disabled = idx === prompts.length - 1;
            moveDnBtn.addEventListener('click', () => { const arr = getSettings().quickPrompts; if (idx >= arr.length - 1) return; [arr[idx], arr[idx+1]] = [arr[idx+1], arr[idx]]; saveSettings(); renderList(); import('./ui-widgets.js').then(m => m.renderQuickPromptsBar()); });
            const delBtn = document.createElement('button'); delBtn.className = 'scp-qp-settings-del'; delBtn.innerHTML = I.trash; delBtn.title = "삭제";
            delBtn.addEventListener('click', async () => { const ok = await showCustomDialog({ type: 'confirm', title: "프롬프트 삭제", message: `"${qp.label || '이 프롬프트'}"을(를) 삭제할까요?` }); if (!ok) return; getSettings().quickPrompts.splice(idx, 1); saveSettings(); renderList(); import('./ui-widgets.js').then(m => m.renderQuickPromptsBar()); });
            const textArea = document.createElement('textarea'); textArea.className = 'scp-qp-settings-text scp-sp-textarea'; textArea.placeholder = "프롬프트 내용… ({{user}}, {{char}} 매크로 지원)"; textArea.rows = 2; textArea.value = qp.text || '';
            textArea.addEventListener('input', () => { getSettings().quickPrompts[idx].text = textArea.value; saveSettings(); });
            const controls = document.createElement('div'); controls.className = 'scp-qp-settings-controls'; controls.appendChild(moveUpBtn); controls.appendChild(moveDnBtn); controls.appendChild(delBtn);
            const top = document.createElement('div'); top.className = 'scp-qp-settings-row-top'; top.appendChild(iconBtn); top.appendChild(labelInput); top.appendChild(controls);
            row.appendChild(top); row.appendChild(textArea); list.appendChild(row);
        });
    };
    renderList();

    const addBtn = document.createElement('button'); addBtn.className = 'scp-action-btn'; addBtn.style.marginTop = '8px'; addBtn.innerHTML = `${I.plus}<span>프롬프트 추가</span>`;
    addBtn.addEventListener('click', async () => {
        const label = await showCustomDialog({ type: 'prompt', title: "새 빠른 프롬프트", message: "프롬프트 이름:", placeholder: "내 프롬프트" }); if (label === null) return;
        getSettings().quickPrompts.push({ id: 'qp_'+Date.now(), label: label.trim() || "프롬프트", icon: DEFAULT_QP_ICON, text: '' }); saveSettings(); renderList(); import('./ui-widgets.js').then(m => m.renderQuickPromptsBar());
    });
    container.appendChild(list); container.appendChild(addBtn);
}
