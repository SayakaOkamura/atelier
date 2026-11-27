const STORAGE_KEY = "atelier.v1";

const promptList = document.querySelector("#prompt-open");
const promptDone = document.querySelector("#prompt-done");
const wishList = document.querySelector("#wish-open");
const wishDone = document.querySelector("#wish-done");
const accountList = document.querySelector("#account-list");
const bookmarkList = document.querySelector("#bookmark-list");
const wishForm = document.querySelector("#wish-form");
const accountForm = document.querySelector("#account-form");
const bookmarkForm = document.querySelector("#bookmark-form");
const linkInput = accountForm.querySelector("[name=link]");
const draftAvatar = document.querySelector("#draft-avatar");

let state = load();

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return blank();
    const data = JSON.parse(raw);
    const prompts = (Array.isArray(data.prompts) ? data.prompts.map(migratePrompt) : []).filter(
      (prompt) => prompt.text.trim(),
    );
    const accounts = Array.isArray(data.accounts) ? data.accounts.map(migrateAccount) : [];
    const bookmarks = Array.isArray(data.bookmarks) ? data.bookmarks.map(migrateBookmark) : [];
    const saved = data.folders || {};
    return {
      prompts,
      wishes: (Array.isArray(data.wishes) ? data.wishes.map(migrateWish) : []).filter((wish) =>
        wish.text.trim(),
      ),
      accounts,
      bookmarks,
      folders: {
        prompts: collectFolders(saved.prompts, prompts),
        accounts: collectFolders(saved.accounts, accounts),
        bookmarks: collectFolders(saved.bookmarks, bookmarks),
      },
    };
  } catch {
    return blank();
  }
}

function blank() {
  return {
    prompts: [],
    wishes: [],
    accounts: [],
    bookmarks: [],
    folders: { prompts: [], accounts: [], bookmarks: [] },
  };
}

function collectFolders(saved, items) {
  const names = [];
  const add = (name) => {
    const trimmed = String(name || "").trim();
    if (trimmed && !names.includes(trimmed)) names.push(trimmed);
  };
  if (Array.isArray(saved)) saved.forEach(add);
  for (const item of items) add(item.folder);
  return names;
}

function migrateWish(wish) {
  return {
    id: wish.id || uid(),
    text: String(wish.text || ""),
    done: Boolean(wish.done || wish.shelved),
  };
}

function migratePrompt(prompt) {
  return {
    id: prompt.id || uid(),
    text: prompt.text || "",
    folder: prompt.folder || "",
    done: Boolean(prompt.done),
  };
}

function migrateAccount(account) {
  if (Array.isArray(account.links)) {
    return {
      id: account.id || uid(),
      name: account.name || "",
      note: account.note || "",
      folder: account.folder || "",
      links: account.links,
    };
  }
  const links = [];
  if (account.handle) links.push({ id: uid(), kind: "twitter", handle: account.handle });
  return {
    id: account.id || uid(),
    name: "",
    note: account.note || "",
    folder: "",
    links,
  };
}

function migrateBookmark(bookmark) {
  return {
    id: bookmark.id || uid(),
    url: bookmark.url || "",
    folder: bookmark.folder || "",
  };
}

function persist() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function uid() {
  return crypto.randomUUID();
}

