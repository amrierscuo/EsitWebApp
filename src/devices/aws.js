const fs = require('node:fs');
const { EventEmitter } = require('node:events');
const mqtt = require('mqtt');
const { DynamoDBClient } = require('@aws-sdk/client-dynamodb');
const { DynamoDBDocumentClient, paginateScan } = require('@aws-sdk/lib-dynamodb');
const { parseMessage, parseReading } = require('./messages');

const topicFor = (scheda, channel) => `$aws/things/${scheda}/shadow/name/${channel}`;

// Schede reali: MQTT su AWS IoT Core per i dati in tempo reale, DynamoDB per lo storico.
class AwsDevices extends EventEmitter {
  constructor(env) {
    super();
    this.options = {
      host: env.AWS_IOT_ENDPOINT,
      port: 8883,
      protocol: 'mqtts',
      clientId: env.AWS_IOT_CLIENT_ID || 'esit-webapp',
      key: fs.readFileSync(env.AWS_IOT_KEY),
      cert: fs.readFileSync(env.AWS_IOT_CERT),
      ca: fs.readFileSync(env.AWS_IOT_CA)
    };
    this.dynamo = DynamoDBDocumentClient.from(new DynamoDBClient({ region: env.AWS_REGION }));
  }

  async start(schede) {
    this.client = mqtt.connect(this.options);
    this.client.on('connect', () => console.log('Connesso ad AWS IoT'));
    this.client.on('error', err => console.error('Errore MQTT:', err.message));
    this.client.on('message', (topic, payload) => {
      const message = parseMessage(topic, payload.toString());
      if (message) this.emit(message.type, message.scheda, message.data);
    });
    schede.forEach(scheda => this.watch(scheda));
  }

  watch(scheda) {
    this.client.subscribe([topicFor(scheda, 'alerts'), topicFor(scheda, 'sensors')], err => {
      if (err) console.error(`Iscrizione fallita per ${scheda}:`, err.message);
    });
  }

  async send(scheda, command) {
    if (!this.client.connected) throw new Error('AWS IoT non è connesso');
    await this.client.publishAsync(topicFor(scheda, 'alerts'), JSON.stringify(command));
  }

  // Ogni scheda ha una tabella con il suo MAC senza i due punti.
  async history(scheda, limit) {
    const items = [];
    const pages = paginateScan({ client: this.dynamo }, { TableName: scheda.replaceAll(':', '') });
    for await (const page of pages) items.push(...(page.Items ?? []));
    return items
      .sort((a, b) => Number(a.timestamp) - Number(b.timestamp))
      .map(item => parseReading(item.payload?.reported))
      .filter(Boolean)
      .slice(-limit);
  }

  async stop() {
    await this.client?.endAsync();
  }
}

module.exports = { AwsDevices };
