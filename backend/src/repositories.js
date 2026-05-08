const { getDb } = require("./db");

function mapSlot(row) {
  return {
    id: row.id,
    zone: row.zone,
    status: row.status,
    plateNumber: row.plate_number,
    vehicleType: row.vehicle_type,
    entryTime: row.entry_time,
  };
}

function mapActivityLog(row) {
  return {
    id: row.id,
    plateNumber: row.plate_number,
    vehicleType: row.vehicle_type,
    slotId: row.slot_id,
    action: row.action,
    timestamp: row.timestamp,
    entryTime: row.entry_time,
    exitTime: row.exit_time,
    durationMinutes: row.duration_minutes,
    fee: row.fee,
  };
}

function getSlots() {
  return getDb()
    .prepare(
      `SELECT id, zone, status, plate_number, vehicle_type, entry_time
       FROM slots
       ORDER BY zone ASC, id ASC`
    )
    .all()
    .map(mapSlot);
}

function getActivityLogs() {
  return getDb()
    .prepare(
      `SELECT id, plate_number, vehicle_type, slot_id, action, timestamp,
              entry_time, exit_time, duration_minutes, fee
       FROM activity_logs
       ORDER BY timestamp DESC, created_at DESC`
    )
    .all()
    .map(mapActivityLog);
}

function getState() {
  return {
    slots: getSlots(),
    logs: getActivityLogs(),
  };
}

module.exports = {
  getActivityLogs,
  getSlots,
  getState,
};
