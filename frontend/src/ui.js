let fieldId = 0;

export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (value === true) node.setAttribute(key, '');
    else if (value !== false && value != null) node.setAttribute(key, value);
  }
  node.append(...children.flat().filter((child) => child != null && child !== false));
  return node;
}

export function button(label, onClick, className = 'button secondary', attrs = {}) {
  return el('button', { type: 'button', class: className, onclick: onClick, ...attrs }, label);
}

export function link(label, route, className = '') {
  return el('a', { href: `#${route}`, class: className }, label);
}

export function field(label, control, hint) {
  if (!control.id) control.id = `field-${++fieldId}`;
  const hintId = `${control.id}-hint`;
  if (hint) control.setAttribute('aria-describedby', hintId);
  return el('div', { class: 'field' }, el('label', { for: control.id }, label), control,
    hint && el('span', { class: 'field-hint', id: hintId }, hint));
}

export function pageTitle(title, description, action) {
  document.title = `${title} · ShiftFlow`;
  return el('header', { class: 'page-heading' },
    el('div', {}, el('h1', {}, title), el('p', {}, description)),
    action);
}

export function notice(message, kind = 'error') {
  return el('p', { class: `notice ${kind}`, role: kind === 'error' ? 'alert' : 'status' }, message);
}

export function loading(label = 'Загрузка…') {
  return el('div', { class: 'empty loading', role: 'status' }, label);
}

export function empty(title, detail, action) {
  return el('div', { class: 'empty' }, el('h2', {}, title), el('p', {}, detail), action);
}

export function failure(error, retry) {
  return el('div', { class: 'failure' },
    notice(error.message), button('Повторить', retry));
}

export function formFooter(cancel, label) {
  return el('div', { class: 'form-actions' },
    button('Отмена', cancel), el('button', { class: 'button primary', type: 'submit' }, label));
}

export function openDialog(title) {
  const heading = el('h2', { id: 'dialog-title' }, title);
  const dialog = el('dialog', { class: 'dialog', 'aria-labelledby': heading.id });
  dialog.append(el('div', { class: 'dialog-heading' }, heading));
  document.body.append(dialog);
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  return dialog;
}

export function initials(name) {
  const words = name.match(/\S+/gu) ?? [];
  return words.slice(0, 2).map((word) => [...word][0].toLocaleUpperCase('ru')).join('') || '—';
}
