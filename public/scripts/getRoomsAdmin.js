function fillSelect(select, placeholder, items, label) {
  $(select).empty().append($('<option value="">').text(placeholder));
  for (const item of items) $(select).append($('<option>').val(item.id).text(label(item)));
}

const roomLabel = room => `Scheda: ${room.scheda}, ID: ${room.id}`;

// Le stanze proposte dipendono dall'utente scelto.
async function loadRoomOptions(userSelect, roomSelect, url) {
  const userId = $(userSelect).val();
  const rooms = userId ? await api(url, { id_utente: userId }) : [];
  if ($(userSelect).val() !== userId) return;
  fillSelect(roomSelect, userId && !rooms.length ? 'Nessuna stanza disponibile' : 'Stanza', rooms, roomLabel);
}
const loadAssignable = () => loadRoomOptions('#utenti', '#stanze', '/api/notuser_rooms');
const loadAssigned = () => loadRoomOptions('#utentid', '#stanzed', '/api/user_rooms_admin');
const reloadOptions = () => Promise.all([loadAssignable(), loadAssigned()]);

$('#utenti').on('change', () => run(loadAssignable));
$('#utentid').on('change', () => run(loadAssigned));

$('#createRoomForm').on('submit', event => {
  event.preventDefault();
  run(async () => {
    await api('/api/create_room', { scheda: $('#scheda').val() });
    $('#scheda').val('');
    showRooms(await api('/api/list_rooms'));
    await reloadOptions();
  }, 'Stanza creata');
});

$('#assignRoomForm').on('submit', event => {
  event.preventDefault();
  run(async () => {
    await api('/api/assign_room', { utenti: $('#utenti').val(), stanze: $('#stanze').val() });
    await reloadOptions();
  }, 'Stanza assegnata');
});

$('#disassociateRoomForm').on('submit', event => {
  event.preventDefault();
  run(async () => {
    await api('/api/disassign_room', { utenti: $('#utentid').val(), stanze: $('#stanzed').val() });
    await reloadOptions();
  }, 'Stanza rimossa dall\'utente');
});

run(async () => {
  const [rooms, users] = await Promise.all([api('/api/list_rooms'), api('/api/list_users')]);
  showRooms(rooms);
  for (const select of ['#utenti', '#utentid']) fillSelect(select, 'Utente', users, user => `${user.nome}, ID: ${user.id}`);
  await reloadOptions();
});
