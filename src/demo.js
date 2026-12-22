const fs = require('node:fs');
const path = require('node:path');
const { hashPassword } = require('./passwords');

// Database Postgres in memoria con dati finti: sparisce quando il server si ferma.
async function createDemoDatabase() {
  const { PGlite } = await import('@electric-sql/pglite');
  const db = new PGlite();
  await db.exec(fs.readFileSync(path.join(__dirname, '..', 'schema.sql'), 'utf8'));
  await db.query('INSERT INTO admin (username, password) VALUES ($1, $2)', ['admin', await hashPassword('admin-demo')]);
  await db.query('INSERT INTO utenti (nome, email, password) VALUES ($1, $2, $3)',
    ['Utente Demo', 'utente@example.com', await hashPassword('utente-demo')]);
  await db.query("INSERT INTO stanze (scheda) VALUES ('84:F3:EB:76:E9:9B'), ('02:00:00:00:00:01')");
  await db.query('INSERT INTO stanze_utenti (id_utente, id_stanza) VALUES (1, 1)');
  return db;
}

module.exports = { createDemoDatabase };
