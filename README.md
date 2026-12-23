# zMinutes

## Timeline (build 91)

**Timeline** in the sidebar is a Gantt chart of your projects and tasks, grouped by category, so work and personal plans can be seen together or apart.

- A task has a start and a due date, a project a start and a target date. Drag a bar to move it, drag its ends to change the dates, or drag on an empty row to set dates. On phones, tap the bar and edit the dates in the form.
- Each project shows its progress and state: on track, behind (much less work done than time used), overdue tasks, or late.
- A task can **start after** another one of the same project. Moving a task past the next one offers to move the following tasks too.
- **Calendar:** start and due dates show in the Calendar's all-day row. The Timeline's Calendar row shows meetings and Google events, and a cyan mark shows a task's time slot.
- **Google Calendar:** **Timeline on Google** (off at first, set on each device) adds open tasks and projects with a date from today on as private all-day events that do not mark you busy. A project needs a target date. Moving one in Google moves it here at the next sync; if both sides changed, Google wins. Deleting one in Google never erases a date here.

Update zMinutes on all devices: an older build drops the new dates when it saves a task or project. Tested by `tests/timeline.browser.cjs` against a simulated Google Calendar.

## Two-way Google Calendar (build 89)

On the Calendar page (day and week), drag on an empty slot to add a meeting or a task, drag an event to move it, drag its bottom edge to change its length, or press its pencil to edit it. On phones, use the pencil in the list and **Add to calendar**. Escape cancels a drag; times snap to 15 minutes.

- Changes to Google events are written to Google first; if Google refuses, nothing changes here. Linked meeting notes move with the event, also when it was moved in Google (at the next sync). Changing the date inside the meeting editor does not change Google.
- Meetings with guests ask first: change and email guests, change without email, or cancel. For repeating events only that occurrence changes. Events of other organizers, all-day events and imported .ics events are read-only.
- **Tasks on Google** (off by default, per device) shows scheduled tasks from today on as private busy blocks. Moving a block in Google moves the task; deleting it unschedules the task. If both sides changed, Google wins. Turning it off deletes the blocks from today on.
- Only the primary calendar is used: this week and the next 60 days. The OAuth scope is now `calendar.events` (it was read-only), so Google asks for permission once more.

Meetings have a new `durationMin` field. Tested by `tests/calendar-edit.browser.cjs` against a simulated Google Calendar.

## Google Calendar on Home (build 87)

Home → Today's meetings has **Sync Google**, the last sync time and a **Reminders** on/off button (a chime and notification 10 min and 1 min before a meeting); the Calendar page has the same buttons. After a sync, Home and Calendar redraw at once. Below today's meetings, **Coming up** lists the next 7 days. While the Google sign-in from this browser session is still valid, events refresh by themselves on start and every 15 minutes; this never opens a sign-in popup. Tested by `tests/calendar-sync.browser.cjs`.

## Claude as AI provider (build 86)

Settings → AI → Provider → **Claude API (Anthropic)** uses Claude for recaps, action items, translations and suggested solutions, like Gemini and OpenAI. Paste an API key from the Anthropic Console (platform.claude.com); it is stored only in this browser and never synced. The default model is `claude-opus-5-5`; `claude-sonnet-5-5` and `claude-haiku-5-5` are cheaper. Audio transcription still uses Gemini, OpenAI or Whisper (Claude has no transcription endpoint).

The app calls `https://api.anthropic.com/v1/messages` directly from the browser (`anthropic-dangerous-direct-browser-access`), API version `2026-10-21`, up to 16,000 output tokens, 5-minute timeout. If Claude declines a request, the newer models retry once on a fallback model (`fallbacks: "default"`), otherwise the reason is shown. Suggested solutions with "Search the web" use Claude's web search tool and list its sources. Code: `claude()` in `zminutes-intelligence.js` (tested by `tests/claude.browser.cjs` with a mocked API).

## Workspace (build 85)

zMinutes has one look: dark, with a sidebar of **Home**, **Categories**, **Calendar**, **All Tasks**, **Notes & Summaries** and **Settings** (a drawer and a bottom bar on phones). The meeting engine is unchanged: recording, live transcription, recap AI, action items, exports, Drive sync, Google Calendar, reminders and offline AI.

