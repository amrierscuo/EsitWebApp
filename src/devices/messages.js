// Formato inviato dalla scheda: "24.50C°55.00%"
function parseReading(reported) {
  const match = /^(-?\d+(?:\.\d+)?)C°(\d+(?:\.\d+)?)%?$/.exec(reported);
  return match && { temperatura: Number(match[1]), umidita: Number(match[2]) };
}

// Traduce un messaggio MQTT delle schede. Restituisce null se non è da mostrare.
function parseMessage(topic, payload) {
  const target = /^\$aws\/things\/(.+)\/shadow\/name\/(alerts|sensors)$/.exec(topic);
  if (!target) return null;
  const [, scheda, channel] = target;
  let json;
  try {
    json = JSON.parse(payload);
  } catch {
    return null;
  }
  if (channel === 'sensors') {
    const data = parseReading(json?.reported);
    return data && { type: 'sensori', scheda, data };
  }
  // Sullo stesso topic passano anche i comandi della webapp, che non hanno "automatic".
  if (json?.automatic === undefined) return null;
  return {
    type: 'stato',
    scheda,
    data: { automatic: json.automatic === 'true', on: json.on === 'true', soglia: Number(json.soglia) }
  };
}

module.exports = { parseMessage, parseReading };
