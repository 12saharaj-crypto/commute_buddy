require('dotenv').config();

const crypto = require('crypto');
const path = require('path');
const { promisify } = require('util');
const cors = require('cors');
const express = require('express');
const pool = require('./db');

const scrypt = promisify(crypto.scrypt);
const app = express();
const PORT = Number(process.env.PORT) || 3000;
const COLLEGE_EMAIL_PATTERN = /^[^\s@]+@college\.edu\.in$/i;
const RIDE_MODES = ['Auto Pool', 'Cab Share', 'Two-Wheeler', 'Car'];

app.use(cors());
app.use(express.json({ limit: '100kb' }));
app.use(express.static(path.join(__dirname, 'public')));

function isValidPhone(phone) {
  return typeof phone === 'string' && /^\+?[0-9]{10,15}$/.test(phone);
}

function publicUser(user) {
  return {
    id: user.id,
    name: user.name,
    college_email: user.college_email,
    whatsapp_phone: user.whatsapp_phone
  };
}

async function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const key = await scrypt(password, salt, 64);
  return `${salt}:${key.toString('hex')}`;
}

async function verifyPassword(password, storedHash) {
  const [salt, keyHex] = String(storedHash).split(':');
  if (!salt || !keyHex || !/^[a-f0-9]{128}$/i.test(keyHex)) return false;

  const actualKey = await scrypt(password, salt, 64);
  const expectedKey = Buffer.from(keyHex, 'hex');
  return expectedKey.length === actualKey.length &&
    crypto.timingSafeEqual(actualKey, expectedKey);
}

function handleDatabaseError(error, res) {
  console.error(error);
  if (error.code === 'ER_DUP_ENTRY') {
    return res.status(409).json({ error: 'A record with that email already exists.' });
  }
  return res.status(500).json({ error: 'A database error occurred.' });
}

app.post('/api/auth/register', async (req, res) => {
  const { name, college_email, whatsapp_phone, password } = req.body || {};
  if (
    typeof name !== 'string' || !name.trim() || name.trim().length > 100 ||
    typeof college_email !== 'string' || !COLLEGE_EMAIL_PATTERN.test(college_email) ||
    !isValidPhone(whatsapp_phone) ||
    typeof password !== 'string' || password.length < 8 || password.length > 128
  ) {
    return res.status(400).json({
      error: 'Provide a name, @college.edu.in email, valid WhatsApp number, and password of at least 8 characters.'
    });
  }

  try {
    const password_hash = await hashPassword(password);
    const [result] = await pool.execute(
      'INSERT INTO users (name, college_email, whatsapp_phone, password_hash) VALUES (?, ?, ?, ?)',
      [name.trim(), college_email.trim().toLowerCase(), whatsapp_phone, password_hash]
    );
    const [users] = await pool.execute(
      'SELECT id, name, college_email, whatsapp_phone FROM users WHERE id = ?',
      [result.insertId]
    );
    return res.status(201).json({ user: publicUser(users[0]) });
  } catch (error) {
    return handleDatabaseError(error, res);
  }
});

app.post('/api/auth/login', async (req, res) => {
  const { college_email, password } = req.body || {};
  if (
    typeof college_email !== 'string' || !COLLEGE_EMAIL_PATTERN.test(college_email) ||
    typeof password !== 'string' || !password
  ) {
    return res.status(400).json({ error: 'Provide a valid @college.edu.in email and password.' });
  }

  try {
    const [users] = await pool.execute(
      'SELECT id, name, college_email, whatsapp_phone, password_hash FROM users WHERE college_email = ?',
      [college_email.trim().toLowerCase()]
    );
    if (!users.length || !(await verifyPassword(password, users[0].password_hash))) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }
    return res.json({ user: publicUser(users[0]) });
  } catch (error) {
    return handleDatabaseError(error, res);
  }
});

app.get('/api/rides', async (req, res) => {
  const { origin_hub, mode, time } = req.query;
  if (mode && !RIDE_MODES.includes(mode)) {
    return res.status(400).json({ error: 'Unsupported ride mode.' });
  }

  const conditions = ["r.status = 'ACTIVE'"];
  const params = [];
  if (origin_hub) {
    conditions.push('r.origin_hub = ?');
    params.push(origin_hub);
  }
  if (mode) {
    conditions.push('r.mode = ?');
    params.push(mode);
  }
  if (time) {
    const timeRanges = {
      morning: ['05:00:00', '12:00:00'],
      afternoon: ['12:00:00', '17:00:00'],
      evening: ['17:00:00', '22:00:00']
    };
    const range = timeRanges[String(time).toLowerCase()];
    if (range) {
      conditions.push('r.departure_time >= ? AND r.departure_time < ?');
      params.push(...range);
    } else if (/^\d{2}:\d{2}$/.test(time)) {
      conditions.push("TIME_FORMAT(r.departure_time, '%H:%i') = ?");
      params.push(time);
    } else {
      return res.status(400).json({ error: 'Time must be morning, afternoon, evening, or HH:MM.' });
    }
  }

  try {
    const [rides] = await pool.execute(
      `SELECT r.id, r.creator_user_id, r.origin_hub, r.destination, r.departure_time,
              r.days, r.mode, r.available_seats, r.estimated_cost_per_seat, r.notes,
              r.status, r.created_at, u.name AS creator_name, u.whatsapp_phone
       FROM rides r
       JOIN users u ON u.id = r.creator_user_id
       WHERE ${conditions.join(' AND ')}
       ORDER BY r.departure_time ASC`,
      params
    );
    return res.json({ rides });
  } catch (error) {
    return handleDatabaseError(error, res);
  }
});

