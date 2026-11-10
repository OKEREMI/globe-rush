// Globe Rush admin console: tables with search, filters, sorting, pages and a
// date range (Lagos days), like the Stripe and Paystack dashboards. The state
// lives in the address bar, so a filtered view can be bookmarked or shared.
'use strict';

/** Filter names every table understands, besides its own filters. */
const LIST_PARAMS = ['q', 'page', 'sort', 'dir', 'from', 'to'];

/** Changes this page's address-bar filters, which redraws it. */
function setParams(changes) {
  const { key, arg, params } = currentRoute();
  for (const [name, value] of Object.entries(changes)) {
    if (value === '' || value === null || value === undefined) params.delete(name);
    else params.set(name, String(value));
  }
  const query = params.toString();
  location.hash = `${key}${arg ? `/${encodeURIComponent(arg)}` : ''}${query ? `?${query}` : ''}`;
}

/** "Showing 26–50 of 112" with Previous and Next. */
function pager(result) {
  const first = result.total === 0 ? 0 : (result.page - 1) * result.page_size + 1;
  const last = Math.min(result.page * result.page_size, result.total);
  const pages = Math.max(1, Math.ceil(result.total / result.page_size));
  if (result.total <= result.page_size && result.page === 1) {
    return h('div', { class: 'pager' }, h('span', { class: 'muted' }, result.total ? `${num(result.total)} in total` : ''));
  }
  return h('nav', { class: 'pager', 'aria-label': 'Pages' },
    h('span', { class: 'muted' }, result.total ? `Showing ${num(first)}–${num(last)} of ${num(result.total)}` : ''),
    h('span', {},
      h('button', { class: 'secondary small', disabled: result.page <= 1, onclick: () => setParams({ page: result.page - 1 }) }, 'Previous'),
      h('span', { class: 'muted page-no' }, `Page ${num(result.page)} of ${num(pages)}`),
      h('button', { class: 'secondary small', disabled: result.page >= pages, onclick: () => setParams({ page: result.page + 1 }) }, 'Next')));
}

/** True when the reader has narrowed the list in any way. */
function filtered(params, filters = []) {
  return ['q', 'from', 'to', ...filters.map((f) => f.name)].some((name) => params.get(name));
}

/**
 * The search box, filters and date range above a table.
 * o: { params, search (placeholder), filters [{ name, label, options [[value, text]] }], dates (label) }
 */
function toolbar(o) {
  const { params } = o;
  const controls = [];
  if (o.search) {
    const input = h('input', { name: 'q', type: 'search', value: params.get('q') || '', placeholder: o.search, 'aria-label': 'Search' });
    controls.push(h('form', { class: 'search', role: 'search', onsubmit: (event) => { event.preventDefault(); setParams({ q: input.value.trim(), page: '' }); } },
      field('Search', input), h('button', { type: 'submit' }, 'Search')));
  }
  for (const f of o.filters || []) {
    controls.push(field(f.label, h('select', { name: f.name, onchange: (event) => setParams({ [f.name]: event.target.value, page: '' }) },
      h('option', { value: '' }, f.all || 'All'),
      f.options.map(([value, text]) => h('option', { value, selected: params.get(f.name) === value }, text)))));
  }
  if (o.dates) {
    const today = lagosToday();
    controls.push(h('fieldset', { class: 'dates' }, h('legend', {}, `${o.dates} (Lagos days)`),
      h('div', { class: 'row tight' },
        field('From', h('input', { name: 'from', type: 'date', value: params.get('from') || '', max: today, onchange: (event) => setParams({ from: event.target.value, page: '' }) })),
        field('To', h('input', { name: 'to', type: 'date', value: params.get('to') || '', max: today, onchange: (event) => setParams({ to: event.target.value, page: '' }) })))));
  }
  if (o.exportKind && can('admin')) controls.push(exportButtons(o.exportKind, params, o.filters));
  if (filtered(params, o.filters)) {
    controls.push(h('button', { type: 'button', class: 'secondary clear', onclick: () => setParams(Object.fromEntries([...LIST_PARAMS, ...(o.filters || []).map((f) => f.name)].map((n) => [n, '']))) }, 'Clear filters'));
  }
  return controls.length ? h('div', { class: 'toolbar' }, controls) : '';
}

/**
 * Export CSV and Export Excel, for admins: the same filters as the table,
 * every row (up to 10,000). Each export is written to the audit log.
 */
function exportButtons(kind, params, filters = []) {
  const query = new URLSearchParams();
  for (const name of ['q', 'sort', 'dir', 'from', 'to', ...filters.map((f) => f.name)]) {
    if (params.get(name)) query.set(name, params.get(name));
  }
  const run = (button, format) => {
    query.set('format', format);
    act(button, () => downloadFile(`/admin/export/${kind}?${query}`),
      (rows) => `Exported ${num(rows)} row${rows === 1 ? '' : 's'} as ${format === 'csv' ? 'CSV' : 'Excel'}. Phone and account numbers show only their last 4 digits.`,
      { reload: false });
  };
  return h('div', { class: 'exports', role: 'group', 'aria-label': 'Export' },
    h('button', { type: 'button', class: 'secondary', onclick: (e) => run(e.currentTarget, 'csv') }, 'Export CSV'),
    h('button', { type: 'button', class: 'secondary', onclick: (e) => run(e.currentTarget, 'xlsx') }, 'Export Excel'));
}

