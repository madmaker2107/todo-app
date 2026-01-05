const express = require('express');
const session = require('express-session');
const SQLiteStore = require('connect-sqlite3')(session);
const path = require('path');
const helmet = require('helmet');
const crypto = require('crypto');
const rateLimit = require('express-rate-limit');
const bcrypt = require('bcryptjs');
const { db, initDb, prepare } = require('./db');

initDb().then(() => {
  console.log('Database initialized successfully');
}).catch(err => {
  console.error('Database initialization failed:', err);
  process.exit(1);
});

const app = express();

const isProd = process.env.NODE_ENV === 'production';
if (isProd && !process.env.SESSION_SECRET) {
  throw new Error('SESSION_SECRET is required in production.');
}

app.set('trust proxy', 1);

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.urlencoded({ extended: false }));
app.use(express.json());
app.use(
  session({
    store: new SQLiteStore({ db: 'sessions.sqlite', dir: path.join(__dirname, 'data') }),
    secret: process.env.SESSION_SECRET || 'dev-secret-change-me',
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: isProd,
      maxAge: 1000 * 60 * 60 * 24 * 14
    }
  })
);

app.use(express.static(path.join(__dirname, 'public')));

app.use((req, res, next) => {
  if (!req.session) return next();
  if (!req.session.csrfToken) {
    req.session.csrfToken = crypto.randomBytes(32).toString('hex');
  }
  res.locals.csrfToken = req.session.csrfToken;
  return next();
});

function csrfGuard(req, res, next) {
  const m = String(req.method || '').toUpperCase();
  if (m === 'GET' || m === 'HEAD' || m === 'OPTIONS') return next();

  const token =
    req.get('x-csrf-token') ||
    (req.body && req.body._csrf) ||
    (req.query && req.query._csrf);

  if (req.session && token && token === req.session.csrfToken) return next();

  const wantsJson =
    String(req.headers.accept || '').includes('application/json') ||
    String(req.headers['content-type'] || '').includes('application/json') ||
    String(req.path || '').startsWith('/api/');

  if (wantsJson) return res.status(403).json({ error: 'Invalid CSRF token.' });
  setFlash(req, 'notice', 'Your session expired. Please try again.');
  return res.redirect('/auth?mode=login');
}

app.use(csrfGuard);

const authLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: (req, res) => {
    const wantsJson =
      String(req.headers.accept || '').includes('application/json') ||
      String(req.headers['content-type'] || '').includes('application/json');

    if (wantsJson) {
      return res.status(429).json({ error: 'Too many attempts. Please try again later.' });
    }

    setFlash(req, 'notice', 'Too many attempts. Please try again later.');
    return res.redirect('/auth?mode=login');
  }
});

function setFlash(req, key, value) {
  req.session.flash = req.session.flash || {};
  req.session.flash[key] = value;
}

function consumeFlash(req, key, fallback) {
  const flash = req.session.flash || {};
  const val = Object.prototype.hasOwnProperty.call(flash, key) ? flash[key] : fallback;
  if (Object.prototype.hasOwnProperty.call(flash, key)) {
    delete flash[key];
    req.session.flash = flash;
  }
  return val;
}

function requireAuth(req, res, next) {
  if (req.session.userId) return next();
  return res.redirect('/auth?mode=login');
}

async function currentUser(req) {
  if (!req.session.userId) return null;
  const row = await prepare('SELECT id, name, email, created_at FROM users WHERE id = ?')
    .get(req.session.userId);
  return row || null;
}

app.get('/', (req, res) => {
  if (req.session.userId) return res.redirect('/app');
  return res.redirect('/auth?mode=login');
});

app.get('/auth', (req, res) => {
  const mode = req.query.mode === 'signup' ? 'signup' : 'login';
  const errors = consumeFlash(req, 'errors', {});
  const values = consumeFlash(req, 'values', {});
  const notice = req.query.logged_out === '1' ? 'Logged out.' : consumeFlash(req, 'notice', null);
  res.render('auth', { mode, errors, values, notice, csrfToken: req.session.csrfToken });
});

app.post('/auth/signup', authLimiter, async (req, res) => {
  const name = String(req.body.name || '').trim();
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');

  const errors = {};
  if (name.length < 2) errors.name = 'Please enter your name.';
  if (!/^\S+@\S+\.\S+$/.test(email)) errors.email = 'Please enter a valid email.';
  if (password.length < 8) errors.password = 'Password must be at least 8 characters.';

  const existing = email
    ? await prepare('SELECT id FROM users WHERE email = ?').get(email)
    : null;
  if (existing) errors.email = 'An account with this email already exists.';

  if (Object.keys(errors).length) {
    setFlash(req, 'errors', errors);
    setFlash(req, 'values', { name, email });
    return res.redirect('/auth?mode=signup');
  }

  const passwordHash = await bcrypt.hash(password, 12);
  const info = await prepare('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)')
    .run(name, email, passwordHash);

  req.session.userId = info.lastInsertRowid;
  return res.redirect('/app');
});

