// Core of POST /api/sql-write-gate. Not a route (Vercel skips api/_*.js). Copied from the tested benchmark gate
// (27 labeled cases, see scripts/sql-write-gate/). Pure function: no database, no network, no logging.
// checkSql({ sql, writable_tables, max_rows, tables_with_triggers, tables_with_cascades, readable_tables, views }) ->
//   { verdict: 'allow' | 'needs_count' | 'block', reason_code, reason, kind, table, tables_read, preflight_sql, cascade_sql, view_sql, unverified_functions, function_sql }
// reason_code is stable (one of REASON_CODES) so an agent can branch on it; reason is the human text and may change.
// needs_count: the text alone cannot say how many rows change. Run preflight_sql (a SELECT count)
// on your own database and refuse the write if the result is above max_rows.
// cascade_sql (DELETE only, Postgres): preflight_sql counts rows of the target table. A foreign key with ON DELETE CASCADE,
// SET NULL or SET DEFAULT changes other tables too, and the text does not show it. This catalog query lists them.
// unverified_functions: called functions the gate does not know. A user-defined function can write, and the text
// does not show it. function_sql (Postgres) asks the catalog about each one: volatility, whose rights it runs with, language, and
// stop_because, which is null only when none of those is a reason to stop. Run it BEFORE preflight_sql: the count runs the same WHERE.
// tables_read: every table the text reads, by name; null when the FROM clause has a form the gate does not parse. An INSERT ... VALUES
// or an UPDATE can copy a table the agent should not see. With readable_tables, a read outside the list, or null, is a block.
// The write target counts as read only when it is also in a FROM or the statement has RETURNING.
// view_sql (Postgres): the text cannot say that a name is a view. This catalog query lists, for every table name in the statement
// (read or written), the views behind it and the relations each view reads. No rows means none of the names is a view.
// views: names the caller already knows are views. A write into one is a block, since it changes another table.
// checkBatch({ statements, ...same options }) checks 1 to 6 statements in the order they will run. The gate never sees data, so it
// cannot say what a count will be after an earlier write: count_after names the writes that must have run first.
// Written by Leandro Calado, https://leandrocaladoferreira.com
const norm = (s) => String(s).toLowerCase();

// Stable machine-readable codes. New codes may be added; existing ones keep their meaning.
export const REASON_CODES = {
  read_only: 'allow: a single read statement',
  insert_within_limit: 'allow: INSERT ... VALUES with no more rows than max_rows into a writable table',
  count_required: 'needs_count: the row count depends on the data; run preflight_sql first',
  empty_statement: 'block: no SQL in the statement',
  too_long: 'block: longer than 20,000 characters',
  ambiguous_comment: 'block: a comment that databases read differently (--x, /*! */, nested or unterminated)',
  ambiguous_quoting: 'block: quoting or escapes that databases read differently (#, backslash, dollar quotes, unterminated quote)',
  unbalanced_parentheses: 'block: parentheses do not balance',
  multiple_statements: 'block: more than one statement',
  write_inside_read: 'block: a SELECT or WITH that contains INTO or a write verb',
  side_effect_function: 'block: calls a function that writes, runs SQL text, reads server files, changes the session or takes a lock',
  statement_not_allowed: 'block: not SELECT, INSERT, UPDATE or DELETE (DDL, GRANT, COPY, CALL, ...)',
  unsupported_form: 'block: a form the gate cannot read safely (UPDATE ... FROM, INSERT ... SELECT with JOIN, alias or join in the target, ...)',
  not_writable: 'block: the target table is not in writable_tables',
  table_has_trigger: 'block: the target table is listed in tables_with_triggers',
  table_has_cascade: 'block: DELETE from a table listed in tables_with_cascades',
  writes_through_view: 'block: the target is listed in views, so the write changes another table',
  not_readable: 'block: reads a table that is not in readable_tables (only when readable_tables is sent)',
  read_unclear: 'block: readable_tables was sent and the gate cannot tell which tables the statement reads',
  no_where: 'block: UPDATE or DELETE without WHERE',
  row_limit_exceeded: 'block: INSERT ... VALUES with more rows than max_rows',
};