app.post('/api/rides', async (req, res) => {
  const {
    creator_user_id, origin_hub, destination = 'Campus Main Gate', departure_time,
    days, mode, available_seats, estimated_cost_per_seat, notes = ''
  } = req.body || {};

  if (
    !Number.isInteger(Number(creator_user_id)) || Number(creator_user_id) < 1 ||
    typeof origin_hub !== 'string' || !origin_hub.trim() || origin_hub.trim().length > 120 ||
    typeof destination !== 'string' || !destination.trim() || destination.trim().length > 160 ||
    typeof departure_time !== 'string' || !/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(departure_time) ||
    typeof days !== 'string' || !days.trim() || days.trim().length > 80 ||
    !RIDE_MODES.includes(mode) ||
    !Number.isInteger(Number(available_seats)) || Number(available_seats) < 1 || Number(available_seats) > 6 ||
    !Number.isFinite(Number(estimated_cost_per_seat)) || Number(estimated_cost_per_seat) < 0 ||
    typeof notes !== 'string' || notes.length > 500
  ) {
    return res.status(400).json({ error: 'Ride details are invalid.' });
  }

  try {
    const [result] = await pool.execute(
      `INSERT INTO rides
        (creator_user_id, origin_hub, destination, departure_time, days, mode,
         available_seats, estimated_cost_per_seat, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        Number(creator_user_id), origin_hub.trim(), destination.trim(), departure_time,
        days.trim(), mode, Number(available_seats), Number(estimated_cost_per_seat), notes.trim()
      ]
    );
    const [rides] = await pool.execute(
      `SELECT r.*, u.name AS creator_name, u.whatsapp_phone
       FROM rides r JOIN users u ON u.id = r.creator_user_id WHERE r.id = ?`,
      [result.insertId]
    );
    return res.status(201).json({ ride: rides[0] });
  } catch (error) {
    return handleDatabaseError(error, res);
  }
});

app.patch('/api/rides/:id/accept-seat', async (req, res) => {
  const rideId = Number(req.params.id);
  if (!Number.isInteger(rideId) || rideId < 1) {
    return res.status(400).json({ error: 'Invalid ride id.' });
  }

  try {
    const [result] = await pool.execute(
      `UPDATE rides
       SET status = CASE WHEN available_seats = 1 THEN 'FULL' ELSE status END,
           available_seats = available_seats - 1
       WHERE id = ? AND status = 'ACTIVE' AND available_seats > 0`,
      [rideId]
    );
    if (!result.affectedRows) {
      const [rides] = await pool.execute('SELECT status, available_seats FROM rides WHERE id = ?', [rideId]);
      if (!rides.length) return res.status(404).json({ error: 'Ride not found.' });
      return res.status(409).json({ error: 'No seats are available for this ride.', ride: rides[0] });
    }
    const [rides] = await pool.execute('SELECT * FROM rides WHERE id = ?', [rideId]);
    return res.json({ ride: rides[0] });
  } catch (error) {
    return handleDatabaseError(error, res);
  }
});

app.get('/api/rides/my/:userId', async (req, res) => {
  const userId = Number(req.params.userId);
  if (!Number.isInteger(userId) || userId < 1) {
    return res.status(400).json({ error: 'Invalid user id.' });
  }

  try {
    const [rides] = await pool.execute(
      'SELECT * FROM rides WHERE creator_user_id = ? ORDER BY created_at DESC',
      [userId]
    );
    return res.json({ rides });
  } catch (error) {
    return handleDatabaseError(error, res);
  }
});

app.patch('/api/rides/:id/status', async (req, res) => {
  const rideId = Number(req.params.id);
  const { userId, status } = req.body || {};
  if (
    !Number.isInteger(rideId) || rideId < 1 ||
    !Number.isInteger(Number(userId)) || Number(userId) < 1 ||
    !['FULL', 'CANCELLED'].includes(status)
  ) {
    return res.status(400).json({ error: 'Provide a valid ride id, creator userId, and FULL or CANCELLED status.' });
  }

  try {
    const [result] = await pool.execute(
      'UPDATE rides SET status = ? WHERE id = ? AND creator_user_id = ?',
      [status, rideId, Number(userId)]
    );
    if (!result.affectedRows) {
      const [rides] = await pool.execute(
        'SELECT id FROM rides WHERE id = ? AND creator_user_id = ?',
        [rideId, Number(userId)]
      );
      if (!rides.length) return res.status(404).json({ error: 'Ride not found for this creator.' });
    }
    const [rides] = await pool.execute('SELECT * FROM rides WHERE id = ?', [rideId]);
    return res.json({ ride: rides[0] });
  } catch (error) {
    return handleDatabaseError(error, res);
  }
});

app.use((error, req, res, next) => {
  if (error instanceof SyntaxError && error.status === 400 && 'body' in error) {
    return res.status(400).json({ error: 'Request body must be valid JSON.' });
  }
  console.error(error);
  return res.status(500).json({ error: 'An unexpected server error occurred.' });
});

app.listen(PORT, () => {
  console.log(`CommuteBuddy API listening on port ${PORT}`);
});
