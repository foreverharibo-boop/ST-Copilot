// Shared help for the extension drawer, settings overlay and session overrides.
// Insert once beside existing controls; toggling help never rebuilds form fields.
const SETTING_HELP = {
    enabled: '코파일럿의 창과 실행 기능을 사용합니다. 꺼도 저장한 코파일럿 대화와 설정은 삭제되지 않습니다.',
    hotkeyEnabled: '입력한 단축키로 코파일럿 창을 열거나 닫습니다. 체크를 끄면 이 단축키를 사용하지 않습니다.',
    searchHotkeyEnabled: '입력한 단축키로 코파일럿 채팅 검색을 엽니다. 메인 RP에 메시지를 보내는 기능은 아닙니다.',
    commandPaletteHotkeyEnabled: '입력한 단축키로 코파일럿 명령 목록을 열어 원하는 기능을 빠르게 찾습니다.',
    floatingIconPersistent: '코파일럿 창을 연 동안에도 작은 플로팅 버튼을 표시합니다. 끄면 창을 열었을 때 버튼을 숨깁니다.',
    wobbleWindow: '창을 드래그할 때 흔들리는 애니메이션을 사용합니다. 끄면 이동 효과 없이 창을 옮깁니다.',
    performanceMode: '복잡한 화면 효과를 줄여 기기의 렌더링 부담을 낮춥니다. AI 모델의 응답 속도나 전송 토큰을 바꾸는 설정은 아닙니다.',
    completionSoundOnlyWhenUnfocused: 'AI 응답 완료음을 브라우저 창에 포커스가 없을 때만 재생합니다. 알림음을 끄기로 설정한 경우에는 소리가 나지 않습니다.',
    connectionSource: '현재 API는 실리태번에서 선택한 연결을 따릅니다. 특정 연결 프로필은 저장된 연결을 코파일럿용으로 고정하며, 직접 입력은 아래 주소·키·모델을 사용합니다.',
    connectionProfileId: '실리태번에 저장한 연결 프로필을 선택합니다. 코파일럿 요청에 사용할 API·모델 연결이며, 아래의 코파일럿 설정 프로필과는 별개입니다.',
    customUrl: 'OpenAI 호환 API의 기본 주소를 입력합니다. 직접 입력한 API 사용을 선택했을 때만 적용됩니다.',
    customKey: '직접 연결할 서비스에서 발급한 인증 키입니다. 키가 필요 없는 로컬 서버는 비워둘 수 있습니다.',
    customModel: 'API가 인식하는 정확한 모델 ID를 입력합니다. 서비스의 표시 이름과 모델 ID가 다를 수 있습니다.',
    maxTokens: 'AI가 한 번에 생성할 답변의 최대 길이입니다. 입력 컨텍스트 한도와는 다르며, 너무 작으면 답변이나 수정안이 중간에 끊길 수 있습니다.',
    contextDepth: '메인 RP에서 최근 몇 개의 메시지를 참고할지 정합니다. 0이면 자동으로 최근 메시지를 넣지 않으며, 따로 선택한 메시지는 별도로 포함될 수 있습니다.',
    contextAcknowledgementEnabled: 'RP 컨텍스트 다음에 아래 문구를 AI 역할의 확인 메시지로 넣습니다. 실제 RP에 새 답변을 작성하는 기능은 아닙니다.',
    contextAcknowledgementText: '컨텍스트를 참고했다는 확인 문구를 지정합니다. 해당 기능이 켜져 있고 문구가 있을 때 요청에 포함됩니다.',
    localHistoryLimit: '현재 코파일럿 세션에서 AI에 다시 보낼 최근 메시지 수입니다. 값을 줄여도 저장된 대화 자체가 삭제되지는 않습니다.',
    includeUserPersonality: '현재 사용자 페르소나 정보를 AI에게 전달합니다. 켜면 코파일럿이 RP 속 사용자 캐릭터의 설정을 참고할 수 있습니다.',
    autoExpandMacros: '코파일럿에 입력한 {{char}}, {{user}} 같은 실리태번 매크로를 실제 값으로 치환합니다. 매크로 문법 자체를 질문하려면 꺼두세요.',
    includeHiddenMessages: '메인 채팅에서 숨긴 메시지도 참고 대상으로 허용합니다. 켜면 보이지 않던 지시나 내용이 코파일럿 답변에 영향을 줄 수 있습니다.',
    includeAlternateSwipes: '참고하는 마지막 메시지의 다른 스와이프 답변도 AI에 전달합니다. 대안 비교에 유용하지만 전송량이 늘어날 수 있습니다.',
    applyRegexToContext: '메인 채팅을 코파일럿에 전달할 때 실리태번 정규식 스크립트를 적용합니다. 설정된 규칙에 따라 AI가 보는 텍스트가 달라집니다.',
    includeSummaryception: 'Summaryception 요약을 컨텍스트에 포함하고 이미 요약된 메시지는 제외합니다. 해당 확장의 요약을 활용해 중복된 전송량을 줄입니다.',
    useAspectEvolutia: 'Aspect: Evolutia에서 활성화한 분신 정보를 캐릭터 설명과 사용자 페르소나에 반영합니다. 해당 확장을 쓰는 경우에 적용됩니다.',
    reasoningTrimStrings: 'AI 응답에서 지울 문자열을 한 줄에 하나씩 지정합니다. 빈 추론 태그 등 불필요한 표시를 정리할 때 사용하며, 입력한 일반 문장도 제거 대상이 될 수 있습니다.',
    includeSystemPrompt: '실리태번 프리셋의 프롬프트 내용을 코파일럿이 참고하도록 포함합니다. 이 옵션만으로 메인 RP 프리셋을 수정하지는 않습니다. 프롬프트 양만큼 입력 토큰이 늘 수 있습니다.',
    nativePromptProposals: 'AI가 지원되는 프롬프트의 수정안을 제안하도록 허용합니다. 제안 내용과 적용 대상을 확인해 반영하는 기능이며, 단순히 참고용으로 포함하는 옵션과는 다릅니다.',
    promptProposalGuidance: 'AI가 프롬프트 수정안을 작성할 때 따를 규칙과 출력 형식입니다. 필요한 매크로와 형식을 지우면 수정안을 인식하지 못할 수 있습니다.',
    systemPrompt: '코파일럿의 역할·답변 방식·기본 행동을 정하는 지시문입니다. 메인 RP 프리셋과 별개이며, 초기화 버튼은 이 지시문을 내장 기본값으로 되돌립니다.',
    charEditAIEnabled: '코파일럿이 캐릭터 카드 수정안을 만들 수 있도록 지시와 형식을 제공합니다. 실제 반영할 내용은 수정안에서 확인하세요. 끄는 것만으로 기존 수정이 되돌아가지는 않습니다.',
    charEditPrompt: '캐릭터 수정·생성 제안을 작성하는 규칙입니다. 포함할 캐릭터 정보는 컨텍스트의 캐릭터 항목 선택도 함께 확인하세요.',
    lorebookAIManageEnabled: 'AI가 로어북 항목의 생성·수정 제안을 만들도록 허용합니다. 실제 적용 가능 여부는 제안창과 저장 지원 상태에 따라 안내됩니다.',
    lorebookAutoKeyword: '최근 메시지에서 로어북 호출 키워드를 찾아 관련 항목을 코파일럿 컨텍스트에 포함합니다. 책의 내용을 자동 번역하거나 고치는 기능은 아닙니다.',
    lorebookManagePrompt: '로어북 수정안을 작성할 때 따를 규칙과 출력 형식입니다. 활성 로어북과 출력 형식을 넣는 매크로를 유지하는 것이 좋습니다.',
    lorebookSTScanDepth: '로어북 호출 키워드를 찾을 메인 RP의 최근 메시지 수입니다. 값을 키우면 더 이전 대화의 키워드도 참고합니다.',
    lorebookCopilotScanDepth: '로어북 호출 키워드를 찾을 코파일럿 대화의 최근 메시지 수입니다. 메인 RP 검색 범위와 별도로 적용됩니다.',
    chatEditAIEnabled: 'AI가 채팅 메시지의 수정안을 제안하도록 허용합니다. 대화에 대한 일반적인 질문만 할 때는 필요하지 않으며, 실제 변경 대상과 내용은 제안에서 확인하세요.',
    chatEditPrompt: '채팅 메시지 수정안의 작성 규칙입니다. 메시지 식별자와 출력 형식 매크로는 AI가 수정 대상을 구분하는 데 사용됩니다.',
    memoryEnabled: '코파일럿이 중요한 정보를 별도 기억으로 보관하고 관리하는 기능입니다. 모든 RP 메시지를 자동 백업하는 기능은 아닙니다.',
    requireMemoryApproval: 'AI가 기억을 저장하려 할 때 승인 여부를 묻습니다. 끄면 AI가 생성한 기억이 별도 승인 없이 저장될 수 있습니다.',
    memoryInject: '저장된 기억을 AI 요청의 컨텍스트에 포함합니다. 끄면 기억은 보관하되 답변의 참고 정보로 주입하지 않습니다.',
    memoryNotify: '기억이 저장되었을 때 화면 알림을 표시합니다. 기억 저장 여부를 승인하는 설정은 별도로 있습니다.',
    memoryManagePrompt: '어떤 정보를 기억하고 어떤 형식으로 관리할지 AI에 알려주는 지시문입니다. 기억 목록 자체를 편집하는 칸은 아닙니다.',
    toolsEnabled: 'AI가 허용된 도구로 채팅·로어북 등을 조회하거나 추가 정보를 요청할 수 있게 합니다. 도구 결과를 읽고 답하는 과정에서 추가 요청과 토큰이 발생할 수 있습니다.',
    pickerPreviewLines: '컨텍스트 메시지를 고르는 화면에서 각 메시지의 앞부분을 몇 줄 보여줄지 정합니다. AI에게 보내는 메시지 길이를 자르는 설정은 아닙니다.',
    pickerPreviewLastLines: '메시지 선택 화면에서 끝부분도 지정한 줄 수만큼 보여줍니다. 0이면 끝부분 미리보기만 숨깁니다.',
    imageAnalysisMode: '직접 전송은 이미지를 현재 API에 보내므로 이미지 입력을 지원하는 모델이 필요합니다. 이미지 설명 생성은 Image Captioning 확장으로 설명문을 만든 뒤 활용합니다.',
};
const CHARACTER_HELP = {
    tags: '캐릭터 카드의 분류 태그를 전달합니다. 분위기나 장르를 참고하는 데 쓰입니다.',
    description: '카드의 외모·배경 등 설명란을 전달합니다. 캐릭터 설정 질문과 수정의 주요 참고 정보입니다.',
    personality: '성격란을 전달합니다. 코파일럿이 성격과 행동 성향을 참고하게 합니다.',
    scenario: '상황란을 전달합니다. 배경과 현재 시나리오 설정을 참고하게 합니다.',
    first_mes: '카드에 저장된 첫 메시지를 전달합니다. 현재 채팅의 최신 메시지를 뜻하지 않습니다.',
    mes_example: '대화 예시를 전달합니다. 캐릭터의 말투와 반응 방식을 참고하게 합니다.',
    authors_note: '작가 노트 내용을 참고 정보에 포함합니다. 켜는 것만으로 노트를 편집하지 않습니다.',
    creator_notes: '카드 제작자의 안내문을 전달합니다. 캐릭터 설정 외에 사용법·주의 사항이 포함되어 있을 수 있습니다.',
    system_prompt: '캐릭터 카드의 메인 프롬프트 덮어쓰기 항목을 참고 정보로 전달합니다. 이 체크로 실리태번 프롬프트를 덮어쓰지는 않습니다.',
    post_history_instructions: '카드의 대화 내역 뒤 지시문을 참고 정보로 전달합니다. 캐릭터별 추가 지시를 확인할 때 유용합니다.',
    alternate_greetings: '카드의 대체 첫 메시지를 참고 대상으로 포함합니다. 아래에서 필요한 인사말을 고를 수 있고, 많은 항목을 넣으면 입력량이 늘어납니다.',
};