app.post('/auth/login', authLimiter, async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');

  const errors = {};
  if (!/^\S+@\S+\.\S+$/.test(email)) errors.email = 'Please enter a valid email.';
  if (!password) errors.password = 'Please enter your password.';

  const user = email
    ? await prepare('SELECT id, password_hash FROM users WHERE email = ?').get(email)
    : null;

  if (!user) {
    errors.email = 'No account found for this email.';
  } else {
    const ok = await bcrypt.compare(password, user.password_hash);
    if (!ok) errors.password = 'Incorrect password.';
  }

  if (Object.keys(errors).length) {
    setFlash(req, 'errors', errors);
    setFlash(req, 'values', { email });
    return res.redirect('/auth?mode=login');
  }

  req.session.userId = user.id;
  return res.redirect('/app');
});

app.post('/auth/logout', (req, res) => {
  const wantsJson = String(req.headers.accept || '').includes('application/json');
  req.session.destroy(() => {
    if (wantsJson) return res.json({ ok: true });
    return res.redirect('/auth?mode=login&logged_out=1');
  });
});

app.get('/app', requireAuth, async (req, res) => {
  const user = await currentUser(req);
  const tasks = await prepare(
    "SELECT id, title, completed, priority, due_date as dueDate, created_at as createdAt, updated_at as updatedAt FROM tasks WHERE user_id = ? ORDER BY created_at DESC"
  )
    .all(req.session.userId);

  res.render('app', { user, tasks, csrfToken: req.session.csrfToken });
});

app.get('/api/me', requireAuth, async (req, res) => {
  const user = await currentUser(req);
  res.json({ user });
});

app.get('/api/tasks', requireAuth, async (req, res) => {
  const tasks = await prepare(
    "SELECT id, title, completed, priority, due_date as dueDate, created_at as createdAt, updated_at as updatedAt FROM tasks WHERE user_id = ? ORDER BY created_at DESC"
  )
    .all(req.session.userId);
  res.json({ tasks });
});

app.post('/api/tasks', requireAuth, async (req, res) => {
  const title = String(req.body.title || '').trim();
  const priority = ['low', 'medium', 'high'].includes(String(req.body.priority))
    ? String(req.body.priority)
    : 'medium';
  const dueDateRaw = req.body.dueDate ? String(req.body.dueDate) : null;
  const dueDate = dueDateRaw && /^\d{4}-\d{2}-\d{2}$/.test(dueDateRaw) ? dueDateRaw : null;

  if (!title) return res.status(400).json({ error: 'Title is required.' });
  if (title.length > 200) return res.status(400).json({ error: 'Title is too long.' });

  const info = await prepare(
    "INSERT INTO tasks (user_id, title, priority, due_date, updated_at) VALUES (?, ?, ?, ?, datetime('now'))"
  )
    .run(req.session.userId, title, priority, dueDate);

  const task = await prepare(
    "SELECT id, title, completed, priority, due_date as dueDate, created_at as createdAt, updated_at as updatedAt FROM tasks WHERE id = ?"
  )
    .get(info.lastInsertRowid);

  res.status(201).json({ task });
});

app.patch('/api/tasks/:id', requireAuth, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) return res.status(400).json({ error: 'Invalid task id.' });

  const existing = await prepare('SELECT id FROM tasks WHERE id = ? AND user_id = ?')
    .get(id, req.session.userId);
  if (!existing) return res.status(404).json({ error: 'Task not found.' });

  const fields = {};
  if (req.body.title !== undefined) {
    const title = String(req.body.title || '').trim();
    if (!title) return res.status(400).json({ error: 'Title is required.' });
    if (title.length > 200) return res.status(400).json({ error: 'Title is too long.' });
    fields.title = title;
  }

  if (req.body.completed !== undefined) {
    fields.completed = req.body.completed ? 1 : 0;
  }

  if (req.body.priority !== undefined) {
    const priority = String(req.body.priority);
    if (!['low', 'medium', 'high'].includes(priority)) {
      return res.status(400).json({ error: 'Invalid priority.' });
    }
    fields.priority = priority;
  }

  if (req.body.dueDate !== undefined) {
    const dueDateRaw = req.body.dueDate ? String(req.body.dueDate) : null;
    const dueDate = dueDateRaw && /^\d{4}-\d{2}-\d{2}$/.test(dueDateRaw) ? dueDateRaw : null;
    fields.due_date = dueDate;
  }

  const sets = [];
  const values = [];
  for (const [k, v] of Object.entries(fields)) {
    sets.push(`${k} = ?`);
    values.push(v);
  }

  if (!sets.length) return res.status(400).json({ error: 'No fields to update.' });

  sets.push('updated_at = datetime(\'now\')');

  await prepare(`UPDATE tasks SET ${sets.join(', ')} WHERE id = ? AND user_id = ?`).run(
    ...values,
    id,
    req.session.userId
  );

  const task = await prepare(
    "SELECT id, title, completed, priority, due_date as dueDate, created_at as createdAt, updated_at as updatedAt FROM tasks WHERE id = ?"
  )
    .get(id);

  res.json({ task });
});

app.delete('/api/tasks/:id', requireAuth, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) return res.status(400).json({ error: 'Invalid task id.' });

  const info = await prepare('DELETE FROM tasks WHERE id = ? AND user_id = ?')
    .run(id, req.session.userId);

  if (!info.changes) return res.status(404).json({ error: 'Task not found.' });
  res.json({ ok: true });
});

const port = Number(process.env.PORT || 3000);
app.listen(port, () => {
  process.stdout.write(`Server running on http://localhost:${port}\n`);
});
