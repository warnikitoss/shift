export const weekdays = ['Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота', 'Воскресенье'];

const dateLabel = new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const shiftDateLabel = new Intl.DateTimeFormat('ru', { weekday: 'short', day: 'numeric', month: 'long', timeZone: 'UTC' });

export function today() {
  const now = new Date();
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()]
    .map((part) => String(part).padStart(2, '0')).join('-');
}

function utcDate(value) {
  return new Date(`${value}T00:00:00Z`);
}

export function addDays(value, offset) {
  const date = utcDate(value);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

export function monday(value = today()) {
  return addDays(value, -((utcDate(value).getUTCDay() + 6) % 7));
}

export function formatDate(value, short = false) {
  return (short ? shiftDateLabel : dateLabel).format(utcDate(value));
}

export function timeSeconds(value) {
  const match = /^(\d{2}):(\d{2})(?::(\d{2})(\.\d{1,6})?)?$/.exec(value.trim());
  if (!match) return NaN;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  const seconds = Number(match[3] ?? 0);
  if (hours > 23 || minutes > 59 || seconds > 59) return NaN;
  return hours * 3600 + minutes * 60 + seconds + Number(match[4] ?? 0);
}

export function formatTime(value) {
  return /^\d{2}:\d{2}:00(?:\.0+)?$/.test(value) ? value.slice(0, 5) : value;
}

export function formatDuration(seconds) {
  const wholeSeconds = Math.round(seconds);
  const hours = Math.floor(wholeSeconds / 3600);
  const minutes = Math.floor((wholeSeconds % 3600) / 60);
  const remainder = wholeSeconds % 60;
  return [
    hours && `${hours} ч`,
    (minutes || !wholeSeconds) && `${minutes} мин`,
    remainder && `${remainder} с`,
  ].filter(Boolean).join(' ');
}

export function shiftDuration(shift) {
  return timeSeconds(shift.end_time) - timeSeconds(shift.start_time);
}

export function availabilityError(rows) {
  for (const [weekday, name] of weekdays.entries()) {
    const intervals = rows.filter((row) => row.weekday === weekday)
      .map((row) => [timeSeconds(row.start_time), timeSeconds(row.end_time)]);
    if (intervals.some(([start, end]) => !Number.isFinite(start) || !Number.isFinite(end))) {
      return `${name} — укажите начало и конец в формате ЧЧ:ММ (от 00:00 до 23:59).`;
    }
    if (intervals.some(([start, end]) => end <= start)) {
      return `${name} — конец интервала должен быть позже начала в пределах одного дня.`;
    }
    intervals.sort(([a], [b]) => a - b);
    if (intervals.some(([start], index) => index > 0 && start < intervals[index - 1][1])) {
      return `${name} — интервалы пересекаются.`;
    }
  }
  return null;
}
