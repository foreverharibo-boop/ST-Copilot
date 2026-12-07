import { isHiddenCopilotPrompt } from '../utils/util-st.js';
import { sameCanonicalJson } from '../utils/util-canonical.js';

const orderId = '100001'; // SillyTavern Chat Completion Prompt Manager's global order.
const busyPresets = new Set();

function hostState() {
    const ctx = globalThis.SillyTavern?.getContext?.();
    const cm = ctx?.extensionSettings?.connectionManager;
    const profileId = cm?.selectedProfile || '';
    const profiles = (cm?.profiles || []).filter(p => p?.id === profileId);
    const profile = profiles.length === 1 ? profiles[0] : null;
    const result = { profileId, profileName: profile?.name || '', presetName: '', rows: [] };
    const select = document.getElementById('connection_profiles');
    const spinner = document.getElementById('connection_profile_spinner');
    if ((select && (select.value || '') !== profileId) || (spinner && !spinner.classList.contains('hidden'))) {
        return { result, reason: "실리태번이 연결 프로필을 바꾸는 중입니다." };
    }
    const mainApi = ctx?.mainApi || globalThis.window?.main_api;
    const mode = mainApi ? (mainApi === 'openai' ? 'cc' : 'tc') : profile?.mode || 'cc';
    if (mode === 'tc') {
        const system = ctx?.powerUserSettings?.sysprompt;
        result.presetName = system?.name || '';
        if (typeof system?.content === 'string') result.rows.push({
            id: 'sysprompt', name: system.name || "시스템 프롬프트", role: 'system', content: system.content,
            enabled: !!system.enabled, editable: false, marker: false,
            reason: "이 시스템 프롬프트는 실리태번 고급 서식에서 수정하세요.",
        });
        return { result, reason: "텍스트 완성은 채팅 완성의 프롬프트 목록 대신 고급 서식을 사용합니다." };
    }
    const manager = ctx?.getPresetManager?.('openai');
    const cc = ctx?.chatCompletionSettings;
    const selected = manager?.getSelectedPresetName?.();
    const active = cc?.preset_settings_openai || selected;
    result.profileId = profileId || 'active-preset';
    result.presetName = active || '';
    const preset = active && manager?.getCompletionPresetByName?.(active);
    if (!preset || !Array.isArray(preset.prompts)) return { result, reason: "현재 채팅 완성 프리셋이 없거나 프롬프트 정의가 없습니다." };
    if (active && selected && active !== selected) return { result, reason: "실리태번이 현재 프리셋을 바꾸는 중입니다." };
    const live = cc;
    if (!Array.isArray(live?.prompts)) return { result, reason: "현재 프리셋을 불러오는 중입니다." };
    return { ctx, result, manager, preset, live };
}

function matches(prompts, id) {
    return (prompts || []).filter(row => row?.identifier === id);
}

function draftReason(id, liveText) {
    const popup = document.getElementById('completion_prompt_manager_popup');
    const save = document.getElementById('completion_prompt_manager_popup_entry_form_save');
    if (popup?.classList.contains('openDrawer') && save?.dataset.pmPrompt === id) return "실리태번에서 이 프롬프트의 수정을 마친 뒤 여기서 변경하세요.";
    const quick = document.getElementById(id + '_prompt_quick_edit_textarea');
    if (quick && quick.value !== liveText) return "실리태번에서 빠른 수정을 먼저 마치세요.";
    return '';
}

function describe(state) {
    const { result, preset, manager, live } = state;
    if (state.reason) return { ...result, reason: state.reason };
    const source = live || preset;
    const lists = (Array.isArray(source.prompt_order) ? source.prompt_order : []).filter(group => String(group?.character_id) === orderId);
    const order = lists.length === 1 && Array.isArray(lists[0].order) ? lists[0].order : [];
    const definitions = source.prompts.filter(p => typeof p?.identifier === 'string' && p.identifier);
    const ids = new Set([...order.map(p => p?.identifier), ...definitions.map(p => p.identifier)]);
    for (const id of ids) {
        const localRows = matches(definitions, id);
        if (!localRows.length) continue;
        if (isHiddenCopilotPrompt(localRows[0])) continue;
        const prompt = localRows[0], stored = matches(preset.prompts, id), placement = matches(order, id);
        const marker = prompt.marker === true;
        let reason = '';
        if (localRows.length !== 1 || stored.length !== 1 || placement.length > 1 || lists.length > 1) reason = "저장할 프롬프트 대상을 하나로 특정할 수 없습니다.";
        else if (marker || stored[0].marker) reason = "실리태번이 생성할 때 이 자리를 채웁니다.";
        else if (typeof prompt.content !== 'string' || typeof stored[0].content !== 'string') reason = "수정할 텍스트가 없는 프롬프트입니다.";
        else if (live && prompt.content !== stored[0].content) reason = "실리태번에서 저장하지 않은 프롬프트 변경을 먼저 저장하거나 취소하세요.";
        else if (live) reason = draftReason(id, prompt.content);
        if (!reason && typeof manager.savePreset !== 'function') reason = "이 환경에서는 실리태번 프리셋을 저장할 수 없습니다.";
        result.rows.push({ id, name: prompt.name || id, role: prompt.role || 'system', content: marker ? '' : prompt.content || '',
            enabled: placement[0]?.enabled === true, attached: placement.length > 0, marker, editable: !reason, reason,
            settings: nativePromptSettings(prompt, placement[0]?.enabled === true) });
    }
    return result;
}

