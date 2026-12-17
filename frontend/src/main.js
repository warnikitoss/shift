import './styles.css';
import { accountPage } from './account.js';
import { authPage, brand } from './auth.js';
import { availabilityPage } from './availability.js';
import { employeesPage } from './employees.js';
import { overviewPage } from './overview.js';
import { schedulePage } from './schedule.js';
import { statsPage } from './stats.js';
import { createSession } from './session.js';
import { button, el, empty, failure, link, loading } from './ui.js';

const root = document.querySelector('#app');
const session = createSession(() => {
  message = { text: 'Сессия истекла. Войдите снова.', kind: 'error' };
  requestedRoute = routePath();
  replaceRoute('/login');
  render();
});

const publicRoutes = new Set(['/login', '/register']);
const routes = new Map([
  ['/', { role: 'manager', view: ({ api, user, signal, navigate }) => overviewPage(api, user, signal, navigate) }],
  ['/schedule', { role: 'manager', view: ({ api, user, signal, navigate }) => schedulePage(api, user, signal, navigate) }],
  ['/stats', { role: 'manager', view: ({ api, user, signal }) => statsPage(api, user, signal) }],
  ['/employees', { role: 'manager', view: ({ api, signal }) => employeesPage(api, signal) }],
  ['/account', { role: 'employee', view: ({ api, user, signal }) => accountPage(api, user, signal) }],
  ['/availability', { role: 'employee', view: ({ api, user, signal }) => availabilityPage(api, user, null, signal) }],
]);

let page;
let restoring = true;
let requestedRoute;
let message;
let prefillEmail;

function routePath() {
  const hash = window.location.hash.slice(1) || '/';
  // Отделяем query (?week=...&focus=...): сам маршрут — до '?'
  return hash.split('?')[0] || '/';
}

function replaceRoute(path) {
  if (routePath() !== path) window.history.replaceState(null, '', `#${path}`);
}

function navigate(path) {
  if (window.location.hash === `#${path}`) {
    // Если URL совпадает — всё равно перерисовываем (например, обновить страницу)
    render();
  } else {
    window.location.hash = path;
  }
}

function getRoute(path) {
  const match = /^\/employees\/([1-9]\d*)\/availability$/.exec(path);
  if (match) {
    return {
      role: 'manager',
      view: ({ api, user, signal }) => availabilityPage(api, user, match[1], signal),
    };
  }
  return routes.get(path);
}

function dashboard(view, path, user, home) {
  const manager = user.role === 'manager';
  const items = manager
    ? [
        ['Обзор', '/'],
        ['Расписание', '/schedule'],
        ['Сотрудники', '/employees'],
        ['Статистика', '/stats'],
      ]
    : [['Мои смены', '/account'], ['Доступность', '/availability']];

  const mark = link(brand(), home, 'brand-link');
  mark.setAttribute('aria-label', 'ShiftFlow, главная');
  const navigation = items.map(([name, route]) => {
    const selected = route === '/'
      ? path === '/'
      : path === route || path.startsWith(`${route}/`);
    const item = link(name, route, selected ? 'nav-item selected' : 'nav-item');
    if (selected) item.setAttribute('aria-current', path === route ? 'page' : 'location');
    return item;
  });
  const sidebar = el('aside', { class: 'sidebar' }, mark,
    el('nav', { class: 'sidebar-nav', 'aria-label': 'Рабочее пространство' }, navigation));
  const logout = button('Выйти', () => {
    session.logout();
    requestedRoute = undefined;
    replaceRoute('/login');
    render();
  }, 'button secondary compact');
  const top = el('header', { class: 'topbar' },
    el('span', { class: 'workspace-role' }, manager ? 'Менеджер' : 'Сотрудник'),
    el('div', { class: 'topbar-account' }, el('span', { class: 'account-email', title: user.email }, user.email), logout));
  return el('div', { class: 'dashboard' }, sidebar, el('div', { class: 'workspace' }, top, el('main', { class: 'workspace-content' }, view)));
}

function render() {
  if (restoring) return;
  page?.abort();
  page = new AbortController();
  document.querySelector('.dialog[open]')?.close();
  const user = session.user;
  let path = routePath();
  const route = getRoute(path);

  if (!user) {
    if (!publicRoutes.has(path)) {
      if (route) requestedRoute = path;
      path = '/login';
      replaceRoute(path);
    }
    root.replaceChildren(authPage({
      register: path === '/register', session, signal: page.signal, message, email: prefillEmail,
      afterLogin() {
        message = undefined;
        prefillEmail = undefined;
        replaceRoute(getRoute(requestedRoute)?.role === session.user.role ? requestedRoute : '/');
        requestedRoute = undefined;
        render();
      },
      afterRegistration(email) {
        prefillEmail = email;
        message = { text: 'Аккаунт создан. Войдите с указанной почтой и паролем.', kind: 'success' };
        replaceRoute('/login');
        render();
      },
    }));
    message = undefined;
    return;
  }

  const home = user.role === 'manager' ? '/' : '/account';
  if (path === '/' && user.role !== 'manager') {
    path = home;
    replaceRoute(path);
  }
  if (publicRoutes.has(path) || (route && route.role !== user.role)) {
    path = home;
    replaceRoute(path);
  }

  const view = getRoute(path)?.view({ api: session.api, user, signal: page.signal, navigate }) ??
    empty('Страница не найдена', 'Проверьте адрес или откройте главную страницу.',
      link('На главную', home, 'button primary'));
  root.replaceChildren(dashboard(view, path, user, home));
}

async function restore() {
  restoring = true;
  if (session.hasToken) {
    root.replaceChildren(el('main', { class: 'session-state' }, loading('Проверяем сессию…')));
    try {
      await session.restore();
    } catch (error) {
      if (session.hasToken) {
        root.replaceChildren(el('main', { class: 'session-state card' }, brand(),
          failure(error, restore),
          button('Выйти', () => { session.logout(); restore(); })));
        return;
      }
    }
  }
  restoring = false;
  render();
}

window.addEventListener('hashchange', render);
restore();