function normalizeHandle(raw) {
  let handle = String(raw || "").trim().replace(/^@/, "");
  handle = handle.replace(/^https?:\/\/(www\.)?(twitter\.com|x\.com)\//i, "");
  handle = handle.split(/[/?#\s]/)[0];
  if (!/^[A-Za-z0-9_]{1,15}$/.test(handle)) return null;
  return handle;
}

function avatarUrl(handle) {
  return `https://unavatar.io/x/${encodeURIComponent(handle)}`;
}

function parseLink(raw) {
  const text = String(raw || "").trim();
  if (!text) return null;

  const twitterUrl = text.match(
    /^(?:https?:\/\/)?(?:www\.)?(?:twitter\.com|x\.com)\/([A-Za-z0-9_]{1,15})(?:[/?#].*)?$/i,
  );
  if (twitterUrl && !/^(home|explore|search|settings|i|intent|share|messages|notifications|compose|hashtag)$/i.test(twitterUrl[1])) {
    return { kind: "twitter", handle: twitterUrl[1] };
  }

  if (!/[./\s]/.test(text)) {
    const handle = normalizeHandle(text);
    if (handle) return { kind: "twitter", handle };
  }

  return urlLink(text);
}

function parseUrl(raw) {
  const link = urlLink(raw);
  return link ? link.url : null;
}

function urlLink(raw) {
  let url = String(raw || "").trim();
  if (!url) return null;
  if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
  try {
    const parsed = new URL(url);
    if (!parsed.hostname.includes(".")) return null;
    return { kind: "url", url: parsed.href };
  } catch {
    return null;
  }
}

function sameLink(a, b) {
  if (a.kind !== b.kind) return false;
  if (a.kind === "twitter") return a.handle.toLowerCase() === b.handle.toLowerCase();
  return a.url === b.url;
}

function linkHref(link) {
  return link.kind === "twitter" ? `https://x.com/${link.handle}` : link.url;
}

function linkLabel(link) {
  if (link.kind === "twitter") return `@${link.handle}`;
  try {
    const parsed = new URL(link.url);
    const host = parsed.hostname.replace(/^www\./, "");
    const path = parsed.pathname === "/" ? "" : parsed.pathname.replace(/\/$/, "");
    const shown = host + path;
    return shown.length > 48 ? `${shown.slice(0, 47)}…` : shown;
  } catch {
    return link.url;
  }
}

function fit(textarea) {
  textarea.style.height = "auto";
  textarea.style.height = `${textarea.scrollHeight}px`;
}


function textButton(label, onClick) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "text-btn";
  button.textContent = label;
  button.addEventListener("click", onClick);
  return button;
}

function skipsFolderMenu(target) {
  return Boolean(target.closest("a, button, .grip"));
}

const folderMenu = document.createElement("div");
folderMenu.className = "folder-menu";
folderMenu.hidden = true;
document.body.append(folderMenu);
let folderMenuContext = null;

function bindFolderMenu(element, item, key, render) {
  let timer = 0;
  let startX = 0;
  let startY = 0;
  element.addEventListener("contextmenu", (event) => {
    if (skipsFolderMenu(event.target)) return;
    event.preventDefault();
    window.clearTimeout(timer);
    openFolderMenu(event.clientX, event.clientY, item, key, render);
  });
  element.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "mouse" || skipsFolderMenu(event.target)) return;
    startX = event.clientX;
    startY = event.clientY;
    timer = window.setTimeout(() => openFolderMenu(startX, startY, item, key, render), 480);
  });
  element.addEventListener("pointermove", (event) => {
    if (Math.hypot(event.clientX - startX, event.clientY - startY) > 8) window.clearTimeout(timer);
  });
  element.addEventListener("pointerup", () => window.clearTimeout(timer));
  element.addEventListener("pointercancel", () => window.clearTimeout(timer));
}

function openFolderMenu(x, y, item, key, render) {
  folderMenuContext = { item, key, render };
  folderMenu.replaceChildren();
  folderMenu.append(folderChoice("なし", item.folder === "", () => assignFolder("")));
  for (const name of state.folders[key]) {
    folderMenu.append(
      folderChoice(name, item.folder === name, () => assignFolder(name), () => removeFolder(key, name, render)),
    );
  }
  const create = document.createElement("button");
  create.type = "button";
  create.className = "folder-create";
  create.textContent = "作る";
  create.addEventListener("click", () => showFolderCreate());
  folderMenu.append(create);
  folderMenu.hidden = false;
  const box = folderMenu.getBoundingClientRect();
  folderMenu.style.left = `${Math.min(Math.max(8, x), window.innerWidth - box.width - 8)}px`;
  folderMenu.style.top = `${Math.min(Math.max(8, y), window.innerHeight - box.height - 8)}px`;
}

function folderChoice(label, current, onClick, onDelete) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = label;
  if (current) button.setAttribute("aria-current", "true");
  button.addEventListener("click", onClick);
  if (!onDelete) return button;
  let timer = 0;
  let held = false;
  button.addEventListener("contextmenu", (event) => {
    event.preventDefault();
    event.stopPropagation();
    onDelete();
  });
  button.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "mouse") return;
    held = false;
    timer = window.setTimeout(() => {
      held = true;
      onDelete();
    }, 480);
  });
  button.addEventListener("pointerup", () => window.clearTimeout(timer));
  button.addEventListener("pointercancel", () => window.clearTimeout(timer));
  button.addEventListener("click", (event) => {
    if (!held) return;
    event.stopPropagation();
    held = false;
  }, true);
  return button;
}

