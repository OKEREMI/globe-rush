// Globe Rush admin console: shared helpers. Plain JavaScript, no build step.
// Every value from the server is shown with textContent, never as HTML.
'use strict';

const state = { csrf: '', me: null };

/** Builds an element: h('td', { class: 'num' }, 'text', child). */
function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs || {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else if (key === 'class') el.className = value;
    else el.setAttribute(key, value === true ? '' : String(value));
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false || child === '') continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return el;
}

/** A server error with its code, kept so messages can be put in plain words. */
class ApiError extends Error {
  constructor(status, body) {
    super(explain(body, status));
    this.status = status;
    this.code = body && body.error;
    this.body = body;
  }
}

/** Called on any request, so the server's 15-minute idle clock restarts. */
const activity = { last: Date.now(), onRequest: () => {} };

async function api(method, path, body) {
  let response;
  try {
    response = await fetch(path, {
      method,
      credentials: 'same-origin',
      headers: {
        ...(body ? { 'content-type': 'application/json' } : {}),
        ...(method !== 'GET' ? { 'x-csrf-token': state.csrf } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, { error: 'network' });
  }
  activity.last = Date.now();
  activity.onRequest();
  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }
  if (response.status === 401 && path !== '/admin/auth/login' && path !== '/admin/auth/code') {
    if (typeof showLogin === 'function') showLogin(data && data.error === 'session_idle' ? 'idle' : 'expired');
    throw new ApiError(401, data || { error: 'unauthorized' });
  }
  if (response.status === 403 && data && data.error === 'password_change_required' && typeof showChangePassword === 'function') {
    showChangePassword(true);
  }
  if (!response.ok) throw new ApiError(response.status, data);
  return data;
}

/**
 * Downloads a file from the server (exports). Resolves to the number of rows
 * the server says it wrote.
 */
async function downloadFile(path) {
  let response;
  try {
    response = await fetch(path, { credentials: 'same-origin' });
  } catch {
    throw new ApiError(0, { error: 'network' });
  }
  activity.last = Date.now();
  if (!response.ok) {
    let data = null;
    try {
      data = await response.json();
    } catch {
      data = null;
    }
    if (response.status === 401 && typeof showLogin === 'function') showLogin(data && data.error === 'session_idle' ? 'idle' : 'expired');
    throw new ApiError(response.status, data);
  }
  const name = /filename="([^"]+)"/.exec(response.headers.get('content-disposition') || '');
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = h('a', { href: url, download: name ? name[1] : 'export' });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return Number(response.headers.get('x-export-rows') || 0);
}

// ---------------------------------------------------------------- plain words

