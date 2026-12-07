import {
    getSettings,
    saveSettings,
    getChatBucket,
    getCurrentSession,
    saveSessionsToMetadata,
    setActiveSession,
    branchSessionAtMessage,
    getSessionActivationToken,
    createSession,
    showSessionDialog,
} from '../session.js';
import { showCustomDialog } from '../utils/util-dom.js';
import { el, action, input, field, toggle, modal } from '../ui/ui-expansion.js';
import { createId } from '../utils/util-id.js';
import { showColorPicker, tagColors } from '../utils/util-colorpicker.js';
import { icon, decorateAction } from '../ui/ui-icons.js';

export function getSessionTags() {
    return (getSettings().sessionTags ||= {});
}
export function renameSessionTag(id, name) {
    if (!getSessionTags()[id] || !String(name).trim()) return;
    getSessionTags()[id].name = String(name).trim();
    saveSettings();
}
export function deleteSessionTag(id) {
    delete getSessionTags()[id];
    for (const session of getChatBucket().sessions)
        session.tags = (session.tags || []).filter((tag) => tag !== id);
    saveSettings();
    saveSessionsToMetadata();
}
export function sortSessions(sessions) {
    return sessions
        .map((session, index) => ({ session, index }))
        .sort((a, b) => Number(!!b.session.pinned) - Number(!!a.session.pinned) || a.index - b.index)
        .map((row) => row.session);
}
export async function showSession(session, messageId) {
    const bucket = getChatBucket(),
        activation = getSessionActivationToken();
    if (!bucket.sessions.includes(session)) throw new Error("더 이상 사용할 수 없는 세션입니다.");
    const current = getCurrentSession();
    if (
        current !== session &&
        current?.isTemporary &&
        !(await showCustomDialog({
            type: 'confirm',
            title: "세션을 바꿀까요?",
            message: "현재 임시 세션이 삭제됩니다.",
        }))
    )
        return;
    if (getChatBucket() !== bucket || getSessionActivationToken() !== activation)
        throw new Error("채팅 또는 세션이 바뀌었습니다. 세션 목록을 다시 여세요.");
    setActiveSession(session.id);
    const selectedActivation = getSessionActivationToken();
    const [chat, app, windowUI] = await Promise.all([
        import('../ui/ui-chat.js'),
        import('../index.js'),
        import('../ui/ui-window.js'),
    ]);
    if (
        getChatBucket() !== bucket ||
        getSessionActivationToken() !== selectedActivation ||
        getCurrentSession() !== session
    )
        return;
    windowUI.showWindow();
    app.refreshSessionDropdown?.();
    chat.renderSession(session);
    if (messageId)
        requestAnimationFrame(() => {
            if (getChatBucket() === bucket && getSessionActivationToken() === selectedActivation)
            {
                const node = [...document.querySelectorAll('.scp-msg')].find(node => node.dataset.id === messageId);
                node?.scrollIntoView({ block: 'center', behavior: 'smooth' });
                node?.classList.add('scp-source-highlight');
                setTimeout(() => node?.classList.remove('scp-source-highlight'), 1800);
            }
        });
}
export async function branchFromMessage(messageId) {
    const source = getCurrentSession(),
        activation = getSessionActivationToken();
    if (
        !source ||
        !(await showCustomDialog({
            type: 'confirm',
            title: "여기서 대화를 분기할까요?",
            message:
                "이 메시지까지의 내용을 복사해 별도의 대화를 만듭니다. 이미 적용한 변경은 유지되며, 복사한 이전 제안은 다시 적용할 수 없습니다. 진행할까요?",
        }))
    )
        return;
    if (source !== getCurrentSession() || activation !== getSessionActivationToken())
        throw new Error("현재 세션이 바뀌었습니다.");
    const branch = branchSessionAtMessage(source, messageId);
    await showSession(branch);
}
export function sessionTagBadges(session) {
    const wrap = el('span', null, 'scp-x-tags');
    for (const id of session.tags || []) {
        const tag = getSessionTags()[id];
        if (!tag) continue;
        const badge = el('span', tag.name, 'scp-x-tag');
        const colors = tagColors(tag.color);
        badge.style.setProperty('--tag-color', colors.background);
        badge.style.background = colors.background;
        badge.style.color = colors.text;
        wrap.append(badge);
    }
    return wrap;
}
function formatSessionRelativeTime(session) {
    const lastMsg = session.messages?.[session.messages.length - 1];
    const ts = lastMsg?.timestamp || session.updatedAt || session.createdAt;
    if (!ts || !Number.isFinite(Number(ts))) return '';
    const diffMs = Math.max(0, Date.now() - Number(ts));
    const mins = Math.floor(diffMs / 60000);
    if (mins < 1) return "방금";
    if (mins < 60) return `${mins}m ago`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    if (days < 7) return `${days}d ago`;
    try {
        return new Date(Number(ts)).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    } catch (_) {
        return '';
    }
}

