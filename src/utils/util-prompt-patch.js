import { locateAnchor } from './util-text.js';

const PROMPT_SETTINGS = new Set(['name','role','content','enabled','injection_position','injection_depth','injection_order','injection_trigger','forbid_overrides']);
const TRIGGERS = new Set(['normal','continue','impersonate','swipe','regenerate','quiet']);
const MAX_PROMPT_TEXT = 1_000_000;

function resolveSingleTarget(text, needle, errorMessage) {
    const exactStart = text.indexOf(needle);
    if (exactStart >= 0) {
        if (text.indexOf(needle, exactStart + 1) !== -1) throw new Error(errorMessage);
        return { start: exactStart, end: exactStart + needle.length };
    }
    if (needle.includes('||')) {
        const located = locateAnchor(text, needle);
        if (located.hit) return { start: located.hit.start, end: located.hit.end };
    }
    throw new Error(errorMessage);
}

function validateSettingValue(key, value) {
    if (!PROMPT_SETTINGS.has(key)) throw new Error("지원하지 않는 프롬프트 설정: " + key);
    if (key === 'name' || key === 'content') {
        if (typeof value !== 'string' || value.length > MAX_PROMPT_TEXT) throw new Error("올바르지 않은 프롬프트 설정: " + key);
    } else if (key === 'role') {
        if (!['system','user','assistant'].includes(value)) throw new Error("프롬프트 역할이 올바르지 않습니다.");
    } else if (key === 'enabled' || key === 'forbid_overrides') {
        if (typeof value !== 'boolean') throw new Error('Invalid boolean prompt setting: ' + key);
    } else if (key === 'injection_position') {
        if (![0,1].includes(value)) throw new Error("프롬프트 삽입 위치가 올바르지 않습니다.");
    } else if (key === 'injection_depth') {
        if (!Number.isInteger(value) || value < 0 || value > 10000) throw new Error("프롬프트 삽입 깊이가 올바르지 않습니다.");
    } else if (key === 'injection_order') {
        if (!Number.isInteger(value) || Math.abs(value) > 100000) throw new Error("프롬프트 삽입 순서가 올바르지 않습니다.");
    } else if (key === 'injection_trigger') {
        if (!Array.isArray(value) || value.some(trigger => !TRIGGERS.has(trigger))) throw new Error("프롬프트 생성 동작이 올바르지 않습니다.");
    }
    return value;
}

export function validatePromptSettingsPatch(settings) {
    if (!settings || typeof settings !== 'object' || Array.isArray(settings)) throw new Error("프롬프트 설정은 객체여야 합니다.");
    const result = {};
    for (const [key, value] of Object.entries(settings)) result[key] = validateSettingValue(key, value);
    return result;
}

function validateReplacement(replacement) {
    if (!replacement || typeof replacement !== 'object' || Array.isArray(replacement)) {
        throw new Error("각 교체에는 기준 문구와 대체할 문자열이 필요합니다.");
    }
    const keys = Object.keys(replacement);
    const hasAnchor = Object.hasOwn(replacement, 'anchor');
    const hasFind = Object.hasOwn(replacement, 'find');
    if (
        keys.some(key => !['anchor', 'find', 'replace'].includes(key)) ||
        (hasAnchor && hasFind) ||
        (!hasAnchor && !hasFind) ||
        typeof replacement.replace !== 'string' ||
        replacement.replace.length > MAX_PROMPT_TEXT
    ) {
        throw new Error("각 교체에는 비어 있지 않은 기준 문구와 대체할 문자열만 필요합니다.");
    }
    const needle = hasAnchor ? replacement.anchor : replacement.find;
    if (typeof needle !== 'string' || !needle || needle.length > MAX_PROMPT_TEXT) {
        throw new Error("각 교체에는 비어 있지 않은 기준 문구와 대체할 문자열만 필요합니다.");
    }
    return { find: needle, replace: replacement.replace };
}

