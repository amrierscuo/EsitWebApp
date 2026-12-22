// Messaggi delle pagine di login e registrazione.
const MESSAGES = {
  1: 'Email o password non corretti.',
  dati: 'Inserisci un nome e un\'email valida.',
  password: 'La password deve avere almeno 8 caratteri.',
  conferma: 'Le password non corrispondono.',
  email: 'Questa email è già registrata.'
};
const params = new URLSearchParams(location.search);
const message = document.getElementById('message');

function showMessage(text, ok = false) {
  message.textContent = text;
  message.className = ok ? 'ok' : 'error';
}

if (params.has('registrato')) showMessage('Registrazione completata, ora puoi accedere.', true);
else if (params.has('errore')) showMessage(MESSAGES[params.get('errore')] ?? 'Operazione non riuscita.');

document.getElementById('signinform')?.addEventListener('submit', event => {
  if (document.getElementById('password').value !== document.getElementById('confirmpassword').value) {
    event.preventDefault();
    showMessage(MESSAGES.conferma);
  }
});
