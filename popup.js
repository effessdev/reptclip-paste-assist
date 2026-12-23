const SITES = [
  {
    key: "gemini.google.com",
    name: "Gemini",
    url: "https://gemini.google.com",
    link: "gemini.google.com",
  },
  {
    key: "chat.deepseek.com",
    name: "DeepSeek",
    url: "https://chat.deepseek.com",
    link: "chat.deepseek.com",
  },
  {
    key: "chatgpt.com",
    name: "ChatGPT",
    url: "https://chatgpt.com",
    link: "chatgpt.com",
  },
  {
    key: "claude.ai",
    name: "Claude",
    url: "https://claude.ai",
    link: "claude.ai",
  },
  {
    key: "chat.qwen.ai",
    name: "Qwen",
    url: "https://chat.qwen.ai",
    link: "chat.qwen.ai",
  },
  {
    key: "meta.ai",
    name: "Meta AI",
    url: "https://meta.ai",
    link: "meta.ai",
  },
  {
    key: "copilot.microsoft.com",
    name: "Copilot",
    url: "https://copilot.microsoft.com",
    link: "copilot.microsoft.com",
  },
  {
    key: "grok.com",
    name: "Grok",
    url: "https://grok.com",
    link: "grok.com",
    limitedFreeTier: true,
  },
  {
    key: "www.perplexity.ai",
    name: "Perplexity",
    url: "https://www.perplexity.ai",
    link: "perplexity.ai",
    limitedFreeTier: true,
  },
  {
    key: "chat.mistral.ai",
    name: "Le Chat",
    url: "https://chat.mistral.ai",
    link: "chat.mistral.ai",
    limitedFreeTier: true,
  },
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

    const row = document.createElement("div");
    row.className = "row";

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.id = `site-${site.key}`;
    checkbox.dataset.site = site.key;
    checkbox.checked = siteEnabled;

    const label = document.createElement("label");
    label.htmlFor = checkbox.id;
    label.textContent = site.name;

    const link = document.createElement("a");
    link.className = "site-link";
    link.href = site.url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = site.link;

    row.appendChild(checkbox);
    row.appendChild(label);
    row.appendChild(link);

    if (site.limitedFreeTier) {
      const warning = document.createElement("span");
      warning.className = "limited-tier-icon";
      warning.textContent = "\u26A0\uFE0E";
      warning.title = "Limited free tier";
      warning.setAttribute("aria-label", "Limited free tier");
      row.appendChild(warning);
    }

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