function validateOperation(operation) {
    if (!operation || typeof operation !== 'object' || Array.isArray(operation)) throw new Error("프롬프트 수정 동작이 올바르지 않습니다.");
    const { type, text } = operation;
    if (type === 'append' || type === 'prepend' || type === 'full_content') {
        if (Object.keys(operation).some(key => !['type','text'].includes(key)) || typeof text !== 'string' || text.length > MAX_PROMPT_TEXT) throw new Error("올바르지 않은 프롬프트 수정 동작: " + type);
        return { type, text };
    }
    if (type === 'insert_before' || type === 'insert_after' || type === 'replace') {
        const hasAnchor = Object.hasOwn(operation, 'anchor');
        const hasTarget = Object.hasOwn(operation, 'target');
        const target = hasAnchor ? operation.anchor : operation.target;
        if (Object.keys(operation).some(key => !['type','target','anchor','text'].includes(key)) || (hasAnchor && hasTarget) || typeof target !== 'string' || !target || typeof text !== 'string' || target.length > MAX_PROMPT_TEXT || text.length > MAX_PROMPT_TEXT) throw new Error("올바르지 않은 프롬프트 수정 동작: " + type);
        return { type, target, text };
    }
    if (type === 'delete') {
        const hasAnchor = Object.hasOwn(operation, 'anchor');
        const hasTarget = Object.hasOwn(operation, 'target');
        const target = hasAnchor ? operation.anchor : operation.target;
        if (Object.keys(operation).some(key => !['type','target','anchor'].includes(key)) || (hasAnchor && hasTarget) || typeof target !== 'string' || !target || target.length > MAX_PROMPT_TEXT) throw new Error("프롬프트 삭제 동작이 올바르지 않습니다.");
        return { type, target };
    }
    throw new Error("지원하지 않는 프롬프트 수정 동작: " + type);
}

export function validateNativePromptChange(change) {
    if (!change || typeof change !== 'object' || Array.isArray(change) || Object.keys(change).some(key => !['id','replacements','operations','settings'].includes(key)) ||
        typeof change.id !== 'string' || !change.id.trim() || change.id.length > 500) throw new Error("변경할 정확한 프롬프트 ID 하나를 지정해야 합니다.");
    const replacements = change.replacements === undefined ? [] : change.replacements;
    const operations = change.operations === undefined ? [] : change.operations;
    if (!Array.isArray(replacements) || replacements.length > 100 || !Array.isArray(operations) || operations.length > 100) throw new Error("프롬프트 수정 동작이 올바르지 않습니다.");
    const checkedReplacements = replacements.map(validateReplacement);
    const checkedOperations = operations.map(validateOperation);
    const settings = change.settings === undefined ? undefined : validatePromptSettingsPatch(change.settings);
    if (checkedOperations.some(operation => operation.type === 'full_content') && checkedOperations.length > 1) throw new Error('full_content must be the only content action in a change.');
    if (!checkedReplacements.length && !checkedOperations.length && !Object.keys(settings || {}).length) throw new Error("프롬프트 변경에는 하나 이상의 수정 또는 설정이 필요합니다.");
    if (checkedReplacements.length && checkedOperations.length) throw new Error("변경마다 하나의 프롬프트 수정 형식만 사용하세요.");
    if (settings?.content !== undefined && (checkedReplacements.length || checkedOperations.length)) throw new Error("전체 본문은 수정 동작 또는 본문 설정 중 한 곳에서만 지정하세요.");
    return { id: change.id, replacements: checkedReplacements, ...(checkedOperations.length ? { operations: checkedOperations } : {}), ...(settings ? { settings } : {}) };
}

export function applyPromptPatch(original, replacements) {
    if (typeof original !== 'string' || !Array.isArray(replacements) || !replacements.length) throw new Error("교체 내용을 하나 이상 입력하세요.");
    if (replacements.every(item => item && typeof item.type === 'string')) return applyPromptOperations(original, replacements);
    const ranges = replacements.map((item) => {
        const { find, replace } = validateReplacement(item);
        const { start, end } = resolveSingleTarget(original, find, "각 기준 문구는 정확히 한 번만 일치해야 합니다.");
        return { start, end, replace };
    }).sort((a, b) => a.start - b.start);
    for (let i = 1; i < ranges.length; i++) if (ranges[i].start < ranges[i - 1].end) throw new Error("교체할 범위는 겹칠 수 없습니다.");
    let result = original;
    for (const range of ranges.reverse()) result = result.slice(0, range.start) + range.replace + result.slice(range.end);
    if (result === original) throw new Error("이 제안은 프롬프트를 바꾸지 않습니다.");
    return result;
}

export function applyPromptOperations(original, operations) {
    if (typeof original !== 'string' || !Array.isArray(operations) || !operations.length) throw new Error("프롬프트 수정 동작을 하나 이상 입력하세요.");
    let result = original;
    for (const operation of operations.map(validateOperation)) {
        if (operation.type === 'append') result += operation.text;
        else if (operation.type === 'prepend') result = operation.text + result;
        else if (operation.type === 'full_content') result = operation.text;
        else {
            const { start, end } = resolveSingleTarget(result, operation.target, "각 수정 대상 또는 기준 문구는 정확히 한 번만 일치해야 합니다.");
            if (operation.type === 'insert_before') result = result.slice(0, start) + operation.text + result.slice(start);
            else if (operation.type === 'insert_after') result = result.slice(0, end) + operation.text + result.slice(end);
            else if (operation.type === 'replace') result = result.slice(0, start) + operation.text + result.slice(end);
            else if (operation.type === 'delete') result = result.slice(0, start) + result.slice(end);
        }
        if (result.length > MAX_PROMPT_TEXT) throw new Error("제안된 프롬프트가 크기 제한을 초과합니다.");
    }
    if (result === original) throw new Error("이 제안은 프롬프트를 바꾸지 않습니다.");
    return result;
}

