const roomParams = new URLSearchParams(location.search);
const roomId = roomParams.get('id');
const scheda = roomParams.get('scheda');
const SOGLIE = ['estiva', 'invernale', 'personalizzata'];

$('#roomTitle').text(`Stanza ${roomId} - Scheda ${scheda}`);

function showReading({ temperatura, umidita }) {
  $('#temperatura').text(`Temperatura: ${temperatura.toLocaleString('it')} °C`);
  $('#umidita').text(`Umidità: ${umidita.toLocaleString('it')}%`);
}

function connect() {
  const socket = io();
  socket.on('sensori', message => {
    if (message.scheda !== scheda) return;
    showReading(message);
    addReadings([message]);
  });
  socket.on('stato', message => {
    if (message.scheda !== scheda) return;
    $('#modalita').text(`Modalità: ${message.automatic ? 'automatica' : 'manuale'}`);
    $('#ventilatore').text(`Ventilatore: ${message.on ? 'acceso' : 'spento'}`);
    $('#soglia').text(`Soglia: ${SOGLIE[message.soglia] ?? 'sconosciuta'}`);
  });
  socket.on('connect_error', () => notify('Collegamento in tempo reale non disponibile', false));
}

run(async () => {
  const me = await api('/api/me');
  $('#backtorooms').attr('href', me.role === 'admin' ? '/admin_dashboard' : '/dashboard');
  if (me.role === 'admin') {
    const users = await api('/api/listusers_room', { id_stanza: roomId });
    $('#users').text(users.length ? `Assegnata a: ${users.map(user => user.nome).join(', ')}` : 'Stanza non assegnata');
  }
});

run(async () => {
  try {
    const history = await api(`/api/history?${new URLSearchParams({ scheda })}`);
    addReadings(history);
    if (history.length) showReading(history.at(-1));
  } finally {
    connect();
  }
});
