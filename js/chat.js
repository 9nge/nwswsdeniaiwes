import { auth } from "./firebase.js";
import { MODELS, API_CONFIG } from "./config.js";
import {
  onAuthStateChanged,
  signOut
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";

const $ = (id) => document.getElementById(id);

let currentUser = null;
let chats = [];
let currentChatId = null;
let currentModelId = MODELS[0].id;
let isSending = false;
let pendingAttachments = [];

const MAX_FILES = 5;
const MAX_FILE_SIZE = 5 * 1024 * 1024;
const MAX_TOTAL_SIZE = 10 * 1024 * 1024;
const MAX_TEXT_CHARS = 20000;
const MAX_IMAGE_SIDE = 1400;
const TEXT_FILE_RE = /\.(txt|md|markdown|json|csv|tsv|log|ya?ml|html?|css|js|mjs|cjs|jsx|ts|tsx|py|java|c|h|cpp|hpp|cs|go|rs|rb|php|sh|sql|xml|ini|toml|conf|env|gitignore)$/i;

const storageKey = () => `nineai_chats_${currentUser.uid}`;

function formatSize(bytes) {
  if (!bytes && bytes !== 0) return "";
  if (bytes < 1024) return bytes + " Б";
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1).replace(".0", "") + " КБ";
  return (bytes / (1024 * 1024)).toFixed(1).replace(".0", "") + " МБ";
}

function loadChats() {
  try {
    const raw = localStorage.getItem(storageKey());
    chats = raw ? JSON.parse(raw) : [];
  } catch {
    chats = [];
  }
}

function saveChats() {
  if (!currentUser) return;
  try {
    localStorage.setItem(storageKey(), JSON.stringify(chats));
  } catch {
    const slim = JSON.parse(JSON.stringify(chats));
    let keep = 6;
    for (const chat of slim) {
      for (let i = chat.messages.length - 1; i >= 0; i--) {
        for (const a of chat.messages[i].attachments || []) {
          if (a.kind === "image" && a.dataUrl) {
            if (keep > 0) keep--;
            else { a.dataUrl = null; a.dropped = true; }
          }
        }
      }
    }
    try {
      localStorage.setItem(storageKey(), JSON.stringify(slim));
      chats = slim;
      renderCurrentView();
      showNotice("Хранилище заполнено: часть старых изображений не сохранена");
    } catch {
      showNotice("Не удалось сохранить историю: не хватает места в браузере");
    }
  }
}

function getCurrentChat() {
  return chats.find((c) => c.id === currentChatId);
}

