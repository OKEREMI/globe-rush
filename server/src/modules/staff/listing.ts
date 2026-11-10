// Shared paging, sorting and date ranges for the admin console's tables.
// Every list answers { rows, total, page, page_size } and is sorted only by
// columns from an allow-list, so nothing from the address bar reaches SQL.

export const PAGE_SIZE = 25;
export const MAX_PAGE_SIZE = 100;

export interface ListQuery {
  q?: string;
  /** Digits, as sent in the address bar (the validator doesn't convert types). */
  page?: string;
  page_size?: string;
  sort?: string;
  dir?: 'asc' | 'desc';
  /** Lagos calendar dates, YYYY-MM-DD, both inclusive. */
  from?: string;
  to?: string;
}

/** The querystring schema every list accepts, plus its own filters. */
export function listSchema(sortable: readonly string[], extra: Record<string, object> = {}) {
  return {
    type: 'object',
    additionalProperties: false,
    properties: {
      q: { type: 'string', maxLength: 80 },
      page: { type: 'string', pattern: '^[1-9][0-9]{0,5}$' },
      page_size: { type: 'string', pattern: '^[1-9][0-9]{0,2}$' },
      sort: { type: 'string', enum: [...sortable] },
      dir: { type: 'string', enum: ['asc', 'desc'] },
      from: { type: 'string', pattern: '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' },
      to: { type: 'string', pattern: '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' },
      ...extra,
    },
  } as const;
}

/** Builds WHERE clauses with numbered parameters. */
export class Where {
  readonly clauses: string[] = [];
  readonly params: unknown[] = [];

  /** Adds a parameter and returns its placeholder, e.g. $3. */
  param(value: unknown): string {
    this.params.push(value);
    return `$${this.params.length}`;
  }

  add(clause: string): void {
    this.clauses.push(clause);
  }

  /** Lagos-day range on a timestamp column (Nigeria has no daylight saving). */
  dateRange(column: string, query: ListQuery): void {
    if (query.from) this.add(`${column} >= (${this.param(query.from)}::date::timestamp AT TIME ZONE 'Africa/Lagos')`);
    if (query.to) this.add(`${column} < ((${this.param(query.to)}::date + 1)::timestamp AT TIME ZONE 'Africa/Lagos')`);
  }

  sql(): string {
    return this.clauses.length ? `WHERE ${this.clauses.join(' AND ')}` : '';
  }
}

export function paging(query: ListQuery) {
  const pageSize = Math.min(query.page_size ? Number(query.page_size) : PAGE_SIZE, MAX_PAGE_SIZE);
  const page = query.page ? Number(query.page) : 1;
  return { page, pageSize, offset: (page - 1) * pageSize };
}

/** ORDER BY from an allow-list of column expressions, with a stable tie-break. */
export function orderBy(
  query: ListQuery,
  columns: Record<string, string>,
  fallback: { sort: string; dir: 'asc' | 'desc' },
  tieBreak: string,
): string {
  const sort = query.sort && columns[query.sort] ? query.sort : fallback.sort;
  const dir = query.sort && columns[query.sort] ? (query.dir ?? 'desc') : fallback.dir;
  return `ORDER BY ${columns[sort]} ${dir === 'asc' ? 'ASC' : 'DESC'} NULLS LAST, ${tieBreak}`;
}
