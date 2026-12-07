import { getSettings, saveSettings } from '../session.js';
import { el, action, modal } from '../ui/ui-expansion.js';
import { companionArtwork } from '../ui/ui-artwork.js';

export const TUTORIAL_STEPS = [
    { title: "아이디어를 위한 별도의 공간", pose: 'wave', target: '#scp-input', text: "장면 아이디어를 구하고 이야기를 의논하거나 수정안을 만들어 보세요. 코파일럿은 RP와 별도의 대화를 사용합니다. 이 안내에서는 AI를 호출하지 않습니다." },
    { title: "연결 선택하기", pose: 'think', target: '#scp-sp-conn-source', settings: true, text: "기본적으로 현재 실리태번 API를 사용합니다. 다른 연결과 모델을 쓰려면 특정 연결 프로필을 선택하세요. 직접 입력한 API에는 별도 주소와 모델 이름이 필요합니다. 언제든 여기서 바꿀 수 있습니다." },
    { title: "전달할 내용 정하기", pose: 'present', target: '#scp-pick-btn', text: "범위는 포함할 최근 RP 메시지 수입니다. 특정 메시지만 넣으려면 메시지 선택기를 사용하세요. 계속 참고할 메시지는 컨텍스트에 고정하고 필요 없어지면 해제하세요." },
    { title: "수정 작업 공간", pose: 'confident', target: '#scp-menu-panel', menu: true, text: "여기서 로어북, 캐릭터, 프롬프트 매니저를 여세요. 코파일럿에게 수정을 요청하고 제안 내용을 검토한 뒤 적용하세요. 저장한 변경과 가능한 되돌리기는 변경 기록에 남습니다." },
    { title: "보내기 전에 요청 확인하기", pose: 'present', target: '#scp-inspect-btn', text: "컨텍스트를 누르면 다음 요청에 보낼 지시문, 로어북, 기억, 메시지를 확인할 수 있습니다. 코파일럿이 받는 내용을 알고 싶을 때 열어보세요." },
    { title: "이제 시작해 보세요", pose: 'thumbs', target: '#scp-input', text: "‘다음 장면을 같이 구상해 줘’라고 하거나 캐릭터에 대해 물어보세요. 빠른 프롬프트로 반복 입력을 줄일 수 있습니다. 설정 → 사용 안내 시작에서 언제든 이 안내를 다시 볼 수 있습니다." },
];

export function shouldOfferTutorial(settings) {
    return settings.enabled !== false && !settings.tutorialStatus && !settings.lastSeenVersion;
}

let activeTour = null;
let tourRequest = 0;

function companionImage(pose) {
    return companionArtwork[pose] || companionArtwork.wave;
}

function copyTheme(node) {
    const source = document.getElementById('scp-window');
    if (!source) return;
    const style = getComputedStyle(source);
    for (let i = 0; i < style.length; i++) {
        const key = style[i];
        if (key.startsWith('--scp-')) node.style.setProperty(key, style.getPropertyValue(key));
    }
}

