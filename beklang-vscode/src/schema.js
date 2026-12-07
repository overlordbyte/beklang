'use strict';
// `.bekdb` jadval fayllari: o'qish, kanonik ko'rinish va hash, `bek.lock` bilan ishlash.
// VS Code'ga bog'liq emas.
//
//   -- database/main/public/users.bekdb
//   table users {
//       id      bigserial       primary key;
//       email   text            not null unique;
//       status  enum(UserStatus) not null default 'ACTIVE';
//       role_id bigint          references public.roles (id) -> RoleNotFound;
//       index (status);
//   }
//
// `-> ErrorNomi` — cheklov buzilganda chiqadigan error (v0.3). U ilovaning ma'lumoti, bazaniki emas:
// kanonik ko'rinishga va hashga kirmaydi.

const crypto = require('crypto');

const COLUMN_KEYWORDS = /^(primary|not|null|unique|default|references|check|collate|generated|on\s+delete\b|->)/i;
const ON_DELETE = /^on delete (restrict|cascade|set null|no action)\b/i;
const TABLE_CONSTRAINTS = /^(primary\s+key|unique\s+index|unique|index|check|foreign\s+key)\b/i;

/** `database/<ulanish>/<sxema>/<jadval>.bekdb` -> { connection, schema, table, key } */
function locate(rel) {
    const m = rel.match(/^database\/([a-z_][\w]*)\/([a-z_][\w]*)\/([^/]+)\.bekdb$/);
    if (!m) return null;
    return { connection: m[1], schema: m[2], table: m[3], key: `${m[1]}.${m[2]}.${m[3]}` };
}

function lineStarts(text) {
    const s = [0];
    for (let i = 0; i < text.length; i++) if (text[i] === '\n') s.push(i + 1);
    return s;
}

/** Izohlarni bo'shliq bilan almashtirish (pozitsiyalar saqlanadi). Matn literallari tegilmaydi — ular hashga kiradi. */
function maskSql(text) {
    let out = '';
    let inStr = false;
    for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (inStr) { out += c; if (c === '\'') inStr = false; continue; }
        if (c === '\'') { inStr = true; out += c; continue; }
        if (c === '-' && text[i + 1] === '-') {
            while (i < text.length && text[i] !== '\n') { out += ' '; i++; }
            if (i < text.length) out += '\n';
            continue;
        }
        out += c;
    }
    return out;
}

/** Qavslar va matnlarni hisobga olib, `;` bo'yicha bo'lish. */
function splitStatements(body, base) {
    const out = [];
    let depth = 0, start = 0, inStr = false;
    for (let i = 0; i < body.length; i++) {
        const c = body[i];
        if (inStr) { if (c === '\'') inStr = false; continue; }
        if (c === '\'') { inStr = true; continue; }
        if (c === '(') depth++;
        else if (c === ')') depth--;
        else if (c === ';' && depth === 0) {
            out.push({ text: body.slice(start, i), offset: base + start });
            start = i + 1;
        }
    }
    if (body.slice(start).trim()) out.push({ text: body.slice(start), offset: base + start, unterminated: true });
    return out;
}

/** Ifodani qavs chuqurligida keyingi kalit so'zgacha o'qish. */
function readUntilKeyword(s) {
    let depth = 0, inStr = false;
    for (let i = 0; i < s.length; i++) {
        const c = s[i];
        if (inStr) { if (c === '\'') inStr = false; continue; }
        if (c === '\'') { inStr = true; continue; }
        if (c === '(') depth++;
        else if (c === ')') depth--;
        else if (depth === 0 && /\s/.test(c) && COLUMN_KEYWORDS.test(s.slice(i).trimStart()) && i > 0) {
            return s.slice(0, i).trim();
        }
    }
    return s.trim();
}

function readParens(s) {
    const open = s.indexOf('(');
    if (open < 0) return null;
    let depth = 0, inStr = false;
    for (let i = open; i < s.length; i++) {
        if (inStr) { if (s[i] === '\'') inStr = false; continue; }
        if (s[i] === '\'') { inStr = true; continue; }
        if (s[i] === '(') depth++;
        else if (s[i] === ')' && --depth === 0) return { inner: s.slice(open + 1, i), end: i + 1 };
    }
    return null;
}

/**
 * Jadval faylini o'qiydi.
 * @returns {{ table, columns: Map<string, Column>, constraints: Array, references: Array, enums: Array, errors: Array }}
 */
