import { getSettings, saveSettings } from '../session.js';
import { el, field, input, select, action, toggle } from '../ui/ui-expansion.js';

import { DEFAULT_GRAPH_EXTRACTION_PROMPT, DEFAULT_GRAPH_PROMPTS } from './feature-prompt-defaults.js';
export { DEFAULT_PROMPT_EDITING_INSTRUCTIONS, DEFAULT_GRAPH_EXTRACTION_PROMPT, DEFAULT_GRAPH_PROMPTS } from './feature-prompt-defaults.js';

export function graphAnalysisConfig(mode) {
    return getSettings().graphAnalysis?.[mode] || {};
}
function intSetting(value, fallback, min, max) {
    const number = Math.trunc(Number(value));
    return Number.isFinite(number) && number >= min ? Math.min(max, number) : fallback;
}
function resolveGenerationSettings(config, effective, stage) {
    const settings = { ...effective, forceStreaming: config.forceStreaming || 'off' };
    if (config.connectionProfileId) {
        settings.connectionSource = 'profile';
        settings.connectionProfileId = config.connectionProfileId;
    }
    if (config.maxTokens !== '' && config.maxTokens !== undefined) {
        const tokens = Number(config.maxTokens);
        if (!Number.isSafeInteger(tokens) || tokens < 1) throw new Error(`AI 분석 ${stage} 최대 출력 토큰은 1 이상의 정수여야 합니다.`);
        settings.maxTokens = tokens;
    }
    if (config.reasoning) settings.analysisReasoning = config.reasoning;
    return settings;
}
export function resolveGraphAnalysisSettings(mode, effective, config = graphAnalysisConfig(mode)) {
    const extractionConfig = config.extraction || {};
    const strategy = config.strategy === 'direct' ? 'direct' : 'two-stage';
    const extraction = {
        settings: strategy === 'two-stage' ? resolveGenerationSettings(extractionConfig, effective, "추출") : { ...effective },
        prompt: extractionConfig.prompt?.trim() || DEFAULT_GRAPH_EXTRACTION_PROMPT,
        entriesPerBatch: intSetting(extractionConfig.entriesPerBatch, 50, 1, 500),
        inputTokens: intSetting(extractionConfig.inputTokens, 4000, 512, 100000),
        summaryChars: intSetting(extractionConfig.summaryChars, 1200, 100, 10000),
        factsPerEntry: intSetting(extractionConfig.factsPerEntry, 8, 1, 100),
        useCache: extractionConfig.useCache !== false,
    };
    return {
        settings: resolveGenerationSettings(config, effective, "관계"),
        entriesPerBatch: intSetting(config.entriesPerBatch, 50, 2, 500),
        prompt: config.prompt?.trim() || DEFAULT_GRAPH_PROMPTS[mode],
        strategy,
        useCache: extractionConfig.useCache !== false,
        inputTokens: intSetting(config.inputTokens, 4000, 512, 100000),
        candidatesPerEntry: intSetting(config.candidatesPerEntry, 10, 1, 100),
        discoveryScope: config.discoveryScope === 'selection' ? 'selection' : 'graph',
        minimumConfidence: config.minimumConfidence !== '' && config.minimumConfidence !== undefined && Number.isFinite(Number(config.minimumConfidence))
            ? Math.max(0, Math.min(1, Number(config.minimumConfidence)))
            : 0.5,
        extraction,
    };
}
function profiles() {
    const ctx = SillyTavern.getContext();
    try { return ctx.ConnectionManagerRequestService?.getSupportedProfiles?.() || ctx.extensionSettings?.connectionManager?.profiles || []; }
    catch { return []; }
}
const STREAMING = [['off', "끄기"], ['on', "켜기"], ['auto', "연결 설정 사용"]];
const REASONING = [['', "연결 설정 사용"], ['none', "없음"], ['minimal', "최소"], ['low', "낮음"], ['medium', "보통"], ['high', "높음"], ['xhigh', "매우 높음"]];