function itemsForFolder(key) {
  if (key === "prompts") return state.prompts;
  if (key === "accounts") return state.accounts;
  return state.bookmarks;
}

function removeFolder(key, name, render) {
  state.folders[key] = state.folders[key].filter((folder) => folder !== name);
  for (const item of itemsForFolder(key)) {
    if (item.folder === name) item.folder = "";
  }
  closeFolderMenu();
  persist();
  render();
}

function showFolderCreate() {
  const form = document.createElement("form");
  const input = document.createElement("input");
  input.type = "text";
  input.autocomplete = "off";
  const ok = document.createElement("button");
  ok.type = "submit";
  ok.textContent = "作る";
  form.append(input, ok);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const name = input.value.trim();
    if (!name) return;
    const names = state.folders[folderMenuContext.key];
    if (!names.includes(name)) names.push(name);
    assignFolder(name);
  });
  folderMenu.querySelector(".folder-create").replaceWith(form);
  input.focus();
}

function assignFolder(name) {
  const { item, key, render } = folderMenuContext;
  item.folder = name;
  if (name && !state.folders[key].includes(name)) state.folders[key].push(name);
  closeFolderMenu();
  persist();
  render();
}

function closeFolderMenu() {
  folderMenu.hidden = true;
  folderMenuContext = null;
}

document.addEventListener("pointerdown", (event) => {
  if (folderMenu.hidden || folderMenu.contains(event.target)) return;
  closeFolderMenu();
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closeFolderMenu();
});

function fitLine(textarea) {
  textarea.style.height = "0px";
  textarea.style.height = `${textarea.scrollHeight}px`;
}

function siblings(item) {
  return state.prompts.filter((prompt) => prompt.folder === item.folder && prompt.done === item.done);
}

function movePrompt(item, direction) {
  const group = siblings(item);
  const next = group[group.indexOf(item) + direction];
  if (!next) return;
  const from = state.prompts.indexOf(item);
  const to = state.prompts.indexOf(next);
  [state.prompts[from], state.prompts[to]] = [state.prompts[to], state.prompts[from]];
  persist();
  renderPrompts();
}

function placePromptBefore(id, targetId) {
  if (!id || id === targetId) return;
  const from = state.prompts.findIndex((prompt) => prompt.id === id);
  const target = state.prompts.find((prompt) => prompt.id === targetId);
  const item = state.prompts[from];
  if (!item || !target || item.folder !== target.folder || item.done !== target.done) return;
  state.prompts.splice(from, 1);
  state.prompts.splice(state.prompts.indexOf(target), 0, item);
  persist();
  renderPrompts();
}

function renderPrompts() {
  const active = document.createElement("div");
  promptList.replaceChildren(active);
  renderGrouped(active, state.prompts.filter((prompt) => !prompt.done), promptCard, "prompts", renderPrompts);

  promptDone.replaceChildren();
  const done = state.prompts.filter((prompt) => prompt.done);
  if (done.length > 0) {
    const details = document.createElement("details");
    const summary = document.createElement("summary");
    summary.textContent = `済（${done.length}）`;
    const box = document.createElement("div");
    details.append(summary, box);
    promptDone.append(details);
    renderGrouped(box, done, promptCard, "prompts", renderPrompts);
  }
  syncPromptComposer();
}

let draggingPromptId = null;

