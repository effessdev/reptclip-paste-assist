# ReptClip Paste Helper

A browser extension that watches your clipboard while you're on a supported
AI chatbot site, and automatically pastes "ReptClip" output into the chat
input box (without sending it).

## What it does

1. On a supported site, it checks your clipboard:
   - whenever the tab/window regains focus,
   - and every ~1.5s while the tab is focused and visible (there's no native
     "clipboard changed" browser event, so short polling is the only way to
     react promptly while focused).
2. If the clipboard text starts with exactly:
   ```
   # ReptClip output

   ```
   (that literal string, followed by two newlines) it inserts the **entire**
   clipboard content at the **start** of the chat input box, ahead of
   whatever was already typed there. It does not press send.
3. After inserting, the input box is focused and the caret is placed at the
   very end of the (now combined) content.
4. Right after a successful paste, it **clears the clipboard**. This is what
   prevents re-pasting the same content repeatedly on the next check — the
   marker text simply isn't there anymore.
5. **Optional: auto-send.** There's a global **Auto-send** toggle in the
   popup, off by default and applying to every supported site (no per-site
   opt-in). When it's on, every matching paste is sent automatically (Enter
   is simulated on the input) right after being inserted. When it's off,
   behavior is exactly as above — paste only, nothing sent.

## Supported sites

- claude.ai
- gemini.google.com
- chatgpt.com
- chat.qwen.ai
- chat.deepseek.com
- perplexity.ai
- grok.com
- chat.mistral.ai (Le Chat)
- copilot.microsoft.com
- huggingface.co/chat (HuggingChat)

Each can be turned off independently, and there's a single master on/off
switch. Both are in the extension's popup (click the toolbar icon) and take
effect immediately — no reload needed.

## Install (unpacked)

1. Open `chrome://extensions` (works the same in Edge/Brave: `edge://extensions`, `brave://extensions`).
2. Enable **Developer mode** (top-right toggle).
3. Click **Load unpacked** and select this folder.
4. Pin the extension if you want one-click access to the popup.

## Permissions used

- `storage` — to remember the on/off settings.
- `clipboardRead` — to read clipboard text on the supported sites.
- `clipboardWrite` — to clear the clipboard after a successful paste.
- Host permissions limited to the five supported domains — the extension
  cannot see or run on any other site.

## Known limitations / notes

- **Browsers can't read the clipboard while unfocused.** This is a browser
  security restriction, not something the extension can work around — which
  is exactly why it re-checks the clipboard as soon as the window regains
  focus.
- **Site markup can change.** Each site's input box is located with a small
  list of CSS selectors in `content.js` (`SITE_SELECTORS`), tried in order,
  most-specific first. If a site redesigns its UI and the specific selector
  stops matching, there's a generic fallback (the largest visible `<textarea>`,
  or failing that the largest visible `contenteditable` element) so things
  should keep working in most cases. If a site's input still isn't found,
  check the browser console for a `[ReptClip Paste Helper]` warning and update the
  selector list for that site.
- **Qwen, DeepSeek, Perplexity, Grok, Le Chat, Copilot, and HuggingChat
  selectors are best-effort.** I don't have verified, up-to-date selectors
  for these sites' current input box markup, so they rely more heavily on
  the generic fallback described above. If pasting doesn't land in the right
  place on one of them, inspect the input element (right-click it → Inspect)
  and add a precise selector to that site's entry in `SITE_SELECTORS` in
  `content.js`.
- **Multi-line content** is inserted using `document.execCommand("insertText"
  / "insertLineBreak")` line-by-line for contenteditable inputs (so rich-text
  editors like ProseMirror/Quill see real line breaks and fire their normal
  input events), and as a plain string for `<textarea>`/`<input>` elements.
- **If clearing the clipboard after a paste fails** (rare — same
  focus/permission constraints as reading apply to writing), the marker text
  is still sitting on the clipboard, so it could get pasted again on the
  next check. There's no separate "already pasted this" tracking as a
  fallback anymore — clearing the clipboard *is* the repeat-prevention
  mechanism. A failure here logs a `[ReptClip Paste Helper] Could not clear
  clipboard` warning to the console.

## Auto-send: reliability and risk

Auto-send is **unconditional and global** — there's no per-site opt-in, no
"only if the input was empty" check, and no confirmation step. If it's on,
every matching paste is sent. Weigh that against what you're pasting, since
a sent chat message can't be un-sent. A few specific caveats:

- **How it submits:** a synthetic `Enter` keydown/keypress/keyup is
  dispatched on the input, since that's what most of these chat UIs bind
  "send" to. It is not clicking a Send button.
- **Modern browsers don't let synthetic `KeyboardEvent`s set a real
  `keyCode`/`which`** (Chrome always reports `0` for those on
  programmatically-created events, regardless of what's passed to the
  constructor). Sites whose send-on-Enter logic checks `event.key === "Enter"`
  (the modern, far more common approach) will respond normally; a site that
  specifically checks the legacy `keyCode`/`which` properties would not.
- **Timing is a short, fixed delay** (`SEND_DELAY_MS` in `content.js`,
  currently 50ms) between inserting the content and sending Enter, to give
  the page's own framework a moment to notice the change. If a particular
  site needs longer than that before its send action is actually wired up,
  auto-send could fire before it's ready. Bump that constant if you see this.
- **Same selector-confidence split as pasting itself applies here too** —
  it's more likely to behave correctly on claude.ai, gemini.google.com and
  chatgpt.com than on the sites marked best-effort above, since finding the
  right input in the first place is a prerequisite for sending from it.

## Changing the trigger marker

The marker is defined once, near the top of `content.js`:

```js
const MARKER = "# ReptClip output\n\n";
```
