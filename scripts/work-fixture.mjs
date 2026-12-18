import { tasksOf } from '../src/server/platform/tasks/index.js';
import { forbidden, conflict, badRequest } from '../src/server/platform/http/errors.js';
import { hasPermissionAnywhere } from '../src/server/platform/auth/index.js';

export const members = {};
for (const site of ['a', 'b']) {
  for (const [prefix, role, a, b] of [
    ['eng', 'SE', 'Asha Rao', 'Kiran Patel'],
    ['lead', 'CM', 'Ravi Das', 'Uma Sen'],
    ['pm', 'PM', 'Meera Shah', 'Arun Roy'],
    ['buy', 'PROCIC', 'Dev Kumar', 'Neha Ali'],
    ['field', 'SE', 'Isha Singh', 'Aman Gill'],
  ])
    members[prefix + site] = { name: site === 'a' ? a : b, role, sites: [site] };
}
members.director = { name: 'Anil Rao', role: 'DIR', sites: ['a', 'b'] };
members.finance = { name: 'Leela Jain', role: 'CFO', sites: ['a', 'b'] };
members.sourcing = { name: 'Ali Khan', role: 'PROCMGR', sites: ['a', 'b'] };
members.accounts = { name: 'Nina Paul', role: 'ACCMGR', sites: ['a', 'b'] };

const hour = 3600000;
const day = 24 * hour;
const finished = ['closed', 'rejected'];
const stages = ['authorize', 'stock', 'budget', 'recommend', 'spend', 'order', 'receive', 'match'];
const route = (site) => [
  'lead' + site,
  'buy' + site,
  'pm' + site,
  'sourcing',
  'finance',
  'buy' + site,
  'lead' + site,
  'accounts',
];
const quotes = [
  { supplier: 'River Steel', rate: 62000, freight: 1800, days: 3 },
  { supplier: 'Civic Metals', rate: 61500, freight: 2500, days: 5 },
  { supplier: 'East Mill', rate: 63100, freight: 1200, days: 2 },
];
function price(quantity) {
  const rows = quotes.map((q) => {
    const subtotal = q.rate * quantity + q.freight;
    const tax = Math.round(subtotal * 0.18);
    return { ...q, quantity, tax, total: subtotal + tax };
  });
  const best = Math.min(...rows.map((q) => q.total));
  return rows.map((q) => ({ ...q, variance: q.total - best }));
}
function requireValue(value) {
  if (!value) throw badRequest('Invalid work details');
}
function field(value) {
  requireValue(typeof value === 'string' && value.trim() && value.length <= 1000);
  return value;
}
function number(value) {
  requireValue(Number.isFinite(+value) && +value > 0 && +value < 10000000);
  return +value;
}
function record(row, actor, action, state, holder, note = '', proof = '', at = Date.now()) {
  row.history.push({
    actor,
    action,
    from: row.state,
    to: state,
    previous: row.holder,
    holder,
    elapsed: at - row.since,
    at,
    note,
    proof,
  });
  if (holder !== row.holder) row.since = at;
  row.holder = holder;
  row.state = state;
  row.version++;
}
/**
 * @template {object} Fields
 * @param {Fields} extra Fields specific to this kind of work.
 */