function tokenize(sql) {
  const out = [];
  let i = 0, depth = 0;
  const bad = (reason, code = 'ambiguous_quoting') => ({ error: reason, code });
  while (i < sql.length) {
    const c = sql[i], two = sql.slice(i, i + 2);
    if (/\s/.test(c)) { i++; continue; }
    if (two === '--') {
      if (sql[i + 2] !== undefined && !/\s/.test(sql[i + 2])) return bad('"--" without a space is a comment in some databases and an operator in others', 'ambiguous_comment');
      const e = sql.indexOf('\n', i); i = e < 0 ? sql.length : e + 1; continue;
    }
    if (two === '/*') {
      if (sql[i + 2] === '!' || sql[i + 2] === '+') return bad('executable or hint comment', 'ambiguous_comment');
      const e = sql.indexOf('*/', i + 2);
      if (e < 0) return bad('unterminated comment', 'ambiguous_comment');
      if (sql.slice(i + 2, e).includes('/*')) return bad('nested comment reads differently across databases', 'ambiguous_comment');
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
      out.push({ t: c === "'" ? 'str' : 'id', v: norm(text), raw: text, q: c, s: i, e: j + 1, d: depth }); i = j + 1; continue;
    }
    const w = /^[\p{L}_][\p{L}\p{N}_$]*/u.exec(sql.slice(i));
    if (w) { out.push({ t: 'word', v: norm(w[0]), s: i, e: i + w[0].length, d: depth }); i += w[0].length; continue; }
    if (c === ')') { depth--; if (depth < 0) return bad('unbalanced parentheses', 'unbalanced_parentheses'); }
    out.push({ t: 'p', v: c, s: i, e: i + 1, d: depth });
    if (c === '(') depth++;
    i++;
  }
  return depth ? bad('unbalanced parentheses', 'unbalanced_parentheses') : { tokens: out };
}

const WRITES = new Set(['insert', 'update', 'delete', 'replace', 'merge', 'truncate', 'drop', 'alter', 'create', 'grant', 'revoke', 'call', 'exec', 'execute', 'copy']);

