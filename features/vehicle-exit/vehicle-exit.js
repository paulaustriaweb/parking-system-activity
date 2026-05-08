import { SLOT_STATUSES } from "../../data/initial-slots.js";
import {
  addActivityLog,
  createLogId,
  getSlots,
  saveSlots,
} from "../../services/storage.js";
import { ApiRequestError, createVehicleExit } from "../../services/api.js";
import { getLocalSettings, getVehicleTypeRate } from "../../services/settings.js";
import { findOccupiedSlotByPlate } from "../parking-slots/parking-slots.js";

function normalizePlateNumber(value) {
  return String(value ?? "").trim().toUpperCase().replace(/\s+/g, "");
}

function formatCurrency(value) {
  return `\u20b1${Number(value).toFixed(2)}`;
}

function formatDateTime(timestamp) {
  if (!timestamp) return "Not recorded";

  const date = new Date(timestamp);

  if (Number.isNaN(date.getTime())) {
    return "Invalid time";
  }

  return new Intl.DateTimeFormat("en-PH", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function calculateParkingDuration(entryTime, exitTime, minimumBillableHours) {
  const entryDate = new Date(entryTime);
  const exitDate = new Date(exitTime);

  if (Number.isNaN(entryDate.getTime()) || Number.isNaN(exitDate.getTime())) {
    return {
      totalMinutes: 0,
      billableHours: minimumBillableHours,
      label: "Time unavailable",
    };
  }

  const diffMs = Math.max(0, exitDate.getTime() - entryDate.getTime());
  const totalMinutes = Math.max(1, Math.ceil(diffMs / 60000));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  const billableHours = Math.max(minimumBillableHours, Math.ceil(totalMinutes / 60));
  const labelParts = [];

  if (hours > 0) {
    labelParts.push(`${hours}h`);
  }

  if (minutes > 0 || labelParts.length === 0) {
    labelParts.push(`${minutes}m`);
  }

  return {
    totalMinutes,
    billableHours,
    label: labelParts.join(" "),
  };
}

function renderExitResult(result) {
  const container = document.getElementById("exit-result");

  if (!(container instanceof HTMLElement)) {
    return;
  }

  container.hidden = false;

  if (!result.ok) {
    container.className = "result-card exit-result-card error";
    container.innerHTML = `
      <div class="exit-result-header">
        <div>
          <p class="exit-result-title">Exit failed</p>
          <p class="exit-result-message">${result.message}</p>
        </div>

        <span class="exit-result-badge">Error</span>
      </div>
    `;
    return;
  }

  container.className = "result-card exit-result-card success";
  container.innerHTML = `
    <div class="exit-result-header">
      <div>
        <p class="exit-result-title">Vehicle exit recorded</p>
        <p class="exit-result-message">
          ${result.plateNumber} cleared from slot ${result.slotId}.
        </p>
      </div>

      <span class="exit-result-badge">Paid</span>
    </div>

    <div class="exit-summary-grid">
      <div class="exit-summary-item">
        <span>Vehicle Type</span>
        <strong>${result.vehicleType}</strong>
      </div>

      <div class="exit-summary-item">
        <span>Entry Time</span>
        <strong>${formatDateTime(result.entryTime)}</strong>
      </div>

      <div class="exit-summary-item">
        <span>Duration</span>
        <strong>${result.durationLabel}</strong>
      </div>

      <div class="exit-summary-item fee">
        <span>Total Fee</span>
        <strong>${result.formattedFee || formatCurrency(result.fee)}</strong>
      </div>
    </div>
  `;
}

export function recordVehicleExit({ plateNumber }) {
  const normalizedPlateNumber = normalizePlateNumber(plateNumber);

  if (!normalizedPlateNumber) {
    return {
      ok: false,
      reason: "MISSING_PLATE",
      message: "Enter the vehicle plate number before recording exit.",
    };
  }

  const slots = getSlots();
  const occupiedSlot = findOccupiedSlotByPlate(slots, normalizedPlateNumber);

  if (!occupiedSlot) {
    return {
      ok: false,
      reason: "VEHICLE_NOT_FOUND",
      message: "No active parked vehicle was found for this plate number.",
    };
  }

  const settings = getLocalSettings();
  const exitTime = new Date().toISOString();
  const duration = calculateParkingDuration(
    occupiedSlot.entryTime,
    exitTime,
    settings.minimumBillableHours
  );
  const fee =
    duration.totalMinutes <= settings.gracePeriodMinutes
      ? 0
      : Number((duration.billableHours * getVehicleTypeRate(settings, occupiedSlot.vehicleType)).toFixed(2));

  const updatedSlots = slots.map((slot) => {
    if (slot.id !== occupiedSlot.id) {
      return slot;
    }

    return {
      ...slot,
      status: SLOT_STATUSES.AVAILABLE,
      plateNumber: null,
      vehicleType: null,
      entryTime: null,
    };
  });

  saveSlots(updatedSlots);

  const log = {
    id: createLogId(),
    plateNumber: normalizedPlateNumber,
    vehicleType: occupiedSlot.vehicleType,
    slotId: occupiedSlot.id,
    action: "exit",
    timestamp: exitTime,
    entryTime: occupiedSlot.entryTime,
    exitTime,
    durationMinutes: duration.totalMinutes,
    fee,
  };

  const updatedLogs = addActivityLog(log);

  return {
    ok: true,
    plateNumber: normalizedPlateNumber,
    vehicleType: occupiedSlot.vehicleType,
    slotId: occupiedSlot.id,
    entryTime: occupiedSlot.entryTime,
    exitTime,
    durationLabel: duration.label,
    fee,
    formattedFee: formatCurrency(fee),
    slots: updatedSlots,
    logs: updatedLogs,
  };
}

function shouldUseLocalFallback(error) {
  return !(error instanceof ApiRequestError) || error.status === 0 || error.status >= 500;
}

async function recordVehicleExitWithBackendFallback({ plateNumber }) {
  try {
    const payload = await createVehicleExit({ plateNumber });
    const data = payload.data;

    return {
      ok: true,
      ...data.exit,
      slots: data.state.slots,
      logs: data.state.logs,
    };
  } catch (error) {
    if (!shouldUseLocalFallback(error)) {
      return {
        ok: false,
        reason: error.code,
        message: error.message,
      };
    }

    return recordVehicleExit({ plateNumber });
  }
}

export function bindVehicleExitForm(formId, options = {}) {
  const form = document.getElementById(formId);

  if (!(form instanceof HTMLFormElement)) {
    return;
  }

  const plateInput = form.querySelector("input[type='text']");

  if (!(plateInput instanceof HTMLInputElement)) {
    return;
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();

    if (!window.confirm("Record staff exit and clear this vehicle from its slot?")) {
      return;
    }

    const result = await recordVehicleExitWithBackendFallback({
      plateNumber: plateInput.value,
    });

    renderExitResult(result);

    if (!result.ok) {
      plateInput.classList.add("invalid");
      return;
    }

    form.reset();
    plateInput.classList.remove("invalid");

    if (typeof options.onSuccess === "function") {
      options.onSuccess({
        slots: result.slots,
        logs: result.logs,
      });
    }
  });
}