function parseSchema(text, rel = '') {
    const starts = lineStarts(text);
    const posOf = (o) => {
        let l = 0;
        while (l + 1 < starts.length && starts[l + 1] <= o) l++;
        return { line: l, character: o - starts[l] };
    };
    const src = maskSql(text);
    const result = { rel, table: null, tableAt: null, columns: new Map(), constraints: [], references: [], enums: [], errors: [], constraintErrors: [] };
    const err = (message, offset, length = 1) => result.errors.push({ message, ...posOf(offset), length });

    const head = src.match(/\btable\s+([a-z_][\w]*)\s*\{/i);
    if (!head) {
        err('Jadval e\'loni topilmadi: `table <nom> { ... }`', 0, 5);
        return result;
    }
    result.table = head[1];
    result.tableAt = { ...posOf(head.index + head[0].indexOf(head[1])), length: head[1].length };
    const open = head.index + head[0].length;
    const close = src.lastIndexOf('}');
    if (close < open) {
        err('Jadval `}` bilan yopilmagan', head.index, 5);
        return result;
    }
    if (src.slice(close + 1).trim()) err('Faylda bitta jadval bo\'ladi', close + 1);

    for (const st of splitStatements(src.slice(open, close), open)) {
        const raw = st.text;
        const lead = raw.length - raw.trimStart().length;
        const s = raw.trim().replace(/\s+/g, ' ');
        if (!s) continue;
        const at = st.offset + lead;
        if (st.unterminated) err('Ko\'rsatma `;` bilan tugashi kerak', at, Math.min(s.length, 20));

        // `-> Error` nomlarining o'rni: shu ko'rsatmadagi har `->` dan keyingi so'z
        const arrows = [...raw.matchAll(/->\s*([A-Za-z_]\w*)/g)].map((a) => ({ name: a[1], offset: st.offset + a.index + a[0].length - a[1].length }));
        const arrowAt = (k) => arrows[k] ? { ...posOf(arrows[k].offset), length: arrows[k].name.length } : { ...posOf(at), length: 1 };

        if (TABLE_CONSTRAINTS.test(s)) {
            const arrow = s.match(/\s*->\s*([A-Za-z_]\w*)\s*$/);
            const body = arrow ? s.slice(0, arrow.index) : s;
            if (arrow) {
                const kind = /^(primary|unique)/i.test(body) ? 'unique' : /^check/i.test(body) ? 'check' : 'other';
                const cols = kind === 'check' ? [] : (body.match(/\(([^)]*)\)/) || [null, ''])[1].split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
                result.constraintErrors.push({ kind, error: arrow[1], columns: cols, ...arrowAt(0) });
            } else if (/->/.test(s)) {
                err('`->` dan keyin error nomi yoziladi: `unique (a, b) -> ErrorNomi;`', at, Math.min(s.length, 20));
            }
            result.constraints.push(normalizeConstraint(body));
            const ref = s.match(/references\s+([a-z_]\w*\.[a-z_]\w*)\s*\(([^)]*)\)/i);
            if (ref) result.references.push({ table: ref[1], ...posOf(at + raw.trimStart().indexOf(ref[1])), length: ref[1].length });
            continue;
        }

        // Ustun: nom tip [cheklovlar...]
        const nameM = s.match(/^([a-z_][\w]*)\s+(.*)$/i);
        if (!nameM) {
            err(`Ustun ta'rifi tushunilmadi: \`${s}\``, at, Math.min(s.length, 30));
            continue;
        }
        const name = nameM[1].toLowerCase();
        let rest = nameM[2];
        const col = { name, type: null, enumName: null, notNull: false, primaryKey: false, unique: false, default: null, references: null, checks: [], ...posOf(at), length: nameM[1].length };

        const en = rest.match(/^enum\(\s*([A-Z]\w*)\s*\)/);
        if (en) {
            col.enumName = en[1];
            col.type = 'text';
            result.enums.push({ name: en[1], ...posOf(at + raw.trimStart().indexOf(en[1])), length: en[1].length });
            rest = rest.slice(en[0].length).trim();
        } else {
            const type = readUntilKeyword(rest);
            col.type = type;
            rest = rest.slice(type.length).trim();
        }
        let last = null;        // oxirgi cheklov: `-> Error` shunga tegishli
        let arrowNo = 0;
        while (rest) {
            let mm;
            if ((mm = rest.match(/^->\s*([A-Za-z_]\w*)/))) {
                if (!last) {
                    err('`-> Error` faqat `unique`, `primary key`, `references`, `on delete` yoki `check`dan keyin yoziladi', at, nameM[1].length);
                } else {
                    result.constraintErrors.push({ kind: last, error: mm[1], columns: [name], ...arrowAt(arrowNo) });
                }
                arrowNo++;
                last = null;
                rest = rest.slice(mm[0].length).trim();
                continue;
            }
            if ((mm = rest.match(ON_DELETE))) {
                if (!col.references) err('`on delete` faqat `references`dan keyin', at, nameM[1].length);
                else col.references += ` on delete ${mm[1].toLowerCase()}`;
                last = 'delete';
                rest = rest.slice(mm[0].length).trim();
                continue;
            }
            if ((mm = rest.match(/^primary key\b/i))) { col.primaryKey = true; col.notNull = true; last = 'unique'; }
            else if ((mm = rest.match(/^not null\b/i))) { col.notNull = true; last = null; }
            else if ((mm = rest.match(/^null\b/i))) { col.notNull = false; last = null; }
            else if ((mm = rest.match(/^unique\b/i))) { col.unique = true; last = 'unique'; }
            else if ((mm = rest.match(/^default\s+/i))) {
                const expr = readUntilKeyword(rest.slice(mm[0].length));
                col.default = expr;
                last = null;
                rest = rest.slice(mm[0].length + expr.length).trim();
                continue;
            } else if ((mm = rest.match(/^references\s+([a-z_]\w*\.[a-z_]\w*)\s*\(\s*([a-z_]\w*)\s*\)/i))) {
                col.references = `${mm[1].toLowerCase()}(${mm[2].toLowerCase()})`;
                result.references.push({ table: mm[1], ...posOf(at + raw.trimStart().indexOf(mm[1])), length: mm[1].length });
                last = 'references';
            } else if ((mm = rest.match(/^check\s*/i))) {
                const p = readParens(rest);
                if (!p) { err('`check (...)` qavssiz', at); break; }
                col.checks.push(p.inner.trim());
                last = 'check';
                rest = rest.slice(p.end).trim();
                continue;
            } else {
                err(`Noma'lum cheklov: \`${rest.split(' ')[0]}\``, at, nameM[1].length);
                break;
            }
            rest = rest.slice(mm[0].length).trim();
        }
        if (result.columns.has(name)) err(`Ustun ikki marta e'lon qilingan: \`${name}\``, at, nameM[1].length);
        result.columns.set(name, col);
    }
    if (!result.columns.size) err('Jadvalda ustun yo\'q', head.index, 5);
    return result;
}

