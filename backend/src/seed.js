const { getDb } = require("./db");
const { seedDefaultAdmin } = require("./auth-service");
const { initialActivityLogs, initialSlots } = require("./seed-data");

const defaultSettings = Object.freeze({
  facilityName: "ParkFlow",
  facilityLocation: "Main Facility",
  ratePerHour: 20,
  minimumBillableHours: 1,
  gracePeriodMinutes: 0,
  vehicleTypes: [
    { name: "Car", hourlyRate: 20, active: true },
    { name: "Motorcycle", hourlyRate: 20, active: true },
    { name: "Van", hourlyRate: 20, active: true },
  ],
});

function upsertSetting(db, key, value) {
  db.prepare(
    `INSERT INTO settings (key, value, updated_at)
     VALUES (@key, @value, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET
       value = excluded.value,
       updated_at = excluded.updated_at`
  ).run({ key, value });
}

function clearSeededData(db) {
  db.prepare("DELETE FROM activity_logs").run();
  db.prepare("DELETE FROM slots").run();
}

function insertDefaultSettings(db, { force = false } = {}) {
  const writeSetting = force
    ? upsertSetting
    : (database, key, value) => {
        database
          .prepare(
            `INSERT OR IGNORE INTO settings (key, value, updated_at)
             VALUES (@key, @value, datetime('now'))`
          )
          .run({ key, value });
      };

  writeSetting(db, "facilityName", defaultSettings.facilityName);
  writeSetting(db, "facilityLocation", defaultSettings.facilityLocation);
  writeSetting(db, "ratePerHour", String(defaultSettings.ratePerHour));
  writeSetting(db, "minimumBillableHours", String(defaultSettings.minimumBillableHours));
  writeSetting(db, "gracePeriodMinutes", String(defaultSettings.gracePeriodMinutes));
  writeSetting(db, "vehicleTypes", JSON.stringify(defaultSettings.vehicleTypes));
}

function insertSlots(db) {
  const insertSlot = db.prepare(
    `INSERT INTO slots (id, zone, status, plate_number, vehicle_type, entry_time)
     VALUES (@id, @zone, @status, @plateNumber, @vehicleType, @entryTime)`
  );

  for (const slot of initialSlots) {
    insertSlot.run(slot);
  }
}

function insertActivityLogs(db) {
  const insertLog = db.prepare(
    `INSERT INTO activity_logs (
       id, plate_number, vehicle_type, slot_id, action, timestamp,
       entry_time, exit_time, duration_minutes, fee
     )
     VALUES (
       @id, @plateNumber, @vehicleType, @slotId, @action, @timestamp,
       @entryTime, @exitTime, @durationMinutes, @fee
     )`
  );

  for (const log of initialActivityLogs) {
    insertLog.run({
      id: log.id,
      plateNumber: log.plateNumber,
      vehicleType: log.vehicleType ?? null,
      slotId: log.slotId ?? null,
      action: log.action,
      timestamp: log.timestamp,
      entryTime: log.entryTime ?? null,
      exitTime: log.exitTime ?? null,
      durationMinutes: log.durationMinutes ?? null,
      fee: log.fee ?? null,
    });
  }
}

function seedDatabase({ reset = false } = {}) {
  const db = getDb();
  seedDefaultAdmin();
  const existingSlots = db.prepare("SELECT COUNT(*) AS count FROM slots").get().count;

  if (existingSlots > 0 && !reset) {
    insertDefaultSettings(db);

    return {
      seeded: false,
      reason: "Database already contains slot data.",
    };
  }

  const seed = db.transaction(() => {
    if (reset) {
      clearSeededData(db);
    }

    insertSlots(db);
    insertActivityLogs(db);
    insertDefaultSettings(db, { force: reset });
    upsertSetting(db, "seeded_at", new Date().toISOString());
    upsertSetting(db, "schema_version", "1");
  });

  seed();

  return {
    seeded: true,
    slots: initialSlots.length,
    activityLogs: initialActivityLogs.length,
  };
}

if (require.main === module) {
  const reset = process.argv.includes("--reset");
  const result = seedDatabase({ reset });

  console.log(JSON.stringify(result, null, 2));
}

module.exports = {
  defaultSettings,
  seedDatabase,
};
