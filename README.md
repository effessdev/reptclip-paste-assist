# ReptClip Paste Assist

> [!WARNING]
> We recently noticed that users who used this extension on chatbot websites got account suspensions and triggered bot activity checks. So, we abandoned this project, and it will NOT work on ReptClip versions released after v8.0.2. If you are using this anyway, please use it at your own risk, and double-check that you aren't violating any usage policies. Using [ReptClip](https://github.com/effessdev/reptclip) directly is the safest.

A browser extension that watches your clipboard while you're on a supported
AI chatbot site and automatically sends the ReptClip output to the chatbot.

> **Note:** This browser extension is supposed to be used along with the [ReptClip VS Code extension](https://github.com/effessdev/reptclip). Please install it first if you haven't already.

## What it does

1. On a supported site, it checks your clipboard:
   - whenever the tab/window regains focus,
   - and every ~1000ms while the tab is focused and visible (there's no native
     "clipboard changed" browser event, so short polling is the only way to
     react promptly while focused).
2. If the clipboard text looks like ReptClip output, it inserts it at the
   **start** of the chat input box (after processing), ahead of
   whatever was already typed there, and clicks Enter to send the message.

There's a global **Auto-send** toggle in the popup, which can be turned off
to stop sending the messages automatically.

<a id="supported-sites"></a>

## Supported sites

✓ marks sites that work seamlessly.

- gemini.google.com ✓
- chat.deepseek.com ✓
- chatgpt.com ✓
- claude.ai ✓
- chat.qwen.ai ✓
- meta.ai ✓
- grok.com ✓
- perplexity.ai ✓
- chat.mistral.ai (Le Chat) ✓
- copilot.microsoft.com ✓
- poe.com
- kimi.com
- chat.z.ai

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
- Host permissions limited to the supported domains — the extension
  cannot see or run on any other site.

## Known limitation

**Browsers can't read the clipboard while unfocused.** This is a browser
security restriction, not something the extension can work around — which
is exactly why it re-checks the clipboard as soon as the window regains
focus.