/** Kichik harfga o'tkazish va bo'shliqlarni yig'ish — qo'shtirnoq ichidagi matn o'zgarmaydi ('ACTIVE' ≠ 'active'). */
function lowerOutsideQuotes(s) {
    return s.replace(/\s+/g, ' ').trim().split(/('(?:[^']|'')*')/).map((part, i) => (i % 2 ? part : part.toLowerCase())).join('');
}

function normalizeConstraint(s) {
    return lowerOutsideQuotes(s).split(/('(?:[^']|'')*')/).map((part, i) => (i % 2 ? part
        : part.replace(/\s*\(\s*/g, '(').replace(/\s*\)\s*/g, ') ').replace(/\s*,\s*/g, ', '))).join('').replace(/\s+/g, ' ').trim();
}

/** Tipni bitta shaklga keltirish (bazadagi `pg_catalog` ko'rinishi bilan bir xil). */
function normalizeType(t) {
    const s = t.toLowerCase().replace(/\s+/g, ' ').trim();
    const map = {
        int: 'integer', int4: 'integer', integer: 'integer', serial: 'integer',
        int8: 'bigint', bigint: 'bigint', bigserial: 'bigint',
        smallint: 'smallint', int2: 'smallint',
        bool: 'boolean', boolean: 'boolean',
        float8: 'double precision', 'double precision': 'double precision', float4: 'real', real: 'real',
        timestamptz: 'timestamp with time zone', 'timestamp with time zone': 'timestamp with time zone',
        timestamp: 'timestamp without time zone', 'timestamp without time zone': 'timestamp without time zone',
        time: 'time without time zone', 'time without time zone': 'time without time zone',
        date: 'date', text: 'text', uuid: 'uuid', jsonb: 'jsonb', json: 'json', bytea: 'bytea',
    };
    if (map[s]) return map[s];
    const vc = s.match(/^(?:varchar|character varying)\s*\((\d+)\)$/);
    if (vc) return `character varying(${vc[1]})`;
    const num = s.match(/^(?:numeric|decimal)\s*(\(\s*(\d+)\s*,\s*(\d+)\s*\))?$/);
    if (num) return num[1] ? `numeric(${num[2]},${num[3]})` : 'numeric';
    return s;
}

