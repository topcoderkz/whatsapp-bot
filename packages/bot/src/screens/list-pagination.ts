import { t, type Language } from '../locales';

// WhatsApp list messages allow at most 10 rows in total. Every list screen
// also needs a "Назад" row, so:
//  - up to 9 items fit on one page (9 + back = 10), no pagination;
//  - above that, pages hold 8 items + a "➡️ Ещё" / "↩️ В начало" row + back.
export const SINGLE_PAGE_MAX_ITEMS = 9;
export const PAGE_SIZE = 8;

export interface ListRow {
  id: string;
  title: string;
  description?: string;
}

export interface PagedRows {
  rows: ListRow[];
  page: number;
  totalPages: number;
}

/**
 * Slice `items` into the requested page and append the page-navigation row
 * when there is more than one page. The caller appends its own back row.
 * Out-of-range pages are clamped (e.g. an item was deactivated since the user
 * received a list message with a "page 3" button).
 */
export function paginateRows<T>(
  items: T[],
  requestedPage: number,
  opts: {
    pagePrefix: string;
    lang: Language;
    toRow: (item: T, page: number) => ListRow;
  }
): PagedRows {
  const totalPages =
    items.length <= SINGLE_PAGE_MAX_ITEMS ? 1 : Math.ceil(items.length / PAGE_SIZE);
  const page = Math.min(Math.max(1, Math.floor(requestedPage) || 1), totalPages);

  if (totalPages === 1) {
    return { rows: items.map((item) => opts.toRow(item, 1)), page: 1, totalPages: 1 };
  }

  const start = (page - 1) * PAGE_SIZE;
  const rows = items.slice(start, start + PAGE_SIZE).map((item) => opts.toRow(item, page));

  // Last page wraps back to the first one so the user never hits a dead end.
  const isLast = page === totalPages;
  const targetPage = isLast ? 1 : page + 1;
  rows.push({
    id: `${opts.pagePrefix}${targetPage}`,
    title: t(opts.lang, isLast ? 'list.to_start' : 'list.more'),
    description: pageLabel(opts.lang, targetPage, totalPages),
  });

  return { rows, page, totalPages };
}

/** "Страница 2 из 3" / "Бет 2 / 3" / "Page 2 of 3" */
export function pageLabel(lang: Language, page: number, totalPages: number): string {
  return `${t(lang, 'list.page')} ${page} ${t(lang, 'list.of')} ${totalPages}`;
}

/** Page number from a "trainers_page_2"-style id, or null if it isn't one. */
export function parsePageId(selection: string | undefined, prefix: string): number | null {
  if (!selection?.startsWith(prefix)) return null;
  const page = parseInt(selection.slice(prefix.length), 10);
  return Number.isFinite(page) && page > 0 ? page : 1;
}

/** "trainer_12_p2" — item id plus the page it was picked from. */
export function itemRowId(prefix: string, id: number, page: number): string {
  return `${prefix}${id}_p${page}`;
}

/**
 * Parse an item row id. Accepts the current "trainer_12_p2" format and the
 * legacy "trainer_12" format (page 1) still sitting in users' chat history.
 */
export function parseItemId(
  selection: string | undefined,
  prefix: string
): { id: number; page: number } | null {
  if (!selection?.startsWith(prefix)) return null;
  const match = /^(\d+)(?:_p(\d+))?$/.exec(selection.slice(prefix.length));
  if (!match) return null;
  return { id: Number(match[1]), page: match[2] ? Number(match[2]) : 1 };
}