function promptCard(item) {
  const card = document.createElement("article");
  card.className = item.done ? "card prompt done" : "card prompt";

  const grip = document.createElement("span");
  grip.className = "grip";
  grip.textContent = "⋮";
  grip.draggable = true;
  grip.addEventListener("dragstart", (event) => {
    draggingPromptId = item.id;
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", item.id);
    card.classList.add("dragging");
  });
  grip.addEventListener("dragend", () => {
    draggingPromptId = null;
    card.classList.remove("dragging");
  });

  const check = document.createElement("input");
  check.type = "checkbox";
  check.className = "check";
  check.checked = item.done;
  check.setAttribute("aria-label", "済");
  check.addEventListener("change", () => {
    item.done = check.checked;
    persist();
    renderPrompts();
  });

  const textarea = document.createElement("textarea");
  textarea.className = "line note-text";
  textarea.rows = 1;
  textarea.value = item.text;
  textarea.addEventListener("input", () => {
    item.text = textarea.value;
    persist();
    fitLine(textarea);
  });
  textarea.addEventListener("blur", () => {
    if (textarea.value.trim()) return;
    state.prompts = state.prompts.filter((prompt) => prompt.id !== item.id);
    persist();
    renderPrompts();
  });

  const tools = document.createElement("div");
  tools.className = "prompt-tools";
  tools.append(
    textButton("消す", () => {
      state.prompts = state.prompts.filter((prompt) => prompt.id !== item.id);
      persist();
      renderPrompts();
    }),
  );
  bindFolderMenu(card, item, "prompts", renderPrompts);

  card.addEventListener("dragover", (event) => {
    const from = state.prompts.find((prompt) => prompt.id === draggingPromptId);
    if (!from || from.id === item.id || from.folder !== item.folder || from.done !== item.done) return;
    event.preventDefault();
  });
  card.addEventListener("drop", (event) => {
    event.preventDefault();
    placePromptBefore(draggingPromptId, item.id);
  });

  card.append(grip, check, textarea, tools);
  queueMicrotask(() => fitLine(textarea));
  return card;
}

function wishCard(item) {
  const card = document.createElement("article");
  card.className = item.done ? "card task done" : "card task";

  const check = document.createElement("input");
  check.type = "checkbox";
  check.className = "check";
  check.checked = item.done;
  check.setAttribute("aria-label", "済");
  check.addEventListener("change", () => {
    item.done = check.checked;
    persist();
    renderWishes();
  });

  const textarea = document.createElement("textarea");
  textarea.className = "line note-text";
  textarea.rows = 1;
  textarea.value = item.text;
  textarea.addEventListener("input", () => {
    item.text = textarea.value;
    persist();
    fitLine(textarea);
  });
  textarea.addEventListener("blur", () => {
    if (textarea.value.trim()) return;
    state.wishes = state.wishes.filter((wish) => wish.id !== item.id);
    persist();
    renderWishes();
  });

  const tools = document.createElement("div");
  tools.className = "prompt-tools";
  tools.append(
    textButton("消す", () => {
      state.wishes = state.wishes.filter((wish) => wish.id !== item.id);
      persist();
      renderWishes();
    }),
  );

  card.append(check, textarea, tools);
  queueMicrotask(() => fitLine(textarea));
  return card;
}

function renderWishes() {
  wishList.replaceChildren();
  for (const item of state.wishes.filter((wish) => !wish.done)) wishList.append(wishCard(item));

  wishDone.replaceChildren();
  const done = state.wishes.filter((wish) => wish.done);
  if (done.length > 0) {
    const details = document.createElement("details");
    const summary = document.createElement("summary");
    summary.textContent = `済（${done.length}）`;
    const box = document.createElement("div");
    details.append(summary, box);
    wishDone.append(details);
    for (const item of done) box.append(wishCard(item));
  }
  wishBoard.hidden = state.wishes.length === 0;
}

function letterAvatar(handle) {
  const span = document.createElement("span");
  span.className = "avatar letter";
  span.textContent = handle.slice(0, 1).toUpperCase();
  return span;
}

function profileAvatar(handle) {
  const img = document.createElement("img");
  img.className = "avatar";
  img.alt = "";
  img.src = avatarUrl(handle);
  img.addEventListener("error", () => {
    img.replaceWith(letterAvatar(handle));
  });
  return img;
}

