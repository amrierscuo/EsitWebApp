const crypto = require('node:crypto');
const { createStore } = require('./src/store');
const { createServer } = require('./src/server');

const REQUIRED = ['SESSION_SECRET', 'PGHOST', 'PGDATABASE', 'PGUSER', 'PGPASSWORD',
  'AWS_IOT_ENDPOINT', 'AWS_IOT_KEY', 'AWS_IOT_CERT', 'AWS_IOT_CA', 'AWS_REGION'];

async function main() {
  const demo = process.argv.includes('--demo');
  const { env } = process;
  let db, devices;

  if (demo) {
    const { createDemoDatabase } = require('./src/demo');
    const { Simulator } = require('./src/devices/simulator');
    db = await createDemoDatabase();
    devices = new Simulator();
  } else {
    const missing = REQUIRED.filter(name => !env[name]);
    if (missing.length) {
      throw new Error(`Configurazione incompleta, mancano: ${missing.join(', ')}.\n` +
        'Compila il file .env (vedi .env.example) oppure prova la demo con: npm run demo');
    }
    const { Pool } = require('pg');
    const { AwsDevices } = require('./src/devices/aws');
    db = new Pool();
    db.on('error', err => console.error('Errore del database:', err.message));
    devices = new AwsDevices(env);
  }

  const store = createStore(db);
  const { server } = createServer({
    store,
    devices,
    sessionSecret: demo ? crypto.randomBytes(32).toString('hex') : env.SESSION_SECRET,
    cookieSecure: !demo && env.COOKIE_SECURE === '1'
  });
  await devices.start((await store.listRooms()).map(room => room.scheda));

  const port = Number(env.PORT) || 5000;
  // La demo ha password note, quindi risponde solo su questo computer.
  server.listen(port, demo ? '127.0.0.1' : undefined, () => {
    console.log(`Server${demo ? ' demo' : ''} su http://localhost:${port}`);
  });
}

main().catch(err => {
  console.error(err.message);
  process.exit(1);
});