function getSessionPreview(session) {
    const msgs = session.messages || [];
    if (!msgs.length) return '';
    const last = msgs[msgs.length - 1];
    const raw = String(last?.content || '').replace(/```[\s\S]*?```/g, '[code]').replace(/\s+/g, ' ').trim();
    if (!raw) return '';
    const prefix = last.role === 'user' ? "사용자: " : last.role === 'assistant' ? "코파일럿: " : '';
    const clipped = raw.length > 105 ? raw.slice(0, 104).trimEnd() + '…' : raw;
    return prefix + clipped;
}

export function openSessionOrganizer({ pinnedOnly = false, tagsOnly = false } = {}) {
    const view = modal('scp-session-organizer', tagsOnly ? "세션 태그" : "코파일럿 세션");
    view.dialog?.classList?.add('scp-so-dialog');
    const bucket = getChatBucket();
    const valid = () => getChatBucket() === bucket;
    view.overlay._scpContextCheck = valid;
    const search = input('', 'search');
    search.placeholder = tagsOnly ? "태그 검색…" : "세션 이름, 미리보기 또는 태그 검색…";
    const filter = el('select', null, 'scp-sp-select');
    const redrawFilters = () => {
        const previous = filter.value;
        filter.replaceChildren();
        for (const [value, text] of [
            ['all', "모든 세션"],
            ['pinned', "고정한 세션"],
            ['untagged', "태그 없음"],
            ...Object.entries(getSessionTags()).map(([id, tag]) => [id, tag.name]),
        ]) {
            const option = el('option', text);
            option.value = value;
            filter.append(option);
        }
        filter.value = [...filter.options].some((o) => o.value === previous)
            ? previous
            : pinnedOnly
              ? 'pinned'
              : 'all';
    };
    redrawFilters();

    const headerBanner = el('div', null, 'scp-so-banner');
    const bannerCopy = el('div', null, 'scp-so-banner-copy');
    const bannerDesc = el(
        'p',
        tagsOnly
            ? "재사용할 수 있는 색상 태그를 만들어 관련된 코파일럿 대화를 묶어보세요."
            : "이 채팅의 코파일럿 대화를 바꾸거나, 중요한 대화를 위에 고정하거나, 색상 태그로 정리하세요.",
        'scp-so-banner-desc',
    );
    const bannerMeta = el('div', null, 'scp-so-banner-meta');
    bannerCopy.append(bannerDesc, bannerMeta);
    headerBanner.append(bannerCopy);

    if (!tagsOnly) {
        const newSessionBtn = decorateAction(
            action("새 세션", async () => {
                if (!valid()) throw new Error("채팅이 바뀌었습니다.");
                const current = getCurrentSession();
                if (current?.isTemporary) {
                    const ok = await showCustomDialog({
                        type: 'confirm',
                        title: "임시 세션을 삭제할까요?",
                        message: "현재 임시 세션은 새 세션을 만들면 영구 삭제됩니다. 계속할까요?",
                    });
                    if (!ok || !valid()) return;
                }
                const defaultName = `세션 ${bucket.sessions.length + 1}`;
                const result = await showSessionDialog({ defaultName });
                if (result === null || !valid()) return;
                const created = createSession(result.name.trim() || defaultName, result.isTemporary);
                view.close();
                await showSession(created);
            }),
            'plus',
            'primary',
        );
        headerBanner.append(newSessionBtn);
    }

    const toolbar = el('div', null, 'scp-x-toolbar scp-so-toolbar');
    if (tagsOnly) toolbar.append(search);
    else toolbar.append(search, filter);

    let closePicker;
    const editTag = (id) => {
        const tag = getSessionTags()[id],
            editor = modal('scp-tag-edit', tag ? "태그 수정" : "태그 만들기", {
                isCurrent: valid,
                onClose: () => {
                    closePicker?.();
                },
            }),
            name = input(tag?.name || '');
        let value = tag?.color || '#68b5d5';
        const preview = el('span', name.value || "태그 미리보기", 'scp-x-tag scp-tag-preview');
        const paint = () => {
            const colors = tagColors(value);
            preview.textContent = name.value.trim() || "태그 미리보기";
            preview.style.background = colors.background;
            preview.style.color = colors.text;
            preview.style.borderColor = colors.background;
        };
        name.setAttribute('aria-label', "태그 이름");
        name.addEventListener('input', paint);
        paint();
        editor.body.append(
            field("태그 이름", name),
            el('small', "태그로 관련된 대화를 쉽게 찾을 수 있습니다.", 'scp-x-muted'),
            preview,
            el('small', '태그 색상도 실리태번 테마를 따릅니다.', 'scp-x-muted'),
            action("저장", () => {
                if (!valid()) throw new Error("채팅이 바뀌었습니다.");
                if (!name.value.trim()) throw new Error("태그 이름을 입력하세요.");
                getSessionTags()[id || createId()] = { name: name.value.trim(), color: value };
                saveSettings();
                editor.close();
                redrawFilters();
                render();
            }),
        );
    };
    toolbar.append(
        decorateAction(
            action("태그 만들기", () => editTag()),
            'tag',
        ),
    );
    const list = el('div', null, 'scp-so-list');
    view.body.append(headerBanner, toolbar, list);

    const editTags = (session) => {
        const edit = modal('scp-session-tags', "태그 관리: " + session.name);
        for (const [id, tag] of Object.entries(getSessionTags())) {
            const row = el('div', null, 'scp-x-toolbar scp-so-tag-assign-row');
            row.append(
                toggle(tag.name, (session.tags || []).includes(id), (checked) => {
                    if (!valid()) throw new Error("채팅이 바뀌었습니다.");
                    session.tags = checked
                        ? [...new Set([...(session.tags || []), id])]
                        : (session.tags || []).filter((t) => t !== id);
                    saveSessionsToMetadata();
                    render();
                }),
            );
            row.prepend(sessionTagBadges({ tags: [id] }));
            row.append(
                action("태그 수정", () => editTag(id)),
                action("태그 삭제", async () => {
                    if (
                        !(await showCustomDialog({
                            type: 'confirm',
                            title: "태그를 삭제할까요?",
                            message: "모든 세션에서 이 태그를 지울까요? 세션은 유지됩니다.",
                        }))
                    )
                        return;
                    if (!valid()) throw new Error("채팅이 바뀌었습니다.");
                    deleteSessionTag(id);
                    edit.close();
                    redrawFilters();
                    render();
                }),
            );
            edit.body.append(row);
        }
        if (!edit.body.childNodes.length) edit.body.append(el('p', "먼저 태그를 만들어 세션을 정리하세요.", 'scp-x-empty'));
    };

    const buildSessionCard = (session) => {
        const isActive = session.id === bucket.activeSessionId;
        const card = el(
            'article',
            null,
            `scp-x-card scp-so-card${isActive ? ' is-active' : ''}${session.pinned ? ' is-pinned' : ''}`,
        );

        const top = el('div', null, 'scp-so-card-top');
        const mainBtn = el('button', null, 'scp-so-main');
        mainBtn.type = 'button';
        mainBtn.title = `Open "${session.name}"`;
        mainBtn.addEventListener('click', async () => {
            view.close();
            await showSession(session);
        });

        const titleRow = el('div', null, 'scp-so-title-row');
        const iconWrap = el('span', null, 'scp-so-icon');
        iconWrap.append(icon(session.pinned ? 'pin' : 'chat'));
        const nameEl = el('span', session.name, 'scp-so-name');
        titleRow.append(iconWrap, nameEl);

        if (isActive) titleRow.append(el('span', "활성", 'scp-so-badge scp-so-badge-active'));
        if (session.isTemporary) titleRow.append(el('span', "임시", 'scp-so-badge scp-so-badge-temp'));
        if (session.overrides && Object.keys(session.overrides).length > 0) {
            titleRow.append(el('span', "사용자 지정", 'scp-so-badge scp-so-badge-custom'));
        }

        const previewText = getSessionPreview(session);
        const previewEl = el(
            'div',
            previewText || "빈 세션 · 클릭하여 대화 시작",
            `scp-so-preview${previewText ? '' : ' is-empty'}`,
        );

        const metaRow = el('div', null, 'scp-so-meta');
        const msgCount = session.messages?.length || 0;
        metaRow.append(el('span', `${msgCount} ${msgCount === 1 ? 'message' : 'messages'}`, 'scp-so-meta-item'));
        const relTime = formatSessionRelativeTime(session);
        if (relTime) metaRow.append(el('span', '·', 'scp-so-meta-sep'), el('span', relTime, 'scp-so-meta-item'));
        const badges = sessionTagBadges(session);
        if (badges.childNodes.length) metaRow.append(badges);

        mainBtn.append(titleRow, previewEl, metaRow);

        const actions = el('div', null, 'scp-so-actions');
        const pinBtn = action(session.pinned ? "고정 해제" : "고정", () => {
            session.pinned = !session.pinned;
            saveSessionsToMetadata();
            render();
        });
        pinBtn.classList.add('scp-so-act-btn');
        if (session.pinned) pinBtn.classList.add('is-pinned');

        const tagsBtn = action("태그", () => editTags(session));
        tagsBtn.classList.add('scp-so-act-btn');

        const renameBtn = action("이름 변경", async () => {
            const name = await showCustomDialog({
                type: 'prompt',
                title: "세션 이름 변경",
                message: "세션 이름:",
                defaultValue: session.name,
            });
            if (typeof name === 'string' && name.trim() && valid()) {
                session.name = name.trim();
                saveSessionsToMetadata();
                render();
            }
        });
        renameBtn.classList.add('scp-so-act-btn');

        actions.append(pinBtn, tagsBtn, renameBtn);
        top.append(mainBtn, actions);
        card.append(top);

        if (session.branchedFrom) {
            const branchRow = el('div', null, 'scp-so-branch');
            const origin = bucket.sessions.find((s) => s.id === session.branchedFrom.sessionId);
            if (origin) {
                const jumpBtn = action("분기 원본: " + session.branchedFrom.name, () => {
                    view.close();
                    return showSession(origin, session.branchedFrom.messageId);
                });
                jumpBtn.classList.add('scp-so-branch-btn');
                branchRow.append(jumpBtn);
            } else {
                branchRow.append(
                    el('small', "분기 원본: " + session.branchedFrom.name + ' (source unavailable)', 'scp-x-muted'),
                );
            }
            card.append(branchRow);
        }
        return card;
    };

    const render = () => {
        list.replaceChildren();
        if (!valid()) {
            list.append(el('p', "채팅이 바뀌었습니다. 세션 목록을 다시 여세요.", 'scp-x-empty'));
            return;
        }
        if (tagsOnly) {
            const allTags = Object.entries(getSessionTags());
            bannerMeta.textContent = `${allTags.length} ${allTags.length === 1 ? 'tag' : 'tags'} defined`;
            for (const [id, tag] of allTags) {
                if (!tag.name.toLocaleLowerCase().includes(search.value.toLocaleLowerCase())) continue;
                const count = bucket.sessions.filter((s) => (s.tags || []).includes(id)).length;
                const card = el('article', null, 'scp-x-card scp-tag-library-row');
                const left = el('div', null, 'scp-so-tag-row-left');
                left.append(
                    sessionTagBadges({ tags: [id] }),
                    el('small', `${count} ${count === 1 ? 'session' : 'sessions'} in this chat`, 'scp-x-muted'),
                );
                const right = el('div', null, 'scp-so-actions');
                right.append(
                    action("태그 수정", () => editTag(id)),
                    action("태그 삭제", async () => {
                        if (
                            await showCustomDialog({
                                type: 'confirm',
                                title: "태그를 삭제할까요?",
                                message: "모든 세션에서 이 태그를 지울까요?",
                            })
                        ) {
                            if (!valid()) return;
                            deleteSessionTag(id);
                            redrawFilters();
                            render();
                        }
                    }),
                );
                card.append(left, right);
                list.append(card);
            }
            if (!list.childNodes.length)
                list.append(
                    el(
                        'p',
                        "첫 태그를 만든 뒤 세션의 태그 버튼에서 지정하세요.",
                        'scp-x-empty',
                    ),
                );
            return;
        }

        const totalSessions = bucket.sessions.length;
        const pinnedTotal = bucket.sessions.filter((s) => s.pinned).length;
        bannerMeta.textContent = `${totalSessions} ${totalSessions === 1 ? 'session' : 'sessions'}${pinnedTotal ? ` · ${pinnedTotal} pinned` : ''}`;

        const query = search.value.toLocaleLowerCase().trim();
        const visible = [];
        for (const session of sortSessions(bucket.sessions)) {
            const tags = (session.tags || []).filter((id) => getSessionTags()[id]);
            if (
                (filter.value === 'pinned' && !session.pinned) ||
                (filter.value === 'untagged' && tags.length) ||
                (!['all', 'pinned', 'untagged'].includes(filter.value) && !tags.includes(filter.value))
            )
                continue;
            const hay = [session.name, getSessionPreview(session), ...tags.map((id) => getSessionTags()[id].name)]
                .join(' ')
                .toLocaleLowerCase();
            if (query && !hay.includes(query)) continue;
            visible.push(session);
        }

        if (!visible.length) {
            list.append(
                el(
                    'p',
                    query || filter.value !== 'all'
                        ? "조건에 맞는 세션이 없습니다."
                        : "아직 이 채팅의 세션이 없습니다. 새 세션을 눌러 시작하세요.",
                    'scp-x-empty',
                ),
            );
            return;
        }

        const pinnedList = visible.filter((s) => s.pinned);
        const regularList = visible.filter((s) => !s.pinned);
        const showGroups = filter.value === 'all' && pinnedList.length > 0 && regularList.length > 0;

        const appendGroup = (heading, sessions) => {
            if (!sessions.length) return;
            if (showGroups) {
                const label = el('div', null, 'scp-so-group-heading');
                label.append(el('span', heading), el('span', String(sessions.length), 'scp-so-group-count'));
                list.append(label);
            }
            for (const s of sessions) list.append(buildSessionCard(s));
        };

        appendGroup("고정됨", pinnedList);
        appendGroup("모든 세션", regularList);
    };
    search.addEventListener('input', render);
    filter.addEventListener('change', render);
    render();
    return view;
}
