const SITES = [
  { key: "claude.ai", label: "Claude (claude.ai)" },
  { key: "gemini.google.com", label: "Gemini (gemini.google.com)" },
  { key: "chatgpt.com", label: "ChatGPT (chatgpt.com)" },
  { key: "chat.qwen.ai", label: "Qwen (chat.qwen.ai)" },
  { key: "chat.deepseek.com", label: "DeepSeek (chat.deepseek.com)" },
  { key: "www.perplexity.ai", label: "Perplexity (perplexity.ai)" },
  { key: "grok.com", label: "Grok (grok.com)" },
  { key: "chat.mistral.ai", label: "Le Chat (chat.mistral.ai)" },
  { key: "copilot.microsoft.com", label: "Copilot (copilot.microsoft.com)" },
  { key: "huggingface.co", label: "HuggingChat (huggingface.co/chat)" },
];

function render(data) {
  document.getElementById("globalEnabled").checked =
    data.globalEnabled !== false;
  document.getElementById("autoSendEnabled").checked =
    data.autoSendEnabled !== false;

  const container = document.getElementById("sites");
  container.innerHTML = "";

  SITES.forEach((site) => {
    const siteEnabled = data.sites ? data.sites[site.key] !== false : true;

    const row = document.createElement("label");
    row.className = "row";

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.dataset.site = site.key;
    checkbox.checked = siteEnabled;

    const span = document.createElement("span");
    span.textContent = site.label;

    row.appendChild(checkbox);
    row.appendChild(span);
    container.appendChild(row);
  });
}

function load() {
  chrome.storage.sync.get(
    { globalEnabled: true, autoSendEnabled: true, sites: {} },
    render,
  );
}

document.addEventListener("change", (e) => {
  if (e.target.id === "globalEnabled") {
    chrome.storage.sync.set({ globalEnabled: e.target.checked });
    return;
  }

  if (e.target.id === "autoSendEnabled") {
    chrome.storage.sync.set({ autoSendEnabled: e.target.checked });
    return;
  }

  const site = e.target.dataset.site;
  if (site) {
    chrome.storage.sync.get({ sites: {} }, (data) => {
      const sites = data.sites || {};
      sites[site] = e.target.checked;
      chrome.storage.sync.set({ sites });
    });
  }
});

load();