/** Column headings; sortable ones are buttons that flip the order. */
function headings(columns, params, fallback) {
  const sort = params.get('sort') || fallback.sort;
  const dir = params.get('sort') ? params.get('dir') || 'desc' : fallback.dir;
  return h('thead', {}, h('tr', {}, columns.map((c) => {
    const cls = c.num ? 'num' : '';
    if (!c.sort) return h('th', { class: cls, scope: 'col' }, c.title);
    const on = sort === c.sort;
    const next = on && dir === 'desc' ? 'asc' : 'desc';
    return h('th', { class: `${cls} sortable`, scope: 'col', 'aria-sort': on ? (dir === 'asc' ? 'ascending' : 'descending') : 'none' },
      h('button', { type: 'button', class: 'sort', onclick: () => setParams({ sort: c.sort, dir: next, page: '' }), title: `Sort by ${c.title.toLowerCase()}` },
        c.title, h('span', { class: 'arrow', 'aria-hidden': 'true' }, on ? (dir === 'asc' ? ' ▲' : ' ▼') : ' ↕')));
  })));
}

function body(columns, rows, emptyText) {
  return h('tbody', {}, rows.length
    ? rows.map((row) => h('tr', {}, columns.map((c) => h('td', { class: c.num ? 'num' : c.cls || '' }, c.cell(row)))))
    : h('tr', {}, h('td', { colspan: columns.length, class: 'empty' }, emptyText)));
}

/**
 * A table whose rows come from the server, 25 a page.
 * o: { endpoint, params, columns [{ title, cell(row), sort?, num? }], filters, search, dates,
 *      sort: { sort, dir } (the server's default), empty, emptyFiltered, extra (more query values) }
 */
async function listView(o) {
  const query = new URLSearchParams(o.extra || {});
  for (const name of [...LIST_PARAMS, ...(o.filters || []).map((f) => f.name)]) {
    if (o.params.get(name)) query.set(name, o.params.get(name));
  }
  const result = await api('GET', `${o.endpoint}${query.toString() ? `${o.endpoint.includes('?') ? '&' : '?'}${query}` : ''}`);
  const isFiltered = filtered(o.params, o.filters);
  const emptyText = isFiltered ? (o.emptyFiltered || 'Nothing matches these filters. Try fewer filters or Clear filters.') : o.empty;
  return {
    result,
    element: h('section', { class: 'list' },
      toolbar(o),
      h('div', { class: 'table-wrap' }, h('table', {}, headings(o.columns, o.params, o.sort || { sort: '', dir: 'desc' }), body(o.columns, result.rows, emptyText))),
      pager(result)),
  };
}

/**
 * The same table for short lists already in the browser (staff, adjustments,
 * Daily Puzzles): search, filters, sorting and pages happen here.
 * Extra options: text(row) for searching, value(row, filterName) for filters,
 * date(row) for the date range, and sortValue on each sortable column.
 */
function localList(rows, o) {
  const p = o.params;
  const q = (p.get('q') || '').trim().toLowerCase();
  let shown = rows.filter((row) => {
    if (q && !String(o.text(row)).toLowerCase().includes(q)) return false;
    for (const f of o.filters || []) {
      if (p.get(f.name) && String(o.value(row, f.name)) !== p.get(f.name)) return false;
    }
    if (o.date && (p.get('from') || p.get('to'))) {
      const dayOf = lagosToday(new Date(o.date(row)).getTime());
      if (p.get('from') && dayOf < p.get('from')) return false;
      if (p.get('to') && dayOf > p.get('to')) return false;
    }
    return true;
  });
  const fallback = o.sort || { sort: '', dir: 'desc' };
  const sortKey = p.get('sort') || fallback.sort;
  const column = o.columns.find((c) => c.sort === sortKey);
  if (column && column.sortValue) {
    const dir = (p.get('sort') ? p.get('dir') || 'desc' : fallback.dir) === 'asc' ? 1 : -1;
    shown = [...shown].sort((a, b) => {
      const x = column.sortValue(a);
      const y = column.sortValue(b);
      return (x < y ? -1 : x > y ? 1 : 0) * dir;
    });
  }
  const pageSize = 25;
  const pages = Math.max(1, Math.ceil(shown.length / pageSize));
  const page = Math.min(Math.max(1, Number(p.get('page')) || 1), pages);
  const result = { rows: shown.slice((page - 1) * pageSize, page * pageSize), total: shown.length, page, page_size: pageSize };
  const emptyText = filtered(p, o.filters) ? (o.emptyFiltered || 'Nothing matches these filters. Try fewer filters or Clear filters.') : o.empty;
  return h('section', { class: 'list' },
    toolbar(o),
    h('div', { class: 'table-wrap' }, h('table', {}, headings(o.columns, p, fallback), body(o.columns, result.rows, emptyText))),
    pager(result));
}
