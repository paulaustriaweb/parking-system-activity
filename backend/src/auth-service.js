const crypto = require("node:crypto");
const { getDb } = require("./db");

const sessions = new Map();
const HASH_ITERATIONS = 120000;
const HASH_KEY_LENGTH = 32;
const HASH_DIGEST = "sha256";

class AuthError extends Error {
  constructor(code, message, statusCode = 401) {
    super(message);
    this.name = "AuthError";
    this.code = code;
    this.statusCode = statusCode;
  }
}

function hashPassword(password, salt = crypto.randomBytes(16).toString("hex")) {
  const hash = crypto
    .pbkdf2Sync(password, salt, HASH_ITERATIONS, HASH_KEY_LENGTH, HASH_DIGEST)
    .toString("hex");

  return `${salt}:${hash}`;
}

function verifyPassword(password, storedHash) {
  const [salt, hash] = String(storedHash || "").split(":");

  if (!salt || !hash) {
    return false;
  }

  const candidate = hashPassword(password, salt).split(":")[1];
  return crypto.timingSafeEqual(Buffer.from(candidate, "hex"), Buffer.from(hash, "hex"));
}

function getSafeAdmin(admin) {
  return {
    id: admin.id,
    username: admin.username,
  };
}

function seedDefaultAdmin() {
  const db = getDb();
  const existing = db.prepare("SELECT id FROM admins WHERE username = ?").get("admin");

  if (existing) {
    return;
  }

  db.prepare(
    `INSERT INTO admins (username, password_hash)
     VALUES (@username, @passwordHash)`
  ).run({
    username: "admin",
    passwordHash: hashPassword("admin123"),
  });
}

function login({ username, password } = {}) {
  const normalizedUsername = String(username || "").trim();
  const rawPassword = String(password || "");

  if (!normalizedUsername || !rawPassword) {
    throw new AuthError("INVALID_LOGIN", "Username and password are required.", 400);
  }

  const admin = getDb()
    .prepare("SELECT id, username, password_hash FROM admins WHERE username = ?")
    .get(normalizedUsername);

  if (!admin || !verifyPassword(rawPassword, admin.password_hash)) {
    throw new AuthError("INVALID_CREDENTIALS", "Invalid username or password.", 401);
  }

  const token = crypto.randomBytes(32).toString("hex");
  const safeAdmin = getSafeAdmin(admin);

  sessions.set(token, safeAdmin);

  return {
    token,
    admin: safeAdmin,
  };
}

function getTokenFromRequest(req) {
  const header = req.get("authorization") || "";

  if (!header.startsWith("Bearer ")) {
    return "";
  }

  return header.slice(7).trim();
}

function getSessionAdmin(req) {
  const token = getTokenFromRequest(req);

  if (!token) {
    return null;
  }

  return sessions.get(token) || null;
}

function logout(req) {
  const token = getTokenFromRequest(req);

  if (token) {
    sessions.delete(token);
  }

  return { ok: true };
}

function requireAuth(req, res, next) {
  const admin = getSessionAdmin(req);

  if (!admin) {
    res.status(401).json({
      error: "UNAUTHENTICATED",
      message: "Login is required.",
    });
    return;
  }

  req.admin = admin;
  next();
}

module.exports = {
  AuthError,
  getSessionAdmin,
  login,
  logout,
  requireAuth,
  seedDefaultAdmin,
};
