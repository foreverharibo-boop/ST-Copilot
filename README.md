# ST-Copilot · 한국어 포크

## 3.0.10 채팅 수정 복구 사본 경량화

- 새 채팅 수정 기록은 대상 메시지의 수정 전·후 내용과 메타데이터만 보관합니다. 한 문장을 고칠 때 전체 RP 채팅을 복구용으로 복제하지 않습니다. 일괄 치환·정규식 수정은 실제 내용이 달라지는 메시지를 보관합니다.
- 메시지 추가·삭제는 대상 사본·위치·개수와 나머지 메시지의 SHA-256 검증값을 보관합니다. 검증값에 다른 메시지의 원문은 저장하지 않습니다. 추가·삭제의 되돌리기는 전체 배치가 기록과 일치할 때만 허용합니다.
- 일반 문장 수정은 대상이 정확히 확인되면 이후에 추가된 대화와 다른 메시지의 수정을 유지하며 되돌립니다. 같은 대상이 다시 바뀌었거나 중복되어 구분할 수 없으면 중단합니다.
- 예전 전체 채팅 사본 형식은 수정·삭제·일괄 변환하지 않습니다. 기존 읽기·비교·되돌리기 경로를 유지하며 새 기록도 세션 저장파일에 함께 보관됩니다.
- 복구 사본 저장이 실패하면 원문 변경 전에 중단합니다. 원문 저장 결과나 이후 기록 저장이 미확인인 경우 성공으로 표시하지 않습니다. 로컬 기록 저장 실패의 예외 이름·메시지를 디버그 기록에 남깁니다.
- 실리태번 원본 채팅은 기존 저장 API로 저장합니다. 이 변경은 코파일럿의 복구 사본 크기를 줄이는 것으로, 서버의 원본 채팅 저장 형식을 변경하지 않습니다.
- 검증값 계산에 사용하는 `@noble/hashes`의 MIT 라이선스는 `LICENSES/noble-hashes-MIT.txt`에 포함합니다.

## 3.0.9 대화창 범위 표시 복구

- 기능 설명을 설정창 내부에만 삽입하도록 제한했습니다. 대화창 상단의 범위 슬라이더 옆에 긴 설명이 끼어들어 숫자를 밀어내던 문제를 수정했습니다.
- 범위 슬라이더와 숫자를 눌러 직접 입력하는 동작은 유지합니다. 저장된 범위 값과 대화 데이터는 변경하지 않습니다.

## 3.0.8 확장 메뉴 정리

- 확장 메뉴의 **코파일럿 검색과 명령** 바로가기를 제거했습니다. **ST-Copilot** 실행 버튼은 그대로 유지합니다.

## 3.0.7 설정 정렬·작은 설명

- 두 열의 제목·체크박스·입력칸·설명 시작 줄을 맞췄습니다. 설명을 켜고 끄거나 제목이 여러 줄로 접혀도 같은 행의 입력칸이 어긋나지 않습니다.
- 기능 설명 글씨를 11px에서 9px로 줄였습니다. 제목과 입력값 크기는 유지합니다.

## 3.0.6 자동 팝업 제거·설정 설명

- 시작·새로고침·업데이트 후 변경 내역을 자동으로 열지 않습니다. 코파일럿 설정의 **업데이트 내역** 버튼으로 직접 볼 수 있습니다.
- 확장 탭과 코파일럿 설정에 기능별 설명을 작은 글씨로 추가했습니다. 연결·설정 프로필의 차이, 컨텍스트와 수정 권한, 기억·도구, 정리 대상 등을 안내합니다.
- **확장 탭 → 코파일럿 → 기본 → 기능별 자세한 설명 표시**에서 한 번에 켜고 끕니다. 코파일럿 창의 **설정 → 전체 → 일반**에도 같은 옵션이 있습니다. 기본값은 켜짐이며 두 화면이 동기화됩니다. 필수 상태·삭제 안내는 유지됩니다.

## 3.0.5 플로팅 그림자 제거

- 플로팅 버튼과 내부 아이콘의 그림자 및 필터 효과를 제거했습니다. 기본·마우스 올림·누름 상태에 모두 적용됩니다.

## 3.0.4 작은 플로팅 아이콘

- 플로팅 버튼을 30px로 줄이고 그림자·상태 표시점도 축소했습니다. 클릭과 드래그 기능은 유지합니다.

