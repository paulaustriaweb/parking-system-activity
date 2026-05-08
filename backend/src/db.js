const fs = require("node:fs");
const path = require("node:path");
const Database = require("better-sqlite3");

const databaseDir = path.join(__dirname, "..", "data");
const databasePath = process.env.DATABASE_PATH || path.join(databaseDir, "parkflow.sqlite");
const schemaPath = path.join(__dirname, "schema.sql");

let connection;

function ensureDatabaseDir() {
  fs.mkdirSync(databaseDir, { recursive: true });
}

function applySchema(db) {
  const schema = fs.readFileSync(schemaPath, "utf8");
  db.exec(schema);
}

function getDb() {
  if (connection) {
    return connection;
  }

  ensureDatabaseDir();

  connection = new Database(databasePath);
  connection.pragma("foreign_keys = ON");
  connection.pragma("journal_mode = WAL");

  applySchema(connection);

  return connection;
}

function closeDb() {
  if (!connection) {
    return;
  }

  connection.close();
  connection = null;
}

module.exports = {
  closeDb,
  databasePath,
  getDb,
};
