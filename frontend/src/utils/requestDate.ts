const dateFormat = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: 'short', year: 'numeric',
});
const timeFormat = new Intl.DateTimeFormat('en-US', {
  hour: 'numeric', minute: '2-digit', hour12: true,
});

/** Display request events and deadlines in the viewer's local time. */
export function formatRequestDate(value: string | Date): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '—';
  return `${dateFormat.format(date)}, ${timeFormat.format(date)}`;
}
