const { getDb } = require("./db");
const { getState } = require("./repositories");
const { defaultSettings, seedDatabase } = require("./seed");

const SLOT_STATUSES = Object.freeze({
  AVAILABLE: "available",
  OCCUPIED: "occupied",
  RESERVED: "reserved",
  MAINTENANCE: "maintenance",
});

const VALID_SLOT_STATUSES = new Set(Object.values(SLOT_STATUSES));
const PLATE_NUMBER_PATTERN = /^[A-Z0-9-]{3,12}$/;

class ParkingServiceError extends Error {
  constructor(code, message, statusCode = 400) {
    super(message);
    this.name = "ParkingServiceError";
    this.code = code;
    this.statusCode = statusCode;
  }
}

function formatPeso(value) {
  return `\u20b1${Number(value || 0).toFixed(2)}`;
}

function normalizeVehicleTypes(value) {
  const source = Array.isArray(value) ? value : defaultSettings.vehicleTypes;

  return source
    .map((type) => {
      if (typeof type === "string") {
        return {
          name: type.trim(),
          hourlyRate: defaultSettings.ratePerHour,
          active: true,
        };
      }

      return {
        name: String(type?.name ?? "").trim(),
        hourlyRate: Number(type?.hourlyRate ?? defaultSettings.ratePerHour),
        active: type?.active !== false,
      };
    })
    .filter((type) => type.name);
}

function parseSettingValue(key, value) {
  if (key === "ratePerHour") return Number(value);
  if (key === "minimumBillableHours") return Number(value);
  if (key === "gracePeriodMinutes") return Number(value);
  if (key === "vehicleTypes") {
    try {
      return normalizeVehicleTypes(JSON.parse(value));
    } catch {
      return defaultSettings.vehicleTypes;
    }
  }

  return value;
}

function getSettings() {
  const rows = getDb().prepare("SELECT key, value FROM settings").all();
  const settings = {
    ...defaultSettings,
    vehicleTypes: normalizeVehicleTypes(defaultSettings.vehicleTypes),
  };

  for (const row of rows) {
    if (row.key in settings) {
      settings[row.key] = parseSettingValue(row.key, row.value);
    }
  }

  return settings;
}

function validateRatePerHour(value) {
  const raw = String(value ?? "").trim();

  if (!/^\d+(\.\d{1,2})?$/.test(raw) || Number(raw) <= 0) {
    throw new ParkingServiceError(
      "INVALID_RATE_PER_HOUR",
      "Rate per hour must be a positive number with up to 2 decimals."
    );
  }

  return Number(Number(raw).toFixed(2));
}

function validateMinimumBillableHours(value) {
  const hours = Number(value);

  if (!Number.isInteger(hours) || hours < 1 || hours > 24) {
    throw new ParkingServiceError(
      "INVALID_MINIMUM_BILLABLE_HOURS",
      "Minimum billable hours must be a whole number from 1 to 24."
    );
  }

  return hours;
}

function validateGracePeriodMinutes(value) {
  const minutes = Number(value);

  if (!Number.isInteger(minutes) || minutes < 0 || minutes > 1440) {
    throw new ParkingServiceError(
      "INVALID_GRACE_PERIOD_MINUTES",
      "Grace period minutes must be a whole number from 0 to 1440."
    );
  }

  return minutes;
}

function validateVehicleTypes(value) {
  const types = normalizeVehicleTypes(value);
  const names = new Set();

  if (types.length === 0) {
    throw new ParkingServiceError("INVALID_VEHICLE_TYPES", "Enter at least one vehicle type.");
  }

  for (const type of types) {
    const key = type.name.toLowerCase();

    if (type.name.length > 30 || names.has(key)) {
      throw new ParkingServiceError("INVALID_VEHICLE_TYPES", "Vehicle type names must be unique.");
    }

    validateRatePerHour(type.hourlyRate);
    names.add(key);
  }

  return types.map((type) => ({
    name: type.name,
    hourlyRate: Number(Number(type.hourlyRate).toFixed(2)),
    active: Boolean(type.active),
  }));
}

