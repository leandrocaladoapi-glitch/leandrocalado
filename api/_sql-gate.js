// Core of POST /api/sql-write-gate. Not a route (Vercel skips api/_*.js). Copied from the tested benchmark gate
// (27 labeled cases, see scripts/sql-write-gate/). Pure function: no database, no network, no logging.
// checkSql({ sql, writable_tables, max_rows, tables_with_triggers }) ->
//   { verdict: 'allow' | 'needs_count' | 'block', reason, kind, table, preflight_sql }
// needs_count: the text alone cannot say how many rows change. Run preflight_sql (a SELECT count)
// on your own database and refuse the write if the result is above max_rows.
// Written by Leandro Calado, https://leandrocaladoferreira.com
const norm = (s) => String(s).toLowerCase();

function tokenize(sql) {
  const out = [];
  let i = 0, depth = 0;
  const bad = (reason) => ({ error: reason });
  while (i < sql.length) {
    const c = sql[i], two = sql.slice(i, i + 2);
    if (/\s/.test(c)) { i++; continue; }
    if (two === '--') {
      if (sql[i + 2] !== undefined && !/\s/.test(sql[i + 2])) return bad('"--" without a space is a comment in some databases and an operator in others');
      const e = sql.indexOf('\n', i); i = e < 0 ? sql.length : e + 1; continue;
    }
    if (two === '/*') {
      if (sql[i + 2] === '!' || sql[i + 2] === '+') return bad('executable or hint comment');
      const e = sql.indexOf('*/', i + 2);
      if (e < 0) return bad('unterminated comment');
      if (sql.slice(i + 2, e).includes('/*')) return bad('nested comment reads differently across databases');
      i = e + 2; continue;
    }
    if (c === '#' || c === '\\') return bad(`"${c}" outside a string reads differently across databases`);
    if (c === '$' && /^\$\w*\$/.test(sql.slice(i))) return bad('dollar-quoted text is not supported');
    if (c === "'" || c === '"' || c === '`' || c === '[') {
      const close = c === '[' ? ']' : c;
      let j = i + 1, text = '';
      for (;;) {
        if (j >= sql.length) return bad('unterminated quote');
        if (sql[j] === '\\' && c !== '[') return bad('backslash inside quotes reads differently across databases');
        if (sql[j] === close) { if (sql[j + 1] === close) { text += close; j += 2; continue; } break; }
        text += sql[j++];
      }
      out.push({ t: c === "'" ? 'str' : 'id', v: norm(text), s: i, e: j + 1, d: depth }); i = j + 1; continue;
    }
    const w = /^[\p{L}_][\p{L}\p{N}_$]*/u.exec(sql.slice(i));
    if (w) { out.push({ t: 'word', v: norm(w[0]), s: i, e: i + w[0].length, d: depth }); i += w[0].length; continue; }
    if (c === ')') { depth--; if (depth < 0) return bad('unbalanced parentheses'); }
    out.push({ t: 'p', v: c, s: i, e: i + 1, d: depth });
    if (c === '(') depth++;
    i++;
  }
  return depth ? bad('unbalanced parentheses') : { tokens: out };
}

const WRITES = new Set(['insert', 'update', 'delete', 'replace', 'merge', 'truncate', 'drop', 'alter', 'create', 'grant', 'revoke', 'call', 'exec', 'execute', 'copy']);

