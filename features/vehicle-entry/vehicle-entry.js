import { SLOT_STATUSES } from "../../data/initial-slots.js";
import {
  addActivityLog,
  createLogId,
  getActivityLogs,
  getSlots,
  saveSlots,
} from "../../services/storage.js";
import { ApiRequestError, createVehicleEntry } from "../../services/api.js";
import { getActiveVehicleTypeNames, getLocalSettings } from "../../services/settings.js";
import { findNextAvailableSlot } from "../parking-slots/parking-slots.js";

const PLATE_NUMBER_PATTERN = /^[A-Z0-9-]{3,12}$/;

function normalizePlateNumber(value) {
  return String(value ?? "").trim().toUpperCase().replace(/\s+/g, "");
}

function isValidPlateNumber(plateNumber) {
  return PLATE_NUMBER_PATTERN.test(plateNumber);
}

function getActivePlateNumbers(slots) {
  return new Set(
    slots
      .filter((slot) => slot.status === SLOT_STATUSES.OCCUPIED && slot.plateNumber)
      .map((slot) => normalizePlateNumber(slot.plateNumber))
  );
}

function setInputState(input, state) {
  if (!(input instanceof HTMLElement)) return;

  input.classList.remove("valid", "invalid");

  if (state === "valid" || state === "invalid") {
    input.classList.add(state);
  }
}

function showFeedback(form, type, title, message) {
  if (!(form instanceof HTMLElement)) return;

  let feedback = form.querySelector(".entry-feedback");

  if (!feedback) {
    feedback = document.createElement("div");
    feedback.className = "entry-feedback";
    feedback.setAttribute("role", "status");
    form.appendChild(feedback);
  }

  feedback.className = `entry-feedback visible ${type}`;
  feedback.innerHTML = `
    <strong>${title}</strong>
    <span>${message}</span>
  `;
}

function clearFeedback(form) {
  const feedback = form?.querySelector?.(".entry-feedback");

  if (feedback) {
    feedback.className = "entry-feedback";
    feedback.textContent = "";
  }
}

export function recordVehicleEntry({ plateNumber, vehicleType }) {
  const normalizedPlateNumber = normalizePlateNumber(plateNumber);
  const settings = getLocalSettings();
  const activeTypes = getActiveVehicleTypeNames(settings);

  if (!isValidPlateNumber(normalizedPlateNumber)) {
    return {
      ok: false,
      reason: "INVALID_PLATE",
      message: "Enter a valid plate number using 3 to 12 letters, numbers, or hyphens.",
    };
  }

  const slots = getSlots();
  const activePlateNumbers = getActivePlateNumbers(slots);

  if (activePlateNumbers.has(normalizedPlateNumber)) {
    return {
      ok: false,
      reason: "DUPLICATE_PLATE",
      message: "This vehicle is already parked. Record its exit before entering again.",
    };
  }

  const nextAvailableSlot = findNextAvailableSlot(slots);

  if (!nextAvailableSlot) {
    return {
      ok: false,
      reason: "NO_AVAILABLE_SLOT",
      message: "No available slot is currently open for assignment.",
    };
  }

  const entryTime = new Date().toISOString();

  const updatedSlots = slots.map((slot) => {
    if (slot.id !== nextAvailableSlot.id) {
      return slot;
    }

    return {
      ...slot,
      status: SLOT_STATUSES.OCCUPIED,
      plateNumber: normalizedPlateNumber,
      vehicleType,
      entryTime,
    };
  });

  saveSlots(updatedSlots);

  const log = {
    id: createLogId(),
    plateNumber: normalizedPlateNumber,
    vehicleType,
    slotId: nextAvailableSlot.id,
    action: "entry",
    timestamp: entryTime,
  };

  const updatedLogs = addActivityLog(log);

  return {
    ok: true,
    slotId: nextAvailableSlot.id,
    plateNumber: normalizedPlateNumber,
    vehicleType,
    slots: updatedSlots,
    logs: updatedLogs,
    message: `${normalizedPlateNumber} assigned to slot ${nextAvailableSlot.id}.`,
  };
}

function shouldUseLocalFallback(error) {
  return !(error instanceof ApiRequestError) || error.status === 0 || error.status >= 500;
}

async function recordVehicleEntryWithBackendFallback({ plateNumber, vehicleType }) {
  try {
    const payload = await createVehicleEntry({ plateNumber, vehicleType });
    const data = payload.data;

    return {
      ok: true,
      slotId: data.entry.slotId,
      plateNumber: data.entry.plateNumber,
      vehicleType: data.entry.vehicleType,
      slots: data.state.slots,
      logs: data.state.logs,
      message: `${data.entry.plateNumber} assigned to slot ${data.entry.slotId}.`,
    };
  } catch (error) {
    if (!shouldUseLocalFallback(error)) {
      return {
        ok: false,
        reason: error.code,
        message: error.message,
      };
    }

    return recordVehicleEntry({ plateNumber, vehicleType });
  }

  if (!activeTypes.includes(vehicleType)) {
    return {
      ok: false,
      reason: "INVALID_VEHICLE_TYPE",
      message: `Vehicle type must be one of: ${activeTypes.join(", ")}.`,
    };
  }

}

export function bindVehicleEntryForm(formId, options = {}) {
  const form = document.getElementById(formId);

  if (!(form instanceof HTMLFormElement)) {
    return;
  }

  const plateInput = form.querySelector("input[type='text']");
  const vehicleTypeInput = form.querySelector("select");

  if (!(plateInput instanceof HTMLInputElement) || !(vehicleTypeInput instanceof HTMLSelectElement)) {
    return;
  }

  plateInput.addEventListener("input", () => {
    const normalizedPlateNumber = normalizePlateNumber(plateInput.value);

    if (!normalizedPlateNumber) {
      setInputState(plateInput, null);
      clearFeedback(form);
      return;
    }

    setInputState(plateInput, isValidPlateNumber(normalizedPlateNumber) ? "valid" : "invalid");
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();

    const result = await recordVehicleEntryWithBackendFallback({
      plateNumber: plateInput.value,
      vehicleType: vehicleTypeInput.value,
    });

    if (!result.ok) {
      setInputState(plateInput, "invalid");
      showFeedback(form, "error", "Entry failed", result.message);
      return;
    }

    form.reset();
    setInputState(plateInput, null);
    showFeedback(form, "success", "Vehicle recorded", result.message);

    if (typeof options.onSuccess === "function") {
      options.onSuccess({
        slots: result.slots,
        logs: result.logs,
      });
    }
  });
}

export function getEntrySnapshot() {
  return {
    slots: getSlots(),
    logs: getActivityLogs(),
  };
}