function renderGrouped(container, items, renderItem, folderKey, render) {
  container.replaceChildren();
  const folders = [];
  for (const item of items) {
    if (item.folder && !folders.includes(item.folder)) folders.push(item.folder);
  }

  const appendGroup = (folder, group) => {
    if (group.length === 0) return;
    const block = document.createElement("div");
    if (folder) {
      const heading = document.createElement("h3");
      heading.className = "folder";
      heading.textContent = folder;
      if (folderKey) {
        heading.addEventListener("contextmenu", (event) => {
          event.preventDefault();
          removeFolder(folderKey, folder, render);
        });
      }
      block.append(heading);
    }
    for (const item of group) block.append(renderItem(item));
    container.append(block);
  };

  appendGroup("", items.filter((item) => !item.folder));
  for (const folder of folders) {
    appendGroup(folder, items.filter((item) => item.folder === folder));
  }
}

function externalLink(href, child) {
  const link = document.createElement("a");
  link.href = href;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  if (typeof child === "string") link.textContent = child;
  else link.append(child);
  return link;
}

function renderAccounts() {
  renderGrouped(accountList, state.accounts, accountCard, "accounts", renderAccounts);
}

function accountCard(item) {
  const card = document.createElement("article");
  card.className = "card";

  const head = document.createElement("div");
  head.className = "account-head";
  const primary = item.links[0];
  if (primary?.kind === "twitter") {
    head.append(externalLink(linkHref(primary), profileAvatar(primary.handle)));
  } else {
    head.append(letterAvatar((primary ? linkLabel(primary) : "?").slice(0, 1)));
  }

  const fields = document.createElement("div");
  fields.className = "fields";
  fields.append(
    field(item.note, "メモ", (value) => {
      item.note = value;
    }),
  );
  head.append(fields);
  card.append(head);

  for (const link of item.links) card.append(linkRow(item, link));
  card.append(linkEditor(item));
  bindFolderMenu(card, item, "accounts", renderAccounts);

  const actions = document.createElement("div");
  actions.className = "row-actions";
  actions.append(
    textButton("消す", () => {
      state.accounts = state.accounts.filter((account) => account.id !== item.id);
      persist();
      renderAccounts();
    }),
  );
  card.append(actions);
  return card;
}

function field(value, placeholder, onInput) {
  const input = document.createElement("input");
  input.type = "text";
  input.value = value;
  input.placeholder = placeholder;
  input.autocomplete = "off";
  input.addEventListener("input", () => {
    onInput(input.value);
    persist();
  });
  return input;
}

function linkRow(item, link) {
  const row = document.createElement("div");
  row.className = "link-row";
  if (link.kind === "twitter") {
    const avatar = profileAvatar(link.handle);
    avatar.classList.add("small");
    row.append(externalLink(linkHref(link), avatar));
  }

  const input = document.createElement("input");
  input.type = "text";
  input.value = linkLabel(link);
  input.autocomplete = "off";
  input.spellcheck = false;
  input.addEventListener("change", () => {
    const next = parseLink(input.value);
    const duplicate = next && item.links.some((other) => other !== link && sameLink(other, next));
    if (!next || duplicate) {
      input.value = linkLabel(link);
      return;
    }
    delete link.handle;
    delete link.url;
    Object.assign(link, next);
    persist();
    renderAccounts();
  });
  row.append(input, textButton("消す", () => {
    item.links = item.links.filter((other) => other.id !== link.id);
    if (item.links.length === 0) {
      state.accounts = state.accounts.filter((account) => account.id !== item.id);
    }
    persist();
    renderAccounts();
  }));
  return row;
}

function linkEditor(item) {
  const form = document.createElement("form");
  form.className = "link-add";
  const input = document.createElement("input");
  input.type = "text";
  input.placeholder = "ユーザー名 / URL";
  input.autocomplete = "off";
  input.spellcheck = false;
  const button = document.createElement("button");
  button.type = "submit";
  button.textContent = "追加";
  form.append(input, button);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const link = parseLink(input.value);
    if (!link || item.links.some((other) => sameLink(other, link))) {
      input.focus();
      return;
    }
    item.links.push({ id: uid(), ...link });
    persist();
    renderAccounts();
  });
  return form;
}

function renderBookmarks() {
  renderGrouped(bookmarkList, state.bookmarks, (item) => {
    const card = document.createElement("article");
    card.className = "card";
    bindFolderMenu(card, item, "bookmarks", renderBookmarks);
    card.append(externalLink(item.url, linkLabel({ kind: "url", url: item.url })));
    const actions = document.createElement("div");
    actions.className = "row-actions";
    actions.append(
      textButton("消す", () => {
        state.bookmarks = state.bookmarks.filter((bookmark) => bookmark.id !== item.id);
        persist();
        renderBookmarks();
      }),
    );
    card.append(actions);
    return card;
  }, "bookmarks", renderBookmarks);
}

