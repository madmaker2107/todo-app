const fs = require('fs');
const path = require('path');

const USING_PG = Boolean(process.env.DATABASE_URL);

if (!USING_PG) {
  // SQLite path (local/dev)
  const sqlite3 = require('sqlite3').verbose();
  const dataDir = path.join(__dirname, 'data');
  fs.mkdirSync(dataDir, { recursive: true });
  const dbPath = path.join(dataDir, 'app.sqlite');
  const db = new sqlite3.Database(dbPath);

  function initDb() {
    return new Promise((resolve, reject) => {
      db.serialize(() => {
        db.run(`
          CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            email TEXT NOT NULL UNIQUE,
            password_hash TEXT NOT NULL,
            created_at TEXT NOT NULL DEFAULT (datetime('now'))
          );
        `);

        db.run(`
          CREATE TABLE IF NOT EXISTS tasks (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            title TEXT NOT NULL,
            completed INTEGER NOT NULL DEFAULT 0,
            priority TEXT NOT NULL DEFAULT 'medium',
            due_date TEXT,
            created_at TEXT NOT NULL DEFAULT (datetime('now')),
            updated_at TEXT NOT NULL DEFAULT (datetime('now')),
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
          );
        `);

        db.run(`CREATE INDEX IF NOT EXISTS idx_tasks_user_id ON tasks(user_id);`);
        db.run(`CREATE INDEX IF NOT EXISTS idx_tasks_user_completed ON tasks(user_id, completed);`);
        db.run(`CREATE INDEX IF NOT EXISTS idx_tasks_user_due_date ON tasks(user_id, due_date);`, (err) => {
          if (err) reject(err);
          else resolve();
        });
      });
    });
  }

  // sqlite prepare wrapper
  function prepare(sql) {
    return {
      get: (...params) => {
        return new Promise((resolve, reject) => {
          db.get(sql, params, (err, row) => {
            if (err) reject(err);
            else resolve(row);
          });
        });
      },
      all: (...params) => {
        return new Promise((resolve, reject) => {
          db.all(sql, params, (err, rows) => {
            if (err) reject(err);
            else resolve(rows);
          });
        });
      },
      run: (...params) => {
        return new Promise((resolve, reject) => {
          db.run(sql, params, function(err) {
            if (err) reject(err);
            else resolve({ lastInsertRowid: this.lastID, changes: this.changes });
          });
        });
      }
    };
  }

  module.exports = { db, initDb, prepare } = { db, initDb, prepare };

} else {
  // Postgres path (production / Render)
  const { Pool } = require('pg');
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: (process.env.NODE_ENV === 'production') ? { rejectUnauthorized: false } : false });

  async function initDb() {
    // Create tables with Postgres-friendly SQL
    await pool.query(`
      CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        created_at TIMESTAMP NOT NULL DEFAULT NOW()
      );
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS tasks (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        completed INTEGER NOT NULL DEFAULT 0,
        priority TEXT NOT NULL DEFAULT 'medium',
        due_date TEXT,
        created_at TIMESTAMP NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMP NOT NULL DEFAULT NOW()
      );
    `);

    await pool.query(`CREATE INDEX IF NOT EXISTS idx_tasks_user_id ON tasks(user_id);`);
    await pool.query(`CREATE INDEX IF NOT EXISTS idx_tasks_user_completed ON tasks(user_id, completed);`);
    await pool.query(`CREATE INDEX IF NOT EXISTS idx_tasks_user_due_date ON tasks(user_id, due_date);`);
  }

  // Convert SQL with ? placeholders to $1, $2... and adapt datetime('now') -> NOW()
  function toPg(sql) {
    let i = 0;
    const converted = sql.replace(/\?/g, () => `\$${++i}`).replace(/datetime\('now'\)/gi, 'NOW()');
    return converted;
  }

  function prepare(sql) {
    const isInsert = /^\s*insert\b/i.test(sql);
    return {
      get: async (...params) => {
        const q = toPg(sql);
        const res = await pool.query(q, params);
        return res.rows[0] || null;
      },
      all: async (...params) => {
        const q = toPg(sql);
        const res = await pool.query(q, params);
        return res.rows || [];
      },
      run: async (...params) => {
        let q = toPg(sql);
        if (isInsert && !/returning\b/i.test(q)) {
          q = q + ' RETURNING id';
        }
        const res = await pool.query(q, params);
        return { lastInsertRowid: res.rows && res.rows[0] ? res.rows[0].id : null, changes: res.rowCount };
      }
    };
  }

  module.exports = { db: pool, initDb, prepare };

}