export function applyNativePromptChange(original, change) {
    const checked = validateNativePromptChange(change);
    let result = checked.operations?.length ? applyPromptOperations(original, checked.operations)
        : checked.replacements.length ? applyPromptPatch(original, checked.replacements) : original;
    if (Object.hasOwn(checked.settings || {}, 'content')) result = checked.settings.content;
    return result;
}

function decodeXmlText(text) {
    if (/&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[\da-f]+);)/i.test(text)) throw new Error('Unknown XML entity.');
    return text.replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, entity) => {
        const named = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
        if (Object.hasOwn(named, entity.toLowerCase())) return named[entity.toLowerCase()];
        const code = entity[1].toLowerCase() === 'x' ? parseInt(entity.slice(2), 16) : parseInt(entity.slice(1), 10);
        if (!Number.isInteger(code) || code < 1 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) throw new Error('Invalid XML character reference.');
        return String.fromCodePoint(code);
    });
}

function parseXmlTree(source) {
    if (typeof source !== 'string' || source.length > MAX_PROMPT_TEXT) throw new Error('Invalid or oversized prompt XML.');
    const token = /<!\[CDATA\[([\s\S]*?)\]\]>|<!--[\s\S]*?-->|<\/[A-Za-z_][\w.-]*\s*>|<[A-Za-z_][\w.-]*(?:\s+[^<>]*?)?\s*\/?>|[^<]+/gy;
    const stack = [], roots = [];
    let offset = 0, nodeCount = 0;
    while (offset < source.length) {
        token.lastIndex = offset;
        const match = token.exec(source);
        if (!match) throw new Error('Malformed prompt XML.');
        offset = token.lastIndex;
        const value = match[0], parent = stack.at(-1);
        if (value.startsWith('<!--')) continue;
        if (value.startsWith('<![CDATA[')) {
            if (!parent) throw new Error('CDATA must be inside a prompt element.');
            parent.text += match[1];
            continue;
        }
        if (value.startsWith('</')) {
            const name = value.slice(2, -1).trim();
            if (!parent || parent.name !== name) throw new Error('Mismatched prompt XML element.');
            stack.pop();
            continue;
        }
        if (value.startsWith('<')) {
            const body = value.slice(1, -1).trim(), selfClosing = body.endsWith('/');
            const inside = selfClosing ? body.slice(0, -1).trim() : body;
            const nameMatch = /^([A-Za-z_][\w.-]*)/.exec(inside);
            if (!nameMatch) throw new Error('Malformed prompt XML element.');
            const name = nameMatch[1], attrText = inside.slice(name.length), attrs = {};
            const attrPattern = /\s+([A-Za-z_][\w.-]*)\s*=\s*"([^"]*)"/gy;
            let attrOffset = 0;
            while (attrOffset < attrText.length) {
                if (!attrText.slice(attrOffset).trim()) break;
                attrPattern.lastIndex = attrOffset;
                const attr = attrPattern.exec(attrText);
                if (!attr) throw new Error('Malformed prompt XML attributes.');
                if (Object.hasOwn(attrs, attr[1])) throw new Error('Duplicate prompt XML attribute.');
                attrs[attr[1]] = decodeXmlText(attr[2]);
                attrOffset = attrPattern.lastIndex;
            }
            const node = { name, attrs, text: '', children: [] };
            if (++nodeCount > 1000 || stack.length > 16) throw new Error('Prompt XML is too complex.');
            if (parent) parent.children.push(node); else roots.push(node);
            if (!selfClosing) stack.push(node);
            continue;
        }
        if (parent) parent.text += decodeXmlText(value);
        else if (value.trim()) throw new Error('Text must be inside a prompt XML element.');
    }
    if (stack.length || roots.length !== 1) throw new Error('Incomplete prompt XML.');
    return roots[0];
}

function onlyWhitespace(node) { return !node.text.trim(); }
function ensureElement(node, name, attrs = []) {
    if (node.name !== name || Object.keys(node.attrs).some(key => !attrs.includes(key))) throw new Error('Unexpected prompt XML element: ' + node.name);
}
function childText(node, allowChildren = false) {
    if (!allowChildren && node.children.length) throw new Error('Nested text elements are not allowed here.');
    return node.text;
}