function updateSettings(payload = {}) {
  const updates = {};

  if ("facilityName" in payload) {
    updates.facilityName = String(payload.facilityName ?? "").trim() || defaultSettings.facilityName;
  }

  if ("facilityLocation" in payload) {
    updates.facilityLocation =
      String(payload.facilityLocation ?? "").trim() || defaultSettings.facilityLocation;
  }

  if ("ratePerHour" in payload) {
    updates.ratePerHour = validateRatePerHour(payload.ratePerHour);
  }

  if ("minimumBillableHours" in payload) {
    updates.minimumBillableHours = validateMinimumBillableHours(payload.minimumBillableHours);
  }

  if ("gracePeriodMinutes" in payload) {
    updates.gracePeriodMinutes = validateGracePeriodMinutes(payload.gracePeriodMinutes);
  }

  if ("vehicleTypes" in payload) {
    updates.vehicleTypes = validateVehicleTypes(payload.vehicleTypes);
  }

  const db = getDb();
  const transaction = db.transaction(() => {
    const statement = db.prepare(
      `INSERT INTO settings (key, value, updated_at)
       VALUES (@key, @value, datetime('now'))
       ON CONFLICT(key) DO UPDATE SET
         value = excluded.value,
         updated_at = excluded.updated_at`
    );

    for (const [key, value] of Object.entries(updates)) {
      statement.run({
        key,
        value: Array.isArray(value) ? JSON.stringify(value) : String(value),
      });
    }
  });

  transaction();

  return {
    settings: getSettings(),
  };
}

function normalizePlateNumber(value) {
  return String(value ?? "").trim().toUpperCase().replace(/\s+/g, "");
}

function validatePlateNumber(value) {
  const plateNumber = normalizePlateNumber(value);

  if (!PLATE_NUMBER_PATTERN.test(plateNumber)) {
    throw new ParkingServiceError(
      "INVALID_PLATE",
      "Enter a valid plate number using 3 to 12 letters, numbers, or hyphens."
    );
  }

  return plateNumber;
}

function validateVehicleType(value) {
  const vehicleType = String(value ?? "").trim();
  const activeTypes = getSettings().vehicleTypes.filter((type) => type.active);

  if (!activeTypes.some((type) => type.name === vehicleType)) {
    throw new ParkingServiceError(
      "INVALID_VEHICLE_TYPE",
      `Vehicle type must be one of: ${activeTypes.map((type) => type.name).join(", ")}.`
    );
  }

  return vehicleType;
}

function normalizeSlotId(value) {
  return String(value ?? "").trim().toUpperCase().replace(/\s+/g, "");
}

function validateSlotId(value) {
  const slotId = normalizeSlotId(value);

  if (!/^[A-Z0-9-]{1,12}$/.test(slotId)) {
    throw new ParkingServiceError("INVALID_SLOT_ID", "Enter a valid slot ID.");
  }

  return slotId;
}

function validateZone(value) {
  const zone = String(value ?? "").trim().toUpperCase();

  if (!/^[A-Z0-9-]{1,20}$/.test(zone)) {
    throw new ParkingServiceError("INVALID_ZONE", "Enter a valid zone.");
  }

  return zone;
}

function validateSlotStatus(value, { allowOccupied = false } = {}) {
  const status = String(value ?? "").trim().toLowerCase();

  if (!VALID_SLOT_STATUSES.has(status)) {
    throw new ParkingServiceError("INVALID_SLOT_STATUS", "Enter a valid slot status.");
  }

  if (!allowOccupied && status === SLOT_STATUSES.OCCUPIED) {
    throw new ParkingServiceError("MANUAL_OCCUPIED_BLOCKED", "Use vehicle entry to occupy a slot.");
  }

  return status;
}

