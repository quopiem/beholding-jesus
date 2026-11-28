import { ChurchEvent } from '../types';

export interface EventDateParts {
  monthShort: string;
  dayLabel: string;
  fullLabel: string;
  isIsoDate: boolean;
  timestamp: number | null;
}

const MONTHS_SHORT = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const MONTHS_LONG = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/**
 * Safely parses `YYYY-MM-DD` without UTC off-by-one shifts, or falls back cleanly
 * for custom / recurring date text such as "Every Sunday".
 */
export function formatEventDateParts(rawDate: string | undefined | null): EventDateParts {
  const dateStr = (rawDate || '').trim();
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);

  if (isoMatch) {
    const year = parseInt(isoMatch[1], 10);
    const month = parseInt(isoMatch[2], 10) - 1;
    const day = parseInt(isoMatch[3], 10);
    const d = new Date(year, month, day);
    if (!Number.isNaN(d.getTime())) {
      return {
        monthShort: MONTHS_SHORT[d.getMonth()] || 'DATE',
        dayLabel: String(d.getDate()),
        fullLabel: `${WEEKDAYS[d.getDay()]}, ${MONTHS_LONG[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`,
        isIsoDate: true,
        timestamp: d.getTime()
      };
    }
  }

  return {
    monthShort: 'EVENT',
    dayLabel: '•',
    fullLabel: dateStr || 'Upcoming Schedule',
    isIsoDate: false,
    timestamp: null
  };
}

/**
 * Sorts upcoming ISO-dated events earliest-first, followed by recurring / custom schedule labels.
 */
export function sortChurchEvents(events: ChurchEvent[]): ChurchEvent[] {
  return [...events].sort((a, b) => {
    const pa = formatEventDateParts(a.date);
    const pb = formatEventDateParts(b.date);

    if (pa.timestamp !== null && pb.timestamp !== null) {
      return pa.timestamp - pb.timestamp;
    }
    if (pa.timestamp !== null) return -1;
    if (pb.timestamp !== null) return 1;
    return (a.title || '').localeCompare(b.title || '');
  });
}

export function isEventPast(rawDate: string | undefined | null): boolean {
  const parts = formatEventDateParts(rawDate);
  if (parts.timestamp === null) return false;
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  return parts.timestamp < todayStart;
}