function parseXmlPromptChanges(source) {
    const root = parseXmlTree(source);
    ensureElement(root, 'prompt_changes');
    if (!onlyWhitespace(root)) throw new Error('Unexpected text in prompt_changes.');
    return root.children.map(node => {
        ensureElement(node, 'change', ['id']);
        if (!node.attrs.id || node.text.trim()) throw new Error('Each change needs one id and no direct text.');
        let operations = [], settings;
        for (const child of node.children) {
            if (child.name === 'settings') {
                ensureElement(child, 'settings');
                if (settings || child.text.trim()) throw new Error('Each change may contain one settings element.');
                settings = {};
                for (const item of child.children) {
                    ensureElement(item, item.name);
                    if (!PROMPT_SETTINGS.has(item.name) || Object.hasOwn(settings, item.name)) throw new Error('Unknown or repeated prompt setting.');
                    if (item.name === 'injection_trigger') {
                        if (item.text.trim() || item.children.some(trigger => trigger.name !== 'item' || Object.keys(trigger.attrs).length || trigger.children.length)) throw new Error('Triggers must use simple item elements.');
                        settings.injection_trigger = item.children.map(trigger => trigger.text.trim());
                    } else {
                        if (item.children.length) throw new Error('Prompt settings cannot contain nested elements.');
                        const value = item.text;
                        if (['enabled','forbid_overrides'].includes(item.name)) {
                            if (!['true','false'].includes(value.trim())) throw new Error('Boolean prompt settings must be true or false.');
                            settings[item.name] = value.trim() === 'true';
                        } else if (['injection_position','injection_depth','injection_order'].includes(item.name)) {
                            if (!/^-?\d+$/.test(value.trim())) throw new Error('Integer prompt settings must be whole numbers.');
                            settings[item.name] = Number(value.trim());
                        } else settings[item.name] = value;
                    }
                }
            } else {
                const actionNames = new Set(['append','prepend','insert_before','insert_after','replace','delete','full_content']);
                if (!actionNames.has(child.name)) throw new Error('Unsupported prompt XML action: ' + child.name);
                if (child.name === 'append' || child.name === 'prepend' || child.name === 'full_content') {
                    ensureElement(child, child.name);
                    operations.push({ type: child.name, text: childText(child) });
                } else if (child.name === 'delete') {
                    ensureElement(child, child.name, ['target']);
                    if (!child.attrs.target || child.children.length || child.text.trim()) throw new Error('Delete needs only a target attribute.');
                    operations.push({ type: 'delete', target: child.attrs.target });
                } else {
                    ensureElement(child, child.name, ['target']);
                    if (!child.attrs.target) throw new Error(child.name + ' needs a target attribute.');
                    operations.push({ type: child.name, target: child.attrs.target, text: childText(child) });
                }
            }
        }
        return validateNativePromptChange({ id: node.attrs.id, operations, ...(settings ? { settings } : {}) });
    });
}

export function parseNativePromptChanges(source) {
    const trimmed = String(source ?? '').trim();
    if (trimmed.startsWith('<')) {
        const changes = parseXmlPromptChanges(trimmed);
        if (!changes.length || changes.length > 100) throw new Error('Provide between one and 100 prompt changes.');
        if (new Set(changes.map(change => change.id)).size !== changes.length) throw new Error('Each prompt id may appear only once per block.');
        return changes;
    }
    const parsed = JSON.parse(trimmed);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || Object.keys(parsed).some(key => key !== 'changes') || !Array.isArray(parsed.changes)) throw new Error('Expected prompt_changes XML or a JSON object with a changes array.');
    if (!parsed.changes.length || parsed.changes.length > 100) throw new Error('Provide between one and 100 prompt changes.');
    const changes = parsed.changes.map(validateNativePromptChange);
    if (new Set(changes.map(change => change.id)).size !== changes.length) throw new Error('Each prompt id may appear only once per block.');
    return changes;
}

export function parsePromptPatch(text) {
    const trimmed = String(text).trim();
    const fence = /^```(?:prompt-changes|prompt-edits|json)\s*\n([\s\S]*?)\n```$/i.exec(trimmed);
    const body = fence ? fence[1] : trimmed;
    if (body.startsWith('<')) {
        const changes = parseNativePromptChanges(body);
        if (changes.length !== 1 || changes[0].id !== 'local' || changes[0].settings || changes[0].replacements.length || !changes[0].operations?.length) {
            throw new Error('Local prompt XML must contain exactly one content-only change with id="local".');
        }
        return changes[0].operations;
    }
    const parsed = JSON.parse(body);
    if (Array.isArray(parsed?.changes)) {
        const changes = parseNativePromptChanges(body);
        if (changes.length !== 1 || changes[0].id !== 'local' || changes[0].settings) throw new Error('The local proposal must contain one content-only change with id="local".');
        return changes[0].operations || changes[0].replacements;
    }
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.replacements)) throw new Error('Expected an object with a replacements array.');
    return parsed.replacements.map(validateReplacement);
}
