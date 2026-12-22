// Sezioni che si aprono e chiudono cliccando sul titolo.
$('[data-toggle]').each(function() {
  const title = $(this).attr({ role: 'button', tabindex: 0, 'aria-expanded': false });
  const section = $(title.data('toggle')).hide();
  const toggle = () => {
    section.toggle();
    const open = section.is(':visible');
    title.toggleClass('open', open).attr('aria-expanded', open);
    // I grafici creati in una sezione nascosta vanno ridimensionati all'apertura.
    if (open) window.dispatchEvent(new Event('resize'));
  };
  title.on('click', toggle).on('keydown', event => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    toggle();
  });
});

async function api(url, body) {
  const options = body && {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  };
  const response = await fetch(url, options);
  if (response.status === 401) location.href = '/login';
  const data = await response.json();
  if (!response.ok) throw new Error(data.errore ?? 'Errore del server');
  return data;
}

function notify(text, ok = true) {
  $('#notice').remove();
  $('<div id="notice" role="status">').addClass(ok ? 'ok' : 'error').text(text).appendTo('body');
  clearTimeout(notify.timer);
  notify.timer = setTimeout(() => $('#notice').remove(), 4000);
}

// Esegue un'azione e mostra l'esito.
async function run(action, success) {
  try {
    await action();
    if (success) notify(success);
  } catch (err) {
    notify(err.message, false);
  }
}

function showRooms(rooms) {
  $('#rooms').empty();
  if (!rooms.length) $('#rooms').append($('<li>').text('Nessuna stanza.'));
  for (const { id, scheda } of rooms) {
    const link = $('<a class="room-card">')
      .attr('href', `/room?${new URLSearchParams({ id, scheda })}`)
      .append($('<strong>').text(`Stanza ${id}`), $('<br>'), document.createTextNode(`Scheda: ${scheda}`));
    $('#rooms').append($('<li>').append(link));
  }
}
