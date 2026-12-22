const crypto = require('node:crypto');
const { promisify } = require('node:util');

const scrypt = promisify(crypto.scrypt);
const PREFIX = 'scrypt$';

async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = await scrypt(password, salt, 32);
  return `${PREFIX}${salt.toString('hex')}$${hash.toString('hex')}`;
}

function isHashed(stored) {
  return stored.startsWith(PREFIX);
}

async function verifyPassword(password, stored) {
  // Le prime versioni salvavano la password in chiaro: al login viene poi convertita.
  if (!isHashed(stored)) return password === stored;
  const [, salt, hash] = stored.split('$');
  const actual = await scrypt(password, Buffer.from(salt, 'hex'), 32);
  return crypto.timingSafeEqual(actual, Buffer.from(hash, 'hex'));
}

module.exports = { hashPassword, isHashed, verifyPassword };