/**
 * Kanonik ko'rinish: ustunlar nomi bo'yicha tartiblangan, tiplar normal shaklda,
 * enum(...) BekLang enum qiymatlaridan yasalgan CHECK'ga aylangan.
 * @param {Map<string, string[]>} enumValues  enum nomi -> qiymatlari
 */
function canonical(parsed, schemaName, enumValues = new Map()) {
    const lines = [`table ${schemaName}.${parsed.table}`];
    for (const col of [...parsed.columns.values()].sort((a, b) => a.name.localeCompare(b.name))) {
        const parts = [`column ${col.name}`, normalizeType(col.type)];
        const serial = /^(big)?serial$/i.test(col.type.trim());
        parts.push(col.notNull || col.primaryKey ? 'not null' : 'null');
        if (serial) parts.push('default nextval');
        else if (col.default !== null) parts.push(`default ${lowerOutsideQuotes(col.default)}`);
        if (col.primaryKey) parts.push('primary key');
        if (col.unique) parts.push('unique');
        if (col.references) parts.push(`references ${col.references}`);
        const checks = [...col.checks.map((c) => lowerOutsideQuotes(c))];
        if (col.enumName) {
            const values = enumValues.get(col.enumName);
            checks.push(`${col.name} in (${values ? values.map((v) => `'${v}'`).join(', ') : `?${col.enumName}`})`);
        }
        for (const c of checks.sort()) parts.push(`check (${c})`);
        lines.push(parts.join(' | '));
    }
    for (const c of [...parsed.constraints].sort()) lines.push(`constraint ${c}`);
    return lines.join('\n') + '\n';
}

function hashOf(canonicalText) {
    return 'sha256:' + crypto.createHash('sha256').update(canonicalText, 'utf8').digest('hex');
}

/** `bek.lock` ichidagi `[database.<ulanish>]` bo'limlari -> Map('main.public.users' -> hash) */
function parseLock(text) {
    const out = new Map();
    let section = null;
    const lines = text.split(/\r?\n/);
    lines.forEach((line, i) => {
        const sec = line.match(/^\s*\[database\.([a-z_]\w*)\]\s*$/);
        if (sec) { section = sec[1]; return; }
        if (/^\s*\[/.test(line)) { section = null; return; }
        const kv = line.match(/^\s*"([a-z_]\w*\.[a-z_]\w*)"\s*=\s*"([^"]+)"/);
        if (section && kv) out.set(`${section}.${kv[1]}`, { hash: kv[2], line: i });
    });
    return out;
}

/** Lock faylining `[database.*]` qismini yozish (qolgan bo'limlar saqlanadi). */
function renderLock(previous, hashes) {
    const keep = [];
    let skipping = false;
    for (const line of (previous || '').split(/\r?\n/)) {
        if (/^\s*\[database\./.test(line)) { skipping = true; continue; }
        if (/^\s*\[/.test(line)) skipping = false;
        if (!skipping) keep.push(line);
    }
    const byConn = new Map();
    for (const [key, hash] of [...hashes].sort((a, b) => a[0].localeCompare(b[0]))) {
        const [conn, ...rest] = key.split('.');
        if (!byConn.has(conn)) byConn.set(conn, []);
        byConn.get(conn).push([rest.join('.'), hash]);
    }
    const blocks = [...byConn].map(([conn, list]) => {
        const width = Math.max(...list.map(([k]) => k.length)) + 2;
        return `[database.${conn}]\n` + list.map(([k, h]) => `${`"${k}"`.padEnd(width)} = "${h}"`).join('\n');
    });
    const head = keep.join('\n').replace(/\n+$/, '');
    return (head ? head + '\n\n' : '') + blocks.join('\n\n') + '\n';
}

module.exports = { locate, parseSchema, canonical, hashOf, normalizeType, parseLock, renderLock };