function escapeHtml(s) {
  return s.replace(/[&<>"']/g, (c) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[c]));
}

function renderMarkdown(text) {
  if (!text) return "";
  try {
    return marked.parse(text, { breaks: true, gfm: true });
  } catch {
    return escapeHtml(text).replace(/\n/g, "<br>");
  }
}

function scrollToBottom() {
  const body = $("chatBody");
  body.scrollTop = body.scrollHeight;
}

function updateWelcome() {
  const chat = getCurrentChat();
  const has = !!(chat && chat.messages.length > 0);
  $("welcome").classList.toggle("hidden", has);
  $("messages").classList.toggle("hidden", !has);
}

function renderAttachments(container, attachments) {
  container.innerHTML = "";
  (attachments || []).forEach((a) => {
    if (a.kind === "image" && a.dataUrl) {
      const img = document.createElement("img");
      img.src = a.dataUrl;
      img.alt = a.name;
      img.title = a.name;
      container.appendChild(img);
      return;
    }
    const chip = document.createElement("div");
    chip.className = "msg-file" + (a.dropped ? " dropped" : "");
    chip.title = a.name;
    const icon = a.dropped
      ? `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 9l6 6M15 9l-6 6"/></svg>`
      : `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/></svg>`;
    const label = a.dropped
      ? `${a.name} — не сохранено`
      : `${a.name}${a.size ? " · " + formatSize(a.size) : ""}`;
    chip.innerHTML = `${icon}<span></span>`;
    chip.querySelector("span").textContent = label;
    container.appendChild(chip);
  });
}

function createMessageEl(msg) {
  const el = document.createElement("div");
  el.className = `message ${msg.role}`;
  if (msg.role === "user") {
    el.innerHTML = `<div class="msg-content"><div class="msg-attachments"></div><div class="msg-text"></div></div>`;
    renderAttachments(el.querySelector(".msg-attachments"), msg.attachments);
    const textEl = el.querySelector(".msg-text");
    if (msg.content) textEl.textContent = msg.content;
    else textEl.remove();
  } else {
    el.innerHTML = `<div class="msg-avatar">N</div><div class="msg-content"></div>`;
    el.querySelector(".msg-content").innerHTML = renderMarkdown(msg.content);
  }
  return el;
}

function renderMessages() {
  const container = $("messages");
  container.innerHTML = "";
  const chat = getCurrentChat();
  if (!chat) return;
  chat.messages.forEach((msg) => container.appendChild(createMessageEl(msg)));
  scrollToBottom();
}

function renderChatList() {
  const list = $("chatList");
  list.innerHTML = "";

  if (chats.length === 0) {
    list.innerHTML = `<div style="padding:20px 12px;text-align:center;color:var(--text-3);font-size:13px;">Пока нет чатов</div>`;
    return;
  }

  const sorted = [...chats].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  sorted.forEach((chat) => {
    const el = document.createElement("div");
    el.className = "chat-item" + (chat.id === currentChatId ? " active" : "");
    el.innerHTML = `
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="flex-shrink:0"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
      <span class="chat-item-title"></span>
      <button class="delete-chat" title="Удалить">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>
      </button>`;
    el.querySelector(".chat-item-title").textContent = chat.title || "Новый чат";
    el.addEventListener("click", (e) => {
      if (e.target.closest(".delete-chat")) return;
      selectChat(chat.id);
    });
    el.querySelector(".delete-chat").addEventListener("click", (e) => {
      e.stopPropagation();
      deleteChat(chat.id);
    });
    list.appendChild(el);
  });
}

function newChat() {
  currentChatId = null;
  renderChatList();
  renderMessages();
  updateWelcome();
  closeSidebarOnMobile();
  $("composerInput").focus();
}

function selectChat(id) {
  currentChatId = id;
  const chat = chats.find((c) => c.id === id);
  if (chat && chat.modelId) {
    currentModelId = chat.modelId;
    updateModelLabel();
  }
  renderChatList();
  renderMessages();
  updateWelcome();
  closeSidebarOnMobile();
}

function deleteChat(id) {
  if (!confirm("Удалить этот чат?")) return;
  chats = chats.filter((c) => c.id !== id);
  if (currentChatId === id) currentChatId = null;
  saveChats();
  renderChatList();
  renderMessages();
  updateWelcome();
}

function renderModelMenu() {
  const menu = $("modelMenu");
  menu.innerHTML = "";
  MODELS.forEach((m) => {
    const btn = document.createElement("button");
    btn.className = "model-option" + (m.id === currentModelId ? " active" : "");
    btn.innerHTML = `<div class="model-option-name"></div><div class="model-option-desc"></div>`;
    btn.querySelector(".model-option-name").textContent = m.name;
    btn.querySelector(".model-option-desc").textContent = m.description;
    btn.addEventListener("click", () => {
      currentModelId = m.id;
      const chat = getCurrentChat();
      if (chat) {
        chat.modelId = m.id;
        saveChats();
      }
      updateModelLabel();
      renderModelMenu();
      menu.classList.add("hidden");
    });
    menu.appendChild(btn);
  });
}

function updateModelLabel() {
  const m = MODELS.find((x) => x.id === currentModelId) || MODELS[0];
  $("modelBtnLabel").textContent = m.name;
}

function closeSidebarOnMobile() {
  if (window.innerWidth <= 768) {
    $("sidebar").classList.remove("open");
    $("sidebarOverlay").classList.remove("show");
  }
}

let noticeTimer = null;
function showNotice(text) {
  const el = $("composerNotice");
  if (!el) return;
  el.textContent = text;
  el.classList.remove("hidden");
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => el.classList.add("hidden"), 4000);
}

function updateSendState() {
  const ta = $("composerInput");
  const hasContent = !!ta.value.trim() || pendingAttachments.length > 0;
  $("sendBtn").disabled = !hasContent || isSending;
}

function renderPendingAttachments() {
  const box = $("composerAttachments");
  box.innerHTML = "";
  pendingAttachments.forEach((a) => {
    const chip = document.createElement("div");
    chip.className = "attach-chip";
    if (a.kind === "image" && a.dataUrl) {
      const img = document.createElement("img");
      img.className = "attach-thumb";
      img.src = a.dataUrl;
      img.alt = a.name;
      chip.appendChild(img);
    } else {
      const icon = document.createElement("div");
      icon.className = "attach-icon";
      icon.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/></svg>`;
      chip.appendChild(icon);
    }
    const meta = document.createElement("div");
    meta.className = "attach-meta";
    const nameEl = document.createElement("span");
    nameEl.className = "attach-name";
    nameEl.textContent = a.name;
    const sizeEl = document.createElement("span");
    sizeEl.className = "attach-size";
    sizeEl.textContent = formatSize(a.size);
    meta.appendChild(nameEl);
    meta.appendChild(sizeEl);
    chip.appendChild(meta);

    const remove = document.createElement("button");
    remove.className = "attach-remove";
    remove.title = "Убрать";
    remove.innerHTML = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M18 6L6 18M6 6l12 12"/></svg>`;
    remove.addEventListener("click", () => {
      pendingAttachments = pendingAttachments.filter((x) => x.id !== a.id);
      renderPendingAttachments();
      updateSendState();
    });
    chip.appendChild(remove);
    box.appendChild(chip);
  });
}

function readAsText(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(file, "utf-8");
  });
}