export async function startTutorial() {
    if (getSettings().enabled === false) {
        globalThis.toastr?.info("사용 안내를 시작하려면 ST-Copilot을 켜세요.", 'ST-Copilot');
        return;
    }
    activeTour?.stop(false);
    const request = ++tourRequest;
    const [{ showWindow }, settingsUI, firstImage] = await Promise.all([
        import('../ui/ui-window.js'), import('../ui/ui-settings.js'), companionImage('wave'),
    ]);
    if (request !== tourRequest) return;
    showWindow();
    settingsUI.closeSettingsPanel();
    const previousFocus = document.activeElement;
    const root = el('div', null, 'scp-tutorial scp-x-overlay');
    root.id = 'scp-tutorial';
    copyTheme(root);
    const masks = Array.from({ length: 4 }, () => el('div', null, 'scp-tutorial-mask'));
    const spotlight = el('div', null, 'scp-tutorial-spotlight');
    spotlight.setAttribute('aria-hidden', 'true');
    const card = el('section', null, 'scp-tutorial-card');
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-labelledby', 'scp-tutorial-title');
    card.setAttribute('aria-describedby', 'scp-tutorial-text');
    card.tabIndex = -1;
    const header = el('div', null, 'scp-tutorial-header');
    const progress = el('span', '', 'scp-tutorial-count');
    const skip = action("안내 건너뛰기", () => stop(false), 'scp-tutorial-skip');
    header.append(progress, skip);
    const portrait = el('img', null, 'scp-tutorial-companion');
    portrait.src = firstImage;
    portrait.alt = '';
    portrait.draggable = false;
    const title = el('h2'); title.id = 'scp-tutorial-title';
    const text = el('p'); text.id = 'scp-tutorial-text';
    const copy = el('div', null, 'scp-tutorial-copy'); copy.setAttribute('aria-live', 'polite');
    copy.append(title, text);
    const speech = el('div', null, 'scp-tutorial-speech'); speech.append(portrait, copy);
    const dots = el('div', null, 'scp-tutorial-dots'); dots.setAttribute('aria-hidden', 'true');
    TUTORIAL_STEPS.forEach(() => dots.append(el('span')));
    const footer = el('div', null, 'scp-tutorial-footer');
    const back = action("뒤로", () => showStep(index - 1));
    const next = action("다음", () => index === TUTORIAL_STEPS.length - 1 ? stop(true) : showStep(index + 1), 'scp-action-btn scp-tutorial-next');
    footer.append(back, dots, next);
    card.append(header, speech, footer);
    root.append(...masks, spotlight, card);
    document.body.append(root);
    root.addEventListener('click', event => event.stopPropagation());
    let index = 0, target = null, frame = 0, stopped = false, stepToken = 0;
    const listeners = new AbortController();
    const observer = new ResizeObserver(() => schedulePosition());
    observer.observe(card);
    const position = () => {
        frame = 0;
        if (stopped) return;
        const viewport = window.visualViewport;
        const left = viewport?.offsetLeft || 0, top = viewport?.offsetTop || 0;
        const width = viewport?.width || window.innerWidth, height = viewport?.height || window.innerHeight;
        const right = left + width, bottom = top + height;
        const rect = target?.getClientRects().length ? target.getBoundingClientRect() : { left, top, right: left, bottom: top };
        const x = Math.max(left, Math.min(right, rect.left - 7)), y = Math.max(top, Math.min(bottom, rect.top - 7));
        const r = Math.max(x, Math.min(right, rect.right + 7)), b = Math.max(y, Math.min(bottom, rect.bottom + 7));
        const areas = [[left, top, width, y - top], [left, y, x - left, b - y], [r, y, right - r, b - y], [left, b, width, bottom - b]];
        masks.forEach((mask, i) => { const [mx, my, mw, mh] = areas[i]; Object.assign(mask.style, { left: mx + 'px', top: my + 'px', width: Math.max(0, mw) + 'px', height: Math.max(0, mh) + 'px' }); });
        Object.assign(spotlight.style, { left: x + 'px', top: y + 'px', width: Math.max(0, r - x) + 'px', height: Math.max(0, b - y) + 'px' });
        card.style.maxHeight = Math.max(120, height - 24) + 'px';
        card.style.width = Math.min(390, width - 24) + 'px';
        const cw = card.offsetWidth, ch = card.offsetHeight;
        let cx, cy;
        if (right - r > cw + 28) { cx = r + 16; cy = y; }
        else if (x - left > cw + 28) { cx = x - cw - 16; cy = y; }
        else { cx = left + (width - cw) / 2; cy = y - top > ch + 28 ? y - ch - 16 : b + 16; }
        card.style.left = Math.max(left + 12, Math.min(right - cw - 12, cx)) + 'px';
        card.style.top = Math.max(top + 12, Math.min(bottom - ch - 12, cy)) + 'px';
    };
    function schedulePosition() { if (!frame && !stopped) frame = requestAnimationFrame(position); }
    function closeTourMenus() {
        document.getElementById('scp-menu-panel')?.classList.remove('open');
        document.getElementById('scp-menu-trigger')?.classList.remove('active');
    }
    function stop(complete) {
        if (stopped) return;
        stopped = true;
        stepToken++;
        listeners.abort(); observer.disconnect(); cancelAnimationFrame(frame);
        root.remove(); closeTourMenus();
        if (TUTORIAL_STEPS[index].settings) settingsUI.closeSettingsPanel();
        getSettings().tutorialStatus = complete ? 'completed' : 'skipped';
        saveSettings(); activeTour = null;
        if (complete) document.getElementById('scp-input')?.focus();
        else if (previousFocus?.isConnected) previousFocus.focus();
    }
    async function showStep(value) {
        if (stopped || value < 0 || value >= TUTORIAL_STEPS.length) return;
        const token = ++stepToken;
        if (target) observer.unobserve(target);
        index = value;
        const step = TUTORIAL_STEPS[index];
        closeTourMenus();
        if (step.settings) settingsUI.openSettingsPanel('global');
        else settingsUI.closeSettingsPanel();
        if (step.menu) {
            document.getElementById('scp-menu-panel')?.classList.add('open');
            document.getElementById('scp-menu-trigger')?.classList.add('active');
        }
        target = document.querySelector(step.target);
        if (step.settings) target = target?.closest('.scp-sp-group') || target;
        target?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
        if (target) observer.observe(target);
        title.textContent = step.title; text.textContent = step.text;
        progress.textContent = `사용 안내 · ${index + 1} / ${TUTORIAL_STEPS.length}`;
        back.disabled = index === 0;
        next.textContent = index === TUTORIAL_STEPS.length - 1 ? "마침" : "다음";
        [...dots.children].forEach((dot, i) => dot.classList.toggle('active', i === index));
        position();
        next.focus({ preventScroll: true });
        const src = await companionImage(step.pose);
        if (!stopped && token === stepToken) portrait.src = src;
    }
    window.addEventListener('resize', schedulePosition, { signal: listeners.signal });
    window.visualViewport?.addEventListener('resize', schedulePosition, { signal: listeners.signal });
    window.visualViewport?.addEventListener('scroll', schedulePosition, { signal: listeners.signal });
    document.addEventListener('scroll', schedulePosition, { capture: true, passive: true, signal: listeners.signal });
    document.addEventListener('keydown', event => {
        if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); stop(false); }
    }, { capture: true, signal: listeners.signal });
    root.addEventListener('keydown', event => {
        if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); stop(false); }
        if (event.key === 'Tab') {
            const controls = [skip, back, next].filter(node => !node.disabled);
            if (document.activeElement === (event.shiftKey ? controls[0] : controls.at(-1))) {
                event.preventDefault(); (event.shiftKey ? controls.at(-1) : controls[0]).focus();
            }
        }
    }, { signal: listeners.signal });
    getSettings().tutorialStatus = 'in-progress'; saveSettings();
    activeTour = { stop };
    await showStep(0);
}