- **Categories** group projects (e.g. Zebra, Personal). Each has an icon, colour and full name; projects have an icon, a status (Active, Waiting, Survey, Done) and a category. Projects without one are listed under **Uncategorized** until moved (Project settings).
- **Home**: today's meetings (Google Calendar, .ics and your own) with Join and Notes, today's focus (urgent, waiting for reply) and the categories with progress.
- **Project**: its meeting sessions and its tasks. Opening a meeting shows the meeting editor on the left (notes, agenda, people, field notes, recap, record) and the project's action items on the right: this meeting's tasks, all tasks or a Kanban, an add-task box, and **AI recap → action items**, which runs the recap and its action-item review. **Field notes** and **Files** stay one click away in the project header.
- **All Tasks**: list or Kanban (To do / Waiting / Done), filters (today, waiting, overdue, done, project), drag between columns. Tasks can wait on someone (**Waiting for**), have an owner, tags, a scheduled time block, a repeat and a reminder.
- **Calendar**: day, week or month; unscheduled tasks on the left, dragged onto the grid or sent to the next free slot with →. Google sync and .ics import/export are on the Calendar page.
- **Notes & Summaries**: meeting notes and personal notes in one list, filtered by source, "recap pending" or label, with a reader that shows the recap and action items. **Open** goes to the meeting or the personal-note editor.
- **Quick add** in the top bar (press **/**): `Send RFID quote @Zebra #urgent tomorrow` creates a task in that category's latest project, urgent, due tomorrow; it also lists matching tasks, projects and meetings. Ctrl+K still opens the full search.
- Confirmations (delete a task, project, category or meeting) are in-app dialogs.

Data stays compatible with sync: categories are stored as project records (`type: "category"`), and the new task fields (`waiting` status, `waitingOn`, `owner`, `scheduledDate`, `scheduledTime`, `tags`) and project fields (`categoryId`, `icon`, `status`, `description`) are normalised in `zminutes-model.js`. **Update every device**: an older build that edits a record drops the fields it does not know. Code: `zminutes-pro.js` and `zminutes-pro.css` (screens), `zminutes-dark.css` (the editor, Settings and dialogs in the same palette). The old and new stylesheets are kept apart with CSS `@scope`. Tested by `tests/workspace-model.test.js` and `tests/pro-app.browser.cjs`.

## Action items → tasks, share recap

Every recap prompt (Gemini, OpenAI, Ollama, the offline model) also asks for a machine-readable list of action items (title, owner, due date; relative dates resolved against the meeting date). It is removed from the recap text; if a model ignores it, the items under the recap's "Action items" heading are used instead. New items appear under the recap in **Action items found**: tick, edit the task, owner or due date, then **Create N tasks** (they land in the meeting's project, linked to the meeting) or **Dismiss**. The list is saved on the meeting and synced, so it can be reviewed later or on another device. Items that already exist as tasks, or that were created or dismissed before, are not offered again when the recap is regenerated.

**Copy recap** copies the recap with formatting for Teams, Outlook or Word, and as plain text with bullets for Zalo (title, date, sections, open tasks, suggested solutions). **Share** uses the same text; **Email** fills it in and addresses it to people whose name or role contains an email address (e.g. `Lan <lan@abc.vn>`). Word and PDF downloads are unchanged. Code: `zminutes-actions.js` (tested by `tests/actions.test.js` and `tests/actions.browser.cjs`).

## Offline AI on this device

Settings → AI → **Online or offline** adds a language model that runs inside the browser (WebLLM on WebGPU: recent Chrome or Edge on PC or Android). The online providers (Gemini, OpenAI, Claude, Ollama) are unchanged.

- **Online**: the provider you choose, as before (default).
- **Auto**: the online provider when it works. If there is no connection, or the online call fails (network, timeout, quota, missing key), the downloaded model writes the recap instead; the app says so, and the recap shows **Redo online** for later.
- **Offline**: always the model on this device; nothing is sent.

Models (download once per browser, Wi-Fi recommended, storage is checked first): Gemma 2 2B (recommended), Qwen 3.5 2B, Gemma 4 E2B (best, needs a strong GPU), Qwen 3.5 0.8B (weak phones; often invents details) and DeepSeek R1 Distill 7B (PC only, ~6 GB GPU memory). Reasoning text (`<think>`) is removed. Long meetings are condensed in parts before the recap; translations use smaller parts. Recaps, translations, live translation and suggested solutions (project data only, no web search) all work offline. The recap label shows which model wrote it.

The engine (`zminutes-llm-worker.js`, built by `npm run build:llm` into an untracked bundle, ~6 MB) runs in a Web Worker and is cached only after a model is downloaded; model files are kept in browser storage by WebLLM, not synced and not in backups. **Delete model** frees the space. Code: `zminutes-local-ai.js` (tested by `tests/local-ai.test.js` and `tests/local-ai.browser.cjs`, which mock WebGPU and the worker).

### Offline transcription (Whisper)

Settings → AI → Transcription → provider **Offline · Whisper on this device** turns recordings into text without sending audio anywhere, so the meeting's cloud-transcription permission is not needed. Models: Whisper Small (recommended, usable Vietnamese), Whisper Base (small and fast, weak Vietnamese) and Whisper Large v3 Turbo (best, PC with a graphics chip). It runs on the graphics chip with WebGPU, otherwise on the CPU (slower). In **Auto** mode, Whisper takes over when there is no connection, no transcription key, or the online transcription fails; in **Offline** mode it is always used when downloaded. Live draft can use it too.

The engine (`zminutes-whisper-worker.js`, Transformers.js + ONNX Runtime Web, built by `npm run build:whisper` into an untracked bundle) runs in a Web Worker. Model files and the ONNX Runtime engine are downloaded once (Hugging Face and jsDelivr) and cached by Transformers.js in browser storage; later runs need no connection. Checked for real in Edge on this PC: a short English clip was transcribed on WebGPU and on CPU, and again with the internet blocked. Code: `zminutes-local-asr.js` (tested by `tests/local-asr.test.js` and `tests/whisper.browser.cjs`).

## Search and Ctrl+K

Press **Ctrl+K** (or the search button in the top bar; on a phone it is the magnifier) to search everything on this device: meeting titles, notes, recaps, agenda, transcripts, people, tasks, field notes and personal Notes. Matching ignores accents and case, so `hop` finds "họp" and `dang` finds "Đặng". Results show where the words were found; **Enter** opens the item and briefly highlights the matching text.

The same box runs commands: New meeting, Sync now, Go to Home/Notes/Calendar/Tasks, AI or Sync settings and Download backup. Inside the note editor Ctrl+K still inserts a link; **Ctrl+Shift+K** opens the palette from anywhere. Search code: `zminutes-search.js` (tested by `tests/search.test.js` and `tests/search.browser.cjs`).

## Settings, reorganised

Settings is split into four tabs, one column each: **General** (reminders, version/updates), **AI** (recap provider, transcription, defaults; one Save button), **Sync** (Google Drive; setup steps folded under "How to set up") and **Data** (backup, recovery, interrupted recordings, sync conflicts; the tab shows a count when something needs review). Long explanations are folded under "Details".

## Works offline

The service worker caches the whole app, so an installed zMinutes opens and works with no network (meetings, notes, recording, editing). Changes sync when the connection returns. Its install/fetch handlers had been removed by accident in the build 79→80 cache cleanup; they are restored.

A new deploy downloads in the background and waits: **Settings → Check for updates** switches to it and reloads. The app never reloads by itself in the middle of a meeting.

## Sync and formatting overhaul (deployed after build 204)

**Sync**
- Sync runs in the background: the app is never frozen while a sync downloads, merges or uploads, and the open editor is updated in place (cursor kept) instead of being rebuilt.
- Edits to the same meeting/task/note on two devices are **merged automatically, field by field** (title from one device, location from the other, agenda/photos/recordings/transcript segments combined by ID). If both changed the same field, the newest edit wins and the replaced version is kept in **Settings → Sync conflicts → Replaced versions**, where it can be restored. Every device computes the same merge, so merges never create new conflicts. An edit made after a deletion wins over the deletion.
- Typing no longer creates one outbox change per pause: an unsent change is amended in place, so each sync uploads about one small change per edited item. Changes handed to an upload are frozen and never amended.
- Photos are uploaded once as their own Drive files and referenced by ID; change files no longer embed every photo again. Older change files with embedded photos are still read.
- Audio recordings sync in the background after notes (toggle in Settings). A failed audio or photo transfer is retried later and never blocks note sync. Remote recordings now reach devices that already had the meeting.
- An unreadable Drive change file is skipped (reported once) instead of blocking every future sync.
- **New devices start from a snapshot.** After a complete sync, once 40 change files have piled up since the last one, a device saves a Drive snapshot: the newest version of every project, meeting, task and field note, plus the list of change files it covers (photos it refers to are uploaded as files first). A new device downloads the newest snapshot and then only the change files it does not cover, instead of the whole history. The two newest snapshots are kept; change files are never deleted. A damaged snapshot is skipped and everything is downloaded as before. Personal Notes (`notes-v1`) are not in snapshots yet.
- A first sync downloads in batches of about 10 files and saves each batch, so an interrupted sync keeps what arrived and the next one carries on. Large files get a longer timeout.
- Only one open window syncs at a time. Drive listing is incremental with a full scan once a day.
- The top-bar chip always shows the sync state ("Synced 10:42", "Changes to sync", "Reconnect Drive"); tap it to sync now.

**Formatting toolbar** (Meeting notes and Personal notes): paragraph style (Normal, Heading 1–3, Quote, Code), bold, italic, underline, strikethrough, text color, highlight, clear formatting, bulleted/numbered/check lists, indent/outdent, alignment, links (Ctrl+K), tables (with add/remove row and column), divider line, picture, undo/redo. Pictures can also be pasted (Ctrl+V) or dropped into the notes; they are stored like Field notes photos. On wide screens the toolbar wraps onto a second row; on phones it is one swipeable row with the picture button first. Every button is a real editor command, so formatting is saved, synced, undoable and included in Word export. The previous toolbar edited the page behind the editor's back, which is why most of its buttons appeared to do nothing.

**Update every device to this deploy (the build number after 204) before syncing.** Older builds cannot display notes that use the new formatting (headings, colors, tables) and do not download photos stored as separate Drive files.

## Home — build 41

Home is the app-wide starting page. It summarizes project and meeting counts, open and overdue tasks, personal Notes, upcoming meetings, recent Notes, and project activity across all local projects. Select a task, meeting, note, or project to open it directly. Home reads existing local data and creates no new records; after Drive sync, it reflects the merged local workspace.

## Personal Notes — build 39

Open **Notes** above Projects for a separate personal notebook. Notes support rich text, checklists, pictures, search, labels, pin/archive/trash, and PDF/DOCX export. Record audio, explicitly allow cloud transcription, then Transcribe using the provider/model in Settings. Review the text before Insert (marked cursor) or Append; audio remains local and deleting it preserves inserted text.

Personal text and pictures sync through an isolated `notes-v1` Drive journal. Audio is not uploaded. Conflicts are reviewed in Notes, never auto-resolved. Backup v4 includes local Notes/audio; restoring an older backup preserves personal Notes. IndexedDB v3 adds separate personal stores: older cached clients cannot open the upgraded database. Update all devices; close older tabs/apps before opening build 39. Do not clear browser data. Meeting records and their Drive journal are unchanged.

The reported meeting **Live draft not displaying text** issue remains separate and is not claimed fixed by this release.

Build 38 consolidates notifications (4-second success, 8-second errors, dismiss and hover/focus pause) while retaining compact warnings for unsaved data/interrupted audio. Settings uses expandable counts for Sync conflicts and Interrupted recordings; installation remains in More. Live draft is next to recording controls, with a link to meeting cloud permission when needed. Deployment must pass the full browser suite before Pages updates.

### Live draft (build 37)

In a meeting, enable cloud transcription permission in Recap, then check **Live draft for next recording** in Audio before pressing Record. It is off by default and resets after each recording. Your selected **transcription provider/model/key** in Settings is used for both live and file transcription; no special Live-only model is forced. Only audio-capable models compatible with the provider endpoint work (Gemini and OpenAI); text-only/offline recap models are not speech recognition engines.

Live sends 30-second audio chunks while recording, so text appears after that interval plus network/model processing. Extra API requests may increase costs. Draft text saves incrementally and remains available in the meeting transcript for Copy, Add to Notes, translation and Recap. **Stop live** leaves audio recording running. Failure or a slow connection stops uploads, preserves saved text, and leaves full audio available for later transcription. Stop recording saves audio first and finishes any remaining live chunks; it does not automatically upload the full recording again. Keep the app open while finishing.

The shared upload adapter follows the [OpenAI transcription endpoint](https://developers.openai.com/api/reference/resources/audio/subresources/transcriptions/methods/create); Live uses bounded file chunks, not a realtime-only model or a new server.

zMinutes is a personal, local-first meeting notebook for desktop and Android. It is a static installable PWA: GitHub Pages serves only the app files. There is no zMinutes backend, account, or server-side meeting database.

## Install

Open the app URL in Microsoft Edge on Windows or Chrome on Android, then choose **Install app** in the browser. After the first successful load, the app shell is cached for offline use. Meetings and settings are stored in that browser on that device.

The GitHub Pages site is publicly reachable. This exposes the app code and interface, not the meetings stored in the browser. API keys are saved in that browser's local storage on that device (not synced or exported); meeting content is sent to a cloud AI only when the user selects that provider and requests a recap or explicitly enables cloud transcription.

## Sync between devices

Open **Settings → Google Drive sync** on each browser, save the same Google OAuth Web Client ID, then choose **Sync now** and authorize the same Google account. In Google Cloud, enable the Google Drive API and register `https://phu-lu.github.io` as an authorized JavaScript origin. The app uses Google's narrow `drive.file` scope. It syncs projects, meetings, tasks, field notes, personal Notes and photos, and (optionally) audio recordings; AI API keys stay local. The one-hour Google access token is cached on the device; when it expires, tap the sync chip to reconnect.

## Local development

From this folder, run:

```powershell
python -m http.server 4174 --bind 127.0.0.1
```

Then open <http://127.0.0.1:4174/>. Use a secure origin (HTTPS or localhost) for microphone, camera, service workers, and PWA installation.

## Data and sync

Version 2 uses one IndexedDB repository for records, media, recording checkpoints, and a durable sync outbox. Existing records are migrated once; the original legacy stores are left intact. A failed save is shown explicitly instead of silently falling back to a second database. Export a backup before clearing browser data or switching devices.

Drive sync runs automatically while the app is open (and on **Sync now**). A newly connected empty device will not upload its empty workspace when Drive contains no data. If a device has work but cannot see an existing Drive change history, sync pauses: verify the Google account and Client ID, then use **Start new Drive history** only for the intended first device. Uploads are read back and confirmed visible in Drive before local changes are acknowledged; an uncertain upload stays pending and can be retried. Concurrent edits are merged field by field; a replaced value is kept for restore in Settings. Deletions propagate as tombstones. Photos sync as separate Drive files; audio syncs in the background when enabled; imported/exported packages and API keys remain local. Local audio is preserved when receiving a remote meeting update. Backups include audio and attachments; restore validates and commits atomically. The original v1 Drive snapshot is not deleted or silently mixed into v2 changes. If data went missing, use **Settings → Recover missing data** to inspect local history or old Drive snapshot versions, download a copy, then add only missing records. Recovery does not replace current records. Update both devices before resuming sync.

## Recording and AI

Record starts the browser audio context directly from the button gesture. The audio processor is bundled locally; a compatibility recorder is used if AudioWorklet fails. Startup stages have deadlines and cancellation, and the timer advances only when samples arrive. PCM chunks are checkpointed every second; interrupted recordings can be recovered in Settings. Audio is saved as 16 kHz mono WAV with playback, download, import, retranscription, and per-clip deletion controls. Deleting audio keeps its transcript and recap. Background recording is subject to OS/browser suspension; keep the app visible for reliable capture.

Settings supports Gemini, OpenAI, Ollama, the on-device model (see Offline AI above), or a clearly labelled offline quick draft (not a language model). Gemini transcription can reuse the Gemini recap key; OpenAI transcription needs an OpenAI key. “Transcription provider” chooses the audio-to-text service; “Transcription API key” is optional if the same provider key is already entered above. The Cloud transcription switch sets only the default for **future** meetings; permission is still visible per meeting in Recap. Each meeting may contain multiple local audio clips. Transcription is stored per clip and the combined transcript is used for recaps and suggested solutions. PDF, Word, Share, and Email contain the recap and solutions, not raw notes or audio; Raw Data exports the complete meeting package. A per-meeting recap prompt can be edited in Recap. Suggested solutions use project meetings, tasks, and field notes as internal context; optional web search uses the selected provider's native search tool (Gemini Google Search or OpenAI web search). Ollama uses project data only and cannot search the web without an additional search service. Project context is sent to the selected AI provider only when the user requests generation. AI jobs stay attached to their original meeting even if you navigate elsewhere. Existing recaps are kept if an AI request fails.

Notes uses a Tiptap rich-text editor with structured JSON, bold, italic, underline, strikethrough, lists, and inline images from the shared meeting media store. Decision, Action item, and Important insert callouts at the cursor; they do not create standalone task records. Original Markdown is backed up before conversion. The Transcript panel can copy text, add it to Notes, or translate with Gemini, OpenAI, or Ollama. Choose a target from the language dropdown or use Other language. The source language is detected by the model and displayed after translation; missing detection is shown as Not identified. Translation is a reviewable draft, saved only after Add to Notes. Longer transcripts are translated in parts. Offline quick draft does not translate. Supplemental manual text is available under Add text.

## Reminders and calendar import

Tasks can have an explicit reminder date/time. If no reminder is set, an unfinished task is highlighted as due or overdue from 9:00 on its due day. Meetings are highlighted when they are within 30 minutes of starting. zMinutes shows reminders when the app is open; Settings can also request browser notifications. A closed PWA cannot guarantee scheduled delivery. Telegram bot delivery while the app is closed requires a separate scheduled cloud job with a protected bot token and a readable copy of reminder data; this is not implemented in the local-only app.

Calendar accepts an `.ics` file exported from Google Calendar, Outlook, or another company calendar. It imports events into the selected project, preserves existing imported meetings on re-import, and does not overwrite notes. Time zones and all-day events are handled; recurring series are not expanded automatically, so export individual occurrences if needed. For two-way Google Calendar sync, see the top of this file.

## Updates and development checks

This working-tree release is **2.0 / build 36** (visible in Settings after deployment). It introduces a purple theme and shared font, field, button and spacing tokens in `zminutes-tokens.css`. Gemini transcription uses the selected Gemini recap model by default; Settings also allows a separate transcription model. Use Settings → Check for updates, then reload after saving. Updates never force a reload during recording. Installation is performed by the browser: accepting a prompt is not proof that Android has finished installing the app.

See [UI-DATA-AUDIT.md](UI-DATA-AUDIT.md) for this release's UI changes, data-flow review and outstanding improvements. Raw Data currently exports the meeting and its media, but does not include separately stored linked tasks; use a workspace backup for those. Restore replaces local data and queues changes for subsequent Drive sync.

```powershell
npm ci
npm test
npm run test:browser
```

Browser tests use installed Edge on Windows and Playwright Chromium on Linux. On Linux, first run `npx playwright install --with-deps chromium`. Tests use synthetic audio and mocked cloud responses; they do not spend API credits or access a real Drive account. See [TESTING.md](TESTING.md) for coverage and physical-device checks. Deployment runs these tests before publishing.

Active modules are `zminutes-model`, `repository`, `app`, `views`, `capture`, `audio`, `intelligence`, `exports`, `sync`, and `pwa`. Obsolete pre-v2 scripts and their legacy-only tests were removed; the current capture and browser regression tests remain. Immutable history is retained for recoverability; history compaction is intentionally deferred.
