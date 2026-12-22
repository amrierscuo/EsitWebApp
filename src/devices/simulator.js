const { EventEmitter } = require('node:events');

const THRESHOLDS = {
  soglia_estiva: { soglia: 0, temp: 26, hum: 60 },
  soglia_invernale: { soglia: 1, temp: 22, hum: 50 }
};
const HISTORY_SIZE = 20;

// Schede simulate: seguono le stesse regole del firmware in schede/.
class Simulator extends EventEmitter {
  constructor({ intervalMs = 2000 } = {}) {
    super();
    this.intervalMs = intervalMs;
    this.boards = new Map();
  }

  async start(schede) {
    schede.forEach(scheda => this.watch(scheda));
    this.timer = setInterval(() => {
      for (const scheda of this.boards.keys()) this.step(scheda);
    }, this.intervalMs);
  }

  watch(scheda) {
    if (this.boards.has(scheda)) return;
    this.boards.set(scheda, {
      temperatura: 24 + Math.random() * 4,
      umidita: 50 + Math.random() * 15,
      automatic: true,
      on: false,
      threshold: THRESHOLDS.soglia_estiva,
      history: []
    });
    for (let i = 0; i < 5; i++) this.step(scheda);
  }

  step(scheda) {
    const board = this.boards.get(scheda);
    const drift = board.on ? -0.25 : 0.2;
    board.temperatura = clamp(board.temperatura + drift + (Math.random() - 0.5) * 0.3, 15, 35);
    board.umidita = clamp(board.umidita + drift * 2 + (Math.random() - 0.5), 30, 90);
    const reading = { temperatura: round(board.temperatura), umidita: round(board.umidita) };
    board.history.push(reading);
    if (board.history.length > HISTORY_SIZE) board.history.shift();
    this.applyThreshold(board);
    this.emit('sensori', scheda, reading);
    this.emitState(scheda);
  }

  // In automatico il ventilatore parte quando un valore supera la soglia.
  applyThreshold(board) {
    if (!board.automatic) return;
    const { temperatura, umidita } = board.history.at(-1);
    board.on = temperatura > board.threshold.temp || umidita > board.threshold.hum;
  }

  emitState(scheda) {
    const { automatic, on, threshold } = this.boards.get(scheda);
    this.emit('stato', scheda, { automatic, on, soglia: threshold.soglia });
  }

  async send(scheda, command) {
    const board = this.boards.get(scheda);
    if (!board) throw new Error(`Scheda sconosciuta: ${scheda}`);
    switch (command.message) {
      case 'start_fan': Object.assign(board, { automatic: false, on: true }); break;
      case 'stop_fan': Object.assign(board, { automatic: false, on: false }); break;
      case 'auto_fan': board.automatic = true; break;
      case 'manu_fan': board.automatic = false; break;
      case 'soglia_custom': board.threshold = { soglia: 2, temp: command.temp, hum: command.hum }; break;
      default: board.threshold = THRESHOLDS[command.message];
    }
    this.applyThreshold(board);
    this.emitState(scheda);
  }

  async history(scheda, limit) {
    return (this.boards.get(scheda)?.history ?? []).slice(-limit);
  }

  async stop() {
    clearInterval(this.timer);
  }
}

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const round = value => Math.round(value * 100) / 100;

module.exports = { Simulator };