export function readNativePromptProfile() {
    try { return describe(hostState()); }
    catch { return { profileId: '', profileName: '', presetName: '', rows: [], reason: "선택한 프리셋을 읽지 못했습니다." }; }
}

export function activeEditablePromptNames(settings) {
    if (settings.includeSystemPrompt === false || settings.nativePromptProposals === false) return '';
    const profile = readNativePromptProfile(), controls = settings.stPromptControls || {};
    return profile.rows.filter(row => {
        const included = controls[JSON.stringify(['openai', profile.presetName, row.id])]?.included;
        return row.editable && !row.marker && (typeof included === 'boolean' ? included : row.enabled);
    }).map(row => row.name || row.id).join('\n');
}

export function nativePromptSettings(prompt, enabled) {
    return { name: prompt.name || prompt.identifier, role: prompt.role || 'system', content: prompt.content || '',
        injection_position: prompt.injection_position ?? 0, injection_depth: prompt.injection_depth ?? 4,
        injection_order: prompt.injection_order ?? 100, injection_trigger: prompt.injection_trigger || [],
        forbid_overrides: !!prompt.forbid_overrides, enabled };
}

export function readNativePromptOrder() {
    const state=hostState();if(state.reason)return null;
    const group=state.live.prompt_order?.find(g=>String(g.character_id)===orderId);
    return group?.order?.map(item=>item.identifier)||[];
}

export async function refreshNativePromptManager(loadHostModule = () => {
    const path = '/scripts/openai.js';
    return import(path);
}) {
    const manager = globalThis.SillyTavern?.getContext?.()?.promptManager || (await loadHostModule())?.promptManager;
    if (typeof manager?.render !== 'function') return false;
    manager.render(false);
    return true;
}

export async function writeNativePromptOrder(profile, identifiers, isCurrent = () => true, refresh = refreshNativePromptManager) {
    const state=hostState(),view=describe(state);
    if(state.reason||!isCurrent()||view.profileId!==profile.profileId||view.presetName!==profile.presetName)throw new Error("현재 프리셋이 바뀌었습니다. 프롬프트 매니저를 다시 여세요.");
    if(busyPresets.has(view.presetName))throw new Error("다른 프리셋 변경을 저장 중입니다.");
    const group=state.live.prompt_order?.find(g=>String(g.character_id)===orderId);
    const storedGroup=state.preset.prompt_order?.find(g=>String(g.character_id)===orderId);
    if(!group||!storedGroup||JSON.stringify(group.order)!==JSON.stringify(storedGroup.order))throw new Error("실리태번에서 변경한 프롬프트 순서를 먼저 저장하세요.");
    if(identifiers.length!==group.order.length||new Set(identifiers).size!==identifiers.length||identifiers.some(id=>!group.order.some(item=>item.identifier===id)))throw new Error("연결된 프롬프트만 순서를 바꿀 수 있습니다. 검색과 필터를 먼저 해제하세요.");
    const before=JSON.stringify(group.order),snapshot=JSON.stringify(state.preset),outgoing=structuredClone(state.preset);
    const reorder=order=>identifiers.map(id=>order.find(item=>item.identifier===id));
    outgoing.prompt_order.find(g=>String(g.character_id)===orderId).order=reorder(outgoing.prompt_order.find(g=>String(g.character_id)===orderId).order);
    busyPresets.add(view.presetName);
    try{
        await state.manager.savePreset(view.presetName,outgoing,{skipUpdate:true});
        if(JSON.stringify(state.manager.getCompletionPresetByName(view.presetName))!==snapshot||JSON.stringify(group.order)!==before)throw new Error("저장 중 프리셋이 바뀌었습니다. 다시 열어 순서를 확인하세요.");
        storedGroup.order=structuredClone(outgoing.prompt_order.find(g=>String(g.character_id)===orderId).order);
        group.order=reorder(group.order);state.ctx.saveSettingsDebounced?.();
        await refresh();
    }finally{busyPresets.delete(view.presetName);}
}