export function mountAnalysisSettings(container, surface, { onChange } = {}) {
    if (!container || document.querySelector(`[data-analysis-settings="${surface}"]`)) return;
    const root = el('details', null, 'scp-analysis-settings scp-sp-group');
    root.dataset.analysisSettings = surface;
    root.append(el('summary', "관계도 · AI 분석"));
    root.append(el('p', "원문을 바로 분석하거나 사실 추출 후 관계를 분석하는 2단계 방식을 선택하세요. 각 단계의 생성 설정은 별도이며, 토큰은 추정값입니다.", 'scp-x-muted'));
    const appendControl = (parent, mode, title, key, stage, control, valueLabel) => {
        control.dataset.analysisMode = mode;
        control.dataset.analysisKey = key;
        if (stage) control.dataset.analysisStage = stage;
        control.setAttribute('aria-label', `${title} · ${valueLabel}`);
        control.addEventListener(key === 'prompt' || key === 'maxTokens' || key === 'inputTokens' ? 'input' : 'change', () => {
            const modeSettings = ((getSettings().graphAnalysis ||= {})[mode] ||= {}),
                target = stage ? (modeSettings[stage] ||= {}) : modeSettings;
            target[key] = control.value;
            saveSettings(); syncAnalysisSettings(control);
            onChange?.();
            if (surface !== 'graph') document.dispatchEvent(new Event('scp-graph-analysis-settings-changed'));
        });
        parent.append(field(valueLabel, control));
        return control;
    };
    const profileControl = () => select([['', "코파일럿 연결 사용"]], ''),
        maxTokensControl = () => {
            const control = input('', 'number'); control.min = '1'; control.step = '1'; control.placeholder = "연결 설정 사용"; return control;
        },
        streamingControl = () => select(STREAMING, 'off'),
        reasoningControl = () => select(REASONING, '');
    for (const [mode, title] of [['selected', "선택 항목 AI 분석"], ['all', "전체 AI 분석"]]) {
        const modeSection = el('details', null, 'scp-analysis-mode');
        modeSection.append(el('summary', title));
        const strategy = appendControl(modeSection, mode, title, 'strategy', null,
            select([['two-stage', "2단계 · 사실 추출 후 관계 분석"], ['direct', "직접 · 원문 항목 분석"]], 'two-stage'), "분석 방식");
        const discoveryScope = appendControl(modeSection, mode, title, 'discoveryScope', null,
            select([['graph', "전체 관계도"], ['selection', "선택 항목과 주변 항목"]], 'graph'), "추출 범위");
        const candidates = input(10, 'number'); candidates.min = '1'; candidates.max = '100'; candidates.step = '1';
        appendControl(modeSection, mode, title, 'candidatesPerEntry', null, candidates, "항목당 관계 후보 수");

        const relation = el('details', null, 'scp-analysis-mode');
        relation.append(el('summary', "2단계 · 관계 분석 (직접 분석에서도 사용)"));
        const relationProfile = appendControl(relation, mode, title, 'connectionProfileId', null, profileControl(), "연결 프로필"),
            relationModel = el('small', '', 'scp-x-muted');
        relationModel.dataset.analysisModel = mode;
        appendControl(relation, mode, title, 'maxTokens', null, maxTokensControl(), "최대 출력 토큰");
        appendControl(relation, mode, title, 'reasoning', null, reasoningControl(), "추론 강도");
        appendControl(relation, mode, title, 'forceStreaming', null, streamingControl(), "스트리밍");
        const relationEntries = input(50, 'number'); relationEntries.min = '2'; relationEntries.max = '500'; relationEntries.step = '1';
        appendControl(relation, mode, title, 'entriesPerBatch', null, relationEntries, "요청당 항목 수");
        const relationInputTokens = input(4000, 'number'); relationInputTokens.min = '512'; relationInputTokens.max = '100000'; relationInputTokens.step = '256';
        appendControl(relation, mode, title, 'inputTokens', null, relationInputTokens, "2단계 입력 토큰 한도");
        const minConfidence = input(0.5, 'number'); minConfidence.min = '0'; minConfidence.max = '1'; minConfidence.step = '0.05';
        appendControl(relation, mode, title, 'minimumConfidence', null, minConfidence, "최소 관계 신뢰도");
        const relationPrompt = el('textarea', null, 'scp-sp-textarea'); relationPrompt.rows = 8;
        appendControl(relation, mode, title, 'prompt', null, relationPrompt, "관계 분석 프롬프트");
        relation.append(relationModel, action("관계 분석 프롬프트 초기화", () => {
            ((getSettings().graphAnalysis ||= {})[mode] ||= {}).prompt = '';
            saveSettings(); syncAnalysisSettings(); onChange?.();
            if (surface !== 'graph') document.dispatchEvent(new Event('scp-graph-analysis-settings-changed'));
        }));

        const extraction = el('details', null, 'scp-analysis-mode');
        extraction.append(el('summary', "1단계 · 사실 추출 (2단계 방식)"));
        const extractionProfile = appendControl(extraction, mode, title, 'connectionProfileId', 'extraction', profileControl(), "사실 추출 연결 프로필"),
            extractionModel = el('small', '', 'scp-x-muted');
        extractionModel.dataset.analysisModel = mode; extractionModel.dataset.analysisStage = 'extraction';
        appendControl(extraction, mode, title, 'maxTokens', 'extraction', maxTokensControl(), "사실 추출 최대 출력 토큰");
        appendControl(extraction, mode, title, 'reasoning', 'extraction', reasoningControl(), "사실 추출 추론 강도");
        appendControl(extraction, mode, title, 'forceStreaming', 'extraction', streamingControl(), "사실 추출 스트리밍");
        const extractionEntries = input(50, 'number'); extractionEntries.min = '1'; extractionEntries.max = '500'; extractionEntries.step = '1';
        appendControl(extraction, mode, title, 'entriesPerBatch', 'extraction', extractionEntries, "묶음당 추출 항목 수");
        const extractionInputTokens = input(4000, 'number'); extractionInputTokens.min = '512'; extractionInputTokens.max = '100000'; extractionInputTokens.step = '256';
        appendControl(extraction, mode, title, 'inputTokens', 'extraction', extractionInputTokens, "사실 추출 입력 토큰 한도");
        const summaryChars = input(1200, 'number'); summaryChars.min = '100'; summaryChars.max = '10000'; summaryChars.step = '100';
        appendControl(extraction, mode, title, 'summaryChars', 'extraction', summaryChars, "항목당 최대 요약 글자 수");
        const factsPerEntry = input(8, 'number'); factsPerEntry.min = '1'; factsPerEntry.max = '100'; factsPerEntry.step = '1';
        appendControl(extraction, mode, title, 'factsPerEntry', 'extraction', factsPerEntry, "항목당 최대 사실 수");
        const useCache = toggle("내용이 같으면 이전 추출 결과 재사용", true, checked => {
            (((getSettings().graphAnalysis ||= {})[mode] ||= {}).extraction ||= {}).useCache = checked;
            saveSettings();
            syncAnalysisSettings(useCache.querySelector('input'));
            onChange?.();
            if (surface !== 'graph') document.dispatchEvent(new Event('scp-graph-analysis-settings-changed'));
        });
        useCache.querySelector('input').dataset.analysisMode = mode;
        useCache.querySelector('input').dataset.analysisStage = 'extraction';
        useCache.querySelector('input').dataset.analysisKey = 'useCache';
        useCache.querySelector('input').setAttribute('aria-label', `${title} · 추출 캐시 재사용`);
        extraction.append(useCache);
        const extractionPrompt = el('textarea', null, 'scp-sp-textarea'); extractionPrompt.rows = 8;
        appendControl(extraction, mode, title, 'prompt', 'extraction', extractionPrompt, "사실 추출 프롬프트");
        extraction.append(extractionModel, action("추출 프롬프트 초기화", () => {
            ((((getSettings().graphAnalysis ||= {})[mode] ||= {}).extraction ||= {})).prompt = '';
            saveSettings(); syncAnalysisSettings(); onChange?.();
            if (surface !== 'graph') document.dispatchEvent(new Event('scp-graph-analysis-settings-changed'));
        }));
        modeSection.append(relation, extraction);
        const syncStrategyVisibility = () => {
            const twoStage = strategy.value === 'two-stage';
            extraction.hidden = !twoStage;
            discoveryScope.closest('.scp-x-field').hidden = !twoStage;
            candidates.closest('.scp-x-field').hidden = !twoStage;
        };
        strategy.addEventListener('change', syncStrategyVisibility);
        syncStrategyVisibility();
        root.append(modeSection);
    }
    container.after(root);
    syncAnalysisSettings();
}
export function syncAnalysisSettings(except) {
    const available = profiles();
    for (const control of document.querySelectorAll('[data-analysis-key]')) {
        if (control === except) continue;
        const mode = control.dataset.analysisMode,
            stage = control.dataset.analysisStage,
            modeConfig = graphAnalysisConfig(mode),
            config = stage ? modeConfig[stage] || {} : modeConfig,
            key = control.dataset.analysisKey;
        if (key === 'connectionProfileId') {
            control.replaceChildren();
            for (const [id, name] of [['', "코파일럿 연결 사용"], ...available.map(p => [p.id, p.name])]) {
                const option = el('option', name); option.value = id; control.append(option);
            }
            if (config.connectionProfileId && !available.some(p => p.id === config.connectionProfileId)) {
                const missing = el('option', "사용할 수 없는 프로필 · 다른 프로필을 선택하세요"); missing.value = config.connectionProfileId; control.append(missing);
            }
        }
        const fallback = key === 'prompt'
            ? stage === 'extraction' ? DEFAULT_GRAPH_EXTRACTION_PROMPT : DEFAULT_GRAPH_PROMPTS[mode]
            : key === 'strategy' ? 'two-stage'
                : key === 'discoveryScope' ? 'graph'
                    : key === 'entriesPerBatch' ? 50
                        : key === 'inputTokens' ? 4000
                            : key === 'candidatesPerEntry' ? 10
                                : key === 'summaryChars' ? 1200
                                    : key === 'factsPerEntry' ? 8
                                        : key === 'minimumConfidence' ? 0.5
                                            : key === 'useCache' ? true
                                                : key === 'forceStreaming' ? 'off' : '';
        const value = config[key] ?? fallback;
        if (key !== 'useCache') control.value = key === 'prompt' ? value || fallback : value;
        if (key === 'useCache') control.checked = value !== false;
    }
    for (const label of document.querySelectorAll('[data-analysis-model]')) {
        const mode = label.dataset.analysisModel,
            config = label.dataset.analysisStage ? graphAnalysisConfig(mode).extraction || {} : graphAnalysisConfig(mode),
            profile = available.find(p => p.id === config.connectionProfileId);
        label.textContent = config.connectionProfileId ? (profile ? "모델: " + (profile.model || 'from the selected profile preset') : "이 프로필을 사용할 수 없습니다. 분석을 멈추고 이유를 표시합니다.") : "코파일럿에 적용된 연결과 모델을 사용합니다.";
    }
}
