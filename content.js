// ReptClip Paste Assist - content script
// Runs on each supported chatbot site. Watches the clipboard for a specific
// marker and, when found, prepends the clipboard content into the site's
// chat input box (without sending it).

(function () {
  "use strict";

  // Clipboard content is recognized by this tip line, which ReptClip prepends
  // before the actual output. Only the tip sentence itself is required; any
  // newlines (one, two, or more) following it are stripped along with it, so
  // only the output reaches the chat box.
  const TIP =
    "🦎 Tip: Install ReptClip Paste Assist browser extension to automatically paste the output to the chat.";

  // Small delay between inserting content and simulating Enter, to give the
  // host page's own framework (React, etc.) a moment to notice the new
  // content before we try to submit it.
  const SEND_DELAY_MS = 50;

  // Per-site CSS selectors, tried in order, most specific first.
  // A generic fallback (largest visible textarea / contenteditable) is used
  // if none of these match, so sites whose markup changes still mostly work.
  const SITE_CONFIG = {
    "claude.ai": {
      contentEditable: true,
      selectors: [
        'div[contenteditable="true"].ProseMirror',
        'div[contenteditable="true"][data-testid="basic-text-input"]',
        'div[contenteditable="true"]',
      ],
    },
    "gemini.google.com": {
      contentEditable: true,
      selectors: [
        'rich-textarea .ql-editor[contenteditable="true"]',
        'div[role="textbox"][contenteditable="true"]',
        'div[contenteditable="true"]',
      ],
    },
    "chatgpt.com": {
      contentEditable: true,
      selectors: [
        "#prompt-textarea",
        'div[contenteditable="true"]#prompt-textarea',
        'div[contenteditable="true"]',
      ],
    },
    "chat.qwen.ai": {
      contentEditable: false,
      selectors: [
        "textarea#chat-input",
        'textarea[placeholder*="Send"]',
        'textarea[placeholder*="Ask"]',
        'textarea[placeholder*="Qwen"]',
        "textarea",
        'div[contenteditable="true"]',
      ],
    },
    "chat.deepseek.com": {
      contentEditable: false,
      selectors: [
        "textarea#chat-input",
        "textarea",
        'div[contenteditable="true"]',
      ],
    },
    "www.perplexity.ai": {
      contentEditable: false,
      selectors: [
        'textarea[placeholder*="Ask"]',
        "textarea",
        'div[contenteditable="true"]',
      ],
    },
    "grok.com": {
      contentEditable: true,
      useClipboardPaste: true,
      selectors: [
        'textarea[placeholder*="Grok"]',
        "textarea",
        'div[contenteditable="true"]',
      ],
    },
    "chat.mistral.ai": {
      contentEditable: true,
      selectors: ['div[contenteditable="true"]', "textarea"],
    },
    "copilot.com": {
      contentEditable: true,
      useClipboardPaste: true,
      selectors: [
        "#userInput",
        'textarea[placeholder*="Copilot"]',
        "textarea",
        'div[role="textbox"][contenteditable="true"]',
        'div[contenteditable="true"]',
      ],
    },
    "meta.ai": {
      contentEditable: true,
      selectors: ['div[contenteditable="true"]', "textarea"],
    },
    "www.meta.ai": {
      contentEditable: true,
      selectors: ['div[contenteditable="true"]', "textarea"],
    },
  };

  function getSiteKey() {
    return Object.prototype.hasOwnProperty.call(SITE_CONFIG, location.hostname)
      ? location.hostname
      : null;
  }

  const siteKey = getSiteKey();
  if (!siteKey) return; // Shouldn't happen given manifest matches, but be safe.

  let enabled = false;
  // Global only (not per-site), off by default. When on, every pasted match
  // is sent automatically (Enter is simulated right after insertion) — except
  // when the pasted output starts with "# Initial context", which is never
  // auto-sent even with this setting on (it's only filled into the input).
  let autoSendEnabled = false;
  // Avoids reprocessing a clipboard read that hasn't changed since last check
  // (just a no-op optimization / warning-spam guard). Repeat-paste protection
  // doesn't need its own tracking variable: a successful paste clears the
  // clipboard (see clearClipboard below), so the same marker text simply
  // isn't there anymore to re-match on the next check.
  let lastSeenText = null;

  function loadSettings(callback) {
    chrome.storage.sync.get(
      { globalEnabled: true, autoSendEnabled: false, sites: {} },
      (data) => {
        const siteEnabled = data.sites ? data.sites[siteKey] !== false : true;
        enabled = data.globalEnabled !== false && siteEnabled;
        autoSendEnabled = data.autoSendEnabled === true;
        if (callback) callback();
      },
    );
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (
      area === "sync" &&
      (changes.globalEnabled || changes.autoSendEnabled || changes.sites)
    ) {
      loadSettings();
    }
  });

  // ---------- Clipboard watching ----------

  async function checkClipboard() {
    if (!enabled) return;
    if (!document.hasFocus()) return; // readText() throws/denies without focus anyway.

    let rawText;
    try {
      rawText = await navigator.clipboard.readText();
    } catch (e) {
      return; // Not focused, no permission yet, or clipboard empty/non-text.
    }

    if (typeof rawText !== "string") return;

    // Different OSes/apps represent line breaks differently on the clipboard
    // (notably Windows commonly uses \r\n). Normalize so the marker check
    // isn't broken by that alone.
    let text = rawText.replace(/\r\n/g, "\n").replace(/\r/g, "\n");

    if (text === lastSeenText) return; // Nothing changed since the last check.
    lastSeenText = text;

    if (text.startsWith(TIP)) {
      // Strip the tip line and any newlines immediately following it, so only
      // the output is pasted into the chat box.
      const output = text.slice(TIP.length).replace(/^\n+/, "");

      // Outputs that start with "# Initial context" are never auto-sent, even
      // when Auto-send is enabled — they're only filled into the input box.
      const shouldSend =
        autoSendEnabled && !output.startsWith("# Initial context");

      pasteToInput(output, shouldSend);
    }
  }

  window.addEventListener("focus", checkClipboard);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") checkClipboard();
  });
  // No browser API fires on "clipboard changed" while a tab is focused, so we
  // poll at a short interval in addition to the focus/visibility triggers.
  setInterval(() => {
    if (document.hasFocus()) checkClipboard();
  }, 1000);

  loadSettings(() => checkClipboard());

  // ---------- DOM helpers ----------

  function isVisible(el) {
    if (!el) return false;
    const style = getComputedStyle(el);
    if (style.display === "none" || style.visibility === "hidden") return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function area(el) {
    const r = el.getBoundingClientRect();
    return r.width * r.height;
  }

  function findInput() {
    const config = SITE_CONFIG[siteKey];
    const selectors = config ? config.selectors : [];
    for (const sel of selectors) {
      try {
        const el = document.querySelector(sel);
        if (el && isVisible(el)) return el;
      } catch (e) {
        /* ignore invalid selector / selector not supported */
      }
    }

    // Generic fallback: pick the largest visible textarea, else the largest
    // visible contenteditable element.
    const textareas = Array.from(document.querySelectorAll("textarea")).filter(
      isVisible,
    );
    if (textareas.length) {
      textareas.sort((a, b) => area(b) - area(a));
      return textareas[0];
    }

    const editables = Array.from(
      document.querySelectorAll('[contenteditable="true"]'),
    ).filter(isVisible);
    if (editables.length) {
      editables.sort((a, b) => area(b) - area(a));
      return editables[0];
    }

    return null;
  }

  function setNativeValue(el, value) {
    const proto =
      el.tagName === "TEXTAREA"
        ? window.HTMLTextAreaElement.prototype
        : window.HTMLInputElement.prototype;
    const descriptor = Object.getOwnPropertyDescriptor(proto, "value");
    if (descriptor && descriptor.set) {
      descriptor.set.call(el, value);
    } else {
      el.value = value;
    }
  }

  function placeCaretAtStart(el) {
    const range = document.createRange();
    range.selectNodeContents(el);
    range.collapse(true);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
  }

  function placeCaretAtEnd(el) {
    const range = document.createRange();
    range.selectNodeContents(el);
    range.collapse(false);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
  }

  // ---------- Paste logic ----------

  const FIND_INPUT_RETRY_DELAY_MS = 300;
  const FIND_INPUT_MAX_ATTEMPTS = 15; // ~4.5s total, covers SPA hydration delays

  function pasteToInput(text, shouldSend = false, attempt = 1) {
    const el = findInput();
    if (!el) {
      if (attempt < FIND_INPUT_MAX_ATTEMPTS) {
        // The chat UI (e.g. a client-rendered editor) may not have mounted
        // yet, especially right after a page load/navigation. Keep trying
        // for a few seconds before giving up.
        setTimeout(
          () => pasteToInput(text, shouldSend, attempt + 1),
          FIND_INPUT_RETRY_DELAY_MS,
        );
        return;
      }
      console.warn(
        "[ReptClip Paste Assist] Could not find a chat input box on",
        location.hostname,
        "after",
        attempt,
        "attempts.",
      );
      return;
    }

    el.focus();

    if (el.tagName === "TEXTAREA" || el.tagName === "INPUT") {
      const existing = el.value || "";
      const newValue = text + existing;
      setNativeValue(el, newValue);
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
      el.setSelectionRange(newValue.length, newValue.length);
    } else if (el.isContentEditable) {
      prependToContentEditable(el, text, {
        useClipboardPaste: Boolean(SITE_CONFIG[siteKey]?.useClipboardPaste),
      });
    } else {
      console.warn(
        "[ReptClip Paste Assist] Found input is neither a text field nor contenteditable.",
      );
      return;
    }

    el.focus();

    clearClipboard();

    if (shouldSend) {
      sendCurrentInput(el);
    }
  }

  function clearClipboard() {
    navigator.clipboard.writeText("").catch((e) => {
      // Same focus/permission constraints as reading apply to writing. If
      // this fails, the marker text is still sitting on the clipboard and
      // could get pasted again on the next check.
      console.warn(
        "[ReptClip Paste Assist] Could not clear clipboard after pasting:",
        e,
      );
    });
  }

  function sendCurrentInput(el) {
    // Give the host page's framework a moment to notice the new content
    // (and e.g. enable its send button) before submitting.
    setTimeout(() => dispatchEnterKey(el), SEND_DELAY_MS);
  }

  function dispatchEnterKey(el) {
    // NOTE: modern browsers (Chrome included) don't let a synthetic
    // KeyboardEvent set a real keyCode/which, so sites that specifically
    // check those legacy properties won't see this as Enter. Sites that
    // check event.key (the modern, far more common approach) will.
    const opts = {
      key: "Enter",
      code: "Enter",
      keyCode: 13,
      which: 13,
      bubbles: true,
      cancelable: true,
    };
    el.dispatchEvent(new KeyboardEvent("keydown", opts));
    el.dispatchEvent(new KeyboardEvent("keypress", opts));
    el.dispatchEvent(new KeyboardEvent("keyup", opts));
  }

  function pasteClipboardText(el, combinedText) {
    const dt = new DataTransfer();
    dt.setData("text/plain", combinedText);

    const selection = window.getSelection();
    const range = document.createRange();
    range.selectNodeContents(el);
    selection.removeAllRanges();
    selection.addRange(range);

    el.dispatchEvent(
      new ClipboardEvent("paste", {
        bubbles: true,
        cancelable: true,
        clipboardData: dt,
      }),
    );

    placeCaretAtEnd(el);
    if (!(el.closest("rich-textarea") || el.classList.contains("ql-editor"))) {
      el.dispatchEvent(new Event("input", { bubbles: true }));
    }
  }

  function insertLinesIntoContentEditable(el, text, prepend) {
    const selection = window.getSelection();
    const range = document.createRange();
    range.selectNodeContents(el);
    range.collapse(prepend);
    selection.removeAllRanges();
    selection.addRange(range);

    const lines = text.split("\n");
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (line.length > 0) {
        const beforeInput = new InputEvent("beforeinput", {
          bubbles: true,
          cancelable: true,
          inputType: "insertText",
          data: line,
        });
        const allowed = el.dispatchEvent(beforeInput);
        if (allowed) {
          const activeRange = selection.rangeCount
            ? selection.getRangeAt(0)
            : range;
          activeRange.deleteContents();
          const textNode = document.createTextNode(line);
          activeRange.insertNode(textNode);
          activeRange.setStartAfter(textNode);
          activeRange.collapse(true);
          selection.removeAllRanges();
          selection.addRange(activeRange);
        }
      }

      if (i < lines.length - 1) {
        const isQuill =
          el.closest("rich-textarea") || el.classList.contains("ql-editor");
        const breakInput = new InputEvent("beforeinput", {
          bubbles: true,
          cancelable: true,
          inputType: isQuill ? "insertLineBreak" : "insertParagraph",
        });
        const allowed = el.dispatchEvent(breakInput);
        if (allowed && !isQuill) {
          const activeRange = selection.rangeCount
            ? selection.getRangeAt(0)
            : range;
          const br = document.createElement("br");
          activeRange.insertNode(br);
          activeRange.setStartAfter(br);
          activeRange.collapse(true);
          selection.removeAllRanges();
          selection.addRange(activeRange);
        }
      }
    }

    placeCaretAtEnd(el);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }

  function prependToContentEditable(
    el,
    text,
    { useClipboardPaste = false } = {},
  ) {
    const isQuill =
      Boolean(el.closest("rich-textarea")) ||
      el.classList.contains("ql-editor");
    if ((useClipboardPaste || isQuill) && el.isContentEditable) {
      const existing = (el.innerText || el.textContent || "").replace(
        /\n+$/,
        "",
      );
      pasteClipboardText(el, text + existing);
      return;
    }

    if (el.isContentEditable) {
      insertLinesIntoContentEditable(el, text, true);
      return;
    }

    const existing = el.value || "";
    const newValue = text + existing;
    setNativeValue(el, newValue);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }
})();