/** What each server code means, for staff. Unknown codes fall back to a readable form. */
const ERRORS = {
  network: 'Could not reach the server. Check your connection and try again.',
  unauthorized: 'Please sign in again.',
  forbidden: 'Your role is not allowed to do this. Ask an admin.',
  invalid_login: 'Email or password is wrong.',
  locked: 'Too many tries. Wait 15 minutes, then try again.',
  sponsor_exists: 'A sponsor with this name already exists. Pick it from the list instead.',
  name_too_short: 'The name needs at least 2 characters.',
  daily_locked: "Today's and past puzzles can't be replaced: players may already have played them. Only future days can.",
  bad_period: 'The end must be after the start.',
  split_must_match_winners: 'Give one percentage for each winning place.',
  split_over_100_percent: 'The prize split adds up to more than 100%.',
  unknown_country: 'That country has no config yet.',
  unknown_pool: 'That prize pool no longer exists.',
  bad_status_change: "That pool can't move to this status from where it is now.",
  not_finished: "The pool hasn't ended yet, so it can't be settled.",
  not_reviewable: 'This withdrawal has already been dealt with. The list has been refreshed.',
  first_withdrawal_hold: "This is the player's first withdrawal: it's held for 72 hours before it can be approved.",
  reason_required: 'Please give a reason (at least 5 characters). It goes in the audit log.',
  insufficient_balance: "The player doesn't have that many points available.",
  needs_a_different_admin: 'A different admin has to approve this large adjustment.',
  already_decided: 'Someone already decided this. The list has been refreshed.',
  unknown_user: 'That player no longer exists.',
  unknown_or_resolved_flag: 'That risk flag was already resolved.',
  cannot_disable_self: "You can't disable your own login.",
  unknown_staff: 'That staff login no longer exists.',
  already_recorded: 'That day already has an entry. Use Edit in the table to correct it.',
  no_entry_for_day: 'There is no entry for that day to correct.',
  not_found: 'Not found. It may have been removed.',
  rate_limited: 'Too many requests. Wait a moment and try again.',
  session_idle: 'You were signed out after 15 minutes without activity.',
  password_change_required: 'Choose a new password first: you signed in with a temporary one.',
  wrong_current_password: 'Your current password is not right.',
  wrong_code: 'That code did not work. Use the newest code from your authenticator app (each code works once).',
  password_too_short: 'The new password needs at least 12 characters.',
  password_too_long: 'The new password is too long (200 characters at most).',
  password_too_common: 'That password is too common or too easy to guess. Try a few unrelated words with a number.',
  password_has_name: 'The new password must not contain your email name.',
  password_same: 'The new password must be different from your current one.',
  password_spaces_at_ends: 'The new password must not start or end with a space.',
  cannot_reset_self: 'You cannot reset your own login here. Use Change password, or ask another admin.',
  cannot_change_own_role: 'You cannot change your own role. Ask another admin.',
  rate_limited: 'Too many tries in a short time. Wait a moment, then try again.',
};

/** The password rules, as shown on screen (the server checks the same ones). */
const PASSWORD_RULES = [
  'At least 12 characters.',
  'Not a common password (like Password123 or qwerty), and not your email name.',
  'Different from your current password.',
  'Tip: three or four unrelated words with a number, like Mango-Lagoon-Kettle-42.',
];

/** Names of form fields, as staff see them on screen. */
const FIELDS = {
  name: 'Name', contact: 'Contact', title: 'Title', rules: 'Rules shown to players', sponsor_id: 'Sponsor',
  period_start: 'Starts', period_end: 'Ends', total_rp: 'Total RP', payout_split: 'Prize split', winners_count: 'Winners',
  reason: 'Reason', amount_rp: 'RP', email: 'Email', role: 'Role', q: 'Search', body: 'Note',
  current_password: 'Current password', new_password: 'New password', code: 'Code',
};

function explain(body, status) {
  const code = body && body.error;
  if (code === 'invalid_input') {
    const field = FIELDS[body.field] || String(body.field || 'A field').replace(/_/g, ' ');
    const limit = body.limit;
    const rules = {
      required: `${field} is missing.`,
      minLength: `${field} needs at least ${limit} characters.`,
      maxLength: `${field} can have at most ${limit} characters.`,
      minimum: `${field} must be at least ${limit}.`,
      maximum: `${field} can be at most ${limit}.`,
      format: `${field} isn't in the right format.`,
      pattern: `${field} isn't in the right format.`,
      enum: `${field} isn't one of the allowed choices.`,
      type: `${field} has the wrong kind of value.`,
      additionalProperties: 'The form sent something the server does not accept. Reload the page.',
    };
    return rules[body.rule] || `${field} isn't valid.`;
  }
  if (code && ERRORS[code]) return ERRORS[code];
  if (code) return `${code.charAt(0).toUpperCase()}${code.slice(1).replace(/_/g, ' ')}.`;
  if (status >= 500) return 'Something went wrong on the server. Try again; if it keeps happening, check the server log.';
  return `Request failed (${status}).`;
}

// ---------------------------------------------------------------- formatting

