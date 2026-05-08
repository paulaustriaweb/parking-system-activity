const SLOT_STATUSES = Object.freeze({
  AVAILABLE: "available",
  OCCUPIED: "occupied",
  RESERVED: "reserved",
  MAINTENANCE: "maintenance",
});

const VEHICLE_TYPES = Object.freeze({
  CAR: "Car",
  MOTORCYCLE: "Motorcycle",
  VAN: "Van",
});

const initialSlots = Object.freeze([
  {
    id: "A1",
    zone: "A",
    status: SLOT_STATUSES.AVAILABLE,
    plateNumber: null,
    vehicleType: null,
    entryTime: null,
  },
  {
    id: "A7",
    zone: "A",
    status: SLOT_STATUSES.AVAILABLE,
    plateNumber: null,
    vehicleType: null,
    entryTime: null,
  },
  {
    id: "A2",
    zone: "A",
    status: SLOT_STATUSES.AVAILABLE,
    plateNumber: null,
    vehicleType: null,
    entryTime: null,
  },
  {
    id: "A3",
    zone: "A",
    status: SLOT_STATUSES.AVAILABLE,
    plateNumber: null,
    vehicleType: null,
    entryTime: null,
  },
  {
    id: "A4",
    zone: "A",
    status: SLOT_STATUSES.RESERVED,
    plateNumber: null,
    vehicleType: VEHICLE_TYPES.CAR,
    entryTime: null,
  },
  {
    id: "A5",
    zone: "A",
    status: SLOT_STATUSES.AVAILABLE,
    plateNumber: null,
    vehicleType: null,
    entryTime: null,
  },
  {
    id: "A6",
    zone: "A",
    status: SLOT_STATUSES.AVAILABLE,
    plateNumber: null,
    vehicleType: null,
    entryTime: null,
  },
  {
    id: "B1",
    zone: "B",
    status: SLOT_STATUSES.AVAILABLE,
    plateNumber: null,
    vehicleType: null,
    entryTime: null,
  },
  {
    id: "B2",
    zone: "B",
    status: SLOT_STATUSES.AVAILABLE,
    plateNumber: null,
    vehicleType: null,
    entryTime: null,
  },
  {
    id: "B3",
    zone: "B",
    status: SLOT_STATUSES.MAINTENANCE,
    plateNumber: null,
    vehicleType: null,
    entryTime: null,
  },
  {
    id: "B4",
    zone: "B",
    status: SLOT_STATUSES.AVAILABLE,
    plateNumber: null,
    vehicleType: null,
    entryTime: null,
  },
  {
    id: "B5",
    zone: "B",
    status: SLOT_STATUSES.RESERVED,
    plateNumber: null,
    vehicleType: VEHICLE_TYPES.CAR,
    entryTime: null,
  },
  {
    id: "B6",
    zone: "B",
    status: SLOT_STATUSES.AVAILABLE,
    plateNumber: null,
    vehicleType: null,
    entryTime: null,
  },
  {
    id: "C1",
    zone: "C",
    status: SLOT_STATUSES.AVAILABLE,
    plateNumber: null,
    vehicleType: null,
    entryTime: null,
  },
]);

const initialActivityLogs = Object.freeze([]);

module.exports = {
  initialActivityLogs,
  initialSlots,
};
