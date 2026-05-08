const {
  ParkingServiceError,
  getSettings,
  recordEntry,
  recordExit,
} = require("./parking-service");
const { getDb } = require("./db");

function formatPeso(value) {
  return `\u20b1${Number(value || 0).toFixed(2)}`;
}

function calculateDuration(entryTime, exitTime, minimumBillableHours) {
  const entryDate = new Date(entryTime);
  const exitDate = new Date(exitTime);

  if (Number.isNaN(entryDate.getTime()) || Number.isNaN(exitDate.getTime())) {
    return {
      totalMinutes: 0,
      billableHours: minimumBillableHours,
      label: "Time unavailable",
    };
  }

  const totalMinutes = Math.max(1, Math.ceil((exitDate.getTime() - entryDate.getTime()) / 60000));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  const billableHours = Math.max(minimumBillableHours, Math.ceil(totalMinutes / 60));
  const labelParts = [];

  if (hours > 0) labelParts.push(`${hours}h`);
  if (minutes > 0 || labelParts.length === 0) labelParts.push(`${minutes}m`);

  return {
    totalMinutes,
    billableHours,
    label: labelParts.join(" "),
  };
}

function normalizePlateNumber(value) {
  return String(value ?? "").trim().toUpperCase().replace(/\s+/g, "");
}

function getVehicleRate(settings, vehicleType) {
  const type = settings.vehicleTypes.find((item) => item.name === vehicleType);
  return Number(type?.hourlyRate || settings.ratePerHour || 20);
}

function buildSessionSummary(slot) {
  const settings = getSettings();
  const now = new Date().toISOString();
  const duration = calculateDuration(slot.entry_time, now, settings.minimumBillableHours);
  const fee =
    duration.totalMinutes <= settings.gracePeriodMinutes
      ? 0
      : Number((duration.billableHours * getVehicleRate(settings, slot.vehicle_type)).toFixed(2));

  return {
    plateNumber: slot.plate_number,
    vehicleType: slot.vehicle_type,
    slotId: slot.id,
    entryTime: slot.entry_time,
    durationMinutes: duration.totalMinutes,
    durationLabel: duration.label,
    fee,
    formattedFee: formatPeso(fee),
  };
}

function getPublicAvailability() {
  const rows = getDb()
    .prepare("SELECT status, COUNT(*) AS count FROM slots GROUP BY status")
    .all();
  const counts = {
    total: 0,
    available: 0,
    occupied: 0,
    reserved: 0,
    maintenance: 0,
  };

  for (const row of rows) {
    counts[row.status] = row.count;
    counts.total += row.count;
  }

  return counts;
}

function getPublicSettings() {
  const settings = getSettings();

  return {
    facilityName: settings.facilityName,
    facilityLocation: settings.facilityLocation,
    minimumBillableHours: settings.minimumBillableHours,
    gracePeriodMinutes: settings.gracePeriodMinutes,
    vehicleTypes: settings.vehicleTypes.filter((type) => type.active),
  };
}

function createParkingRequest(payload) {
  const result = recordEntry(payload);

  return {
    ticket: {
      plateNumber: result.entry.plateNumber,
      vehicleType: result.entry.vehicleType,
      slotId: result.entry.slotId,
      entryTime: result.entry.entryTime,
    },
    availability: getPublicAvailability(),
  };
}

function getActiveSession(plateNumber) {
  const normalizedPlate = normalizePlateNumber(plateNumber);
  const slot = getDb()
    .prepare(
      `SELECT id, plate_number, vehicle_type, entry_time
       FROM slots
       WHERE status = 'occupied'
         AND UPPER(TRIM(plate_number)) = ?
       LIMIT 1`
    )
    .get(normalizedPlate);

  if (!slot) {
    throw new ParkingServiceError(
      "SESSION_NOT_FOUND",
      "No active parking session was found for this plate number.",
      404
    );
  }

  return buildSessionSummary(slot);
}

function mockPayment({ plateNumber }) {
  const session = getActiveSession(plateNumber);
  const result = recordExit({ plateNumber });

  return {
    paid: {
      ...session,
      ...result.exit,
    },
    availability: getPublicAvailability(),
  };
}

module.exports = {
  createParkingRequest,
  getActiveSession,
  getPublicAvailability,
  getPublicSettings,
  mockPayment,
};