function readAsDataURL(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("image"));
    img.src = src;
  });
}

async function prepareImage(file) {
  let dataUrl = await readAsDataURL(file);
  try {
    const img = await loadImage(dataUrl);
    const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(img.width, img.height));
    if (scale < 1 || file.size > 400 * 1024) {
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
      dataUrl = canvas.toDataURL("image/jpeg", 0.82);
    }
  } catch {
    /* оставляем исходный data URL */
  }
  return dataUrl;
}

async function addFiles(fileList) {
  const files = Array.from(fileList || []);
  if (!files.length) return;

  for (const file of files) {
    if (pendingAttachments.length >= MAX_FILES) {
      showNotice(`Можно прикрепить не больше ${MAX_FILES} файлов`);
      break;
    }
    if (file.size > MAX_FILE_SIZE) {
      showNotice(`Файл «${file.name}» больше ${formatSize(MAX_FILE_SIZE)}`);
      continue;
    }
    const total = pendingAttachments.reduce((s, a) => s + a.size, 0) + file.size;
    if (total > MAX_TOTAL_SIZE) {
      showNotice(`Общий размер вложений не должен превышать ${formatSize(MAX_TOTAL_SIZE)}`);
      break;
    }

    const isImage = file.type.startsWith("image/");
    const isText = file.type.startsWith("text/") ||
      /^application\/(json|xml|x-yaml|javascript)/.test(file.type) ||
      TEXT_FILE_RE.test(file.name);

    try {
      if (isImage) {
        const dataUrl = await prepareImage(file);
        pendingAttachments.push({
          id: "att_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7),
          name: file.name,
          size: file.size,
          type: file.type,
          kind: "image",
          dataUrl
        });
      } else if (isText) {
        const raw = await readAsText(file);
        pendingAttachments.push({
          id: "att_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7),
          name: file.name,
          size: file.size,
          type: file.type || "text/plain",
          kind: "text",
          text: raw.slice(0, MAX_TEXT_CHARS),
          truncated: raw.length > MAX_TEXT_CHARS
        });
      } else {
        showNotice(`Файл «${file.name}» пока не поддерживается: прикрепите изображение или текстовый файл`);
      }
    } catch {
      showNotice(`Не удалось прочитать «${file.name}»`);
    }
  }

  renderPendingAttachments();
  updateSendState();
}