const naira = (kobo) => (kobo === null || kobo === undefined ? '—' : `₦${(Number(kobo) / 100).toLocaleString('en-NG', { minimumFractionDigits: 2 })}`);
const num = (value) => (value === null || value === undefined ? '—' : Number(value).toLocaleString('en-NG'));
const LAGOS = 'Africa/Lagos';
/** Times are always shown in Lagos time, whatever the computer's time zone. */
const when = (value) => (value ? new Date(value).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: LAGOS }) : '—');
const day = (value) => (value ? new Date(value).toLocaleDateString('en-GB', { dateStyle: 'medium', timeZone: LAGOS }) : '—');
/** Lagos is UTC+1 all year (no daylight saving). */
const LAGOS_OFFSET_MS = 3600_000;
/** A Lagos wall-clock value for an <input type="datetime-local">. */
const toLagosInput = (ms) => new Date(ms + LAGOS_OFFSET_MS).toISOString().slice(0, 16);
/** The moment a Lagos wall-clock input means, as an ISO string. */
const fromLagosInput = (value) => new Date(`${value}:00+01:00`).toISOString();
/** Today's date in Lagos, YYYY-MM-DD. */
const lagosToday = (ms = Date.now()) => new Date(ms + LAGOS_OFFSET_MS).toISOString().slice(0, 10);

const LABELS = {
  risk_review: 'Open risk flag: check the player first',
  payout_limit: 'Over the 40% payout limit this month',
  payout_unclear: 'Provider unclear after 5 tries: check by hand',
  account_rejected: 'The bank refused the account',
  account_deleted: 'Player deleted their account',
  shared_payout_destination: 'Payout account used by another player',
  multiple_accounts_on_device: 'Several accounts on one device',
  device_farm: 'Device farm (many accounts on one device)',
  robotic_timing: 'Robotic timing',
  impossible_streak: 'Impossible score',
  ad_reward_burst: 'Ad-reward burst',
  referral_ring: 'Referral ring',
  integrity_failed: 'Device integrity check failed',
  shared_network: 'Shared network address (weak)',
  network_signup_burst: 'Sign-up burst on one network (weak)',
  phone_reverified_after_inactivity: 'Number re-verified after a long gap',
  cleared_by_reviewer: 'Cleared by a reviewer',
  flag_resolved: 'A flag was resolved',
  same_device_referral: 'Referral from the same device',
  shared_payout_referral: 'Referral sharing a payout account',
  self_referral: 'Tried to use their own invite code',
  prize_award: 'Prize',
  sponsor_view: 'Sponsor video',
  reversal: 'Returned (reversal)',
};
const label = (code) => (code ? LABELS[code] || String(code).replace(/_/g, ' ') : '');
const pill = (status) => h('span', { class: `pill ${status}` }, String(status).replace(/_/g, ' '));

// ---------------------------------------------------------------- messages

/** Messages live outside the page, so they survive the page redrawing. */
function toast(text, ok) {
  const region = document.getElementById('toasts');
  const el = h('div', { class: `toast ${ok ? 'ok' : 'err'}`, role: ok ? 'status' : 'alert' }, text,
    h('button', { type: 'button', class: 'close', 'aria-label': 'Dismiss', onclick: () => el.remove() }, '×'));
  region.append(el);
  setTimeout(() => el.remove(), ok ? 6000 : 12000);
  return el;
}
const message = toast;

/**
 * Runs an action from a button: locks the button while it works (no double
 * sends), shows a clear message either way, then redraws the page.
 * Options: confirm (a question asked first), reload (default true).
 */
async function act(button, fn, done, options = {}) {
  if (button && button.disabled) return undefined;
  if (options.confirm && !(await confirmBox(options.confirm))) return undefined;
  const lock = button ? lockButton(button) : () => {};
  try {
    const result = await fn();
    toast(typeof done === 'function' ? done(result) : done, true);
    if (options.reload !== false) await route();
    return result;
  } catch (error) {
    toast(error.message, false);
    if (error.code === 'not_reviewable' || error.code === 'already_decided') await route();
    return undefined;
  } finally {
    lock();
  }
}

/** Locks a button (or a menu) while its action runs. */
function lockButton(control) {
  control.disabled = true;
  control.classList.add('busy');
  control.setAttribute('aria-busy', 'true');
  return () => {
    control.disabled = false;
    control.classList.remove('busy');
    control.removeAttribute('aria-busy');
  };
}