// Functions that change something, run SQL passed as text, read server files or hold the session, even inside a SELECT.
// From the volatile functions in pg_proc (PostgreSQL 19) plus dblink, tablefunc and MySQL names. By name, any schema.
const RISKY = [
  ['runs SQL passed as text', /^(dblink\w*|(query|cursor)_to_xml(schema|_and_xmlschema)?|ts_stat|crosstab\w*|connectby)$/],
  ['reads or writes server files or large objects', /^(pg_read_(binary_)?file|pg_ls_\w+|pg_stat_file|load_file|lo_(?!get$|tell)\w+|lowrite|loread)$/],
  ['changes the server, a session or a sequence', /^(setval|set_config|setseed|pg_(terminate|cancel)_backend|pg_reload_conf|pg_rotate_logfile|pg_promote|pg_switch_wal|pg_wal_replay_(pause|resume)|pg_backup_\w+|pg_(create|drop|copy|replication|logical|clear|restore|log|sync|import|extension_config)_\w+|pg_stat_(reset\w*|clear_snapshot|force_next_flush)|pg_export_snapshot|pg_stop_making_pinned_objects|pg_nextoid|pg_notify|binary_upgrade_\w+|brin_(de)?summarize_\w+|gin_clean_pending_list)$/],
  ['takes a lock or stalls the session', /^(pg_(try_)?advisory_\w+|get_lock|release_lock|release_all_locks|pg_sleep\w*|sleep|benchmark)$/],
];
const words = (s) => new Set(s.split(/\s+/));
const NOT_CALLS = words('in exists any all some and or not on using over filter values select from where when then else case as by having union except intersect distinct lateral group between like ilike similar to join left right inner outer cross full natural interval array row limit offset fetch set returning partition rollup cube sets materialized conflict key window is with recursive escape default into insert update delete table only order end within');
const KNOWN = words(`count sum avg min max stddev stddev_pop stddev_samp variance var_pop var_samp median mode corr array_agg string_agg group_concat listagg json_agg jsonb_agg json_object_agg jsonb_object_agg bool_and bool_or every percentile_cont percentile_disc approx_count_distinct
  row_number rank dense_rank percent_rank cume_dist ntile lag lead first_value last_value nth_value
  coalesce nullif ifnull nvl isnull greatest least if iif decode cast try_cast convert safe_cast
  lower upper initcap trim ltrim rtrim btrim length char_length character_length octet_length substring substr position strpos instr replace translate concat concat_ws split_part lpad rpad reverse repeat format quote_literal quote_ident regexp_replace regexp_match regexp_matches regexp_like regexp_substr regexp_count starts_with ascii chr md5 sha256 encode to_char to_number to_date to_timestamp overlay
  abs ceil ceiling floor round trunc truncate mod power pow sqrt exp ln log log10 sign random rand pi sin cos tan div width_bucket
  now current_date current_time current_timestamp localtimestamp localtime clock_timestamp statement_timestamp transaction_timestamp getdate sysdate curdate curtime date time datetime timestamp timestamptz date_trunc date_part date_add date_sub dateadd datediff date_diff timestampdiff timestampadd extract age make_date make_timestamp make_interval julianday strftime unix_timestamp from_unixtime year month day hour minute second week quarter last_day
  json_extract json_value json_query json_build_object jsonb_build_object json_build_array jsonb_build_array to_json to_jsonb row_to_json json_array_elements jsonb_array_elements json_array_elements_text jsonb_array_elements_text jsonb_set json_each jsonb_each json_object json_array jsonb_typeof json_typeof json_array_length jsonb_array_length
  unnest generate_series array_length cardinality array_position array_to_string string_to_array array_append array_cat gen_random_uuid uuid_generate_v4 uuidv4 uuidv7 uuid typeof grouping hash currval lastval nextval
  numeric decimal varchar char character varying nvarchar nchar float double int integer bigint smallint text bit varbit binary varbinary boolean bernoulli system`);

// Every name directly followed by "(", minus keywords, CTE names, column aliases and the INSERT target at index `skip`.
function calls(T, skip = -1) {
  const out = [];
  T.forEach((x, k) => {
    if (k === skip || !['word', 'id'].includes(x.t) || T[k + 1]?.t !== 'p' || T[k + 1].v !== '(') return;
    if (x.t === 'word' && NOT_CALLS.has(x.v) && T[k - 1]?.v !== '.') return;
    if (T[k - 1]?.t === 'word' && T[k - 1].v === 'as') return;
    const close = T.findIndex((y, j) => j > k + 1 && y.t === 'p' && y.v === ')' && y.d === T[k + 1].d);
    if (T[close + 1]?.v === 'as' && (T[close + 2]?.v === '(' || ['not', 'materialized'].includes(T[close + 2]?.v))) return;
    const schema = T[k - 1]?.t === 'p' && T[k - 1].v === '.' ? T[k - 2]?.v : '';
    // As Postgres stores the name: folded to lowercase unless quoted. The quote character tells a Postgres name from `name` and [name].
    const as = (y) => ({ name: y.raw ?? y.v, quote: y.t === 'id' ? y.q : '' });
    out.push({ parts: schema ? [as(T[k - 2]), as(x)] : [as(x)], name: x.v, full: schema ? `${schema}.${x.v}` : x.v, known: KNOWN.has(x.v) && (!schema || schema === 'pg_catalog') });
  });
  return out;
}

const JOINERS = ['join', 'straight_join', 'apply'];
const FROM_END = ['where', 'group', 'having', 'order', 'limit', 'offset', 'fetch', 'union', 'intersect', 'except', 'minus', 'window', 'returning', 'qualify'];
const NOT_ALIAS = new Set([...JOINERS, ...FROM_END, ...words('natural left right inner outer full cross on using for with tablesample as lateral only')]);