function toApiMessage(msg) {
  const list = msg.attachments || [];
  let text = msg.content || "";

  list.filter((a) => a.kind === "text").forEach((a) => {
    text += `\n\n--- Файл: ${a.name} ---\n${a.text || ""}${a.truncated ? "\n[...файл обрезан]" : ""}`;
  });
  list.filter((a) => a.kind !== "text" && a.kind !== "image").forEach((a) => {
    text += `\n\n[Прикреплён файл: ${a.name}, ${formatSize(a.size)}]`;
  });

  const images = list.filter((a) => a.kind === "image" && a.dataUrl);
  if (!images.length) return { role: msg.role, content: text };

  return {
    role: msg.role,
    content: [
      { type: "text", text },
      ...images.map((a) => ({ type: "image_url", image_url: { url: a.dataUrl } }))
    ]
  };
}

function describeAttachments(attachments) {
  if (!attachments || !attachments.length) return "";
  const images = attachments.filter((a) => a.kind === "image").length;
  const files = attachments.length - images;
  const parts = [];
  if (images) parts.push("изображений: " + images);
  if (files) parts.push("файлов: " + files);
  return `**Вложения:** ${parts.join(", ")} (${attachments.map((a) => a.name).join(", ")})`;
}

async function callAI(model, messages, attachments) {
  if (!API_CONFIG.baseUrl || !API_CONFIG.apiKey) {
    await new Promise((r) => setTimeout(r, 700 + Math.random() * 600));
    const last = messages[messages.length - 1];
    const lastUser = typeof last?.content === "string"
      ? last.content
      : (Array.isArray(last?.content) ? last.content.find((p) => p.type === "text")?.text : "") || "";
    const attachLine = describeAttachments(attachments);
    return [
      "**[Демо-ответ]**",
      "",
      `**Модель:** ${model.name}`,
      "",
      attachLine ? attachLine + "\n" : "",
      `**Вы написали:** ${lastUser || "—"}`,
      "",
      "**Системный промт этой модели:**",
      `> ${model.systemPrompt}`,
      "",
      "---",
      "",
      "Это заглушка. Чтобы подключить настоящую модель, укажи `API_CONFIG.baseUrl` и `API_CONFIG.apiKey` в файле `js/config.js`."
    ].join("\n");
  }

  const res = await fetch(`${API_CONFIG.baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${API_CONFIG.apiKey}`
    },
    body: JSON.stringify({
      model: model.id,
      messages: [
        { role: "system", content: model.systemPrompt },
        ...messages
      ]
    })
  });

  if (!res.ok) {
    const t = await res.text();
    throw new Error(`API ${res.status}: ${t.slice(0, 200)}`);
  }
  const data = await res.json();
  return data.choices?.[0]?.message?.content ?? "Пустой ответ от модели";
}

