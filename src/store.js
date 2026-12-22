// Query sul database. `db` è un Pool di pg oppure, nella demo, un'istanza PGlite.
function createStore(db) {
  const all = async (sql, params) => (await db.query(sql, params)).rows;
  const one = async (sql, params) => (await all(sql, params))[0];

  // Restituisce undefined se la riga esiste già.
  async function insertUnique(sql, params) {
    try {
      return await one(sql, params);
    } catch (err) {
      if (err.code === '23505') return undefined;
      throw err;
    }
  }

  return {
    findAdmin: username => one('SELECT * FROM admin WHERE username = $1', [username]),
    findUserByEmail: email => one('SELECT * FROM utenti WHERE lower(email) = lower($1)', [email]),
    getUser: id => one('SELECT id, nome, email FROM utenti WHERE id = $1', [id]),
    listUsers: () => all('SELECT id, nome, email FROM utenti ORDER BY nome, id'),
    createUser: (nome, email, password) => insertUnique(
      `INSERT INTO utenti (nome, email, password)
       SELECT $1::text, $2::text, $3::text
       WHERE NOT EXISTS (SELECT 1 FROM utenti WHERE lower(email) = lower($2::text))
       RETURNING id`, [nome, email, password]),
    setAdminPassword: (id, password) => db.query('UPDATE admin SET password = $2 WHERE id = $1', [id, password]),
    setUserPassword: (id, password) => db.query('UPDATE utenti SET password = $2 WHERE id = $1', [id, password]),

    listRooms: () => all('SELECT id, scheda FROM stanze ORDER BY id'),
    createRoom: scheda => insertUnique(
      `INSERT INTO stanze (scheda) SELECT $1::text
       WHERE NOT EXISTS (SELECT 1 FROM stanze WHERE scheda = $1::text)
       RETURNING id, scheda`, [scheda]),
    roomsOfUser: userId => all(
      `SELECT s.id, s.scheda FROM stanze s JOIN stanze_utenti su ON su.id_stanza = s.id
       WHERE su.id_utente = $1 ORDER BY s.id`, [userId]),
    roomsNotOfUser: userId => all(
      `SELECT id, scheda FROM stanze
       WHERE id NOT IN (SELECT id_stanza FROM stanze_utenti WHERE id_utente = $1) ORDER BY id`, [userId]),
    usersOfRoom: roomId => all(
      `SELECT u.id, u.nome FROM utenti u JOIN stanze_utenti su ON su.id_utente = u.id
       WHERE su.id_stanza = $1 ORDER BY u.nome`, [roomId]),
    assignRoom: (userId, roomId) => insertUnique(
      `INSERT INTO stanze_utenti (id_utente, id_stanza)
       SELECT u.id, s.id FROM utenti u, stanze s
       WHERE u.id = $1 AND s.id = $2 AND NOT EXISTS
         (SELECT 1 FROM stanze_utenti WHERE id_utente = $1 AND id_stanza = $2)
       RETURNING id_stanza`, [userId, roomId]),
    unassignRoom: (userId, roomId) => one(
      `DELETE FROM stanze_utenti su USING stanze s
       WHERE su.id_stanza = s.id AND su.id_utente = $1 AND su.id_stanza = $2
       RETURNING s.scheda`, [userId, roomId])
  };
}

module.exports = { createStore };