/** A submit handler for a form: checks it first, then runs act on its submit button. */
function onSubmit(form, check, run, done, options) {
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const values = formValues(form);
    const problem = check ? check(values) : '';
    if (problem) {
      toast(problem, false);
      return;
    }
    act(form.querySelector('button[type="submit"]'), () => run(values), done, options);
  });
  form.noValidate = true;
  return form;
}

// ---------------------------------------------------------------- dialogs

/**
 * A confirmation box for risky actions. Pass a string, or
 * { title, body, confirm, danger, reason } to ask for a reason too.
 * Resolves to false, true, or the reason text.
 */
function confirmBox(options) {
  const o = typeof options === 'string' ? { title: options } : options;
  return new Promise((resolve) => {
    const reason = o.reason ? h('input', { name: 'reason', minlength: 5, maxlength: 300, placeholder: o.reason }) : null;
    const error = h('p', { class: 'field-error', hidden: true });
    const close = (value) => {
      backdrop.remove();
      document.removeEventListener('keydown', onKey);
      resolve(value);
    };
    const ok = h('button', { type: 'submit', class: o.danger ? 'danger solid' : '' }, o.confirm || 'Confirm');
    const form = h('form', {
      class: 'dialog', role: 'dialog', 'aria-modal': 'true', 'aria-label': o.title,
      onsubmit: (event) => {
        event.preventDefault();
        if (reason) {
          const text = reason.value.trim();
          if (text.length < 5) {
            error.textContent = 'Please give a reason of at least 5 characters. It goes in the audit log.';
            error.hidden = false;
            reason.focus();
            return;
          }
          close(text);
        } else close(true);
      },
    },
    h('h2', { class: 'flush' }, o.title),
    o.body ? h('p', { class: 'muted' }, o.body) : '',
    reason ? field(o.reasonLabel || 'Reason (kept in the audit log)', reason) : '',
    error,
    h('div', { class: 'actions' }, h('button', { type: 'button', class: 'secondary', onclick: () => close(false) }, 'Cancel'), ok));
    const backdrop = h('div', { class: 'backdrop', onclick: (event) => { if (event.target === backdrop) close(false); } }, form);
    const onKey = (event) => { if (event.key === 'Escape') close(false); };
    document.addEventListener('keydown', onKey);
    document.body.append(backdrop);
    (reason || ok).focus();
  });
}

// ---------------------------------------------------------------- page bits

const main = () => document.getElementById('main');

function page(title, ...content) {
  const parts = content.flat(Infinity).filter((part) => part !== null && part !== undefined && part !== false && part !== '');
  main().replaceChildren(h('h1', {}, title), ...parts);
  main().focus({ preventScroll: true });
}

function loading() {
  main().replaceChildren(h('div', { class: 'loading', role: 'status' }, h('span', { class: 'spinner' }), 'Loading…'));
}

function field(text, input, hint) {
  if (!input.id) input.id = `f-${Math.random().toString(36).slice(2, 9)}`;
  return h('div', { class: 'field' }, h('label', { for: input.id }, text), input, hint ? h('p', { class: 'hint' }, hint) : '');
}

function formValues(form) {
  return Object.fromEntries(new FormData(form).entries());
}

/** A plain table; `empty` says what to do when there is nothing yet. */
function table(headers, rows, empty = 'Nothing here yet.') {
  return h('div', { class: 'table-wrap' }, h(
    'table',
    {},
    h('thead', {}, h('tr', {}, headers.map((title) => h('th', { class: title.startsWith('#') ? 'num' : '', scope: 'col' }, title.replace(/^#/, ''))))),
    h('tbody', {}, rows.length ? rows : h('tr', {}, h('td', { colspan: headers.length, class: 'empty' }, empty))),
  ));
}

const RANK = { viewer: 1, reviewer: 2, admin: 3 };
const can = (role) => Boolean(state.me) && RANK[state.me.role] >= RANK[role];
