"use strict";

const STORAGE_KEY = "tasklist.items.v1";
const FILTERS = new Set(["all", "active", "done"]);

const form = document.querySelector("#new-task-form");
const input = document.querySelector("#new-task");
const formError = document.querySelector("#form-error");
const list = document.querySelector("#task-list");
const empty = document.querySelector("#empty");
const filters = document.querySelector(".filters");
const counter = document.querySelector("#counter");
const meter = document.querySelector("#meter-bar");
const clearDone = document.querySelector("#clear-done");
const today = document.querySelector("#today");
const status = document.querySelector("#status");
const saveError = document.querySelector("#save-error");
const template = document.querySelector("#task-template");

const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

let tasks = [];
let filter = "all";
let justAddedId = "";

function init() {
  tasks = loadTasks();
  input.value = "";
  setToday();
  bindEvents();
  render();
  if (window.matchMedia("(pointer: fine)").matches) {
    input.focus();
  }
}

function bindEvents() {
  form.addEventListener("submit", onSubmit);
  input.addEventListener("input", () => {
    if (normalizeText(input.value)) clearError();
  });
  input.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    if (normalizeText(input.value)) {
      input.value = "";
      clearError();
      return;
    }
    input.blur();
  });
  filters.addEventListener("click", onFilterClick);
  clearDone.addEventListener("click", clearCompleted);
  list.addEventListener("change", onListChange);
  list.addEventListener("click", onListClick);
  window.addEventListener("storage", onStorage);
  window.addEventListener("pageshow", (event) => {
    if (!event.persisted) return;
    tasks = loadTasks();
    render();
  });
}

function onSubmit(event) {
  event.preventDefault();
  const text = normalizeText(input.value).slice(0, 300);
  if (!text) {
    showError("Сначала напишите текст задачи.");
    return;
  }
  addTask(text);
  input.value = "";
  clearError();
  input.focus();
}

function onFilterClick(event) {
  const button = event.target.closest("[data-filter]");
  if (!button || !filters.contains(button)) return;
  const next = button.dataset.filter;
  if (!FILTERS.has(next) || next === filter) return;
  filter = next;
  render();
}

function onListChange(event) {
  const checkbox = event.target;
  if (!(checkbox instanceof HTMLInputElement) || checkbox.type !== "checkbox") return;
  const item = checkbox.closest(".task");
  if (!item) return;
  toggleTask(item.dataset.id);
}

function onListClick(event) {
  const button = event.target.closest("[data-action=delete]");
  if (!button || !list.contains(button)) return;
  const item = button.closest(".task");
  if (!item) return;
  requestDelete(item);
}

function onStorage(event) {
  if (event.key !== STORAGE_KEY) return;
  tasks = loadTasks();
  render();
}

function addTask(text) {
  const task = { id: createId(), text, done: false };
  tasks.unshift(task);
  justAddedId = task.id;
  if (filter === "done") filter = "all";
  const saved = saveTasks();
  announce(saved ? "Задача добавлена" : "Задача добавлена, но сохранить её не удалось");
  render();
  justAddedId = "";
}

function toggleTask(id) {
  const task = tasks.find((item) => item.id === id);
  if (!task) return;
  task.done = !task.done;
  const saved = saveTasks();
  if (saved) {
    announce(task.done ? "Задача выполнена" : "Отметка снята");
  } else {
    announce("Не удалось сохранить изменение");
  }
  render();
}

function clearCompleted() {
  if (!tasks.some((task) => task.done)) return;
  const shouldMoveFocus = document.activeElement === clearDone;
  tasks = tasks.filter((task) => !task.done);
  const saved = saveTasks();
  announce(saved ? "Готовые задачи удалены" : "Готовые задачи убраны с экрана, но сохранить список не удалось");
  render();
  if (shouldMoveFocus) focusFilter();
}

function requestDelete(item) {
  if (item.classList.contains("is-leaving")) return;
  const id = item.dataset.id;
  if (motionQuery.matches) {
    deleteTask(id);
    return;
  }
  item.classList.add("is-leaving");
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    deleteTask(id);
  };
  item.addEventListener("animationend", finish);
  window.setTimeout(finish, 220);
}

function deleteTask(id) {
  if (!tasks.some((task) => task.id === id)) return;
  const visible = visibleTasks();
  const index = visible.findIndex((task) => task.id === id);
  const neighbor = index === -1 ? null : visible[index + 1] || visible[index - 1] || null;
  tasks = tasks.filter((task) => task.id !== id);
  const saved = saveTasks();
  announce(saved ? "Задача удалена" : "Задача удалена с экрана, но сохранить список не удалось");
  render(neighbor ? { id: neighbor.id, target: "delete" } : { fallback: true });
}

