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
  const SITE_SELECTORS = {
    "claude.ai": [
      'div[contenteditable="true"].ProseMirror',
      'div[contenteditable="true"][data-testid="basic-text-input"]',
      'div[contenteditable="true"]',
    ],
    "gemini.google.com": [
      'rich-textarea .ql-editor[contenteditable="true"]',
      'div[role="textbox"][contenteditable="true"]',
      'div[contenteditable="true"]',
    ],
    "chatgpt.com": [
      "#prompt-textarea",
      'div[contenteditable="true"]#prompt-textarea',
      'div[contenteditable="true"]',
    ],
    "chat.qwen.ai": [
      "textarea#chat-input",
      "textarea",
      'div[contenteditable="true"]',
    ],
    "chat.deepseek.com": [
      "textarea#chat-input",
      "textarea",
      'div[contenteditable="true"]',
    ],
    "www.perplexity.ai": [
      'textarea[placeholder*="Ask"]',
      "textarea",
      'div[contenteditable="true"]',
    ],
    "grok.com": [
      'textarea[placeholder*="Grok"]',
      "textarea",
      'div[contenteditable="true"]',
    ],
    "chat.mistral.ai": ['div[contenteditable="true"]', "textarea"],
    "copilot.microsoft.com": [
      "#userInput",
      "textarea",
      'div[contenteditable="true"]',
    ],
    "huggingface.co": [
      'textarea[name="prompt"]',
      "textarea",
      'div[contenteditable="true"]',
    ],
  };

  function getSiteKey() {
    return Object.prototype.hasOwnProperty.call(
      SITE_SELECTORS,
      location.hostname,
    )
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

      // Handle ReptClip apply requests: show a non-blocking overlay asking
      // the user whether to apply the changes. Dismisses on outside click,
      // Escape, or timeout — never blocks the page or chat UI.
      // Check the raw text (after TIP) before stripping newlines, since the
      // expected format has a blank line between the TIP and the marker.
      const afterTip = text.slice(TIP.length);
      if (/^\n*# ReptClip apply request/.test(afterTip)) {
        await clearClipboard();
        showApplyOverlay();
        lastSeenText = null;
        return;
      }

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
  }, 1500);

  loadSettings(() => checkClipboard());

  // ---------- Apply overlay ----------

  const APPLY_OVERLAY_ID = "reptclip-apply-overlay";

  function showApplyOverlay() {
    // Don't stack overlays if one is already visible.
    if (document.getElementById(APPLY_OVERLAY_ID)) return;

    const overlay = document.createElement("div");
    overlay.id = APPLY_OVERLAY_ID;
    Object.assign(overlay.style, {
      position: "fixed",
      top: "16px",
      right: "16px",
      zIndex: "2147483647",
      fontFamily:
        '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
      fontSize: "13px",
      lineHeight: "1.5",
      padding: "14px 18px",
      borderRadius: "10px",
      boxShadow: "0 4px 20px rgba(0,0,0,0.15)",
      border: "1px solid #e3e3e3",
      background: "#ffffff",
      color: "#1a1a1a",
      maxWidth: "300px",
      cursor: "default",
      userSelect: "none",
      opacity: "0",
      transform: "translateY(-8px)",
      transition: "opacity 0.2s ease, transform 0.2s ease",
    });

    // Dark mode support via inline media query workaround: we detect it at
    // creation time rather than relying on CSS variables (which aren't
    // available in injected inline styles on arbitrary host pages).
    if (window.matchMedia("(prefers-color-scheme: dark)").matches) {
      overlay.style.background = "#1e1e1f";
      overlay.style.color = "#f1f1f1";
      overlay.style.borderColor = "#3a3a3b";
      overlay.style.boxShadow = "0 4px 20px rgba(0,0,0,0.4)";
    }

    const message = document.createElement("div");
    message.textContent = "Do you want to apply these changes?";
    message.style.marginBottom = "10px";

    const btnRow = document.createElement("div");
    btnRow.style.display = "flex";
    btnRow.style.gap = "8px";
    btnRow.style.justifyContent = "flex-end";

    const btnStyle = {
      padding: "5px 14px",
      borderRadius: "6px",
      border: "1px solid #e3e3e3",
      fontSize: "12px",
      fontWeight: "600",
      cursor: "pointer",
      fontFamily: "inherit",
      transition: "background 0.15s ease",
    };
    const darkMode = window.matchMedia("(prefers-color-scheme: dark)").matches;

    const dismissBtn = document.createElement("button");
    dismissBtn.textContent = "Dismiss";
    Object.assign(dismissBtn.style, {
      ...btnStyle,
      background: "transparent",
      color: darkMode ? "#a0a0a0" : "#6b6b6b",
      borderColor: darkMode ? "#3a3a3b" : "#e3e3e3",
    });

    const acceptBtn = document.createElement("button");
    acceptBtn.textContent = "Apply";
    Object.assign(acceptBtn.style, {
      ...btnStyle,
      background: darkMode ? "#3a3a3b" : "#5f5f5f",
      color: darkMode ? "#f1f1f1" : "#ffffff",
      borderColor: darkMode ? "#3a3a3b" : "#5f5f5f",
    });

    btnRow.appendChild(dismissBtn);
    btnRow.appendChild(acceptBtn);
    overlay.appendChild(message);
    overlay.appendChild(btnRow);
    document.body.appendChild(overlay);

    // Animate in on next frame so the transition fires.
    requestAnimationFrame(() => {
      overlay.style.opacity = "1";
      overlay.style.transform = "translateY(0)";
    });

    let dismissed = false;
    const dismiss = () => {
      if (dismissed) return;
      dismissed = true;
      document.removeEventListener("keydown", onKey);
      overlay.style.opacity = "0";
      overlay.style.transform = "translateY(-8px)";
      setTimeout(() => overlay.remove(), 200);
    };

    const accept = () => {
      if (dismissed) return;
      dismiss();
      navigator.clipboard
        .writeText("reptclip-write-block-apply-granted: true")
        .catch((e) => {
          console.warn(
            "[ReptClip Paste Assist] Could not write apply grant to clipboard:",
            e,
          );
        });
    };

    // Clicking outside the overlay (on the overlay backdrop area) dismisses.
    // Since the overlay itself is the element (no separate backdrop), we only
    // dismiss on clicks that land directly on the overlay container but not
    // on buttons — button clicks are handled separately. For true "outside"
    // detection we listen on document capture.
    const onDocClick = (e) => {
      if (!overlay.contains(e.target)) dismiss();
    };
    // Use capture so we see the event before the host site stops propagation.
    document.addEventListener("click", onDocClick, { capture: true });

    // Override dismiss to also clean up the document listener.
    const originalDismiss = dismiss;
    // We can't reassign a const, so wrap cleanup inline:
    const dismissWithCleanup = () => {
      document.removeEventListener("click", onDocClick, { capture: true });
      originalDismiss();
    };
    // Patch references used by event handlers below:
    // (We redefine the handlers to use dismissWithCleanup.)

    const onKey = (e) => {
      if (e.key === "Escape") dismissWithCleanup();
    };
    document.addEventListener("keydown", onKey);

    dismissBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      dismissWithCleanup();
    });
    acceptBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (!dismissed) {
        dismissWithCleanup();
        navigator.clipboard
          .writeText("reptclip-write-block-apply-granted: true")
          .catch((err) => {
            console.warn(
              "[ReptClip Paste Assist] Could not write apply grant to clipboard:",
              err,
            );
          });
      }
    });
  }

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
    const selectors = SITE_SELECTORS[siteKey] || [];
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
      prependToContentEditable(el, text);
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

  async function clearClipboard() {
    try {
      await navigator.clipboard.writeText("");
    } catch (e) {
      // Same focus/permission constraints as reading apply to writing. If
      // this fails, the marker text is still sitting on the clipboard and
      // could get pasted again on the next check.
      console.warn(
        "[ReptClip Paste Assist] Could not clear clipboard after pasting:",
        e,
      );
    }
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

  function prependToContentEditable(el, text) {
    placeCaretAtStart(el);

    // Insert line by line so multi-line content becomes real line breaks
    // inside rich-text editors (ProseMirror/Quill/etc.), using
    // execCommand("insertText"/"insertLineBreak") so the host site's own
    // input listeners fire exactly as if the user had typed/pasted it.
    const lines = text.split("\n");
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].length > 0) {
        document.execCommand("insertText", false, lines[i]);
      }
      if (i < lines.length - 1) {
        document.execCommand("insertLineBreak");
      }
    }

    placeCaretAtEnd(el);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }
})();
