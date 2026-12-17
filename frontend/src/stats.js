import { addDays, formatWeekRange, monday, prettyDate } from './calendar.js';
import { button, el, failure, initials, link, loading, pageTitle } from './ui.js';

export function normalizeStatsRows(statsEmployees, employees) {
  const metaMap = new Map(employees.map((e) => [e.id, e]));
  return statsEmployees
    .map((row) => {
      const e = metaMap.get(row.employee_id);
      const max = e?.max_hours_per_week || null;
      return {
        ...row,
        position: e?.position || '',
        max,
        over: max ? row.hours > max : false,
      };
    })
    .sort((a, b) => b.hours - a.hours);
}

function metric(label, value, detail) {
  return el('div', { class: 'card metric' },
    el('span', {}, label),
    el('strong', {}, value),
    detail && el('span', { class: 'metric-detail' }, detail));
}

function progressBar(row, maxInList) {
  if (row.max) {
    const pct = Math.min(100, (row.hours / row.max) * 100);
    return el('div', { class: 'progress-cell' },
      el('div', { class: 'progress-rail' },
        el('div', { class: row.over ? 'progress-over' : '', style: `width:${pct}%` })),
      row.over && el('span', { class: 'over-badge' }, 'перегруз'));
  }
  const pct = maxInList ? (row.hours / maxInList) * 100 : 0;
  return el('div', { class: 'progress-cell' },
    el('div', { class: 'progress-rail' },
      el('div', { style: `width:${pct}%` })));
}

function statsTable(rows, maxInList) {
  if (!rows.length) {
    return el('p', { class: 'empty muted' }, 'За эту неделю назначений нет.');
  }
  return el('div', { class: 'table-scroll', tabindex: '0', role: 'region', 'aria-label': 'Часы по сотрудникам' },
    el('table', { class: 'stats-table' },
      el('thead', {}, el('tr', {},
        el('th', { scope: 'col' }, 'Сотрудник'),
        el('th', { scope: 'col' }, 'Должность'),
        el('th', { scope: 'col' }, 'Смен'),
        el('th', { scope: 'col' }, 'Часов'),
        el('th', { scope: 'col' }, 'Нагрузка'))),
      el('tbody', {}, rows.map((row) => el('tr', {},
        el('th', { scope: 'row' },
          el('div', { class: 'person' },
            el('span', { class: 'avatar', 'aria-hidden': 'true' }, initials(row.name)),
            el('div', {}, el('strong', {}, row.name), el('span', {}, `ID #${row.employee_id}`)))),
        el('td', {}, el('span', { class: 'role-badge' }, row.position || '—')),
        el('td', {}, String(row.shifts)),
        el('td', {}, el('strong', {}, row.hours.toLocaleString('ru-RU', { maximumFractionDigits: 1 })),
          row.max ? el('span', { class: 'cell-detail' }, ` / ${row.max} ч`) : null),
        el('td', {}, progressBar(row, maxInList)))))));
}

export function statsPage(api, user, signal) {
  let weekStart = monday();
  let requestController = null;
  const root = el('div', { class: 'page' },
    pageTitle('Статистика нагрузки', 'Рабочие часы, укомплектованность смен и распределение нагрузки по сотрудникам.'),
    el('section', { class: 'card schedule-panel' },
      el('div', { class: 'calendar-toolbar' },
        el('div', { class: 'calendar-controls' }),
        el('span', { class: 'muted' }))),
    el('div', { class: 'stats-metrics' }),
    el('div', { class: 'stats-body' }));

  const controls = root.querySelector('.calendar-controls');
  const meta = root.querySelector('.calendar-toolbar .muted');
  const metricsBox = root.querySelector('.stats-metrics');
  const bodyBox = root.querySelector('.stats-body');

  function renderControls() {
    const prev = button('‹', () => { weekStart = addDays(weekStart, -7); load(); }, 'button secondary week-arrow', { 'aria-label': 'Предыдущая неделя' });
    const next = button('›', () => { weekStart = addDays(weekStart, 7); load(); }, 'button secondary week-arrow', { 'aria-label': 'Следующая неделя' });
    const current = button('Сегодня', () => { weekStart = monday(); load(); }, 'button secondary compact');
    controls.replaceChildren(prev, next, el('strong', {}, formatWeekRange(weekStart)), current);
    meta.textContent = `Неделя ${weekStart}`;
  }

  async function load() {
    requestController?.abort();
    requestController = new AbortController();
    const requestSignal = AbortSignal.any([signal, requestController.signal]);
    renderControls();
    metricsBox.replaceChildren(loading('Загружаем статистику…'));
    bodyBox.replaceChildren();
    try {
      const [stats, employees] = await Promise.all([
        api.weeklyStats(weekStart, requestSignal),
        api.employees(requestSignal),
      ]);
      if (requestSignal.aborted) return;
      const rows = normalizeStatsRows(stats.employees, employees);
      const maxInList = rows.reduce((m, r) => Math.max(m, r.hours), 0);
      const totalHours = stats.employees.reduce((sum, e) => sum + e.hours, 0);
      metricsBox.replaceChildren(
        metric('Всего смен', String(stats.total_shifts), formatWeekRange(weekStart)),
        metric('Укомплектовано', String(stats.fully_staffed_shifts), 'Смен с полным составом'),
        metric('Не закрыто', String(stats.unfilled_shifts), 'Смен с нехваткой сотрудников'),
        metric('Всего часов', totalHours.toLocaleString('ru-RU', { maximumFractionDigits: 1 }), 'Сумма назначенных часов'));
      bodyBox.replaceChildren(
        el('section', { class: 'card directory' },
          el('header', { class: 'panel-head' },
            el('div', {}, el('h2', {}, 'Часы по сотрудникам'),
              el('p', { class: 'muted' }, `Сортировка по убыванию нагрузки · ${rows.length} сотрудников`)),
            el('span', { class: 'count-circle' }, String(rows.length))),
          statsTable(rows, maxInList)));
    } catch (error) {
      if (requestSignal.aborted) return;
      metricsBox.replaceChildren();
      bodyBox.replaceChildren(failure(error, load));
    }
  }

  load();
  return root;
}