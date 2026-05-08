import { initialActivityLogs, initialSlots } from "../data/initial-slots.js";

const STORAGE_KEYS = Object.freeze({
  SLOTS: "parkflow.slots",
  LOGS: "parkflow.activityLogs",
});

function isStorageAvailable() {
  try {
    const testKey = "__parkflow_storage_test__";
    localStorage.setItem(testKey, testKey);
    localStorage.removeItem(testKey);
    return true;
  } catch {
    return false;
  }
}

function safeParse(value, fallback) {
  if (!value) return fallback;

  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

function cloneData(data) {
  return JSON.parse(JSON.stringify(data));
}

function readFromStorage(key, fallback) {
  if (!isStorageAvailable()) {
    return cloneData(fallback);
  }

  const storedValue = localStorage.getItem(key);
  return safeParse(storedValue, cloneData(fallback));
}

function writeToStorage(key, value) {
  if (!isStorageAvailable()) {
    return false;
  }

  localStorage.setItem(key, JSON.stringify(value));
  return true;
}

export function initializeStorage() {
  const slots = readFromStorage(STORAGE_KEYS.SLOTS, initialSlots);
  const logs = readFromStorage(STORAGE_KEYS.LOGS, initialActivityLogs);

  writeToStorage(STORAGE_KEYS.SLOTS, slots);
  writeToStorage(STORAGE_KEYS.LOGS, logs);

  return {
    slots,
    logs,
  };
}

export function getSlots() {
  return readFromStorage(STORAGE_KEYS.SLOTS, initialSlots);
}

export function saveSlots(slots) {
  return writeToStorage(STORAGE_KEYS.SLOTS, slots);
}

export function getActivityLogs() {
  return readFromStorage(STORAGE_KEYS.LOGS, initialActivityLogs);
}

export function saveActivityLogs(logs) {
  return writeToStorage(STORAGE_KEYS.LOGS, logs);
}

export function addActivityLog(log) {
  const logs = getActivityLogs();
  const nextLogs = [log, ...logs];

  saveActivityLogs(nextLogs);
  return nextLogs;
}

export function resetDemoData() {
  const slots = cloneData(initialSlots);
  const logs = cloneData(initialActivityLogs);

  writeToStorage(STORAGE_KEYS.SLOTS, slots);
  writeToStorage(STORAGE_KEYS.LOGS, logs);

  return {
    slots,
    logs,
  };
}

export function createLogId() {
  return `log-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}