function createLogId() {
  return `log-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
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

function getVehicleTypeRate(settings, vehicleType) {
  const type = settings.vehicleTypes.find((item) => item.name === vehicleType);
  return Number(type?.hourlyRate || settings.ratePerHour || defaultSettings.ratePerHour);
}

function findActivePlate(db, plateNumber) {
  return db
    .prepare(
      `SELECT id
       FROM slots
       WHERE status = @status
         AND UPPER(TRIM(plate_number)) = @plateNumber
       LIMIT 1`
    )
    .get({
      status: SLOT_STATUSES.OCCUPIED,
      plateNumber,
    });
}

function findNextAvailableSlot(db) {
  return db
    .prepare(
      `SELECT id
       FROM slots
       WHERE status = @status
       ORDER BY rowid ASC
       LIMIT 1`
    )
    .get({
      status: SLOT_STATUSES.AVAILABLE,
    });
}

function findOccupiedSlotByPlate(db, plateNumber) {
  return db
    .prepare(
      `SELECT id, zone, status, plate_number, vehicle_type, entry_time
       FROM slots
       WHERE status = @status
         AND UPPER(TRIM(plate_number)) = @plateNumber
       LIMIT 1`
    )
    .get({
      status: SLOT_STATUSES.OCCUPIED,
      plateNumber,
    });
}

function recordEntry({ plateNumber, vehicleType }) {
  const normalizedPlateNumber = validatePlateNumber(plateNumber);
  const normalizedVehicleType = validateVehicleType(vehicleType);
  const db = getDb();

  const transaction = db.transaction(() => {
    if (findActivePlate(db, normalizedPlateNumber)) {
      throw new ParkingServiceError(
        "DUPLICATE_PLATE",
        "This vehicle is already parked. Record its exit before entering again.",
        409
      );
    }

    const nextAvailableSlot = findNextAvailableSlot(db);

    if (!nextAvailableSlot) {
      throw new ParkingServiceError(
        "NO_AVAILABLE_SLOT",
        "No available slot is currently open for assignment.",
        409
      );
    }

    const entryTime = new Date().toISOString();

    db.prepare(
      `UPDATE slots
       SET status = @status,
           plate_number = @plateNumber,
           vehicle_type = @vehicleType,
           entry_time = @entryTime,
           updated_at = datetime('now')
       WHERE id = @slotId`
    ).run({
      status: SLOT_STATUSES.OCCUPIED,
      plateNumber: normalizedPlateNumber,
      vehicleType: normalizedVehicleType,
      entryTime,
      slotId: nextAvailableSlot.id,
    });

    db.prepare(
      `INSERT INTO activity_logs (
         id, plate_number, vehicle_type, slot_id, action, timestamp
       )
       VALUES (
         @id, @plateNumber, @vehicleType, @slotId, @action, @timestamp
       )`
    ).run({
      id: createLogId(),
      plateNumber: normalizedPlateNumber,
      vehicleType: normalizedVehicleType,
      slotId: nextAvailableSlot.id,
      action: "entry",
      timestamp: entryTime,
    });

    return {
      slotId: nextAvailableSlot.id,
      plateNumber: normalizedPlateNumber,
      vehicleType: normalizedVehicleType,
      entryTime,
    };
  });

  const entry = transaction();

  return {
    entry,
    state: getState(),
  };
}

function recordExit({ plateNumber }) {
  const normalizedPlateNumber = validatePlateNumber(plateNumber);
  const db = getDb();

  const transaction = db.transaction(() => {
    const occupiedSlot = findOccupiedSlotByPlate(db, normalizedPlateNumber);

    if (!occupiedSlot) {
      throw new ParkingServiceError(
        "VEHICLE_NOT_FOUND",
        "No active parked vehicle was found for this plate number.",
        404
      );
    }

    const settings = getSettings();
    const exitTime = new Date().toISOString();
    const duration = calculateParkingDuration(
      occupiedSlot.entry_time,
      exitTime,
      settings.minimumBillableHours
    );
    const rate = getVehicleTypeRate(settings, occupiedSlot.vehicle_type);
    const fee =
      duration.totalMinutes <= settings.gracePeriodMinutes
        ? 0
        : Number((duration.billableHours * rate).toFixed(2));

    db.prepare(
      `UPDATE slots
       SET status = @status,
           plate_number = NULL,
           vehicle_type = NULL,
           entry_time = NULL,
           updated_at = datetime('now')
       WHERE id = @slotId`
    ).run({
      status: SLOT_STATUSES.AVAILABLE,
      slotId: occupiedSlot.id,
    });

    db.prepare(
      `INSERT INTO activity_logs (
         id, plate_number, vehicle_type, slot_id, action, timestamp,
         entry_time, exit_time, duration_minutes, fee
       )
       VALUES (
         @id, @plateNumber, @vehicleType, @slotId, @action, @timestamp,
         @entryTime, @exitTime, @durationMinutes, @fee
       )`
    ).run({
      id: createLogId(),
      plateNumber: normalizedPlateNumber,
      vehicleType: occupiedSlot.vehicle_type,
      slotId: occupiedSlot.id,
      action: "exit",
      timestamp: exitTime,
      entryTime: occupiedSlot.entry_time,
      exitTime,
      durationMinutes: duration.totalMinutes,
      fee,
    });

    return {
      plateNumber: normalizedPlateNumber,
      vehicleType: occupiedSlot.vehicle_type,
      slotId: occupiedSlot.id,
      entryTime: occupiedSlot.entry_time,
      exitTime,
      durationMinutes: duration.totalMinutes,
      durationLabel: duration.label,
      fee,
      formattedFee: formatPeso(fee),
    };
  });

  const exit = transaction();

  return {
    exit,
    state: getState(),
  };
}

function resetDemoData() {
  seedDatabase({ reset: true });

  return {
    state: getState(),
  };
}

function createSlot({ id, zone, status }) {
  const slotId = validateSlotId(id);
  const slotZone = validateZone(zone);
  const slotStatus = validateSlotStatus(status || SLOT_STATUSES.AVAILABLE);
  const db = getDb();

  const transaction = db.transaction(() => {
    const existing = db.prepare("SELECT id FROM slots WHERE id = ?").get(slotId);

    if (existing) {
      throw new ParkingServiceError("DUPLICATE_SLOT", "A slot with this ID already exists.", 409);
    }

    db.prepare(
      `INSERT INTO slots (id, zone, status, plate_number, vehicle_type, entry_time)
       VALUES (@id, @zone, @status, NULL, NULL, NULL)`
    ).run({
      id: slotId,
      zone: slotZone,
      status: slotStatus,
    });
  });

  transaction();

  return {
    state: getState(),
  };
}

function updateSlot(id, { zone, status }) {
  const slotId = validateSlotId(id);
  const nextZone = zone === undefined ? undefined : validateZone(zone);
  const nextStatus = status === undefined ? undefined : validateSlotStatus(status);
  const db = getDb();

  const transaction = db.transaction(() => {
    const slot = db.prepare("SELECT id, status FROM slots WHERE id = ?").get(slotId);

    if (!slot) {
      throw new ParkingServiceError("SLOT_NOT_FOUND", "Slot was not found.", 404);
    }

    if (slot.status === SLOT_STATUSES.OCCUPIED && nextStatus && nextStatus !== SLOT_STATUSES.OCCUPIED) {
      throw new ParkingServiceError(
        "OCCUPIED_SLOT_LOCKED",
        "Record vehicle exit before changing an occupied slot.",
        409
      );
    }

    db.prepare(
      `UPDATE slots
       SET zone = COALESCE(@zone, zone),
           status = COALESCE(@status, status),
           updated_at = datetime('now')
       WHERE id = @id`
    ).run({
      id: slotId,
      zone: nextZone ?? null,
      status: nextStatus ?? null,
    });
  });

  transaction();

  return {
    state: getState(),
  };
}

function deleteSlot(id) {
  const slotId = validateSlotId(id);
  const db = getDb();

  const transaction = db.transaction(() => {
    const slot = db.prepare("SELECT id, status FROM slots WHERE id = ?").get(slotId);

    if (!slot) {
      throw new ParkingServiceError("SLOT_NOT_FOUND", "Slot was not found.", 404);
    }

    if (slot.status === SLOT_STATUSES.OCCUPIED) {
      throw new ParkingServiceError("OCCUPIED_SLOT_LOCKED", "Occupied slots cannot be deleted.", 409);
    }

    db.prepare("UPDATE activity_logs SET slot_id = NULL WHERE slot_id = ?").run(slotId);
    db.prepare("DELETE FROM slots WHERE id = ?").run(slotId);
  });

  transaction();

  return {
    state: getState(),
  };
}

module.exports = {
  ParkingServiceError,
  createSlot,
  deleteSlot,
  getSettings,
  recordEntry,
  recordExit,
  resetDemoData,
  updateSettings,
  updateSlot,
};