function addHelp(id, text, placement = 'auto') {
    const control = document.getElementById(id);
    if (!control || !text || document.getElementById(`${id}-detail`)) return;
    // Registry IDs also include the live chat toolbar. Help belongs only in settings.
    if (!control.closest('.st-copilot-settings, #scp-settings-overlay')) return;
    const help = document.createElement('small');
    help.id = `${id}-detail`;
    help.className = 'scp-setting-detail';
    help.textContent = text;
    const checkboxText = control.matches('input[type="checkbox"]')
        ? control.closest('label')?.querySelector(':scope > span') : null;
    if (placement === 'parent') (control.closest('.scp-sp-ov-wrap') || control.parentElement).after(help);
    else if (control.closest('.scp-ext-shortcut') || (control.matches('input[type="checkbox"]') && /hotkey-enabled$/.test(id))) control.closest('.scp-ext-shortcut, .scp-sp-row').after(help);
    else if (checkboxText) {
        const title = document.createElement('span');
        title.className = 'scp-setting-title';
        title.append(...checkboxText.childNodes);
        checkboxText.append(title, help);
    }
    else {
        // Keep paired fields, range labels and shortcut inputs on their original row.
        const row = control.closest('.scp-sp-ov-wrap, .scp-ext-shortcut, .scp-sp-row');
        if (row) row.after(help);
        else control.after(help);
    }
    const describedBy = new Set((control.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean));
    describedBy.add(help.id);
    control.setAttribute('aria-describedby', [...describedBy].join(' '));
}