function render(focusOverride) {
  const desiredFocus = focusOverride === undefined ? captureFocus() : focusOverride;
  const visible = visibleTasks();
  const total = tasks.length;
  const active = tasks.reduce((count, task) => count + (task.done ? 0 : 1), 0);
  const done = total - active;

  counter.textContent = counterText(active, total);
  meter.style.width = total === 0 ? "0%" : `${(done / total) * 100}%`;
  clearDone.disabled = done === 0;

  const fragment = document.createDocumentFragment();
  for (const task of visible) fragment.append(renderTask(task));
  list.replaceChildren(fragment);

  const showEmpty = visible.length === 0;
  empty.hidden = !showEmpty;
  empty.textContent = showEmpty ? emptyText(total) : "";

  for (const button of filters.querySelectorAll("[data-filter]")) {
    const selected = button.dataset.filter === filter;
    button.classList.toggle("is-active", selected);
    button.setAttribute("aria-pressed", selected ? "true" : "false");
  }

  restoreFocus(desiredFocus);
}

function renderTask(task) {
  const node = template.content.firstElementChild.cloneNode(true);
  node.dataset.id = task.id;
  node.classList.toggle("is-done", task.done);
  if (task.id === justAddedId) node.classList.add("is-new");
  node.querySelector("input").checked = task.done;
  node.querySelector(".task__text").textContent = task.text;
  node.querySelector(".task__delete").setAttribute("aria-label", `Удалить задачу: ${task.text}`);
  return node;
}

function visibleTasks() {
  if (filter === "active") return tasks.filter((task) => !task.done);
  if (filter === "done") return tasks.filter((task) => task.done);
  return tasks.slice();
}

function emptyText(total) {
  if (total === 0 || filter === "all") return "Список пуст. Добавьте первую задачу.";
  if (filter === "active") return "Активных задач нет.";
  return "Готовых задач пока нет.";
}

function counterText(active, total) {
  if (total === 0) return "Пока нет задач";
  if (active === 0) return "Все задачи выполнены";
  const word = plural(active, "задача", "задачи", "задач");
  return `Осталось ${active} ${word} из ${total}`;
}

function plural(count, one, few, many) {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

function captureFocus() {
  const previous = document.activeElement;
  const item = previous && typeof previous.closest === "function" ? previous.closest(".task") : null;
  if (!item) return null;
  return {
    id: item.dataset.id,
    target: previous.matches("[data-action=delete]") ? "delete" : "check",
  };
}

function restoreFocus(desired) {
  if (!desired) return;
  if (desired.fallback) {
    focusFilter();
    return;
  }
  const escaped = window.CSS && typeof CSS.escape === "function" ? CSS.escape(desired.id) : desired.id;
  const item = list.querySelector(`[data-id="${escaped}"]`);
  const selector = desired.target === "delete" ? "[data-action=delete]" : "input";
  const next = item ? item.querySelector(selector) : null;
  if (next) {
    next.focus({ preventScroll: true });
    return;
  }
  focusFilter();
}

function focusFilter() {
  const button = filters.querySelector(`[data-filter="${filter}"]`);
  if (button) button.focus({ preventScroll: true });
}

function loadTasks() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    const seen = new Set();
    const cleaned = [];
    for (const item of parsed) {
      if (!isValidTask(item) || seen.has(item.id)) continue;
      const text = normalizeText(item.text).slice(0, 300);
      if (!text) continue;
      seen.add(item.id);
      cleaned.push({ id: item.id, text, done: item.done });
    }
    return cleaned;
  } catch {
    return [];
  }
}

function isValidTask(item) {
  return Boolean(
    item &&
      typeof item === "object" &&
      typeof item.id === "string" &&
      item.id.trim() &&
      item.id.length <= 80 &&
      typeof item.text === "string" &&
      typeof item.done === "boolean"
  );
}

function saveTasks() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
    hideSaveError();
    return true;
  } catch {
    showSaveError("Не удалось сохранить список в этом браузере. После обновления страницы изменения пропадут.");
    return false;
  }
}

function normalizeText(value) {
  return String(value).replace(/[\u200B-\u200D\uFEFF]/g, "").trim();
}

function createId() {
  if (window.crypto && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `task-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function setToday() {
  const formatted = new Intl.DateTimeFormat("ru-RU", {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date());
  today.textContent = formatted.charAt(0).toLocaleUpperCase("ru-RU") + formatted.slice(1);
}

function showError(message) {
  formError.hidden = false;
  formError.textContent = message;
  input.setAttribute("aria-invalid", "true");
  input.focus();
  form.classList.remove("is-invalid");
  void form.offsetWidth;
  form.classList.add("is-invalid");
}

function clearError() {
  formError.hidden = true;
  formError.textContent = "";
  input.removeAttribute("aria-invalid");
  form.classList.remove("is-invalid");
}

function showSaveError(message) {
  saveError.hidden = false;
  saveError.textContent = message;
}

function hideSaveError() {
  if (saveError.hidden) return;
  saveError.hidden = true;
  saveError.textContent = "";
}

function announce(message) {
  status.textContent = "";
  window.setTimeout(() => {
    status.textContent = message;
  }, 20);
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init);
} else {
  init();
}
