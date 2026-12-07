import { el, input, select, field } from '../ui/ui-expansion.js';
export const LOREBOOK_SETTINGS = [
    'position',
    'outletName',
    'order',
    'trigger',
    'excludeRecursion',
    'preventRecursion',
    'delayUntilRecursion',
    'depth',
    'role',
    'selectiveLogic',
    'keysecondary',
    'scanDepth',
    'caseSensitive',
    'matchWholeWords',
    'useProbability',
    'probability',
    'generationTriggers',
    'ignoreBudget',
    'groupOverride',
    'groupWeight',
    'sticky',
    'cooldown',
    'delay',
];
export const LOREBOOK_INSTRUCTIONS = `Native SillyTavern entry settings (omit unmodified fields):
- position: 0 Before Char, 1 After Char, 2 Before Author's Note, 3 After Author's Note, 4 In-chat at Depth, 5 Before Examples, 6 After Examples, 7 Outlet (set outlet_name).
- order: insertion priority (higher evaluated first; assembled in ascending order within a position).
- depth & role (used when position=4): depth default 4; role is 0 System, 1 User, 2 Assistant.
- trigger: "selective" (keyword driven), "constant" (always active), or "vectorized" (semantic activation).
- triggers vs generationTriggers: triggers = primary keywords; generationTriggers = generation filter array (normal, continue, impersonate, swipe, regenerate, quiet).
- keysecondary + selectiveLogic: 0 AND ANY, 1 NOT ALL, 2 NOT ANY, 3 AND ALL (checked after primary keyword match).
- Recursion: excludeRecursion (non-recursable), preventRecursion (content won't trigger other entries), delayUntilRecursion (0/false = off, positive integer = recursion level). Sticky entries follow native recursion rules.
- probability: 0–100 activation chance (%).
- Inclusion groups & budget: group, groupOverride, groupWeight, ignoreBudget; timed effects: sticky, cooldown, delay.
- Matching overrides: scanDepth, caseSensitive, matchWholeWords (null inherits global setting; regex keys override normal text matching).
- Preserve all fields not intentionally changed, including unknown extension settings. Graph relations never change activation rules.`;
export function patchLorebookSettings(entry, change) {
    for (const key of LOREBOOK_SETTINGS) {
        if (!Object.hasOwn(change, key)) continue;
        const value = change[key];
        if (key === 'trigger') {
            if (!['selective', 'constant', 'vectorized'].includes(value)) throw new Error("로어북 활성화 조건이 올바르지 않습니다.");
            entry.constant = value === 'constant';
            entry.vectorized = value === 'vectorized';
            entry.selective = true;
            continue;
        }
        if (key === 'outletName') {
            if (typeof value !== 'string') throw new Error("아웃렛 이름이 올바르지 않습니다.");
            entry.outletName = value.trim();
            continue;
        }
        if (key === 'position' && (!Number.isInteger(value) || value < 0 || value > 7))
            throw new Error("삽입 위치는 0~7이어야 합니다.");
        if (key === 'role' && ![0, 1, 2].includes(value)) throw new Error("역할은 0, 1, 2 중 하나여야 합니다.");
        if (key === 'selectiveLogic' && ![0, 1, 2, 3].includes(value))
            throw new Error("보조 키워드 조건이 올바르지 않습니다.");
        if (
            [
                'order',
                'depth',
                'delayUntilRecursion',
                'scanDepth',
                'probability',
                'groupWeight',
                'sticky',
                'cooldown',
                'delay',
            ].includes(key) &&
            value !== null &&
            !(key === 'delayUntilRecursion' && typeof value === 'boolean') &&
            (!Number.isInteger(value) || value < 0 || value > 100000)
        )
            throw new Error("로어북 숫자 설정이 올바르지 않습니다: " + key);
        if (key === 'probability' && value > 100) throw new Error("활성화 확률은 0~100이어야 합니다.");
        if (
            ['excludeRecursion', 'preventRecursion', 'useProbability', 'ignoreBudget', 'groupOverride'].includes(key) &&
            typeof value !== 'boolean'
        )
            throw new Error("로어북 켜기/끄기 설정이 올바르지 않습니다: " + key);
        if (['caseSensitive', 'matchWholeWords'].includes(key) && value !== null && typeof value !== 'boolean')
            throw new Error("검색 설정이 올바르지 않습니다: " + key);
        if (
            ['keysecondary', 'generationTriggers'].includes(key) &&
            (!Array.isArray(value) || value.some((v) => typeof v !== 'string'))
        )
            throw new Error("키워드 또는 생성 동작 목록이 올바르지 않습니다.");
        entry[key === 'generationTriggers' ? 'triggers' : key] = structuredClone(value);
        if (key === 'probability' && !Object.hasOwn(change, 'useProbability')) {
            entry.useProbability = true;
        }
    }
    return entry;
}
export function lorebookSettingsControls(base, change, { proposal = false } = {}) {
    const wrap = el('div', null, 'scp-x-split');
    const specs = [
        [
            'position',
            "위치",
            [
                [0, "캐릭터 앞"],
                [1, "캐릭터 뒤"],
                [2, "작가 노트 앞"],
                [3, "작가 노트 뒤"],
                [4, "채팅 내 지정 깊이"],
                [5, "대화 예시 앞"],
                [6, "대화 예시 뒤"],
                [7, "아웃렛"],
            ],
        ],
        ['outletName', "아웃렛 이름"],
        ['order', "삽입 순서"],
        [
            'trigger',
            "주입 방식",
            [
                ['selective', "일반 (키워드)"],
                ['constant', "상시 활성"],
                ['vectorized', "벡터 검색"],
            ],
        ],
        ['depth', "채팅 내 깊이"],
        [
            'role',
            "채팅 내 역할",
            [
                [0, "시스템"],
                [1, "사용자"],
                [2, "AI"],
            ],
        ],
        [
            'excludeRecursion',
            'Non-recursable',
            [
                ['false', "비활성화"],
                ['true', "활성화"],
            ],
        ],
        [
            'preventRecursion',
            "추가 재귀 방지",
            [
                ['false', "비활성화"],
                ['true', "활성화"],
            ],
        ],
        ['delayUntilRecursion', "재귀 지연 (0 = 끄기)"],
        [
            'selectiveLogic',
            "보조 키워드 조건",
            [
                [0, "하나 이상 일치 (AND ANY)"],
                [1, "모두 일치는 아님 (NOT ALL)"],
                [2, "모두 불일치 (NOT ANY)"],
                [3, "모두 일치 (AND ALL)"],
            ],
        ],
        ['keysecondary', "보조 키워드 (쉼표로 구분)"],
        ['scanDepth', "검색 깊이 (빈칸 = 전체 설정)"],
        [
            'caseSensitive',
            "대소문자 구분",
            [
                ['', "전체 설정 사용"],
                ['false', "아니요"],
                ['true', "예"],
            ],
        ],
        [
            'matchWholeWords',
            "단어 단위 일치",
            [
                ['', "전체 설정 사용"],
                ['false', "아니요"],
                ['true', "예"],
            ],
        ],
        ['probability', "활성화 확률 (0~100%)"],
    ];

    const fieldWraps = new Map();
    const resolveEffectivePos = () => {
        if (Object.hasOwn(change, 'position')) return Number(change.position);
        if (proposal && (change.outlet === true || String(change.outlet_name || '').trim())) return 7;
        return Number(base.position ?? 0);
    };
    const updateConditionalVisibility = () => {
        const effPos = resolveEffectivePos();
        const showDepth = effPos === 4 || (proposal && (Object.hasOwn(change, 'depth') || Object.hasOwn(change, 'role')));
        const showOutlet = effPos === 7 || (proposal && (change.outlet === true || Object.hasOwn(change, 'outletName') || String(change.outlet_name || '').trim() !== ''));
        for (const k of ['depth', 'role']) {
            const w = fieldWraps.get(k);
            if (w) w.style.display = showDepth ? '' : 'none';
        }
        const ow = fieldWraps.get('outletName');
        if (ow) ow.style.display = showOutlet ? '' : 'none';
    };

    const getDefault = (key) => {
        if (key === 'order' || key === 'probability') return 100;
        if (key === 'depth') return 4;
        if (key === 'excludeRecursion' || key === 'preventRecursion') return false;
        if (key === 'keysecondary') return [];
        if (key === 'outletName' || key === 'scanDepth' || key === 'caseSensitive' || key === 'matchWholeWords') return '';
        return 0;
    };

    for (const [key, label, options] of specs) {
        const hasChangeKey =
            key === 'outletName'
                ? Object.hasOwn(change, 'outletName') || (proposal && Object.hasOwn(change, 'outlet_name'))
                : key === 'trigger'
                  ? Object.hasOwn(change, 'trigger') || (proposal && Object.hasOwn(change, 'constant'))
                  : key === 'position'
                    ? Object.hasOwn(change, 'position') || (proposal && change.outlet === true)
                    : Object.hasOwn(change, key);

        let value;
        if (hasChangeKey) {
            if (key === 'outletName') value = change.outletName ?? change.outlet_name ?? '';
            else if (key === 'trigger') value = Object.hasOwn(change, 'trigger') ? change.trigger : (change.constant ? 'constant' : 'selective');
            else if (key === 'position') value = Object.hasOwn(change, 'position') ? change.position : 7;
            else value = change[key];
        } else if (key === 'trigger') {
            value = base.constant ? 'constant' : base.vectorized ? 'vectorized' : 'selective';
        } else if (key === 'outletName') {
            value = base.outletName ?? base.outlet_name ?? '';
        } else {
            value = base[key] ?? getDefault(key);
        }

        if (key === 'delayUntilRecursion' && typeof value === 'boolean') {
            value = value ? 1 : 0;
        }
        if ((key === 'scanDepth' || key === 'caseSensitive' || key === 'matchWholeWords') && value === null) {
            value = '';
        }

        const isText = key === 'keysecondary' || key === 'outletName';
        const node = options
            ? select(
                  proposal ? [['__keep', "원래 값 유지"], ...options] : options,
                  proposal && !hasChangeKey ? '__keep' : String(value),
              )
            : input(Array.isArray(value) ? value.join(', ') : value, isText ? 'text' : 'number');
        if (!options && proposal && !hasChangeKey) {
            node.value = '';
            node.placeholder = key === 'outletName' ? "아웃렛 매크로 이름…" : "원래 값 유지";
        }
        if (key === 'probability') {
            node.min = '0';
            node.max = '100';
        }
        node.dataset.setting = key;
        if (['excludeRecursion', 'preventRecursion', 'delayUntilRecursion'].includes(key)) {
            node.title = "재귀 제외: 재귀 검색에서 제외 / 추가 재귀 방지: 본문이 다른 항목을 활성화하지 않음 / 재귀 지연: 0이면 끄기, 양수는 재귀 단계";
        }
        node.addEventListener('change', () => {
            if (node.value === '__keep') {
                delete change[key];
                if (proposal && key === 'position') {
                    delete change.outlet;
                    delete change.outlet_name;
                    delete change.outletName;
                }
                if (proposal && key === 'trigger') delete change.constant;
                updateConditionalVisibility();
                return;
            }
            if (key === 'keysecondary') {
                change[key] = node.value
                    .split(',')
                    .map((s) => s.trim())
                    .filter(Boolean);
            } else if (key === 'outletName') {
                const trimmed = node.value.trim();
                if (proposal) {
                    change.outlet_name = trimmed;
                    change.outletName = trimmed;
                    if (trimmed) change.outlet = true;
                } else {
                    change.outletName = trimmed;
                }
            } else if (key === 'trigger') {
                change[key] = node.value;
                if (proposal) change.constant = node.value === 'constant';
            } else if (node.value === 'true' || node.value === 'false') {
                change[key] = node.value === 'true';
            } else if (node.value === '' && ['scanDepth', 'caseSensitive', 'matchWholeWords'].includes(key)) {
                change[key] = null;
            } else if (node.value === '' && proposal) {
                delete change[key];
            } else {
                const num = Number(node.value);
                change[key] = key === 'probability' ? Math.max(0, Math.min(100, Math.round(num))) : num;
                if (proposal && key === 'position') {
                    if (num === 7) change.outlet = true;
                    else {
                        change.outlet = false;
                        change.outlet_name = '';
                        delete change.outletName;
                    }
                }
            }
            updateConditionalVisibility();
        });
        if (key === 'outletName') {
            node.addEventListener('input', () => {
                const trimmed = node.value.trim();
                if (proposal) {
                    change.outlet_name = trimmed;
                    change.outletName = trimmed;
                } else {
                    change.outletName = trimmed;
                }
            });
        }
        const f = field(label, node);
        fieldWraps.set(key, f);
        wrap.append(f);
    }
    updateConditionalVisibility();
    return wrap;
}