export async function writeNativePromptSettings(target, expected, next, isCurrent = () => true) {
    if (!next || Object.keys(next).some(key => !['name','role','content','enabled','injection_position','injection_depth','injection_order','injection_trigger','forbid_overrides'].includes(key)) || typeof next.enabled !== 'boolean' || typeof next.forbid_overrides !== 'boolean' || typeof next.name !== 'string' || !['system','user','assistant'].includes(next.role) ||
        typeof next.content !== 'string' || ![0,1].includes(next.injection_position) ||
        !Number.isInteger(next.injection_depth) || next.injection_depth < 0 || next.injection_depth > 10000 ||
        !Number.isInteger(next.injection_order) || Math.abs(next.injection_order) > 100000 ||
        !Array.isArray(next.injection_trigger) || next.injection_trigger.some(v => !['normal','continue','impersonate','swipe','regenerate','quiet'].includes(v))) throw new Error("프롬프트 설정이 올바르지 않습니다.");
    return writeNativePromptText(target, expected.content, next.content, isCurrent, { expected, next });
}

export async function writeNativePromptText(target, expectedText, nextText, isCurrent = () => true, config = null) {
    if (typeof expectedText !== 'string' || typeof nextText !== 'string' || !target?.id || !target.presetName) throw new Error("프롬프트 대상 또는 텍스트가 올바르지 않습니다.");
    if (busyPresets.has(target.presetName)) throw new Error("이 프리셋의 다른 변경을 저장 중입니다.");
    const state = hostState(), view = describe(state);
    const row = view.rows.find(item => item.id === target.id);
    if (!isCurrent() || view.profileId !== target.profileId || view.presetName !== target.presetName) throw new Error("선택한 프로필 또는 프리셋이 바뀌었습니다.");
    const markerToggle = row?.marker && row.reason === "실리태번이 생성할 때 이 자리를 채웁니다." && config && Object.keys(config.expected).every(key => key === 'enabled' || sameCanonicalJson(config.expected[key], config.next[key]));
    if (!row?.editable && !markerToggle) throw new Error(row?.reason || view.reason || "실리태번 프롬프트를 사용할 수 없습니다.");
    if (row.content !== expectedText) throw new Error("실리태번 프롬프트가 바뀌었습니다. 저장 전에 현재 내용을 확인하세요.");
    if (config && !sameCanonicalJson(row.settings, config.expected)) throw new Error("프롬프트 설정이 바뀌었습니다. 편집창을 다시 여세요.");
    if (!config && expectedText === nextText) return;
    const snapshot = JSON.stringify(state.preset);
    const outgoing = structuredClone(state.preset);
    const apply = (preset, next) => {
        const prompt = matches(preset.prompts, target.id)[0];
        if (config) {
            const { enabled, ...fields } = next;
            Object.assign(prompt, structuredClone(fields));
            let group = preset.prompt_order?.find(g => String(g.character_id) === orderId);
            if (!group) { preset.prompt_order ||= []; preset.prompt_order.push(group = { character_id: Number(orderId), order: [] }); }
            let placement = matches(group.order, target.id)[0];
            if (!placement) group.order.push(placement = { identifier: target.id });
            placement.enabled = !!enabled;
        } else prompt.content = nextText;
    };
    apply(outgoing, config?.next);
    busyPresets.add(target.presetName);
    try {
        // skipUpdate prevents the host from selecting this preset and reapplying unrelated settings.
        await state.manager.savePreset(target.presetName, outgoing, { skipUpdate: true });
        const stored = state.manager.getCompletionPresetByName(target.presetName);
        if (!stored || JSON.stringify(stored) !== snapshot) throw new Error("저장을 확인했지만 그동안 프리셋도 바뀌었습니다. 다시 열어 확인하세요.");
        const ctx = globalThis.SillyTavern.getContext();
        const live = ctx.chatCompletionSettings;
        const activeName = live?.preset_settings_openai || state.manager.getSelectedPresetName?.();
        const active = activeName === target.presetName;
        const liveRows = active ? matches(live?.prompts, target.id) : [];
        const conflicted = active && (liveRows.length !== 1 || (!markerToggle && liveRows[0].marker) || (markerToggle ? liveRows[0].content || '' : liveRows[0].content) !== expectedText || (config && !sameCanonicalJson(nativePromptSettings(liveRows[0], matches(live.prompt_order?.find(g => String(g.character_id) === orderId)?.order, target.id)[0]?.enabled === true), config.expected)) || draftReason(target.id, expectedText));
        // In case host settings alias this cached object, do not erase a newly edited value.
        apply(stored, config?.next);
        if (conflicted) throw new Error("프리셋은 저장했지만 저장 중 편집창이 바뀌었습니다. 초안은 보존했습니다.");
        if (active) {
            apply(live, config?.next);
            const quick = document.getElementById(target.id + '_prompt_quick_edit_textarea');
            if (quick) quick.value = nextText;
            ctx.saveSettingsDebounced?.();
        }
        const current = hostState();
        if (!isCurrent() || current.reason || current.result.profileId !== target.profileId || current.result.presetName !== target.presetName) throw new Error("원래 프리셋을 저장했습니다. 저장 중 선택한 프로필 또는 세션이 바뀌었습니다.");
    } finally {
        busyPresets.delete(target.presetName);
    }
}