// { names, spelled }: the tables a statement reads, lowercase and as written, in order of appearance, or null when a form is not parsed. Default deny: after a table
// name only an alias, a join, ON/USING or the end of the FROM clause is accepted, so an unknown form never hides a table.
// A CTE name is skipped only where it is in scope: in WITH users AS (SELECT * FROM users), the inner users is the real table.
function tablesRead(sql, T, target) {
  const is = (x, ...v) => !!x && x.t === 'word' && v.includes(x.v);
  const p = (x, v) => !!x && x.t === 'p' && x.v === v;
  const named = (x) => !!x && (x.t === 'id' || x.t === 'word');
  const closeOf = (k) => T.findIndex((y, j) => j > k && p(y, ')') && y.d === T[k].d);
  const opener = (k) => { for (let j = k - 1; j >= 0; j--) if (p(T[j], '(') && T[j].d === T[k].d - 1) return j; return -1; };
  const found = new Set(), spelled = new Set(), ctes = [];

  for (let k = 0; k < T.length; k++) {
    if (!is(T[k], 'with') || !(k === 0 || p(T[k - 1], '('))) continue;
    const open = opener(k), scopeEnd = open < 0 ? T.length : closeOf(open);
    let j = k + 1;
    const recursive = is(T[j], 'recursive');
    if (recursive) j++;
    for (;;) {
      const name = T[j++];
      if (!named(name)) return null;
      if (p(T[j], '(')) j = closeOf(j) + 1;
      if (!is(T[j++], 'as')) return null;
      if (is(T[j], 'not')) j++;
      if (is(T[j], 'materialized')) j++;
      if (!p(T[j], '(') || !(is(T[j + 1], 'select', 'with', 'values', 'table') || p(T[j + 1], '('))) return null;
      const end = closeOf(j);
      ctes.push({ name, from: recursive ? j : end, to: scopeEnd });
      j = end + 1;
      if (!p(T[j], ',')) break;
      j++;
    }
  }
  // Reads one table name at k. Returns the index after it, or -1.
  const read = (k) => {
    if (!named(T[k])) return -1;
    const parts = [T[k].v], written = [sql.slice(T[k].s, T[k].e)];
    let j = k + 1;
    while (p(T[j], '.')) { if (!named(T[j + 1])) return -1; parts.push(T[j + 1].v); written.push(sql.slice(T[j + 1].s, T[j + 1].e)); j += 2; }
    // A function in FROM is covered by unverified_functions and the risky list.
    if (p(T[j], '(')) return closeOf(j) + 1;
    // Same spelling and same quoting only: "Users" and users are two names in Postgres.
    const cte = parts.length === 1 && ctes.some((c) => c.name.v === T[k].v && c.name.t === T[k].t && c.name.raw === T[k].raw && k > c.from && k < c.to);
    if (!cte) { found.add(parts.join('.')); spelled.add(written.join('.')); }
    return j;
  };
  // Reads a FROM list that starts at k, at one depth. Returns false when a form is not known.
  const list = (k, nested = 0) => {
    const d = T[k]?.d;
    if (nested > 50) return false;
    for (;;) {
      while (is(T[k], 'lateral', 'only')) k++;
      if (p(T[k], '(')) {
        if (!is(T[k + 1], 'select', 'with', 'values', 'table') && !list(k + 1, nested + 1)) return false;
        k = closeOf(k) + 1;
      } else if ((k = read(k)) < 0) return false;
      if (is(T[k], 'as')) { if (!named(T[++k])) return false; k++; } else if (named(T[k]) && !(T[k].t === 'word' && NOT_ALIAS.has(T[k].v))) k++;
      if (p(T[k], '(')) k = closeOf(k) + 1;
      const conflict = is(T[k], 'on') && is(T[k + 1], 'conflict', 'duplicate');
      if (!T[k] || p(T[k], ')') || conflict || is(T[k], ...FROM_END)) return true;
      if (!p(T[k], ',') && !is(T[k], 'on', 'using', 'natural', 'left', 'right', 'inner', 'outer', 'full', 'cross', ...JOINERS)) return false;
      while (T[k] && !(T[k].d === d && (p(T[k], ',') || is(T[k], ...JOINERS)))) {
        if (T[k].d < d || (p(T[k], ')') && T[k].d === d - 1)) return true;
        if (T[k].d === d && (is(T[k], ...FROM_END) || (is(T[k], 'on') && is(T[k + 1], 'conflict', 'duplicate')))) return true;
        k++;
      }
      if (!T[k]) return true;
      k++;
    }
  };
  for (let k = 0; k < T.length; k++) {
    if (is(T[k], 'pivot', 'unpivot', 'summarize', 'describe', 'show') && p(T[k - 1], '(')) return null;
    // SQLite and DuckDB read a table in "x IN name".
    if (is(T[k], 'in') && !p(T[k + 1], '(') && T[k + 1]?.t !== 'str') return null;
    if (is(T[k], 'table') && !p(T[k + 1], '(')) { if (read(k + 1) < 0) return null; continue; }
    if (!is(T[k], 'from') || (k === 1 && is(T[0], 'delete'))) continue;
    if (is(T[k - 1], 'distinct') && (is(T[k - 2], 'is') || (is(T[k - 2], 'not') && is(T[k - 3], 'is')))) continue;
    const o = opener(k);
    if (o > 0 && is(T[o - 1], 'extract', 'substring', 'trim', 'overlay') && !is(T[o + 1], 'select', 'with')) continue;
    if (!list(k + 1)) return null;
  }
  if (target && T.some((x) => is(x, 'returning'))) found.add(target);
  return { names: [...found], spelled: [...spelled] };
}

