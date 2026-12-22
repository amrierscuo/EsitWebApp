run(async () => {
  const [rooms, me] = await Promise.all([api('/api/user_rooms_id'), api('/api/me')]);
  showRooms(rooms);
  $('#nome').text(`Nome: ${me.nome}`);
  $('#email').text(`Email: ${me.email}`);
});