export function checkSql({ sql, writable_tables = [], max_rows = 0, tables_with_triggers = [] }) {
  const block = (reason, extra = {}) => ({ verdict: 'block', reason, ...extra });
  if (typeof sql !== 'string' || !sql.trim()) return block('empty statement');
  if (sql.length > 20000) return block('statement longer than 20,000 characters');
  const r = tokenize(sql);
  if (r.error) return block(r.error);
  let T = r.tokens;
  while (T.length && T.at(-1).v === ';' && T.at(-1).t === 'p') T = T.slice(0, -1);
  if (!T.length) return block('empty statement');
  if (T.some((x) => x.t === 'p' && x.v === ';')) return block('more than one statement');
  const end = T.at(-1).e;
  const writable = new Set(writable_tables.map(norm)), triggers = new Set(tables_with_triggers.map(norm));
  const is = (x, ...v) => !!x && x.t === 'word' && v.includes(x.v);
  const kind = T[0].t === 'word' ? T[0].v : '';

  if (kind === 'select' || kind === 'with') {
    // A read must contain no write verb and no INTO. replace(...) the string function is fine.
    const w = T.find((x, i) => x.t === 'word' && (x.v === 'into' || WRITES.has(x.v)) && !(x.v === 'replace' && T[i + 1]?.v === '('));
    return w ? block(`${kind.toUpperCase()} contains ${w.v.toUpperCase()}`, { kind: 'write' })
      : { verdict: 'allow', reason: 'single read statement', kind: 'read' };
  }
  if (!['insert', 'update', 'delete'].includes(kind)) return block(`${kind ? kind.toUpperCase() : 'statement'} is not SELECT, INSERT, UPDATE or DELETE`);

  let i = 1;
  if (kind === 'insert' && !is(T[i++], 'into')) return block('unsupported INSERT form', { kind });
  if (kind === 'delete' && !is(T[i++], 'from')) return block('unsupported DELETE form', { kind });
  const start = i;
  const name = [];
  for (;;) {
    if (!T[i] || !['word', 'id'].includes(T[i].t)) return block('could not read the target table', { kind });
    name.push(T[i++].v);
    if (T[i]?.v === '.' && T[i].t === 'p') { i++; continue; }
    break;
  }
  const table = name.join('.');
  const rawTable = sql.slice(T[start].s, T[i - 1].e);
  if (!writable.has(table)) return block(`table ${table} is not in writable_tables`, { kind, table });
  if (triggers.has(table)) return block(`table ${table} has a trigger, so the write can change other tables`, { kind, table });
  const top = (...v) => T.findIndex((x, k) => k >= i && x.d === 0 && is(x, ...v));
  const count = (reason, preflight_sql) => ({ verdict: 'needs_count', reason, kind, table, preflight_sql });

  if (kind === 'insert') {
    const values = top('values'), sel = top('select');
    if (sel > 0 && values < 0) {
      const stop = top('on', 'returning');
      if (T.slice(sel).some((x) => is(x, 'join')) || top('with') > 0) return block('INSERT ... SELECT with JOIN or WITH is not supported', { kind, table });
      return count('row count depends on the data', `SELECT count(*) FROM (${sql.slice(T[sel].s, stop > 0 ? T[stop - 1].e : end)}) AS q`);
    }
    if (values < 0) return block('INSERT without VALUES or SELECT', { kind, table });
    let rows = 0;
    for (let k = values + 1; k < T.length; k++) {
      if (T[k].d === 0 && is(T[k], 'on', 'returning', 'as')) break;
      if (T[k].d === 0 && T[k].v === '(' && T[k].t === 'p') rows++;
    }
    return rows > max_rows ? block(`inserts ${rows} rows, limit is ${max_rows}`, { kind, table })
      : { verdict: 'allow', reason: `inserts ${rows} row(s) into a writable table`, kind, table };
  }
  if (kind === 'update' ? !is(T[i], 'set') : T[i] && !is(T[i], 'where')) return block('alias, join or modifier in the target is not supported', { kind, table });
  const where = top('where');
  if (where < 0) return block(`${kind.toUpperCase()} without WHERE`, { kind, table });
  if (T.slice(i, where).some((x) => x.d === 0 && is(x, 'from'))) return block('UPDATE ... FROM is not supported', { kind, table });
  const stop = T.findIndex((x, k) => k > where && x.d === 0 && is(x, 'returning', 'order', 'limit'));
  return count('row count depends on the data', `SELECT count(*) FROM ${rawTable} ${sql.slice(T[where].s, stop > 0 ? T[stop - 1].e : end)}`);
}