## 3.0.3 확장 탭 설정 정리

- 확장 탭에서 기본·연결·컨텍스트·AI 수정·기억과 도구·화면·관리의 가로 카테고리를 선택합니다. 선택한 내용만 아래에 표시합니다.
- 글씨와 버튼·입력칸·여백을 줄이고 관련 옵션을 두 열 또는 한 줄로 묶었습니다. 좁은 화면에서도 탭은 한 줄을 유지하며 필요하면 가로로 스크롤합니다.
- 긴 프롬프트는 눌러서 편집칸을 펼칩니다. 카테고리를 바꿔도 입력값은 유지됩니다. 마지막 카테고리는 이 브라우저에만 기억합니다.
- 이 변경은 실리태번 확장 탭의 코파일럿 설정에만 적용됩니다.

## 3.0.2 저장 최적화와 선택 정리

- 같은 내용의 일반 저장은 마지막 확인된 저장본과 비교하여 생략합니다. 기존 v4 저장파일 형식과 복구 절차는 유지합니다.
- 일반 세션 선택은 이 브라우저에 기억합니다. 세션을 고르는 것만으로 대화파일 전체를 다시 쓰지 않습니다. 임시 세션 삭제·메시지 수정 등 데이터 변경은 저장합니다.
- `세션 파일 → 보관 기록 / 저장파일 정리` 또는 설정의 같은 이름 버튼으로 정리 메뉴를 엽니다.
- **수정 이력 정리:** 현재 세션, 캐릭터 수정/모든 종류, 7일/30일 이전/기간 제한 없음 중 선택합니다. 완료된 작업의 이전 내용과 비교 사본만 제거하고 처리 결과 표시는 유지합니다. 해당 작업의 되돌리기와 전후 비교는 사용할 수 없게 됩니다. 대화 및 현재 캐릭터·로어북 내용은 삭제하지 않습니다.
- **저장파일 삭제:** 미연결 후보 파일의 내용 요약을 확인한 뒤 한 개씩 영구 삭제합니다. 해당 파일의 대화도 삭제됩니다. 목록은 전체 채팅의 미사용 여부를 보장하지 않으므로 다른 기기·탭에서 사용 중인 파일은 삭제하지 마세요. 현재 파일·저장 중인 파일·복구에 필요한 파일은 보호합니다. 파일을 고른 이후 내용이 바뀌면 삭제를 중단합니다.
- 자동 주기 삭제는 하지 않습니다. 정리가 필요할 때 직접 실행합니다. 오래된 브라우저 전용 복구 초안과 현재 연결된 파일은 기존 복구/초기화 메뉴에서 별도로 관리합니다.
- 브라우저의 Web Crypto를 사용할 수 없는 HTTP 환경은 최근 한 파일의 제한된 크기 안에서 정확한 문자열 비교를 사용합니다. 비교할 수 없는 큰 파일은 저장을 생략하지 않습니다.

## 3.0.1 한국어판

- 메뉴·설정·도움말·수정 제안창 등 사용자 화면의 한국어 번역을 적용했습니다. 과거 업데이트 이력과 모델용 내부 프롬프트는 원문을 유지합니다.
- 모든 창 배경은 완전 불투명으로 고정됩니다. 자체 테마·배경 이미지·투명도·고스트 모드 설정은 제공하지 않습니다.
- 배경·글자·강조색은 현재 SillyTavern 테마를 자동으로 따릅니다.
- 기존에 저장한 대화·사용자 프롬프트·캐릭터와 로어북의 내용은 번역하지 않습니다.

설치 주소: `https://github.com/foreverharibo-boop/ST-Copilot`