export function setupOnboarding() {
    document.querySelectorAll('.scp-start-tutorial').forEach(button => button.addEventListener('click', startTutorial));
    const settings = getSettings(), offer = shouldOfferTutorial(settings);
    if (!settings.tutorialStatus && settings.enabled !== false) {
        settings.tutorialStatus = offer ? 'offered' : 'existing-user'; saveSettings();
    }
    if (!offer) return false;
    setTimeout(async () => {
        const src = await companionImage('wave');
        const view = modal('scp-tutorial-welcome', "ST-Copilot에 오신 것을 환영합니다", { animate: true, onClose: () => {
            if (settings.tutorialStatus === 'offered') { settings.tutorialStatus = 'skipped'; saveSettings(); }
        } });
        view.dialog.classList.add('scp-tutorial-welcome');
        const img = el('img'); img.src = src; img.alt = ''; img.draggable = false;
        view.body.append(img, el('h2', "간단한 사용 안내를 볼까요?"), el('p', "창작 도우미를 만나고 연결 프로필과 주요 기능을 살펴보세요. 여섯 단계로 안내하며, 설정에서 다시 볼 수 있습니다."));
        const actions = el('div', null, 'scp-tutorial-welcome-actions');
        actions.append(action("나중에", view.close), action("사용 안내 시작", () => { view.close(); startTutorial(); }, 'scp-action-btn scp-tutorial-next'));
        view.body.append(actions);
    }, 650);
    return true;
}
