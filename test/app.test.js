const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { io: connect } = require('socket.io-client');
const { createStore } = require('../src/store');
const { createServer } = require('../src/server');
const { createDemoDatabase } = require('../src/demo');
const { Simulator } = require('../src/devices/simulator');
const { parseMessage } = require('../src/devices/messages');

const ROOM1 = '84:F3:EB:76:E9:9B';
const ROOM2 = '02:00:00:00:00:01';
let db, devices, app, base;

before(async () => {
  db = await createDemoDatabase();
  devices = new Simulator({ intervalMs: 50 });
  const store = createStore(db);
  app = createServer({ store, devices, sessionSecret: 'test' });
  await devices.start((await store.listRooms()).map(room => room.scheda));
  app.server.listen(0, '127.0.0.1');
  await once(app.server, 'listening');
  base = `http://127.0.0.1:${app.server.address().port}`;
});

after(async () => {
  await devices.stop();
  await app.io.close();
  await db.close();
});

function client() {
  let cookie = '';
  const request = async (url, body, form = false) => {
    const response = await fetch(base + url, {
      method: body ? 'POST' : 'GET',
      redirect: 'manual',
      headers: { cookie, 'Content-Type': form ? 'application/x-www-form-urlencoded' : 'application/json' },
      body: body && (form ? new URLSearchParams(body) : JSON.stringify(body))
    });
    const [set] = response.headers.getSetCookie();
    if (set) cookie = set.split(';')[0];
    return response;
  };
  return { request, form: (url, body) => request(url, body, true), cookie: () => cookie };
}

async function login(email, password) {
  const c = client();
  c.home = (await c.form('/loginForm', { email, password })).headers.get('location');
  return c;
}
const admin = () => login('admin', 'admin-demo');
const user = () => login('utente@example.com', 'utente-demo');

test('senza login le pagine rimandano al login e le API rispondono 401', async () => {
  const c = client();
  assert.equal((await c.request('/dashboard')).headers.get('location'), '/login');
  assert.equal((await c.request('/api/list_users')).status, 401);
  assert.equal((await c.request('/mqtt/setVent', { stanza: ROOM1, selectedOption: 'start_fan' })).status, 401);
});

test('login di admin e utente, credenziali sbagliate, logout', async () => {
  assert.equal((await admin()).home, '/admin_dashboard');
  assert.equal((await login('utente@example.com', 'sbagliata')).home, '/login?errore=1');
  const c = await user();
  assert.equal(c.home, '/dashboard');
  await c.request('/logout');
  assert.equal((await c.request('/api/me')).status, 401);
});

test('registrazione: password cifrata, email unica, controlli sui dati', async () => {
  const c = client();
  const data = { nome: 'Anna', email: 'anna@example.com', password: 'password1', confirmpassword: 'password1' };
  assert.equal((await c.form('/signinForm', data)).headers.get('location'), '/login?registrato=1');
  const { rows: [row] } = await db.query('SELECT password FROM utenti WHERE email = $1', [data.email]);
  assert.match(row.password, /^scrypt\$/);
  assert.equal((await c.form('/signinForm', { ...data, email: 'ANNA@example.com' })).headers.get('location'), '/signin.html?errore=email');
  assert.equal((await c.form('/signinForm', { ...data, confirmpassword: 'x' })).headers.get('location'), '/signin.html?errore=conferma');
  assert.equal((await c.form('/signinForm', { ...data, password: 'corta' })).headers.get('location'), '/signin.html?errore=password');
  assert.equal((await login(data.email, data.password)).home, '/dashboard');
});

test('una vecchia password in chiaro funziona e viene convertita al login', async () => {
  await db.query("INSERT INTO utenti (nome, email, password) VALUES ('Vecchio', 'vecchio@example.com', 'in-chiaro')");
  assert.equal((await login('vecchio@example.com', 'in-chiaro')).home, '/dashboard');
  const { rows: [row] } = await db.query("SELECT password FROM utenti WHERE email = 'vecchio@example.com'");
  assert.match(row.password, /^scrypt\$/);
  assert.equal((await login('vecchio@example.com', 'in-chiaro')).home, '/dashboard');
});

test('le API non restituiscono mai le password', async () => {
  const c = await admin();
  assert.doesNotMatch(await (await c.request('/api/list_users')).text(), /password|scrypt/);
  assert.doesNotMatch(await (await (await user()).request('/api/me')).text(), /password|scrypt/);
});