async function sendMessage() {
  const input = $("composerInput");
  const text = input.value.trim();
  if ((!text && pendingAttachments.length === 0) || isSending) return;

  isSending = true;
  $("sendBtn").disabled = true;
  input.value = "";
  input.style.height = "auto";

  let chat = getCurrentChat();
  if (!chat) {
    chat = {
      id: "chat_" + Date.now() + "_" + Math.random().toString(36).slice(2, 8),
      title: text.slice(0, 50) || pendingAttachments[0]?.name || "Новый чат",
      modelId: currentModelId,
      messages: [],
      createdAt: Date.now(),
      updatedAt: Date.now()
    };
    chats.push(chat);
    currentChatId = chat.id;
  }

  const outgoingAttachments = pendingAttachments;
  pendingAttachments = [];
  renderPendingAttachments();

  chat.messages.push({ role: "user", content: text, attachments: outgoingAttachments });
  chat.updatedAt = Date.now();
  if (chat.messages.length === 1) {
    chat.title = text.slice(0, 50) || outgoingAttachments[0]?.name || "Новый чат";
  }
  saveChats();
  renderChatList();
  renderMessages();
  updateWelcome();

  const typingEl = document.createElement("div");
  typingEl.className = "message assistant";
  typingEl.innerHTML = `<div class="msg-avatar">N</div>
    <div class="msg-content"><div class="typing-indicator"><span></span><span></span><span></span></div></div>`;
  $("messages").appendChild(typingEl);
  scrollToBottom();

  try {
    const model = MODELS.find((m) => m.id === (chat.modelId || currentModelId)) || MODELS[0];
    const apiMessages = chat.messages.map(toApiMessage);
    const reply = await callAI(model, apiMessages, outgoingAttachments);
    chat.messages.push({ role: "assistant", content: reply });
    chat.updatedAt = Date.now();
    saveChats();
  } catch (err) {
    chat.messages.push({
      role: "assistant",
      content: `⚠️ **Ошибка:** ${err.message || "Не удалось получить ответ"}`
    });
    saveChats();
  } finally {
    typingEl.remove();
    renderMessages();
    renderChatList();
    isSending = false;
    updateSendState();
    input.focus();
  }
}

function renderCurrentView() {
  renderChatList();
  renderMessages();
  updateWelcome();
}

function init() {
  const name = currentUser.displayName || currentUser.email.split("@")[0];
  $("userName").textContent = name;
  $("userEmail").textContent = currentUser.email;
  $("userAvatar").textContent = name.charAt(0).toUpperCase();
  loadChats();
  renderChatList();
  renderModelMenu();
  updateModelLabel();
  renderMessages();
  updateWelcome();
  renderPendingAttachments();
  updateSendState();
  $("chatScreen").style.visibility = "visible";
}

$("sidebarToggle").addEventListener("click", () => {
  $("sidebar").classList.toggle("open");
  $("sidebarOverlay").classList.toggle("show");
});

$("sidebarOverlay").addEventListener("click", () => {
  $("sidebar").classList.remove("open");
  $("sidebarOverlay").classList.remove("show");
});

$("themeToggle").addEventListener("click", () => {
  const cur = document.documentElement.dataset.theme;
  const next = cur === "light" ? "dark" : "light";
  document.documentElement.dataset.theme = next;
  localStorage.setItem("nineai_theme", next);
});

$("logoutBtn").addEventListener("click", async () => {
  if (confirm("Выйти из аккаунта?")) await signOut(auth);
});

$("newChatBtn").addEventListener("click", newChat);

$("modelBtn").addEventListener("click", (e) => {
  e.stopPropagation();
  $("modelMenu").classList.toggle("hidden");
});

document.addEventListener("click", (e) => {
  if (!e.target.closest(".model-dropdown")) $("modelMenu").classList.add("hidden");
});

$("attachBtn").addEventListener("click", () => $("fileInput").click());

$("fileInput").addEventListener("change", async (e) => {
  const files = e.target.files;
  e.target.value = "";
  await addFiles(files);
});

const ta = $("composerInput");
ta.addEventListener("input", () => {
  ta.style.height = "auto";
  ta.style.height = Math.min(ta.scrollHeight, 200) + "px";
  updateSendState();
});
ta.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    sendMessage();
  }
});
ta.addEventListener("paste", async (e) => {
  const files = Array.from(e.clipboardData?.files || []);
  if (files.length) {
    e.preventDefault();
    await addFiles(files);
  }
});
$("sendBtn").addEventListener("click", sendMessage);

onAuthStateChanged(auth, (user) => {
  if (!user) {
    window.location.href = "index.html";
    return;
  }
  currentUser = user;
  init();
});