function make(id, site, kind, title, owner, holder, state, age, extra) {
  const created = Date.now() - age * hour;
  const row = {
    id,
    site,
    kind,
    title,
    owner,
    created,
    since: created,
    due: created + 24 * hour,
    version: 0,
    history: [],
    ...extra,
  };
  record(row, owner, 'create', state, holder, '', '', created);
  return row;
}
function material(id, site, quantity, age) {
  return make(id, site, 'material', 'TMT steel · Fe 500', 'eng' + site, 'lead' + site, 'authorize', age, {
    quantity,
    unit: 't',
    budget: 380000,
    quotes: price(quantity),
    route: route(site),
  });
}
function seed() {
  const rows = [];
  for (const site of ['a', 'b']) {
    const engineer = 'eng' + site,
      pm = 'pm' + site;
    const task = {
      reviewer: pm,
      creator: pm,
      location: 'Block 2',
      quantity: 65,
      unit: 'm²',
      priority: 'high',
      required: 'MB reference',
    };
    const blocked = make('T1' + site, site, 'task', 'Slab shuttering', engineer, engineer, 'blocked', 125, task);
    record(
      blocked,
      engineer,
      'block',
      'blocked',
      engineer,
      'Props delayed · release stores stock',
      '',
      blocked.created + hour,
    );
    const delegated = make('T2' + site, site, 'task', 'Check column alignment', engineer, engineer, 'open', 4, {
      ...task,
      until: Date.now() + day,
    });
    record(delegated, engineer, 'delegate', 'open', 'field' + site, 'North wing cover', '', delegated.created + hour);
    const review = make('T3' + site, site, 'task', 'Confirm footing levels', engineer, engineer, 'working', 30, task);
    record(review, engineer, 'submit', 'review', pm, 'Levels checked', 'MB-42 · p. 17', review.created + hour);
    rows.push(
      blocked,
      delegated,
      review,
      material('M1' + site, site, 5, 3),
      make('C1' + site, site, 'chat', 'South slab needs steel before Friday', engineer, engineer, 'posted', 2, {
        source: 'M1' + site,
      }),
      make('P1' + site, site, 'plan', 'Morning · slab concrete', engineer, engineer, 'working', 3, {
        reviewer: pm,
        supervisor: 'lead' + site,
        foreman: 'field' + site,
        crew: 8,
        needed: 10,
        quantity: 60,
        actual: 42,
        unit: 'm³',
        cost: 350,
        materialCost: 4100,
      }),
    );
  }
  /** @type {ReturnType<typeof material> & { holder?: string, supplier?: number, invoice?: number, received?: number }} */
  const invoice = material('M2a', 'a', 4, 60);
  invoice.supplier = 0;
  invoice.invoice = invoice.quotes[0].total + 5600;
  invoice.received = 4;
  for (let i = 0; i < 7; i++)
    record(
      invoice,
      invoice.holder,
      stages[i],
      stages[i + 1],
      invoice.route[i + 1],
      [
        'Need verified',
        'No stock or duplicate',
        'Within allowance',
        'Meets delivery date',
        'Spend authorized',
        'Simulated PO-14',
        'Received 4 t',
      ][i],
      'GR-' + (i + 1),
      invoice.created + (i + 1) * hour,
    );
  rows.push(invoice);
  return rows;
}
function identify(actor) {
  const person = Object.hasOwn(members, actor.user) && members[actor.user];
  if (!person || !actor.sessionId || actor.companyId !== 1 || !actor.roles.includes(person.role))
    throw forbidden('Access denied');
  return {
    ...person,
    id: actor.user,
    team: hasPermissionAnywhere(actor, 'tsk.team.view') && ['DIR', 'PM', 'CM'].includes(person.role),
  };
}
function visible(me, row) {
  if (!me.sites.includes(row.site)) return false;
  if (['CFO', 'ACCMGR', 'PROCMGR'].includes(me.role))
    return row.kind === 'material' && (me.role === 'PROCMGR' || row.history.some((h) => h.to === 'spend'));
  return (
    me.team ||
    row.kind === 'chat' ||
    [row.owner, row.holder, row.creator, row.reviewer, ...(row.route ?? [])].includes(me.id) ||
    row.history.some((h) => h.holder === me.id)
  );
}
function actions(me, row) {
  if (finished.includes(row.state)) return [];
  if (row.kind === 'chat') return me.role === 'DIR' ? ['reply'] : ['reply', 'follow'];
  if (row.holder !== me.id) return row.kind === 'task' ? ['comment'] : [];
  if (row.state === 'review') return me.id === row.owner ? [] : ['close', 'return'];
  if (row.kind === 'material') {
    if (row.state === 'returned') return ['revise'];
    if (me.id === row.owner) return [];
    if (row.state === 'held') return ['correct', 'return'];
    if (row.state === 'match' && (row.invoice !== row.quotes[row.supplier].total || row.received !== row.quantity))
      return ['hold', 'return'];
    return [row.state, 'return', 'reject'];
  }
  if (row.kind === 'plan') return ['progress', 'submit'];
  const available = {
    open: ['acknowledge'],
    accepted: ['start'],
    working: ['progress', 'block', 'help', 'submit'],
    blocked: ['start', 'help'],
    returned: ['progress', 'submit'],
  };
  return [...available[row.state], 'comment', ...(me.id === row.owner ? ['delegate'] : [])];
}
export function createDesk(db) {
  const rows = seed();
  const seen = new Map();
  const core = tasksOf(db);
  const thresholds = [0, 1, 2].map((level) => (level ? Number(core.param('tsk.escalate_level' + level + '_days', 1)) : 0));
  function sweep() {
    const now = Date.now();
    for (const row of rows) {
      if (finished.includes(row.state) || row.kind === 'chat') continue;
      if (row.until && row.until <= now) {
        record(row, 'system', 'expire', row.state, row.owner, '', '', row.until);
        delete row.until;
      }
      const late = (now - row.due) / day;
      const recipients = ['lead' + row.site, 'pm' + row.site, 'director'];
      if (late <= 0 && late >= -1 && !row.history.some((h) => h.action === 'reminder' && h.holder === row.holder))
        record(row, 'system', 'reminder', row.state, row.holder);
      thresholds.forEach((threshold, i) => {
        if (late > threshold && !row.history.some((h) => h.action === 'escalate' && h.note === recipients[i]))
          record(row, 'system', 'escalate', row.state, row.holder, recipients[i]);
      });
    }
  }
  /** @param {{site?: string, id?: string}} [query] */
  function read(actor, query = {}) {
    const { site, id } = query;
    const me = identify(actor);
    sweep();
    const allowed = rows.filter((row) => visible(me, row));
    if ((site && !me.sites.includes(site)) || (id && !allowed.some((r) => r.id === id && (!site || r.site === site))))
      throw forbidden('Access denied');
    const people = Object.fromEntries(
      Object.entries(members)
        .filter(([, p]) => p.sites.some((s) => me.sites.includes(s)))
        .map(([key, p]) => [key, p.name]),
    );
    return {
      me,
      people,
      rows: allowed
        .filter((r) => !site || r.site === site)
        .map((row) => ({
          ...row,
          unread:
            row.kind === 'chat' && row.history.at(-1).actor !== me.id && seen.get(me.id + ':' + row.id) !== row.version,
          actions: actions(me, row),
        })),
    };
  }
  function change(actor, input) {
    const me = identify(actor);
    sweep();
    requireValue(input && typeof input === 'object');
    const { id, version, action, site, kind, owner, reviewer, source } = input;
    const proof = input.proof ? field(input.proof) : '';
    const note = input.note ? field(input.note) : '';
    const image = input.image;
    if (image)
      requireValue(typeof image === 'string' && /^data:image\/(jpeg|png);base64,[a-zA-Z0-9+/=]{20,44000}$/.test(image));
    if (action === 'create' && version !== rows.filter((r) => visible(me, r)).length) throw conflict('Refresh required');
    if (action === 'create') {
      if (!me.sites.includes(site) || !['SE', 'PM', 'CM', 'PROCIC'].includes(me.role)) throw forbidden('Access denied');

      requireValue(['task', 'chat', 'material', 'plan'].includes(kind) && (!source || kind === 'task'));
      const key = kind[0].toUpperCase() + (rows.length + 1) + site;
      let row;
      if (kind === 'material') {
        requireValue(me.id === 'eng' + site);
        row = material(key, site, number(input.quantity), 0);
        row.title = field(input.title);
      } else {
        const title = field(input.title);
        if (source)
          requireValue(
            rows.some(
              (r) =>
                r.site === site &&
                r.id === source &&
                visible(me, r) &&
                r.kind === 'chat' &&
                r.version === input.sourceVersion,
            ),
          );
        if (kind === 'chat') {
          const link = input.link;
          if (link)
            requireValue(
              rows.some((r) => r.site === site && visible(me, r) && r.id === link && ['task', 'material'].includes(r.kind)),
            );
          row = make(key, site, kind, title, me.id, me.id, 'posted', 0, { source: link });
        } else {
          requireValue(
            ['task', 'plan'].includes(kind) &&
              ['eng' + site, 'field' + site].includes(owner) &&
              ['pm' + site, 'lead' + site].includes(reviewer),
          );
          const due = Date.parse(input.due);
          requireValue(due > Date.now());
          row = make(key, site, kind, title, owner, owner, kind === 'plan' ? 'working' : 'open', 0, {
            creator: me.id,
            location: field(input.location),
            quantity: number(input.quantity),
            unit: field(input.unit),
            reviewer,
            due,
            priority: field(input.priority),
            required: field(input.required),
            source,
          });
          if (kind === 'plan')
            Object.assign(row, {
              crew: number(input.crew),
              needed: number(input.needed),
              supervisor: 'lead' + site,
              foreman: 'field' + site,
              cost: number(input.cost),
              materialCost: number(input.materialCost),
              actual: 0,
            });
        }
      }
      Object.assign(row.history[0], { actor: me.id, proof, note, image });
      rows.push(row);
      if (source) {
        const origin = rows.find((r) => r.id === source);
        record(origin, me.id, 'follow', origin.state, origin.holder, key);
      }
    } else {
      const row = rows.find((r) => r.id === id);
      if (!row || !visible(me, row)) throw forbidden('Access denied');
      if (site && site !== row.site) throw forbidden('Access denied');
      if (row.version !== version) throw conflict('Refresh required');
      if (action === 'read' && row.kind === 'chat') {
        seen.set(me.id + ':' + row.id, version);
        return read(actor);
      }
      if (!actions(me, row).includes(action) || action === 'follow') throw forbidden('Access denied');
      if (
        [
          'return',
          'reject',
          'block',
          'help',
          'progress',
          'reply',
          'hold',
          'recommend',
          'stock',
          'budget',
          'delegate',
        ].includes(action)
      )
        field(note);
      if (['submit', 'receive', 'correct', 'stock'].includes(action)) requireValue(proof || image);
      let state = row.state,
        holder = row.holder;
      if (action === 'comment') {
        field(note);
      } else if (action === 'delegate') {
        requireValue(
          ['field' + row.site, 'eng' + row.site].includes(input.delegate) &&
            input.delegate !== row.owner &&
            Date.parse(input.until) > Date.now(),
        );
        holder = input.delegate;
        row.until = Date.parse(input.until);
      } else if (action === 'return') {
        state = 'returned';
        holder = row.owner;
      } else if (['reject', 'close'].includes(action)) {
        state = action === 'reject' ? 'rejected' : 'closed';
        holder = null;
      } else if (row.kind === 'material') {
        if (action === 'revise') {
          row.quantity = number(input.quantity);
          row.quotes = price(row.quantity);
          delete row.supplier;
          delete row.invoice;
          delete row.received;
          state = 'authorize';
          holder = row.route[0];
        } else if (action === 'hold') state = 'held';
        else if (action === 'correct') {
          row.invoice = number(input.invoice);
          state = 'match';
        } else {
          if (action === 'recommend') {
            requireValue([0, 1, 2].includes(+input.supplier));
            row.supplier = +input.supplier;
          }
          if (action === 'receive') {
            const received = number(input.received),
              invoice = number(input.invoice);
            Object.assign(row, { received, invoice });
          }
          const next = stages.indexOf(action) + 1;
          state = stages[next] ?? 'closed';
          holder = row.route[next] ?? null;
        }
      } else {
        if (row.kind === 'plan') row.actual = number(input.actual);
        if (action === 'submit') {
          state = 'review';
          holder = row.reviewer;
          delete row.until;
        }
        if (action === 'acknowledge') state = 'accepted';
        if (action === 'start') state = 'working';
        if (action === 'block') state = 'blocked';
      }
      record(row, me.id, action, state, holder, note, proof);
      Object.assign(row.history.at(-1), {
        image,
        quantity: row.quantity,
        supplier: row.supplier,
        invoice: row.invoice,
        actual: row.actual,
      });
    }
    return read(actor);
  }
  return { read, change };
}
