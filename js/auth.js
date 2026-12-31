import { db } from './supabase.js';
import { $ } from './ui.js';

const ERRORS = {
  'Invalid login credentials': 'E-mail ou senha incorretos.',
  'Email not confirmed': 'Confirme seu e-mail antes de entrar (veja a caixa de entrada).',
  'User already registered': 'Este e-mail já tem conta.',
};
const redirectTo = () => location.origin + location.pathname;

export function setupAuthForm(onRecovered) {
  const form = $('#auth-form');
  let mode = 'login';
  const setMode = m => {
    mode = m;
    $('#auth-title').textContent = { login: 'Entrar', signup: 'Criar conta', reset: 'Recuperar senha', update: 'Nova senha' }[m];
    $('#auth-submit').textContent = { login: 'Entrar', signup: 'Criar conta', reset: 'Enviar link', update: 'Salvar senha' }[m];
    $('#email-field').hidden = m === 'update';
    $('#password-field').hidden = m === 'reset';
    form.email.required = m !== 'update';
    form.password.required = m !== 'reset';
    form.password.autocomplete = m === 'login' ? 'current-password' : 'new-password';
    document.querySelectorAll('[data-mode]').forEach(b => { b.hidden = b.dataset.mode === m || m === 'update'; });
    $('#auth-msg').textContent = '';
  };
  document.querySelectorAll('[data-mode]').forEach(b => { b.onclick = () => setMode(b.dataset.mode); });

  form.onsubmit = async e => {
    e.preventDefault();
    const email = form.email.value.trim();
    const password = form.password.value;
    const msg = $('#auth-msg');
    $('#auth-submit').disabled = true;
    msg.textContent = 'Aguarde…';
    try {
      const res = mode === 'login' ? await db.auth.signInWithPassword({ email, password })
        : mode === 'signup' ? await db.auth.signUp({ email, password, options: { emailRedirectTo: redirectTo() } })
        : mode === 'reset' ? await db.auth.resetPasswordForEmail(email, { redirectTo: redirectTo() })
        : await db.auth.updateUser({ password });
      if (res.error) throw res.error;
      form.password.value = '';
      msg.textContent = mode === 'signup' && !res.data.session ? 'Conta criada. Confirme pelo link enviado ao seu e-mail.'
        : mode === 'reset' ? 'Se o e-mail existir, você receberá um link.' : '';
      if (mode === 'update') { setMode('login'); onRecovered(); }
    } catch (err) {
      msg.textContent = ERRORS[err.message] || (/fetch/i.test(err.message) ? 'Sem conexão. Tente novamente.' : err.message);
    } finally {
      $('#auth-submit').disabled = false;
    }
  };
  setMode('login');
  return setMode;
}