function showDraftAvatar(handle) {
  draftAvatar.replaceChildren();
  if (!handle) return;
  draftAvatar.append(profileAvatar(handle));
}

const promptForm = document.querySelector("#prompt-form");
const promptInput = promptForm.querySelector("textarea");
const showPrompt = document.querySelector("#show-prompt");
const wishBoard = document.querySelector("#wish-board");
let promptComposing = false;

function syncPromptComposer() {
  const showForm = state.prompts.length === 0 || promptComposing;
  promptForm.hidden = !showForm;
  showPrompt.hidden = showForm;
}

showPrompt.addEventListener("click", () => {
  promptComposing = true;
  syncPromptComposer();
  promptInput.focus();
});

promptInput.addEventListener("blur", () => {
  if (promptInput.value.trim() || state.prompts.length === 0) return;
  promptComposing = false;
  syncPromptComposer();
});
promptInput.addEventListener("input", () => fitLine(promptInput));
promptInput.addEventListener("keydown", (event) => {
  if (event.key !== "Enter" || event.shiftKey) return;
  event.preventDefault();
  promptForm.requestSubmit();
});
promptForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const text = promptInput.value.trim();
  if (!text) return;
  state.prompts.unshift({ id: uid(), text, folder: "", done: false });
  persist();
  promptForm.reset();
  fitLine(promptInput);
  promptComposing = false;
  renderPrompts();
});

const wishInput = wishForm.querySelector("textarea");
wishInput.addEventListener("input", () => fitLine(wishInput));
wishInput.addEventListener("keydown", (event) => {
  if (event.key !== "Enter" || event.shiftKey) return;
  event.preventDefault();
  wishForm.requestSubmit();
});
wishForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const text = wishInput.value.trim();
  if (!text) return;
  state.wishes.unshift({ id: uid(), text, done: false });
  persist();
  wishForm.reset();
  fitLine(wishInput);
  renderWishes();
});

linkInput.addEventListener("input", () => {
  const link = parseLink(linkInput.value);
  showDraftAvatar(link?.kind === "twitter" ? link.handle : null);
});

accountForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const data = new FormData(accountForm);
  const link = parseLink(data.get("link"));
  const note = data.get("note").toString().trim();
  if (!link) {
    linkInput.focus();
    return;
  }

  const account = state.accounts.find((item) => item.links.some((other) => sameLink(other, link)));
  if (account) {
    if (note) account.note = note;
  } else {
    state.accounts.unshift({
      id: uid(),
      note,
      folder: "",
      links: [{ id: uid(), ...link }],
    });
  }

  persist();
  accountForm.reset();
  showDraftAvatar(null);
  renderAccounts();
});

bookmarkForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const data = new FormData(bookmarkForm);
  const url = parseUrl(data.get("url"));
  if (!url) {
    bookmarkForm.querySelector("[name=url]").focus();
    return;
  }
  const existing = state.bookmarks.find((bookmark) => bookmark.url === url);
  if (!existing) state.bookmarks.unshift({ id: uid(), url, folder: "" });
  persist();
  bookmarkForm.reset();
  renderBookmarks();
});

renderPrompts();
renderWishes();
renderAccounts();
renderBookmarks();

const TAB_KEY = "atelier.tab";
const tabs = [...document.querySelectorAll("[role=tab]")];

function showTab(id) {
  const known = tabs.some((tab) => tab.id === id);
  const activeId = known ? id : "tab-prompts";
  for (const tab of tabs) {
    const selected = tab.id === activeId;
    tab.setAttribute("aria-selected", selected ? "true" : "false");
    tab.tabIndex = selected ? 0 : -1;
    document.getElementById(tab.getAttribute("aria-controls")).hidden = !selected;
  }
  localStorage.setItem(TAB_KEY, activeId);
}

for (const tab of tabs) {
  tab.addEventListener("click", () => showTab(tab.id));
}

showTab(localStorage.getItem(TAB_KEY));
