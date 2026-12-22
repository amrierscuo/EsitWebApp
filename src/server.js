const http = require('node:http');
const path = require('node:path');
const express = require('express');
const session = require('express-session');
const { Server } = require('socket.io');
const { hashPassword, isHashed, verifyPassword } = require('./passwords');

const ROOT = path.join(__dirname, '..');
const MAC = /^([0-9A-F]{2}:){5}[0-9A-F]{2}$/;
const MIN_PASSWORD = 8;

function createServer({ store, devices, sessionSecret, cookieSecure = false }) {
  const app = express();
  const server = http.createServer(app);
  const io = new Server(server);
  const view = name => (req, res) => res.sendFile(`${name}.html`, { root: path.join(ROOT, 'views') });

  if (cookieSecure) app.set('trust proxy', 1);
  app.disable('x-powered-by');
  const sessions = session({
    secret: sessionSecret,
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: 'lax', secure: cookieSecure }
  });

  app.use(express.json());
  app.use(express.urlencoded({ extended: false }));
  app.get('/', (req, res) => res.redirect('/login'));
  app.use(express.static(path.join(ROOT, 'public'), { index: false }));
  app.get('/vendor/jquery.js', (req, res) => res.sendFile(require.resolve('jquery/dist/jquery.min.js')));
  app.get('/vendor/chart.js', (req, res) =>
    res.sendFile(path.join(path.dirname(require.resolve('chart.js')), 'chart.umd.min.js')));
  app.use(sessions);

  // --- Controlli di accesso ---
  const requirePage = role => (req, res, next) => {
    if (!req.session.userId || (role && req.session.role !== role)) return res.redirect('/login');
    next();
  };
  const requireApi = role => (req, res, next) => {
    if (!req.session.userId) return res.status(401).json({ errore: 'Accesso richiesto' });
    if (role && req.session.role !== role) return res.status(403).json({ errore: 'Accesso negato' });
    next();
  };
  const isAdmin = sess => sess.role === 'admin';
  const requireId = field => (req, res, next) => {
    const id = Number(req.body?.[field]);
    if (!Number.isInteger(id) || id < 1) return res.status(400).json({ errore: `Valore non valido: ${field}` });
    req.body[field] = id;
    next();
  };
  // Un utente può vedere e comandare solo le stanze che gli sono assegnate.
  const requireRoom = async (req, res, next) => {
    const scheda = req.body?.stanza ?? req.query.scheda;
    const rooms = isAdmin(req.session) ? await store.listRooms() : await store.roomsOfUser(req.session.userId);
    if (!rooms.some(room => room.scheda === scheda)) return res.status(403).json({ errore: 'Stanza non accessibile' });
    req.scheda = scheda;
    next();
  };

  // --- Pagine ---
  app.get('/login', (req, res) => res.sendFile('index.html', { root: path.join(ROOT, 'public') }));
  app.get('/dashboard', requirePage('utente'), view('user_dashboard'));
  app.get('/admin_dashboard', requirePage('admin'), view('admin_dashboard'));
  app.get('/room', requirePage(), view('room'));

  // --- Registrazione, login e logout ---
  app.post('/signinForm', async (req, res) => {
    const nome = text(req.body?.nome);
    const email = text(req.body?.email);
    const { password, confirmpassword } = req.body ?? {};
    if (!nome || !email.includes('@')) return res.redirect('/signin.html?errore=dati');
    if (typeof password !== 'string' || password.length < MIN_PASSWORD) return res.redirect('/signin.html?errore=password');
    if (password !== confirmpassword) return res.redirect('/signin.html?errore=conferma');
    const created = await store.createUser(nome, email, await hashPassword(password));
    res.redirect(created ? '/login?registrato=1' : '/signin.html?errore=email');
  });

  app.post('/loginForm', async (req, res) => {
    const name = text(req.body?.email);
    const password = String(req.body?.password ?? '');
    const accounts = [
      { role: 'admin', find: store.findAdmin, save: store.setAdminPassword, home: '/admin_dashboard' },
      { role: 'utente', find: store.findUserByEmail, save: store.setUserPassword, home: '/dashboard' }
    ];
    for (const { role, find, save, home } of accounts) {
      const account = await find(name);
      if (!account || !(await verifyPassword(password, account.password))) continue;
      if (!isHashed(account.password)) await save(account.id, await hashPassword(password));
      await new Promise((resolve, reject) => req.session.regenerate(err => (err ? reject(err) : resolve())));
      req.session.userId = account.id;
      req.session.role = role;
      return res.redirect(home);
    }
    res.redirect('/login?errore=1');
  });

  app.get('/logout', (req, res, next) => {
    const { id } = req.session;
    req.session.destroy(err => {
      if (err) return next(err);
      io.in(`session:${id}`).disconnectSockets();
      res.redirect('/login');
    });
  });

  // --- API utente ---
  app.get('/api/me', requireApi(), async (req, res) => {
    if (isAdmin(req.session)) return res.json({ role: 'admin' });
    res.json({ role: 'utente', ...(await store.getUser(req.session.userId)) });
  });
  app.get('/api/user_rooms_id', requireApi('utente'), async (req, res) => {
    res.json(await store.roomsOfUser(req.session.userId));
  });
  app.get('/api/history', requireApi(), requireRoom, async (req, res) => {
    res.json(await devices.history(req.scheda, 5));
  });

  // --- API amministratore ---
  const admin = requireApi('admin');
  app.get('/api/list_rooms', admin, async (req, res) => res.json(await store.listRooms()));
  app.get('/api/list_users', admin, async (req, res) => res.json(await store.listUsers()));
  app.post('/api/user_rooms_admin', admin, requireId('id_utente'), async (req, res) => {
    res.json(await store.roomsOfUser(req.body.id_utente));
  });
  app.post('/api/notuser_rooms', admin, requireId('id_utente'), async (req, res) => {
    res.json(await store.roomsNotOfUser(req.body.id_utente));
  });
  app.post('/api/listusers_room', admin, requireId('id_stanza'), async (req, res) => {
    res.json(await store.usersOfRoom(req.body.id_stanza));
  });
  app.post('/api/create_room', admin, async (req, res) => {
    const scheda = text(req.body?.scheda).toUpperCase();
    if (!MAC.test(scheda)) return res.status(400).json({ errore: 'Indirizzo MAC non valido (esempio: 84:F3:EB:76:E9:9B)' });
    const room = await store.createRoom(scheda);
    if (!room) return res.status(409).json({ errore: 'La scheda è già presente' });
    devices.watch(scheda);
    res.status(201).json(room);
  });
  app.post('/api/assign_room', admin, requireId('utenti'), requireId('stanze'), async (req, res) => {
    const assigned = await store.assignRoom(req.body.utenti, req.body.stanze);
    if (!assigned) return res.status(409).json({ errore: 'Stanza già assegnata o inesistente' });
    res.json({ ok: true });
  });
  app.post('/api/disassign_room', admin, requireId('utenti'), requireId('stanze'), async (req, res) => {
    const removed = await store.unassignRoom(req.body.utenti, req.body.stanze);
    if (!removed) return res.status(404).json({ errore: 'Assegnazione non trovata' });
    io.in(`utente:${req.body.utenti}`).socketsLeave(`scheda:${removed.scheda}`);
    res.json({ ok: true });
  });

  // --- Comandi alle schede ---
  const sendCommand = (buildCommand, invalid = 'Comando non valido') => async (req, res) => {
    const command = buildCommand(req.body);
    if (!command) return res.status(400).json({ errore: invalid });
    try {
      await devices.send(req.scheda, command);
    } catch (err) {
      console.error('Invio del comando fallito:', err.message);
      return res.status(502).json({ errore: 'La scheda non è raggiungibile' });
    }
    res.json({ ok: true });
  };
  const oneOf = (...allowed) => body => (allowed.includes(body.selectedOption) ? { message: body.selectedOption } : null);
  app.post('/mqtt/setVent', requireApi(), requireRoom, sendCommand(oneOf('start_fan', 'stop_fan')));
  app.post('/mqtt/setMode', requireApi(), requireRoom, sendCommand(oneOf('auto_fan', 'manu_fan')));
  app.post('/mqtt/setSoglia', requireApi(), requireRoom, sendCommand(thresholdCommand,
    'Inserisci una temperatura tra 0 e 50 °C e un\'umidità tra 0 e 100%'));

  app.use((req, res) => res.status(404).sendFile('error.html', { root: path.join(ROOT, 'public') }));
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    const status = err.status ?? 500;
    if (status >= 500) console.error(err);
    if (req.path.startsWith('/api/') || req.path.startsWith('/mqtt/')) {
      return res.status(status).json({ errore: status >= 500 ? 'Errore del server' : 'Richiesta non valida' });
    }
    res.status(status).sendFile('error.html', { root: path.join(ROOT, 'public') });
  });

  // --- Dati in tempo reale: ogni client riceve solo le stanze a cui ha accesso ---
  io.engine.use(sessions);
  io.use((socket, next) => next(socket.request.session?.userId ? undefined : new Error('Accesso richiesto')));
  io.on('connection', async socket => {
    const sess = socket.request.session;
    socket.join(`session:${socket.request.sessionID}`);
    if (isAdmin(sess)) return socket.join('admin');
    socket.join(`utente:${sess.userId}`);
    try {
      const rooms = await store.roomsOfUser(sess.userId);
      socket.join(rooms.map(room => `scheda:${room.scheda}`));
    } catch (err) {
      console.error(err);
      socket.disconnect();
    }
  });
  for (const type of ['sensori', 'stato']) {
    devices.on(type, (scheda, data) => io.to('admin').to(`scheda:${scheda}`).emit(type, { scheda, ...data }));
  }

  return { server, io };
}

const text = value => (typeof value === 'string' ? value.trim() : '');

function thresholdCommand({ dati }) {
  if (dati?.selezione === 'opzione1') return { message: 'soglia_estiva' };
  if (dati?.selezione === 'opzione2') return { message: 'soglia_invernale' };
  if (dati?.selezione !== 'opzione3') return null;
  const temp = parseNumber(dati.temperatura);
  const hum = parseNumber(dati.umidita);
  // Limiti del sensore DHT11.
  if (!(temp >= 0 && temp <= 50 && hum >= 0 && hum <= 100)) return null;
  return { message: 'soglia_custom', temp, hum };
}

// Accetta anche la virgola decimale; un campo vuoto non vale zero.
const parseNumber = value => (String(value ?? '').trim() === '' ? NaN : Number(String(value).replace(',', '.')));

module.exports = { createServer };