export function setupSettingDescriptions(defs, characterDefs, overrides) {
    for (const def of defs) {
        const text = SETTING_HELP[def.key];
        for (const id of [def.stId, def.spId]) if (id) addHelp(id, text);
        const overrideId = overrides[def.key]?.[0];
        if (overrideId && text) addHelp(overrideId, `${text} 여기서 변경한 값은 현재 코파일럿 세션에만 적용되며, 초기화하면 전체 설정을 따릅니다.`);
    }
    for (const def of characterDefs) {
        for (const id of [def.stId, def.spId, def.ovId]) if (id) addHelp(id, CHARACTER_HELP[def.fk]);
    }
    const extras = [
        ['profile-select', '연결 방식·컨텍스트·프롬프트 등 코파일럿 설정 묶음을 이름별로 저장합니다. 저장은 현재 값을 덮어쓰고, 새로 만들기는 기본값으로 시작합니다. 복제·이름 변경·삭제는 선택한 설정 프로필에 적용됩니다. 캐릭터·채팅 버튼으로 자동 적용 대상을 연결하거나 해제합니다. 저장된 대화를 삭제하는 기능은 아닙니다.', 'parent'],
        ['sound-settings', '응답 완료 시 재생할 알림음과 음량을 정합니다. 소리를 시험 재생하거나 사용자 음원을 추가할 수 있습니다. 끄기를 선택하면 완료음이 나지 않습니다.'],
        ['clear-sessions', '세션 비우기는 현재 메인 채팅에 연결된 코파일럿 대화들을 확인 후 삭제합니다. 기록·파일 정리는 완료된 수정 이력의 이전 사본 또는 선택한 저장파일을 정리합니다. 현재 실리태번에 반영된 캐릭터·로어북 원본은 바꾸지 않지만, 이력을 지우면 해당 되돌리기를 사용할 수 없고 파일을 지우면 그 파일의 코파일럿 대화도 사라집니다. 디버그 기록은 진단용 파일을 내려받습니다.', 'parent'],
        ['open-memory-settings', '저장된 기억 목록을 보고 직접 추가·수정·삭제하는 설정 화면을 엽니다.'],
        ['open-tools-settings', '사용할 도구를 개별로 켜고 끄거나 도구 호출 제한과 지시문을 조정하는 화면을 엽니다.'],
    ];
    for (const [suffix, text, placement] of extras) {
        for (const prefix of ['scp-', 'scp-sp-']) addHelp(prefix + suffix, text, placement);
    }
    for (const id of ['scp-st-stream-auto', 'scp-sp-stream-auto', 'scp-sp-ov-stream-auto']) {
        addHelp(id, '자동은 연결 설정을 따르고, 켜기는 답변을 생성되는 대로 표시하며, 끄기는 완료 후 한 번에 받습니다. 사용 API의 스트리밍 지원이 필요하고, 사용자에게 질문하는 도구는 스트리밍이 켜져 있어야 합니다.', 'parent');
    }
    addHelp('scp-sp-qp-container', '자주 쓰는 요청을 빠른 프롬프트 버튼으로 만들어 재사용합니다. 이름·내용·표시 아이콘 등을 편집하며, 프롬프트 모음은 여러 항목을 묶어 저장하거나 불러오는 용도입니다.');
    addHelp('scp-sp-reset-all-overrides', '현재 코파일럿 세션에 지정한 별도 설정을 모두 해제하고 전체 설정을 따르게 합니다. 대화와 전체 설정 자체는 삭제하지 않습니다.', 'parent');
    addHelp('scp-sp-tools-max-rounds', '한 응답 안에서 도구 결과를 받고 AI를 다시 호출하는 최대 반복 횟수입니다. 한 차례에 여러 도구를 요청할 수도 있습니다. 값을 늘리면 더 많은 조회를 할 수 있지만 시간과 토큰 사용량도 늘 수 있습니다.');
    addHelp('scp-sp-tools-prompt', 'AI가 언제 어떤 도구를 호출할지 정하는 지시문입니다. 도구 목록과 호출 형식 매크로를 유지해야 사용 가능한 도구를 올바르게 안내할 수 있습니다.');
    addHelp('scp-sp-open-changelog', '버전별 변경 사항을 직접 확인합니다. 시작·새로고침·업데이트 후에는 이 창을 자동으로 열지 않습니다.');
    addHelp('scp-open-window', '코파일럿 대화창을 엽니다. 사용 안내 시작은 주요 화면과 조작법을 순서대로 보여줍니다.', 'parent');
    addHelp('scp-sp-memory-add-btn', '새 기억을 직접 작성합니다. 목록에서 기억을 수정·삭제할 수 있으며, 모든 기억 삭제는 기억 목록을 비웁니다. 메인 RP 메시지를 삭제하는 기능은 아닙니다.', 'parent');
}

export function updateSettingDescriptions(visible = true) {
    for (const root of document.querySelectorAll('.st-copilot-settings, #scp-settings-overlay')) {
        root.classList.toggle('scp-hide-details', visible === false);
    }
}
