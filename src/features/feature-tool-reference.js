import { TOOL_DEFINITIONS } from '../constants.js';
import { getActiveSession } from '../session.js';
import { modal, el } from '../ui/ui-expansion.js';

export const TOOL_RESPONSE_FIELDS = {
    get_extension_readme: { extension: "확장 이름", source: 'installed or github', source_url: "문서 위치", installed_version: "확인된 설치 버전", sections: "선택한 문서 구역", available_documents: "연결된 안내 문서", next_page: "다음 페이지 또는 없음", version_note: "이 출처로 확인할 수 있는 내용", error: "조회 실패 시 표시" },
    get_extension_settings: { extensions: "확장을 지정하지 않으면 목록 반환", controls: "이름, 유형, 현재 값, 비활성 상태 · 인증 정보는 가림", text: "화면에 포함된 도움말", settings_available: "설정이 화면에 포함되어 있는지 여부", truncated: "결과가 축약되었는지 여부", error: "실패 시 표시" },
    search_chat: { found: "일치 개수", results: "일치하는 메시지 번호, 역할, 이름 및 선택적 본문" },
    search_lorebook_entry: { found: "일치 개수", results: "책, UID, 이름, 키워드, 본문 미리보기, 활성 유형과 실리태번 설정" },
    get_lorebooks: { lorebooks: "활성 로어북 이름 또는 include_entries 사용 시 책별 항목 목록", total: "이름만 반환할 때의 책 개수" },
    ask_user: { answer: "사용자가 입력한 답변 · 취소하면 답을 임의로 만들지 않음", note: "입력할 때까지 코파일럿을 일시 정지합니다. 이야기 데이터는 바꾸지 않습니다." },
    get_char_info: { name: "현재 캐릭터 이름", requested_fields: "요청한 캐릭터 항목별 속성 · 저장된 매크로 유지", alternate_greetings: "요청 시 ID와 텍스트 객체 반환", error: "활성 캐릭터가 없으면 표시" },
    get_chat_stats: { total_messages: "메시지 수", user_messages: "사용자 메시지 수", assistant_messages: "AI 메시지 수", approx_tokens: "텍스트 기반 추정", first_message_index: "첫 번호", last_message_index: "마지막 번호", char_name: "캐릭터 이름", user_name: "사용자 이름" },
    get_recent_messages: { messages: "번호, 역할, 이름, 본문 목록 · 긴 메시지는 축약", note: "반환된 메시지 번호 사용법" },
};

export function getToolReference(name, session = getActiveSession(false)) {
    const tool = TOOL_DEFINITIONS.find(item => item.name === name);
    if (!tool) return null;
    const calls = (session?.messages || []).flatMap(message => message.swipes?.[message.swipeIndex || 0]?.toolCalls || message.toolCalls || []);
    return { tool, response: TOOL_RESPONSE_FIELDS[name], latest: calls.filter(call => call.name === name).at(-1) || null };
}

export function openToolReference(name) {
    const reference = getToolReference(name);
    if (!reference) return;
    const { tool, response, latest } = reference;
    const view = modal('scp-tool-reference', tool.label + ' · Parameters', { wide: true });
    const code = value => el('pre', JSON.stringify(value, null, 2).slice(0, 24000), 'scp-tool-reference-code');
    view.body.append(el('p', tool.description, 'scp-x-intro'), el('h3', "모델이 보내는 내용"), el('p', "호출에는 { name, input }을 사용합니다. 필수 항목과 허용값은 아래에서 확인하세요.", 'scp-sp-hint'), code({ name: tool.name, input_schema: tool.schema }), el('h3', "도구 반환값"), code(response));
    if (latest) {
        const history = el('details'); history.append(el('summary', "이 세션의 최근 호출"), el('h4', "전송한 매개변수"), code(latest.input || {}), el('h4', "받은 결과"), code(latest.result ?? { status: latest.status }));
        view.body.append(history);
    } else view.body.append(el('p', "현재 세션에서 이 도구를 호출한 기록이 없습니다.", 'scp-sp-hint'));
}