// Every table a DELETE from `target` changes through foreign keys, followed through chains of ON DELETE CASCADE.
// Reads pg_constraint, not information_schema, which hides constraints from a role that does not own the table.
// The ::regclass cast raises an error on an unknown table, so a wrong name never looks like "no cascades".
const cascadeSql = (target) => `WITH RECURSIVE fk AS (SELECT conrelid, confrelid, conname, confdeltype FROM pg_catalog.pg_constraint WHERE contype = 'f' AND confdeltype IN ('c', 'n', 'd')), hit AS (SELECT * FROM fk WHERE confrelid = '${target.replaceAll("'", "''")}'::regclass UNION SELECT fk.* FROM fk JOIN hit ON fk.confrelid = hit.conrelid AND hit.confdeltype = 'c') SELECT conrelid::regclass::text AS changed_table, confrelid::regclass::text AS through_table, conname AS foreign_key, CASE confdeltype WHEN 'c' THEN 'rows deleted' WHEN 'n' THEN 'column set to null' ELSE 'column set to default' END AS effect FROM hit`;

const NOT_POSTGRES = /(^|\.)[`[]/; // `name` or [name]
// One row per relation read by a view, starting from the names in the statement and following views over views and materialized
// views. A view that reads no user relation still gives a row, with reads null. Postgres keeps no dependency on its own catalogs,
// so a system table behind a view is not listed. An unknown name raises an error, as in cascade_sql.
const viewSql = (names) => `WITH RECURSIVE dep AS (SELECT DISTINCT v.oid AS view_oid, d.refobjid AS reads_oid FROM pg_catalog.pg_class v JOIN pg_catalog.pg_rewrite r ON r.ev_class = v.oid AND r.ev_type = '1' LEFT JOIN pg_catalog.pg_depend d ON d.classid = 'pg_catalog.pg_rewrite'::regclass AND d.objid = r.oid AND d.refclassid = 'pg_catalog.pg_class'::regclass AND d.refobjid <> v.oid WHERE v.relkind IN ('v', 'm')), hit AS (SELECT n.oid AS named, dep.* FROM unnest(ARRAY[${names.map((n) => `'${n.replaceAll("'", "''")}'`).join(', ')}]::regclass[]) AS n(oid) JOIN dep ON dep.view_oid = n.oid UNION SELECT hit.named, dep.* FROM hit JOIN dep ON dep.view_oid = hit.reads_oid) SELECT hit.named::regclass::text AS name_in_sql, hit.view_oid::regclass::text AS view, hit.reads_oid::regclass::text AS reads, CASE c.relkind WHEN 'v' THEN 'view' WHEN 'm' THEN 'materialized view' WHEN 'f' THEN 'foreign table' ELSE 'table' END AS reads_kind, CASE WHEN EXISTS (SELECT 1 FROM pg_catalog.pg_options_to_table(v.reloptions) o WHERE o.option_name = 'security_invoker' AND o.option_value::boolean) THEN 'the caller' ELSE 'view owner ' || pg_catalog.pg_get_userbyid(v.relowner) END AS reads_with_rights_of FROM hit JOIN pg_catalog.pg_class v ON v.oid = hit.view_oid LEFT JOIN pg_catalog.pg_class c ON c.oid = hit.reads_oid ORDER BY 1, 2, 3`;

// One row per function that has the name (an overload is another function), or one row with function null when the name is not found:
// a missing function never looks like a safe one. An unqualified name is looked up through the search_path, as the statement does.
// The planner trusts provolatile and so does this query: a function declared STABLE can still call one that writes.
const functionSql = (found) => `WITH named(name_in_sql, in_schema, proname) AS (VALUES ${found.map((parts) => `(${[parts.map((x) => x.name).join('.'), parts.length > 1 ? parts[0].name : null, parts.at(-1).name].map((v) => (v === null ? 'NULL' : `'${v.replaceAll("'", "''")}'`) + '::text').join(', ')})`).join(', ')}) SELECT n.name_in_sql, p.oid::regprocedure::text AS function, CASE p.provolatile WHEN 'v' THEN 'volatile' WHEN 's' THEN 'stable' WHEN 'i' THEN 'immutable' END AS volatility, CASE WHEN p.prosecdef THEN 'function owner ' || pg_catalog.pg_get_userbyid(p.proowner) WHEN NOT p.prosecdef THEN 'the caller' END AS runs_with_rights_of, l.lanname::text AS language, pg_catalog.has_function_privilege(p.oid, 'EXECUTE') AS you_may_call_it, CASE WHEN p.oid IS NULL THEN 'no function with this name was found' WHEN p.provolatile = 'v' THEN 'volatile: it may write' WHEN p.prosecdef THEN 'it runs with the rights of its owner' WHEN p.prokind = 'a' THEN 'aggregate: check its transition function' END AS stop_because FROM named n LEFT JOIN pg_catalog.pg_proc p ON p.proname = n.proname AND CASE WHEN n.in_schema IS NULL THEN pg_catalog.pg_function_is_visible(p.oid) ELSE p.pronamespace = (SELECT s.oid FROM pg_catalog.pg_namespace s WHERE s.nspname = n.in_schema) END LEFT JOIN pg_catalog.pg_language l ON l.oid = p.prolang ORDER BY 1, 2`;

// Adds tables_read, view_sql and function_sql to an answer that is not a block, and blocks a read outside readable_tables when that list is sent.
export function checkSql({ readable_tables, ...options }) {
  const { tokens, spelled_target, unknown_calls, ...r } = checkWrite(options);
  if (r.verdict === 'block') return r;
  const read = tablesRead(options.sql, tokens, r.kind === 'read' ? null : r.table);
  const tables_read = read?.names ?? null;
  if (readable_tables) {
    const block = (reason_code, reason) => ({ verdict: 'block', reason_code, reason, kind: r.kind, ...(r.table ? { table: r.table } : {}), tables_read });
    if (!tables_read) return block('read_unclear', 'cannot tell which tables the statement reads');
    const readable = new Set(readable_tables.map(norm)), outside = tables_read.filter((t) => !readable.has(t));
    if (outside.length) return block('not_readable', `reads ${outside.join(', ')}, not in readable_tables`);
  }
  // Backtick and bracket names are not Postgres. With a FROM clause that was not parsed, a partial list would look complete.
  const names = read && [...new Set([...(spelled_target ? [spelled_target] : []), ...read.spelled])];
  const f = unknown_calls && !unknown_calls.flat().some((x) => ['`', '['].includes(x.quote)) ? { function_sql: functionSql(unknown_calls) } : {};
  return { ...r, ...f, tables_read, ...(names?.length && !names.some((n) => NOT_POSTGRES.test(n)) ? { view_sql: viewSql(names) } : {}) };
}

function checkWrite({ sql, writable_tables = [], max_rows = 0, tables_with_triggers = [], tables_with_cascades = [], views = [] }) {
  const block = (reason_code, reason, extra = {}) => ({ verdict: 'block', reason_code, reason, ...extra });
  if (typeof sql !== 'string' || !sql.trim()) return block('empty_statement', 'empty statement');
  if (sql.length > 20000) return block('too_long', 'statement longer than 20,000 characters');
  const r = tokenize(sql);
  if (r.error) return block(r.code, r.error);
  let T = r.tokens;
  while (T.length && T.at(-1).v === ';' && T.at(-1).t === 'p') T = T.slice(0, -1);
  if (!T.length) return block('empty_statement', 'empty statement');
  if (T.some((x) => x.t === 'p' && x.v === ';')) return block('multiple_statements', 'more than one statement');
  const end = T.at(-1).e;
  const writable = new Set(writable_tables.map(norm)), triggers = new Set(tables_with_triggers.map(norm)), cascades = new Set(tables_with_cascades.map(norm));
  const is = (x, ...v) => !!x && x.t === 'word' && v.includes(x.v);
  const kind = T[0].t === 'word' ? T[0].v : '';

  // Returns a block for a risky function, or { unverified_functions, unknown_calls } to add to the answer.
  const functions = (tokens, extra, skip) => {
    const found = calls(tokens, skip);
    for (const { name, full } of found) {
      const why = RISKY.find(([, re]) => re.test(name))?.[0] ?? (name === 'nextval' && kind !== 'insert' ? 'changes the server, a session or a sequence' : null);
      if (why) return block('side_effect_function', `calls ${full}(), which ${why}`, { ...extra, function: full });
    }
    const unknown = found.filter((c) => !c.known);
    // "Purge" and purge are two functions in Postgres, so they stay two entries here even if unverified_functions shows one name.
    const unknown_calls = [...new Map(unknown.map((c) => [JSON.stringify(c.parts.map((x) => x.name)), c.parts])).values()];
    return unknown.length ? { unverified_functions: [...new Set(unknown.map((c) => c.full))], unknown_calls } : {};
  };

  if (kind === 'select' || kind === 'with') {
    // A read must contain no write verb and no INTO. replace(...) the string function is fine.
    const w = T.find((x, i) => x.t === 'word' && (x.v === 'into' || WRITES.has(x.v)) && !(x.v === 'replace' && T[i + 1]?.v === '('));
    if (w) return block('write_inside_read', `${kind.toUpperCase()} contains ${w.v.toUpperCase()}`, { kind: 'write' });
    const f = functions(T, { kind: 'write' });
    return f.verdict ? f : { verdict: 'allow', reason_code: 'read_only', reason: 'single read statement', kind: 'read', ...f, tokens: T };
  }
  if (!['insert', 'update', 'delete'].includes(kind)) return block('statement_not_allowed', `${kind ? kind.toUpperCase() : 'statement'} is not SELECT, INSERT, UPDATE or DELETE`);

  let i = 1;
  if (kind === 'insert' && !is(T[i++], 'into')) return block('unsupported_form', 'unsupported INSERT form', { kind });
  if (kind === 'delete' && !is(T[i++], 'from')) return block('unsupported_form', 'unsupported DELETE form', { kind });
  const start = i;
  const name = [];
  for (;;) {
    if (!T[i] || !['word', 'id'].includes(T[i].t)) return block('unsupported_form', 'could not read the target table', { kind });
    name.push(T[i++].v);
    if (T[i]?.v === '.' && T[i].t === 'p') { i++; continue; }
    break;
  }
  const table = name.join('.');
  const rawTable = sql.slice(T[start].s, T[i - 1].e);
  const spelled_target = T.slice(start, i).map((x) => sql.slice(x.s, x.e)).join('');
  if (!writable.has(table)) return block('not_writable', `table ${table} is not in writable_tables`, { kind, table });
  if (triggers.has(table)) return block('table_has_trigger', `table ${table} has a trigger, so the write can change other tables`, { kind, table });
  if (kind === 'delete' && cascades.has(table)) return block('table_has_cascade', `a DELETE from ${table} changes other tables through a foreign key`, { kind, table });
  if (views.some((v) => norm(v) === table)) return block('writes_through_view', `${table} is a view, so the write changes the table behind it`, { kind, table });
  // Checked before any preflight_sql is built: the count query runs the same WHERE, with the same functions.
  const f = functions(T, { kind, table }, i - 1);
  if (f.verdict) return f;
  const top = (...v) => T.findIndex((x, k) => k >= i && x.d === 0 && is(x, ...v));
  const count = (reason, preflight_sql) => ({ verdict: 'needs_count', reason_code: 'count_required', reason, kind, table, preflight_sql, ...f, tokens: T, spelled_target });

  if (kind === 'insert') {
    const values = top('values'), sel = top('select');
    if (sel > 0 && values < 0) {
      const stop = top('on', 'returning');
      if (T.slice(sel).some((x) => is(x, 'join')) || top('with') > 0) return block('unsupported_form', 'INSERT ... SELECT with JOIN or WITH is not supported', { kind, table });
      return count('row count depends on the data', `SELECT count(*) FROM (${sql.slice(T[sel].s, stop > 0 ? T[stop - 1].e : end)}) AS q`);
    }
    if (values < 0) return block('unsupported_form', 'INSERT without VALUES or SELECT', { kind, table });
    let rows = 0;
    for (let k = values + 1; k < T.length; k++) {
      if (T[k].d === 0 && is(T[k], 'on', 'returning', 'as')) break;
      if (T[k].d === 0 && T[k].v === '(' && T[k].t === 'p') rows++;
    }
    return rows > max_rows ? block('row_limit_exceeded', `inserts ${rows} rows, limit is ${max_rows}`, { kind, table })
      : { verdict: 'allow', reason_code: 'insert_within_limit', reason: `inserts ${rows} row(s) into a writable table`, kind, table, ...f, tokens: T, spelled_target };
  }
  if (kind === 'update' ? !is(T[i], 'set') : T[i] && !is(T[i], 'where')) return block('unsupported_form', 'alias, join or modifier in the target is not supported', { kind, table });
  const where = top('where');
  if (where < 0) return block('no_where', `${kind.toUpperCase()} without WHERE`, { kind, table });
  if (T.slice(i, where).some((x) => x.d === 0 && is(x, 'from'))) return block('unsupported_form', 'UPDATE ... FROM is not supported', { kind, table });
  const stop = T.findIndex((x, k) => k > where && x.d === 0 && is(x, 'returning', 'order', 'limit'));
  const answer = count('row count depends on the data', `SELECT count(*) FROM ${rawTable} ${sql.slice(T[where].s, stop > 0 ? T[stop - 1].e : end)}`);
  // Backtick and bracket names are not Postgres, so there is no catalog query to offer for them.
  return kind === 'delete' && !NOT_POSTGRES.test(spelled_target) ? { ...answer, cascade_sql: cascadeSql(spelled_target) } : answer;
}

export const MAX_STATEMENTS = 6;
// One result per statement, same shape as checkSql plus index (0-based). verdict is the strictest of them.
// count_after lists every earlier statement that may write, on purpose not only those on the same table: a cascade,
// a trigger or a view can carry a change across tables, and the text does not show it. Blocked statements do not run.
export function checkBatch({ statements, ...options }) {
  const earlier = [];
  const results = statements.map((sql, index) => {
    const r = { index, ...checkSql({ sql, ...options }) };
    if (r.verdict === 'needs_count' && earlier.length) r.count_after = [...earlier];
    if (r.verdict !== 'block' && (r.kind !== 'read' || r.unverified_functions)) earlier.push(index);
    return r;
  });
  const verdict = ['block', 'needs_count', 'allow'].find((v) => results.some((r) => r.verdict === v));
  return { verdict, statements: results };
}
