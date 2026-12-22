const updateInputs = () => $('#inputs').toggle($('#menu').val() === 'opzione3');
$('#menu').on('change', updateInputs);
updateInputs();

function onCommand(form, url, buildBody) {
  $(form).on('submit', event => {
    event.preventDefault();
    run(() => api(url, { stanza: scheda, ...buildBody() }), 'Comando inviato');
  });
}

const selected = name => ({ selectedOption: $(`input[name="${name}"]:checked`).val() });

onCommand('#formVent', '/mqtt/setVent', () => selected('opzioneven'));
onCommand('#formModVent', '/mqtt/setMode', () => selected('opzionemod'));
onCommand('#formSoglie', '/mqtt/setSoglia', () => ({
  dati: {
    selezione: $('#menu').val(),
    temperatura: $('#sogliaTemperatura').val(),
    umidita: $('#sogliaUmidita').val()
  }
}));
