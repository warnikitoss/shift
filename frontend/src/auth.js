import { el, field, link, notice } from './ui.js';

export function brand() {
  return el('span', { class: 'brand' },
    el('span', { class: 'brand-mark', 'aria-hidden': 'true' },
      el('i'), el('i'), el('i')),
    el('span', {}, 'ShiftFlow'));
}

export function authPage({ register, session, signal, afterLogin, afterRegistration, message, email = '' }) {
  const heading = register ? 'Создать аккаунт' : 'Вход в ShiftFlow';
  document.title = `${heading} · ShiftFlow`;

  const emailInput = el('input', { id: 'auth-email', name: 'email', type: 'email', value: email,
    required: true, autocomplete: 'username', placeholder: 'name@example.com' });
  const passwordInput = el('input', { id: 'auth-password', name: 'password', type: 'password',
    required: true, minlength: register ? 8 : null, maxlength: register ? 128 : null,
    autocomplete: register ? 'new-password' : 'current-password' });
  const submit = el('button', { type: 'submit', class: 'button primary auth-submit' },
    register ? 'Зарегистрироваться' : 'Войти');
  const fields = el('fieldset', {},
    field('Электронная почта', emailInput),
    field('Пароль', passwordInput, register && 'От 8 до 128 символов.'),
    submit);
  const feedback = el('div', {}, message && notice(message.text, message.kind));
  const form = el('form', { class: 'form-stack' }, feedback, fields);
  const submitLabel = submit.textContent;

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    feedback.replaceChildren();
    const credentials = { email: emailInput.value.trim().toLowerCase(), password: passwordInput.value };
    fields.disabled = true;
    submit.textContent = register ? 'Создаём аккаунт…' : 'Входим…';
    try {
      if (register) {
        await session.api.register(credentials, signal);
        if (signal.aborted) return;
        afterRegistration(credentials.email);
      } else {
        await session.login(credentials, signal);
        if (!signal.aborted) afterLogin();
      }
    } catch (error) {
      if (!signal.aborted) feedback.append(notice(error.message));
    } finally {
      fields.disabled = false;
      submit.textContent = submitLabel;
    }
  });

  return el('main', { class: 'auth-layout' },
    el('div', { class: 'auth-panel' },
      el('div', { class: 'auth-inner' },
        brand(),
        el('header', {}, el('h1', {}, heading), el('p', {}, register
          ? 'Зарегистрируйтесь, чтобы видеть свои смены и указывать доступность.'
          : 'Введите почту и пароль, чтобы открыть рабочее пространство.')),
        form,
        el('p', { class: 'auth-switch' }, register ? 'Уже есть аккаунт? ' : 'Нужен аккаунт сотрудника? ',
          link(register ? 'Войти' : 'Зарегистрироваться', register ? '/login' : '/register', 'text-action')))),
    el('div', { class: 'auth-aside', 'aria-hidden': 'true' },
      el('div', { class: 'auth-pattern' }, el('i'), el('i'), el('i'), el('i'), el('i'))));
}