원작: [Supker/ST-Copilot](https://github.com/Supker/ST-Copilot). 원작의 AGPL-3.0 라이선스를 유지합니다. 아래는 원작 안내이며 테마·고스트 모드 설명은 이 포크에 적용되지 않습니다.

개발 확인: `npm ci`, `npm test`, `npm run build`. 화면 검증은 Chromium 실행 파일 경로를 `CHROMIUM_EXECUTABLE`로 지정한 뒤 `npm run test:ui`로 실행합니다. 실제 SillyTavern API 요청은 화면 검증에 포함되지 않습니다.

---

![Banner](Assets/Github/Banner.png)

[![SillyTavern Extension](https://img.shields.io/badge/SillyTavern-Extension-blue.svg)](https://docs.sillytavern.app/)
[![License](https://img.shields.io/badge/License-AGPL--3.0-green.svg)](LICENSE)

Let's be honest: keeping track of roleplay lore, remembering NPC motivations, and fighting writer's block gets tiring fast.

**ST-Copilot** is a floating Out-Of-Character (OOC) assistant built right into SillyTavern. Talk through your story, inspect what gets sent to the model, and let the AI draft edits to your characters, lorebooks, chats, or presets — all without interrupting the main roleplay.

---

## What can it do?

| Feature | What it's for |
| :--- | :--- |
| **OOC Chat** | Brainstorm plot twists, analyze scenes, or ask questions outside the RP. |
| **AI Editing** | Draft edits for Characters, Lorebooks, Chat messages, and Preset Prompts with diff review and Undo/Redo. |
| **Worldbuilding Tools** | Lorebook Manager, visual Knowledge Graph, and Activation Inspector. |
| **Context Control** | `Ctx` slider, message picker, Context Pins, and a live Raw Context Payload viewer. |
| **Tools & Memory** | Copilot can search your chat, lore, and extension docs, and remember your preferences across sessions. |
| **Workspace** | Multiple sessions per chat, Quick Prompts, Command Palette (`Alt+Shift+P`), Ghost Mode, themes, and stats. |

---

## Visual Tour

### 1. The Command Center
![MainWindow](Assets/Github/MainWindow.jpg)

Your main workspace, completely separate from the roleplay chat.

*   **Top bar:** Search (`Ctrl+F`), **Ghost Mode** (translucent & click-through), Managers menu, and Settings.
*   **Sessions:** Keep multiple chats per RP — tag, pin, branch from any message, or open temporary sessions.
*   **`Ctx` slider:** Control how many recent RP messages Copilot sees.
*   **Chat controls:** Streaming, reasoning blocks, swipes, regenerate, continue, edit without regenerating, single-swipe delete, and file/image attachments.
*   **Bottom bar:** **Raw Context** inspector and **Quick Prompts** bar.

> **Wait, does it write the story for me?**
> No. Copilot stays strictly Out-Of-Character by default and won't write dialogue or actions for you or the character.

---

### 2. Settings & API Routing
![Settings](Assets/Github/SettingsGlobal.png)

*   **Separate model:** Use your current SillyTavern API, a different Connection Profile, or a Custom Endpoint (URL, model, key).
*   **Context toggles:** Pick what Copilot can read — character fields (Creator's Notes are off by default), Author's Note, Dialogue Examples, Preset Prompts, User Persona, last-message swipes, regex cleanup, and `summaryception` / `aspect:evolutia`.
*   **Editable prompts:** Customize any built-in prompt. When an update changes a default, an **Updated** badge and **Preview default** diff let you check what changed without losing your edits.

> **What if I only want different settings for one chat?**
> Use **Session Overrides** in Settings to change the model, context depth, or rules just for that session.

---

### 3. Proposed Changes & Change Journal
![ProposedChanges](Assets/Github/ProposedChanges.png)

Ask Copilot to edit a character card, lorebook entry, chat message, or preset prompt. Nothing changes in SillyTavern until you approve it.

*   **Review cards:** Expand a card, check the side-by-side diff, edit the draft inline, then Apply or Reject (individually or all at once).
*   **Token-friendly patches:** Uses smart search-and-replace anchors instead of rewriting whole blocks. Handled blocks are stripped from future requests automatically.
*   **Works across SillyTavern:** Solo & group characters (plus creating new cards from scratch), Lorebooks & Outlets, Chat history (patch, bulk-replace, regex, hide, delete, rename), and Preset Prompts.

![ChangeJournal](Assets/Github/ChangeJournal.png)

*   **Change Journal:** Logs applied edits with before/after diffs and **Undo / Redo** (checks the current text first so it won't overwrite your later manual edits).

> **What if I apply an edit and regret it?**
> Open **Change Journal** from the menu and click **Undo**.

---

### 4. Lorebook Manager, Knowledge Graph & Activation Inspector
![LorebookManager](Assets/Github/LB.png)

*   **Lorebook Manager:** Edit entries, triggers, outlets, and native World Info settings. See which entries are in context, or override any book/entry to Always On, Always Off, or Auto-keywords.

![LBKGraph](Assets/Github/LorebookKnowledgeGraph.png)

*   **Knowledge Graph:** Interactive map of your lorebook entries. A local analyzer finds links from your text automatically; search, filter, switch layouts, use the mini-map, and edit links by hand.

![LorebookActivationInspector](Assets/Github/LAI.png)

*   **Activation Inspector:** See *why* each entry triggered (or didn't) — keyword sources, scan passes, recursive paths, and entry decisions.

> **Do the Knowledge Graph or Activation Inspector spend tokens or change activation rules?**
> No. Both run locally in your browser with zero AI calls, and neither alters SillyTavern's activation rules.

---

### 5. Character Manager & Prompt Manager
![Character](Assets/Github/CharacterManager.png)
![PromptManager](Assets/Github/PromptManager.png)

*   **Character Manager:** Edit character fields and choose which fields Copilot can read per character (works in group chats too).
*   **Prompt Manager:** Edit and drag-to-reorder prompts in your active Chat Completion preset, toggle which ones Copilot sees, and check token estimates and macros. Saves a backup of the original text before your first edit.

> **Do edits in these managers change my real SillyTavern files?**
> Yes. Clicking save writes directly to your SillyTavern character, lorebook, or preset.

---

### 6. Tools & Persistent Memory
![MemoryManager](Assets/Github/MemoryManager.png)

*   **Agentic Tools:** When enabled, Copilot can search chat and lorebooks, read recent messages or character fields, ask you a question mid-reply (`ask_user`), read installed extension READMEs (local first, optional GitHub fallback), and inspect mounted extension settings. Each tool can be toggled individually.
*   **Persistent Memory:** Save preferences and notes scoped to **Global**, **Character**, **Chat**, or **Session**. Lock important notes, mark temporary ones, require manual approval before Copilot saves a memory, and review consolidation proposals.

> **Can extension tools change my settings or read API keys?**
> No. Settings inspection is read-only and redacts credential fields.

> **Memory vs. Context Pins — what's the difference?**
> **Context Pins** keep an exact chat message verbatim in context. **Memory** is for short notes and rules you want kept separately.

---

### 7. Surgical Context & Payload Inspector
![MsgsPayload](Assets/Github/MsgsPayload.png)

*   **Pick Context Messages:** Handpick exact RP messages (or select by sender) instead of using the `Ctx` slider.
*   **Context Pins:** Pin key RP or Copilot messages so they stay in context. Pins track edits and clear if the source message is deleted or swiped.

![RawContextPayload](Assets/Github/RawContext.png)

*   **Raw Context Payload:** Inspect the exact text or JSON sent to the model — with a section tree, search, source links, and estimated token counts per section.

---

### 8. Quick Prompts, Stats & Themes
![QuickPrompts](Assets/Github/QP.png)

*   **Quick Prompts & Command Palette:** Add clickable shortcut buttons with custom icons and macros (`{{char}}`, `{{user}}`), or press `Alt+Shift+P` to jump anywhere from the keyboard.

![Stats](Assets/Github/Stats.png)

*   **Usage Stats:** Interactive SVG charts for messages, regens, sessions, tokens in/out, quick prompts, and edits across Global, Character, or Chat scopes.

![Theme](Assets/Github/Theme.png)

*   **Themes & UI:** Built-in presets (*Dark Sky*, *Glass*, *Hacker*, *Native ST*), full color picker, image/video backgrounds with dimming, custom shortcuts, Low Performance Mode, and JSON theme import/export.

> **Where are my sessions saved?**
> Automatically as JSON files in SillyTavern's `user/files` folder on your server, so clearing browser data won't delete them. Use **Session files** to inspect the link, recover drafts, or export backups.

---

## Installation

1. In SillyTavern, open **Extensions -> Install Extension**.
2. Paste:
   ```
   https://github.com/Supker/ST-Copilot
   ```
3. Refresh SillyTavern.
4. Open **ST-Copilot** from the Extensions menu, the floating dock icon, or **`Alt+Shift+C`**.

First launch includes an optional short tour (replayable anytime via **Settings -> Start tutorial**).

---

## Changelog History

### V3.0.0

*   **Prompt Manager & Proposals:** Manage the active SillyTavern Chat Completion preset, select context prompts, reorder them, and review AI prompt edits with the shared proposal cards, inline draft editing, diffs, and apply/reject notifications.
*   **Change Journal:** Object-based change history with saved before/after diffs and guarded Undo/Redo.
*   **Memory Manager:** Expanded organization across Global, Character, Chat, and Session scopes with temporary/locked states, manual approval, and consolidation proposals.
*   **Context Pins:** Pin roleplay or Copilot messages with source navigation, edit sync, and automatic cleanup on delete or swipe.
*   **Lorebook Knowledge Graph:** Local link analyzer, manual relationships, layouts, mini-map, fullscreen view, and saved preferences.
*   **Activation Inspector:** Trace keyword sources, scan passes, recursive paths, and entry decisions with multi-select filters and saved path limits.
*   **Extension Tools:** Read installed extension READMEs and linked Markdown guides (with public GitHub fallback) and inspect mounted extension settings read-only with redacted credentials.
*   **Sessions & Swipes:** Tags, pinning, branching, session file recovery controls, and deleting individual response swipes.
*   **Payload Inspector:** Searchable section tree, token estimates, source links, and restored scroll position.
*   **Onboarding & Prompts:** Optional beginner tour (replayable in Settings), illustrated About page, and default-prompt update badges with side-by-side diff previews.
*   **Polish:** Mobile dialog and editor improvements, session file scrolling, synced configuration, and refined animations.

<details>
<summary>Earlier releases</summary>

### V2.9.0
*   **Character Manager:** Introduced a comprehensive manager to edit character fields and define granular context inclusion rules for each character.
*   **Group Chat Intelligence:** Copilot can now target and modify individual character data within group chats.
*   **Navigation Overhaul:** Integrated a new burger menu in the tools panel for quick access to Lorebook and Character managers.
*   **Local UI Persistence:** Window size and position are now saved locally in the browser, ensuring your layout persists across sessions.
*   **UI & UX Refinement:** Fixed "New Session" modal layering issues, resolved chat auto-scroll glitches, and patched "Proposed Changes" visual bugs.
*   **Stability:** Implemented various API and UI fixes for a more robust experience.

<details>
<summary><b>Previous Updates (v1.7.0 - v2.8.3)</b></summary>

### V2.8.3
*   **Multi-Query Search:** Enhanced search tools to support multiple queries at once, improving the efficiency of information gathering.
*   **Session & Lorebook Stability:** Fixed critical session deletion bugs and resolved an issue where proposed lorebook changes would persist after being applied.
*   **World Info Drawer:** Patched several bugs in the extension (Special thanks to @Haruny for their time and effort in debugging).
*   **UI/UX Improvements:** Restored missing lorebook source icons and fixed various display/layout issues for a cleaner experience.

### V2.8.2
*   **Character Management:** Expanded AI capabilities to read and modify Character Name, Main Prompt Override, and Post-History Instructions.
*   **Lorebook Tools:** Introduced `get_lorebooks` and enhanced `search_lorebook_entries` with `is_constant` and `is_outlet` parameters.
*   **Autonomous Outlets:** The LLM can now manage Lorebook Outlets (Reset Lorebook Prompt to default to provide necessary context).
*   **Chat & Sessions:** Added chat renaming support and resolved critical session deletion/overwrite bugs.
*   **Maintenance:** Improved token tracking accuracy and optimized internal save logic.

### V2.8.1
*   **World Info Outlets:** Added full support for the `{{outlet::name}}` macro syntax, enabling dynamic content injection directly from World Info entries.
*   **UI/UX Refinement:** Optimized the layout of the settings menu by repositioning tab navigation buttons for a more intuitive user experience.
*   **Bug Fixes:** Resolved several minor stability issues and addressed UI regressions found in the previous version.

### V2.8.0
*   **Tools & Agency:** Copilot is now agentic! It can independently gather and process information to provide more accurate and context-aware responses.
*   **Persistent Memory:** Introduced long-term memory that persists across sessions. You can scope memory to **Global**, **Character-specific**, **Chat-specific**, or **Session-only**.
*   **Smart Anchor Detection:** Implemented a new *Tokenized Sliding Window Levenshtein* algorithm. This ensures "Proposed Changes" are applied accurately even if the LLM makes minor formatting errors.
*   **UI/UX Overhaul:** 
    *   Redesigned **Stats Window** with smoother animations and better optimization.
    *   Refreshed the **Settings UI** within SillyTavern.
    *   Added **Font Size** adjustment and a toggle for **Hidden Messages**.
*   **Context Enhancements:** Added support for including all swipes of the last message in the context.
*   **Extension Support:** Full compatibility for `summaryception` and `aspect:evolutia`.
*   **Optimization & Fixes:** 
    *   Refined all internal prompts to be more token-efficient.
    *   Added **Custom Endpoint** support in connection profiles.
    *   Fixed UI displacement when opening DevTools.
    *   Resolved the bug where system messages disappeared after applying proposed changes.

### V2.7.2
*   **Shortcuts Overlay:** Added a dedicated "Shortcuts" configuration window in the settings panel for better accessibility.
*   **Context-Aware Search:** Improved the search shortcut logic; it now triggers exclusively when the Copilot window is focused to prevent global key conflicts.
*   **Character Factory Fixes:** Fixed critical bugs related to character creation and data integrity.
*   **Asset Optimization:** Optimized background storage and handling for faster load times and reduced memory usage.

### V2.7.1
*   **Character Tagging:** Added the ability to modify the "tags" field for already existing characters.
*   **Low Performance Mode:** Introduced a new toggle to optimize resource usage on lower-end hardware.
*   **Session Stability:** Completely overhauled the session saving system to prevent spontaneous session loss and data corruption.
*   **General Optimization:** Improved core logic for better performance and overall stability. Fixed AI Generation errors.

### V2.7.0
*   **Proposed Chat Edits:** A powerful new way to bulk-modify, delete, or hide message ranges. Just ask Copilot to "change the name Elara to Sarah in the last 10 messages" or "hide all mentions of the tavern."
*   **File Attachments & Vision:** Directly upload text files and images to Copilot. Features an internal viewer and supports both direct vision models and the Image Captioning extension.
*   **Message Swiping:** Copilot responses now support regeneration and swipes, allowing you to navigate through different iterations of a reply.
*   **Multimedia Backgrounds:** Customize the Copilot interface with image or video backgrounds (local or URL) including adjustable dimming for better readability.
*   **Character AI Enhancements:** Added support for the **tags** field during character creation and significantly improved generation prompts (credits to @realevernever).
*   **Advanced Overrides & Sync:** Lorebook, Character, and Chat AI settings are now fully synced with Configuration Profiles and accessible via Session Overrides.
*   **UX Improvements:** Added an "Always Off" state for Lorebooks, sender-based group selection in the Context Picker, and focus-aware completion sounds.
*   **Refinements:** Optimized connection profile switching and fixed theme compatibility for list markers and hidden messages.

### V2.5.1
*   **Continue Button:** Added a dedicated button to continue the last Copilot message.
*   **Debug File Support:** You can now save a full debug log from the settings menu to help with troubleshooting. *Note: Export the log before refreshing the page, as it clears on reload.*
*   **Streaming Scroll Fix:** Users can now scroll up to read previous messages without being snapped back to the bottom while the AI is streaming.
*   **Fixes:** Implemented a potential fix for the "profile not found" error.

### V2.5.0
*   **Massive Token Optimization:** Completely overhauled the "Proposed Changes" system. Instead of rewriting entire text blocks, it now uses a smart search-and-replace method, reducing token consumption by over 80%! *(Huge thanks to @Steel-skull on GitHub!)*
*   **Character Card Creator & Editor:** You can now create characters entirely from scratch or edit existing card fields (Description, Personality, Scenario, First Message, Alternate Greetings, and more) directly inside the extension.
*   **Robust Parsing:** Significantly improved parsing logic for "proposed changes" blocks to successfully apply edits even if the AI makes formatting mistakes.
*   **Session Export & Import:** Easily back up, share, or transfer your sessions. Under-the-hood session saving has also been rewritten to be much more efficient.
*   **UI, Sounds & Polish:** Added a generation-complete sound notification, a soothing "wobble" physics effect when dragging windows, smooth interactive chart animations in Stats, and new Streaming modes (Auto, Force On, Force Off).
*   **Lorebook Updates:** Added a "constant" parameter for proposed changes, and reorganized settings by moving the AI Edit and Keytrigger toggles to the main Settings window.
*   **Mobile & Bug Fixes:** The Enter key on mobile keyboards now correctly inserts line breaks instead of sending messages. Fixed mobile UI headers, resolved user message duplication bugs, and redesigned system message outputs.
*   *Note: The default Lorebook AI Edit prompt has been updated. Please reset your prompt to default in the settings to ensure compatibility!*

### V2.3.0
*   **Stream Support:** Added streaming support so you can see generations in real-time.
*   **Reasoning Blocks:** Added native display support for Reasoning blocks.
*   **Regex Support:** Clean up formatting and fluff from chat messages included in the context using regex.
*   **Preset Customization:** Added the ability to modify QuickPrompts and SystemPrompts (SystemPrompts are now handled via session overrides).
*   **Favorite Messages:** You can now mark specific messages as Favorites.
*   **In-App Changelog:** A new window to easily keep track of updates and features directly within the UI.
*   Improved and fixed the default prompt used for Lorebook editing.
*   Fixed a bug where Lorebook entries would incorrectly remain in the context after being disconnected from the chat or character.
*   Fixed message numbering in the Chat Context Picker (now 0 to N) to properly match ST's native numbering.

###  V2.0.0: Massive Update
The **V2.0.0** update is now live. While this update heavily improves how Copilot handles your lore and context, it also brings a massive wave of highly requested QoL improvements.

**Major Features**
- **Messages Payload:** Handpick specific messages from the chat history and feed them directly to the AI.
- **Quick Prompts:** Fully customizable prompt buttons with emoji icons.
- **Ghost Mode:** Copilot can now become semi-transparent and completely click-through.
- **Expanded Context Awareness:** Context now includes the *Character's Note* and *Example of Dialogue*, and respects *Character Settings Overrides*.
- **Temporary Sessions:** Create sessions that automatically delete themselves when you switch.

**UI & Polish**
- **Save Without Generating:** Edit a user message and "Save" without forcing a regeneration.
- **Mobile Improvements:** Responsive window resizing tailored for mobile devices.
- **Usage Stats:** A new interactive Statistics window.
- **HTML & Formatting:** Added HTML support, and introduced clean connecting lines for bulleted lists.
- The Floating Icon dynamically adapts to your UI theme.
- Dismiss System Notifications after handling proposed Lorebook changes.

**Bug Fixes**
- Reworked text formatting (especially nested bulleted lists).
- Fixed a logic bug where dismissed Lorebook proposals would incorrectly append to the end of the chat.
- Fixed dialog windows disappearing if the mouse was released outside the window.
- Fixed the floating icon randomly disappearing on mobile.

### V1.9.0
*   **Integrated Settings Window:** Dedicated settings UI for seamless adjustments.
*   **Session-Specific Configuration:** Override global settings for individual sessions.
*   **Dynamic Context Scaling:** The CTX slider dynamically adjusts its range based on chat length.
*   **Advanced In-Chat Search:** Quickly locate specific information (`Ctrl + F`).
*   **Theme Portability:** Import and Export custom themes as JSON.
*   **New Theme:** Added the "Dark Sky" preset.

### V1.7.2
*   **Comfortable Color Picker:** Choose colors natively without leaving the app.
*   **Default Colors:** Individually reset specific colors to the original theme defaults.
*   **Resizable edit window:** You can now manually resize the "content" window in the Lorebook Manager.
*   Fixed mobile lorebook manager scaling.

### V1.7.1
*   **Expandable Entry Descriptions:** Click to expand chat entry descriptions.
*   **Data Protection:** Unsaved changes warnings when switching profiles.
*   **Lorebook Dropdowns:** Individual Lorebook selection dropdowns for each entry proposal.
*   **New Macro:** Added `{{active_lorebooks}}` support.
*   Context tracks when you accept/reject entries.

### V1.7.0
*   **The AI Lorebook Management (AI-Edit):** Copilot AI now actively assists in world-building.
*   **Interactive Proposals:** AI generates Proposal Cards to review, edit, or reject changes via a Diff View modal.
*   **Lorebook Manager UI:** Manual overrides, Auto-Keywords, and Active Indicators.
*   **String Trimming:** Automatically remove specific tags (like `<think>` blocks) from AI responses.
*   **Persistent Icon:** Keep the floating dock icon visible at all times.

</details>
</details>

---
*Built with ❤️ for the SillyTavern community by Quren.*