test('un utente accede solo alle proprie stanze e non alle API di amministrazione', async () => {
  const c = await user();
  assert.deepEqual(await (await c.request('/api/user_rooms_id')).json(), [{ id: 1, scheda: ROOM1 }]);
  assert.equal((await c.request('/api/list_users')).status, 403);
  assert.equal((await c.request('/api/user_rooms_admin', { id_utente: 1 })).status, 403);
  assert.equal((await c.request(`/api/history?scheda=${ROOM1}`)).status, 200);
  assert.equal((await c.request(`/api/history?scheda=${ROOM2}`)).status, 403);
  assert.equal((await c.request('/mqtt/setVent', { stanza: ROOM2, selectedOption: 'start_fan' })).status, 403);
});

test('i comandi cambiano lo stato della scheda e quelli non validi sono rifiutati', async () => {
  const c = await user();
  const send = (url, body) => c.request(url, { stanza: ROOM1, ...body }).then(response => response.status);
  const board = devices.boards.get(ROOM1);
  assert.equal(await send('/mqtt/setVent', { selectedOption: 'stop_fan' }), 200);
  assert.deepEqual([board.automatic, board.on], [false, false]);
  assert.equal(await send('/mqtt/setMode', { selectedOption: 'auto_fan' }), 200);
  assert.equal(board.automatic, true);
  assert.equal(await send('/mqtt/setSoglia', { dati: { selezione: 'opzione3', temperatura: '21,5', umidita: '45' } }), 200);
  assert.deepEqual(board.threshold, { soglia: 2, temp: 21.5, hum: 45 });
  assert.equal(await send('/mqtt/setSoglia', { dati: { selezione: 'opzione3', temperatura: '', umidita: '45' } }), 400);
  assert.equal(await send('/mqtt/setSoglia', { dati: { selezione: 'opzione3', temperatura: '99', umidita: '45' } }), 400);
  assert.equal(await send('/mqtt/setVent', { selectedOption: 'altro' }), 400);
});

test('admin: crea, assegna e rimuove una stanza', async () => {
  const c = await admin();
  const status = (url, body) => c.request(url, body).then(response => response.status);
  assert.equal(await status('/api/create_room', { scheda: '<img src=x>' }), 400);
  const response = await c.request('/api/create_room', { scheda: 'aa:bb:cc:dd:ee:ff' });
  assert.equal(response.status, 201);
  const room = await response.json();
  assert.equal(room.scheda, 'AA:BB:CC:DD:EE:FF');
  assert.equal(await status('/api/create_room', { scheda: 'AA:BB:CC:DD:EE:FF' }), 409);
  const pair = { utenti: 1, stanze: room.id };
  assert.equal(await status('/api/assign_room', pair), 200);
  assert.equal(await status('/api/assign_room', pair), 409);
  assert.equal(await status('/api/assign_room', { utenti: '', stanze: room.id }), 400);
  assert.deepEqual(await (await c.request('/api/listusers_room', { id_stanza: room.id })).json(), [{ id: 1, nome: 'Utente Demo' }]);
  assert.equal(await status('/api/disassign_room', pair), 200);
  assert.equal(await status('/api/disassign_room', pair), 404);
});

test('tempo reale: serve il login e arrivano solo le proprie stanze', async () => {
  const open = cookie => connect(base, { extraHeaders: { cookie }, reconnection: false, forceNew: true });
  const anonymous = open('');
  const [error] = await once(anonymous, 'connect_error');
  assert.equal(error.message, 'Accesso richiesto');

  const c = await user();
  const socket = open(c.cookie());
  const seen = [];
  socket.on('sensori', message => seen.push(message.scheda));
  await once(socket, 'sensori');
  await new Promise(resolve => setTimeout(resolve, 200));
  assert.deepEqual([...new Set(seen)], [ROOM1]);
  const closed = once(socket, 'disconnect');
  await c.request('/logout');
  await closed;
});

test('messaggi MQTT delle schede', () => {
  const topic = channel => `$aws/things/${ROOM1}/shadow/name/${channel}`;
  assert.deepEqual(parseMessage(topic('sensors'), '{"timestamp":"1","reported":"24.50C°55.00%"}'),
    { type: 'sensori', scheda: ROOM1, data: { temperatura: 24.5, umidita: 55 } });
  assert.deepEqual(parseMessage(topic('alerts'), '{"automatic":"false","on":"true","soglia":1}'),
    { type: 'stato', scheda: ROOM1, data: { automatic: false, on: true, soglia: 1 } });
  assert.equal(parseMessage(topic('alerts'), '{"message":"start_fan"}'), null);
  assert.equal(parseMessage(topic('sensors'), 'non json'), null);
});

test('le pagine e le librerie si caricano', async () => {
  const c = await admin();
  for (const url of ['/login', '/signin.html', '/admin_dashboard', '/room', '/vendor/jquery.js', '/vendor/chart.js', '/socket.io/socket.io.js']) {
    assert.equal((await c.request(url)).status, 200, url);
  }
  assert.equal((await c.request('/non-esiste')).status, 404);
});
