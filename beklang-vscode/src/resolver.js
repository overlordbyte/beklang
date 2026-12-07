'use strict';
// IntelliJ uslubidagi navigatsiya: kursordagi so'z aynan nimaga ishora qilayotganini aniqlaydi.
// VS Code'ga bog'liq emas — testlarda alohida sinaladi.
//
// Qo'llab-quvvatlanadi:
//   - tip va unit nomlari (import qatorida ham)
//   - a'zo zanjirlari: users.get(id).account.fullName — har qadamda tip aniqlanadi
//   - @Expose orqali mapper amali, @Crud amallari, `from` orqali meros olingan field'lar
//   - lokal o'zgaruvchi, parametr, `var x = ...` (tip ifodadan), `for (x in ...)`, lambda `x -> ...`
//   - data literal / `with { }` / `as T { }` / `throw E { }` ichidagi field nomlari
//   - enum qiymatlari: `UserStatus.ACTIVE` va `match (me.role) { ADMIN -> ... }`
//   - annotation argumentlari: @Expose(a, b as c), @One(by = x), @Many(by = x), @With(a, b.c), @Sort(allow = [x])
//   - SQL parametrlari: `:f.status?`, `:email`, `#if (onlyBuyers)`

const A = require('./analyzer');

const COLLECTIONS = new Set(['List', 'Set', 'Page', 'Slice']);
const CRUD = {
    insert: (m) => m, insertAll: (m) => `List<${m}>`, update: (m) => m, deleteById: () => 'Boolean',
    findById: (m) => m, findByIds: (m) => `List<${m}>`, findAll: (m) => `List<${m}>`, findPage: (m) => `Page<${m}>`,
    existsById: () => 'Boolean', count: () => 'Long', get: (m) => m, require: () => 'void',
};
const KEYWORDS = new Set(['if', 'for', 'while', 'match', 'return', 'throw', 'try', 'catch', 'new', 'as', 'with', 'or',
    'in', 'var', 'sql', 'map', 'else', 'private', 'void', 'true', 'false', 'null', 'import', 'data', 'unit', 'enum', 'from', 'pick', 'omit', 'rule']);

function lineStarts(text) {
    const s = [0];
    for (let i = 0; i < text.length; i++) if (text[i] === '\n') s.push(i + 1);
    return s;
}

/** `List<User>` -> `User`, `Page<X>` -> `X`, `User` -> `User` */
function elementType(t) {
    if (!t) return null;
    const m = t.match(/^\s*(\w+)\s*<\s*([\w<>, ]+?)\s*>\s*$/);
    if (m && COLLECTIONS.has(m[1])) return m[2];
    return null;
}
function baseName(t) {
    return t ? t.replace(/<.*$/, '').trim() : null;
}

class Resolver {
    /**
     * @param {Map<string, object>} files  rel -> parseFile natijasi
     * @param {(rel: string) => string} getText  fayl matni (ochiq bo'lsa saqlanmagan holati)
     */
    /**
     * @param {object|null} db  analyzer.loadDb() natijasi: ro'yxatdagi jadvallar (navigatsiya uchun)
     */
    constructor(files, getText, db = null) {
        this.files = files;
        this.getText = getText;
        this.db = db;
        this.declIndex = new Map();
        for (const [rel, f] of files) for (const d of f.decls) this.declIndex.set(d.name, { rel, file: f, decl: d });
        this.cache = new Map();
    }

    // --- Fayl ma'lumotlari -----------------------------------------------------

    info(rel) {
        if (this.cache.has(rel)) return this.cache.get(rel);
        const text = this.getText(rel);
        const file = this.files.get(rel) || A.parseFile(text, rel);
        const masked = file.masked || A.mask(text);
        const info = { rel, text, masked, file, starts: lineStarts(text) };
        this.cache.set(rel, info);
        return info;
    }

    offsetOf(info, line, character) {
        return info.starts[line] + character;
    }

    posOf(info, offset) {
        let lo = 0, hi = info.starts.length - 1;
        while (lo < hi) {
            const mid = (lo + hi + 1) >> 1;
            if (info.starts[mid] <= offset) lo = mid; else hi = mid - 1;
        }
        return { line: lo, character: offset - info.starts[lo] };
    }

    target(rel, line, character, length, kind, extra = {}) {
        return { rel, line, character, length, kind, ...extra };
    }

    // --- E'lonlar va a'zolar ----------------------------------------------------

    decl(name) {
        return this.declIndex.get(name) || null;
    }

    declTarget(name) {
        const e = this.decl(name);
        return e ? this.target(e.rel, e.decl.line, e.decl.character, name.length, 'type', { name, type: name }) : null;
    }

    /** Mapper'ning modeli: `@Mapper(User)` -> `User` */
    mapperModel(entry) {
        const head = this.info(entry.rel).masked.slice(0, entry.decl.offset);
        const m = head.match(/@Mapper\(\s*([A-Z]\w*)\s*\)/);
        return m ? m[1] : null;
    }

    /**
     * Tipning a'zosi: amal, field, enum qiymati, @Expose qilingan mapper amali, @Crud amali, `from` meros.
     * @returns {{rel, line, character, length, kind, type, name}|null}
     */
    member(typeName, name, seen = new Set()) {
        typeName = baseName(typeName);
        if (!typeName || seen.has(typeName)) return null;
        seen.add(typeName);
        const entry = this.decl(typeName);
        if (!entry) return null;
        const f = entry.file;

        // error UserNotFound(Long id): parametrlar — a'zolar (catch (UserNotFound e) { e.id })
        if (entry.decl.kind === 'error') {
            const p = (entry.decl.params || []).find((x) => x.name === name);
            return p ? this.target(entry.rel, p.line, p.character, name.length, 'field', { name, type: p.type, owner: typeName }) : null;
        }
        // Enums.bek'da bir nechta enum: qiymat aynan shu enum'niki bo'lishi kerak
        const ev = f.enumValues.find((x) => x.name === name && (!x.owner || x.owner === typeName));
        if (ev) return this.target(entry.rel, ev.line, ev.character, name.length, 'enumValue', { name, type: typeName, owner: typeName });
        if (entry.decl.kind === 'enum') return null;

        const m = f.methods.find((x) => x.name === name);
        if (m) return this.target(entry.rel, m.line, m.character, name.length, 'method', { name, type: m.type, owner: typeName });
        const fl = f.fields.find((x) => x.name === name);
        if (fl) return this.target(entry.rel, fl.line, fl.character, name.length, 'field', { name, type: fl.type, owner: typeName });

        for (const inj of f.injects) {
            const exp = inj.exposes.find((e) => e.name === name);
            if (exp) return this.member(inj.type, exp.source, seen) || this.target(entry.rel, inj.line, inj.character, inj.length, 'method', { name, owner: typeName });
        }
        if (entry.decl.from) {
            const inherited = this.member(entry.decl.from, name, seen);
            if (inherited) return inherited;
        }
        const crud = f.annotationsUsed.find((a) => a.name === 'Crud');
        if (crud) {
            const model = this.mapperModel(entry);
            const type = CRUD[name] ? (model ? CRUD[name](model) : null) : this.uniqueFinderType(model, name);
            if (CRUD[name] || type) return this.target(entry.rel, crud.line, crud.character - 1, 5, 'crud', { name, owner: typeName, type });
        }
        return null;
    }

    /**
     * `@Crud`'ning `findBy<Unique>` / `existsBy<Unique>` amallari: `findByEmail` -> `User`,
     * agar jadval map'ida `email` bog'langan ustun jadval faylida `unique` bo'lsa.
     */
    uniqueFinderType(model, name) {
        const m = name.match(/^(findBy|existsBy)([A-Z]\w*)$/);
        if (!m || !model) return null;
        const field = m[2][0].toLowerCase() + m[2].slice(1);
        const tm = this.tableMapOf(model);
        const entry = tm && tm.entries.find((x) => x.field === field);
        if (!entry || !this.db) return null;
        const tb = this.db.tables.get(tm.table);
        const col = tb && tb.parsed.columns.get(entry.column);
        const uniqueIdx = tb && tb.parsed.constraints.some((c) => c.startsWith(`unique(${entry.column})`) || c.startsWith(`unique index(${entry.column})`));
        if (!col || !(col.unique || col.primaryKey || uniqueIdx)) return null;
        return m[1] === 'findBy' ? model : 'Boolean';
    }

    /** Tipning a'zosi bo'yicha qaytadigan tip (kolleksiya amallari ham). */
    memberType(typeName, name) {
        const el = elementType(typeName);
        if (el) {
            if (['filter', 'sorted', 'distinct', 'reversed'].includes(name)) return typeName;
            if (['first', 'last', 'single', 'get', 'find'].includes(name)) return el;
            if (name === 'toSet') return `Set<${el}>`;
            if (name === 'toList') return `List<${el}>`;
            if (name === 'items' && baseName(typeName) === 'Page') return `List<${el}>`;
            if (['size', 'count'].includes(name)) return 'Integer';
            if (['isEmpty', 'notEmpty', 'any', 'all', 'contains'].includes(name)) return 'Boolean';
            return null;
        }
        const t = this.member(typeName, name);
        return t ? t.type : null;
    }

    // --- Kontekst: qaysi unit, qaysi amal --------------------------------------

    /** Offset joylashgan amal (fayl darajasidagi e'lon ichida). */
    enclosingMethod(info, offset) {
        let best = null;
        for (const m of info.file.methods) {
            const o = this.offsetOf(info, m.line, m.character);
            if (o <= offset && (!best || o > best.offset)) best = { ...m, offset: o };
        }
        return best;
    }

    /** Joriy faylning asosiy tipi (unit yoki data nomi). */
    ownType(info) {
        return info.file.decls[0] ? info.file.decls[0].name : null;
    }

    // --- O'zgaruvchilar ----------------------------------------------------------

    /**
     * `name` o'zgaruvchisining e'loni va tipi (offset'dan oldin, eng yaqini).
     * @returns {{offset, type, kind}|null}
     */
    variable(info, name, offset, depth = 0) {
        if (depth > 6) return null;
        const method = this.enclosingMethod(info, offset);
        // Amal tashqarisida (field e'lonlari) lokal o'zgaruvchi bo'lmaydi
        const from = method ? this.offsetOf(info, method.line, 0) : offset;
        // E'lonning o'ziga bosilgan bo'lishi mumkin: so'z va undan keyingi belgi ham ko'rinsin,
        // lekin kursordan keyin boshlanadigan e'lonlar hisobga olinmaydi (pastda filtrlanadi)
        const region = method ? info.masked.slice(from, Math.min(info.masked.length, offset + name.length + 80)) : '';
        const esc = name.replace(/[$]/g, '\\$');
        const found = [];

        // Tipli e'lon: `User user = ...`, `@Path Long id)`, `List<X> items;`
        for (const m of region.matchAll(new RegExp(`(?<![\\w.])([A-Z]\\w*(?:\\s*<[^;(){}=]*>)?)\\s+(${esc})\\b(?=\\s*[=;,)])`, 'g'))) {
            if (KEYWORDS.has(m[1])) continue;
            found.push({ offset: from + m.index + m[0].length - name.length, type: m[1].replace(/\s+/g, ''), kind: 'local' });
        }
        const nameAt = (m) => from + m.index + m[0].search(new RegExp(`\\b${esc}\\b`));
        // var x = ifoda;
        for (const m of region.matchAll(new RegExp(`\\bvar\\s+(${esc})\\s*=\\s*([^;]+);`, 'g'))) {
            const at = nameAt(m);
            found.push({ offset: at, kind: 'local', lazyExpr: { text: m[2], offset: at } });
        }
        // for (x in ifoda)
        for (const m of region.matchAll(new RegExp(`\\bfor\\s*\\(\\s*(${esc})\\s+in\\s+((?:[^()]|\\([^()]*\\))+)\\)`, 'g'))) {
            const at = nameAt(m);
            found.push({ offset: at, kind: 'loop', lazyElement: { text: m[2], offset: at } });
        }
        // lambda: receiver.map(x -> ...)
        for (const m of region.matchAll(new RegExp(`\\.\\s*(\\w+)\\s*\\(\\s*(${esc})\\s*->`, 'g'))) {
            const dot = from + m.index;
            const at = from + m.index + m[0].lastIndexOf(name);
            found.push({ offset: at, kind: 'lambda', lazyReceiver: { dot } });
        }

        const visible = found.filter((x) => x.offset <= offset);
        if (visible.length) {
            const best = visible.sort((a, b) => b.offset - a.offset)[0];
            // Lambda/for o'zgaruvchisi faqat o'z ifodasi ichida amal qiladi; kursor undan keyin bo'lsa ham eng yaqini to'g'ri
            if (best.lazyExpr) best.type = this.exprType(info, best.lazyExpr.text, best.lazyExpr.offset, depth + 1);
            if (best.lazyElement) best.type = elementType(this.exprType(info, best.lazyElement.text, best.lazyElement.offset, depth + 1));
            if (best.lazyReceiver) best.type = elementType(this.chainType(info, best.lazyReceiver.dot, depth + 1));
            return best;
        }

        // Unit darajasi: @Inject field yoki data field
        const inj = info.file.injects.find((i) => i.field === name);
        if (inj) return { offset: this.offsetOf(info, inj.line, info.text.split('\n')[inj.line].indexOf(name, inj.character + inj.length)), type: inj.type, kind: 'inject' };
        const fl = info.file.fields.find((x) => x.name === name);
        if (fl) return { offset: this.offsetOf(info, fl.line, fl.character), type: fl.type, kind: 'field' };
        return null;
    }

    // --- Ifoda tiplari -------------------------------------------------------------

    /** Erkin ifoda tipi: `users.get(id) or throw X {}`, `request as Y`, `Type { ... }`, `new T {}` */
    exprType(info, expr, offset, depth = 0) {
        let e = expr.trim();
        e = e.split(/\s+or\s+/)[0].trim();
        const as = e.match(/\bas\s+(?:new\s+)?([A-Z][\w<>, ]*?)\s*(\{|$)/);
        if (as) return as[1].replace(/\s+/g, '');
        const lit = e.match(/^(?:new\s+)?([A-Z]\w*)\s*\{/);
        if (lit) return lit[1];
        // Zanjir: oxirgi belgidan orqaga yuramiz
        const local = this.chainTypeOfText(info, e, offset, depth);
        return local;
    }

    /** Matn ko'rinishidagi zanjir tipi (masalan `users.get(id).account`). */
    chainTypeOfText(info, text, offset, depth) {
        const segs = this.parseChain(text);
        if (!segs) return null;
        return this.typeOfSegments(info, segs, offset, depth);
    }

    /**
     * Zanjirni bo'laklarga ajratadi: `a.b(x).c` -> [{name:a}, {name:b, call:true}, {name:c}]
     * Faqat butun ifoda zanjir bo'lsa natija qaytadi.
     */
    parseChain(text) {
        const segs = [];
        let i = 0;
        // `?.` navigatsiya uchun oddiy `.` bilan bir xil: tip bir xil, faqat natija @Optional
        const t = text.trim().replace(/\?\./g, '.');
        while (i < t.length) {
            const m = t.slice(i).match(/^\s*([A-Za-z_]\w*)\s*/);
            if (!m) return null;
            const seg = { name: m[1], call: false };
            i += m[0].length;
            if (t[i] === '(') {
                let depth = 0;
                for (; i < t.length; i++) {
                    if (t[i] === '(') depth++;
                    else if (t[i] === ')' && --depth === 0) { i++; break; }
                }
                seg.call = true;
                while (t[i] === ' ') i++;
            }
            segs.push(seg);
            if (i >= t.length) break;
            if (t[i] !== '.') return null;
            i++;
        }
        return segs.length ? segs : null;
    }

    typeOfSegments(info, segs, offset, depth) {
        const [first, ...rest] = segs;
        let type;
        if (A.MODULES[first.name] && !first.call) return null;
        if (first.call) {
            const own = this.member(this.ownType(info), first.name);
            type = own ? own.type : null;
        } else if (/^[A-Z]/.test(first.name)) {
            type = first.name;
        } else {
            const v = this.variable(info, first.name, offset, depth);
            type = v ? v.type : null;
        }
        for (const s of rest) {
            if (!type) return null;
            type = this.memberType(type, s.name);
        }
        return type;
    }

    /** `.` belgisidan oldingi qabul qiluvchi zanjir tipini aniqlaydi. dotOffset — `.` ning o'rni. */
    chainType(info, dotOffset, depth = 0) {
        const recvText = this.receiverText(info.masked, dotOffset);
        if (!recvText) return null;
        return this.chainTypeOfText(info, recvText, dotOffset - recvText.length, depth);
    }

    /** Orqaga yurib qabul qiluvchi ifodani oladi: `teachers.get(x).account` */
    receiverText(text, dotOffset) {
        let i = dotOffset - 1;
        if (text[i] === '?') i--;              // `a?.b`
        let start = dotOffset;
        while (i >= 0) {
            while (i >= 0 && /\s/.test(text[i])) i--;
            if (text[i] === ')') {
                let depth = 0;
                for (; i >= 0; i--) {
                    if (text[i] === ')') depth++;
                    else if (text[i] === '(' && --depth === 0) { i--; break; }
                }
                while (i >= 0 && /\s/.test(text[i])) i--;
            }
            let j = i;
            while (j >= 0 && /\w/.test(text[j])) j--;
            if (j === i) return null;
            start = j + 1;
            i = j;
            while (i >= 0 && /\s/.test(text[i])) i--;
            if (text[i] === '.') {
                i--;
                if (text[i] === '?') i--;
                continue;
            }
            break;
        }
        return text.slice(start, dotOffset).trim().replace(/\?$/, '');
    }

    // --- Maxsus kontekstlar ------------------------------------------------------

    /** Offset qaysi annotation argumentlari ichida: `@With(buyer, |items)` */
    annotationContext(info, offset) {
        const t = info.masked;
        let depth = 0;
        for (let i = offset - 1; i >= 0 && offset - i < 600; i--) {
            const c = t[i];
            if (c === ')') depth++;
            else if (c === '(') {
                if (depth === 0) {
                    const before = t.slice(Math.max(0, i - 40), i).match(/@([A-Z]\w*)\s*$/);
                    if (!before) return null;
                    let close = i, d = 0;
                    for (; close < t.length; close++) {
                        if (t[close] === '(') d++;
                        else if (t[close] === ')' && --d === 0) break;
                    }
                    return { name: before[1], open: i, close, args: t.slice(i + 1, close) };
                }
                depth--;
            } else if (c === ';' || c === '{' || c === '}') return null;
        }
        return null;
    }

    /** Annotation'dan keyin keladigan e'lon: `Type name;` yoki `Type name(` */
    annotatedMember(info, afterOffset) {
        const rest = info.masked.slice(afterOffset);
        const m = rest.match(/^\s*\)?\s*(?:@[A-Z]\w*(?:\s*\([^)]*\))?\s*)*(?:private\s+)?([A-Z][\w<>, ]*?)\s+([a-z_]\w*)\s*([;(=])/);
        return m ? { type: m[1].replace(/\s+/g, ''), name: m[2], isMethod: m[3] === '(' } : null;
    }

    /** Offset `{ ... }` data literali ichida va field nomi o'rnida bo'lsa — literal tipi. */
    literalType(info, wordStart, wordEnd) {
        const t = info.masked;
        // field nomi o'rni: oldida `{` yoki `,`, keyin `=` (lekin `==` emas) yoki `,` / `}`
        let p = wordStart - 1;
        while (p >= 0 && /\s/.test(t[p])) p--;
        if (t[p] !== '{' && t[p] !== ',') return null;
        let q = wordEnd;
        while (q < t.length && /\s/.test(t[q])) q++;
        const isAssign = t[q] === '=' && t[q + 1] !== '=';
        if (!isAssign && t[q] !== ',' && t[q] !== '}') return null;
        // Ochiluvchi `{` ni topamiz
        let depth = 0, open = -1;
        for (let i = wordStart - 1; i >= 0; i--) {
            if (t[i] === '}' || t[i] === ')' || t[i] === ']') depth++;
            else if (t[i] === '(' || t[i] === '[') { if (depth === 0) return null; depth--; }
            else if (t[i] === '{') { if (depth === 0) { open = i; break; } depth--; }
        }
        if (open < 0) return null;
        const head = t.slice(Math.max(0, open - 200), open);
        const typed = head.match(/(?:\bnew\s+|\bas\s+(?:new\s+)?|\bthrow\s+|[=(,:\s]|^)([A-Z]\w*)\s*$/);
        if (typed) return typed[1];
        // `x with { ... }`: `with` dan oldingi ifoda tipi
        const withM = head.match(/\bwith\s*$/);
        if (withM) {
            const withAt = open - (head.length - withM.index);
            const recv = this.receiverText(t, withAt);
            return recv ? this.chainTypeOfText(info, recv, withAt - recv.length - 1, 0) : null;
        }
        return null;
    }

    /** `match (ifoda) {` ichidagi `QIYMAT ->` — ifoda tipi (enum). */
    matchSubjectType(info, offset) {
        const t = info.masked;
        let depth = 0;
        for (let i = offset - 1; i >= 0; i--) {
            if (t[i] === '}') depth++;
            else if (t[i] === '{') {
                if (depth === 0) {
                    const head = t.slice(Math.max(0, i - 200), i).match(/\bmatch\s*\(\s*([^)]*(?:\([^)]*\))?[^)]*)\)\s*$/);
                    if (!head) return null;
                    return this.exprType(info, head[1], i, 0);
                }
                depth--;
            }
        }
        return null;
    }

    /** SQL bloki ichidagi parametr: `:f.status` — yo'l bo'laklari. */
    sqlParam(info, wordStart, wordEnd) {
        const raw = info.text;
        // so'zdan orqaga `:` gacha bo'lgan yo'l
        let i = wordStart;
        while (i > 0 && /[\w.]/.test(raw[i - 1])) i--;
        if (raw[i - 1] !== ':' || raw[i - 2] === ':') return null;
        let j = wordEnd;
        const path = raw.slice(i, j).split('.');
        return { path, index: raw.slice(i, wordStart).split('.').length - 1 };
    }

    // --- Asosiy kirish nuqtasi ---------------------------------------------------

    /**
     * Fayldagi offset'dagi so'z nimaga ishora qiladi.
     * @returns {{rel, line, character, length, kind, name?, type?}|null}
     */
    resolve(rel, offset) {
        const info = this.info(rel);
        const t = info.masked;
        const raw = info.text;
        let s = offset, e = offset;
        while (s > 0 && /\w/.test(raw[s - 1])) s--;
        while (e < raw.length && /\w/.test(raw[e])) e++;
        if (s === e) return null;
        const word = raw.slice(s, e);
        const inCode = t.slice(s, e) === word;

        // SQL parametri va jadval nomi
        if (!inCode) {
            const sq = this.sqlParam(info, s, e);
            if (sq) return this.resolveSqlPath(info, s, sq);
            const before = raw.slice(Math.max(0, s - 80), s);
            const tbl = before.match(/\b(?:from|join|into|update)\s+(?:([a-z_]\w*)\.)?$/i);
            if (tbl) return this.tableTarget(tbl[1] ? `${tbl[1]}.${word}` : `public.${word}`);
            const schemaPart = before.match(/\b(?:from|join|into|update)\s+$/i) && raw.slice(e).match(/^\.([a-z_]\w*)/i);
            if (schemaPart) return this.tableTarget(`${word}.${schemaPart[1]}`);
            const hashIf = raw.slice(Math.max(0, s - 200), s).match(/#if\s*\(([^)]*)$/);
            if (hashIf) {
                const local = this.variable(info, word, s);
                if (local) return this.localTarget(info, word, local);
            }
            return null;
        }

        // import qatori
        const lineStart = raw.lastIndexOf('\n', s - 1) + 1;
        if (/^\s*import\b/.test(raw.slice(lineStart, s))) return /^[A-Z]/.test(word) ? this.declTarget(word) : null;

        // Annotation nomi: `@AdminOnly`
        if (raw[s - 1] === '@') return this.declTarget(word);

        // map bloklari: jadval map'i va so'rov natijasining map'i
        const mapHit = this.resolveMapBlock(info, s, word);
        if (mapHit !== undefined) return mapHit;

        // Bog'lanish: `get -> GetUser;` — chap tomondagi nom usecase'ning `run` amaliga
        const binding = (info.file.bindings || []).find((b) => this.offsetOf(info, b.line, b.character) === s);
        if (binding) return this.member(binding.target, 'run') || this.declTarget(binding.target);
        const bparam = (info.file.bindings || []).flatMap((b) => b.params.filter((p) => !p.invalid).map((p) => ({ b, p })))
            .find(({ p }) => this.offsetOf(info, p.line, p.character) === s);
        if (bparam) {
            const decl = this.decl(bparam.b.target);
            const rm = decl && decl.file.methods.find((x) => x.name === 'run');
            if (rm) return this.target(decl.rel, rm.line, rm.character, 3, 'method', { name: 'run', owner: bparam.b.target, type: rm.type });
        }

        // A'zo: `x.word`
        let p = s - 1;
        while (p >= 0 && /\s/.test(t[p])) p--;
        if (t[p] === '.' && t[p - 1] !== '.') {
            const recvType = this.chainType(info, p);
            if (!recvType) return null;
            const el = elementType(recvType);
            return this.member(recvType, word) || (el ? this.member(el, word) : null);
        }

        // Annotation argumentlari
        const ann = this.annotationContext(info, s);
        if (ann && /^[a-z]/.test(word)) {
            const r = this.resolveAnnotationArg(info, ann, s, e, word);
            if (r !== undefined) return r;
        }

        // Data literalidagi field nomi
        if (/^[a-z]/.test(word)) {
            const litType = this.literalType(info, s, e);
            if (litType) {
                const fieldTarget = this.member(litType, word);
                if (fieldTarget) return fieldTarget;
            }
        }

        // Tip nomi
        if (/^[A-Z]/.test(word)) {
            const d = this.declTarget(word);
            if (d) return d;
            // match ichidagi enum qiymati
            if (/^[A-Z][A-Z0-9_]*$/.test(word)) {
                // Kontekstdan: `status != ACTIVE`, `status = PAID` — chap tomon tipi
                const cmp = t.slice(Math.max(0, s - 160), s).match(/([\w.?()]+)\s*(?:==|!=|=)\s*$/);
                if (cmp) {
                    const left = cmp[1].replace(/^\(+/, '');
                    const leftType = this.exprType(info, left, s - cmp[0].length, 0);
                    const v = leftType && this.member(leftType, word);
                    if (v) return v;
                }
                // Data literal / with ichida: `{ status = CANCELLED }` — field tipi
                const eq = t.slice(Math.max(0, s - 80), s).match(/([a-z]\w*)\s*=\s*$/);
                if (eq) {
                    const fieldStart = s - eq[0].length;
                    const lit = this.literalType(info, fieldStart, fieldStart + eq[1].length);
                    const fieldT = lit && this.member(lit, eq[1]);
                    const v = fieldT && fieldT.type && this.member(fieldT.type, word);
                    if (v) return v;
                }
                const subject = this.matchSubjectType(info, s);
                if (subject) {
                    const v = this.member(subject, word);
                    if (v) return v;
                }
                return this.uniqueEnumValue(word);
            }
            return null;
        }

        // Receiversiz chaqiruv: o'z unit'ining amali
        let q = e;
        while (q < t.length && /\s/.test(t[q])) q++;
        if (t[q] === '(') {
            const own = this.member(this.ownType(info), word);
            if (own) return own;
        }

        // O'zgaruvchi: e'lon qilingan joyiga
        const v = this.variable(info, word, s);
        if (v) return this.localTarget(info, word, v);

        // E'lonning o'zi (field/amal nomi) — VS Code "Find Usages" ga o'tadi
        const own = this.member(this.ownType(info), word);
        if (own && own.rel === rel) return own;
        return null;
    }

    /**
     * `map public.users { name = full_name; }` va `} map { roleName = role_name; }` ichidagi so'z.
     * @returns {object|null|undefined} undefined — map bloki emas
     */
    resolveMapBlock(info, s, word) {
        const f = info.file;
        const pos = (line, ch) => this.offsetOf(info, line, ch);
        const tm = f.tableMap;
        if (tm) {
            const tStart = pos(tm.tableLine, tm.tableCharacter);
            if (tStart <= s && s < tStart + tm.ref.length) return this.tableTarget(tm.ref);
            const model = f.decls[0] && f.decls[0].mapperModel;
            for (const en of tm.entries.filter((x) => !x.invalid)) {
                if (pos(en.line, en.character) === s) return this.member(model, en.field);
                if (pos(en.columnLine, en.columnCharacter) === s) return this.columnTarget(tm.ref, en.column);
            }
        }
        for (const mt of f.methods.filter((x) => x.queryMap)) {
            for (const en of mt.queryMap.entries.filter((x) => !x.invalid)) {
                if (pos(en.line, en.character) === s) return this.member(elementType(mt.type) || mt.type, en.field);
            }
        }
        return undefined;
    }

    /** Jadval faylidagi ustun: `users.bekdb` ichidagi `full_name` qatori. */
    columnTarget(ref, column) {
        if (!this.db) return null;
        const key = ref.split('.').length === 3 ? ref.toLowerCase() : `main.${ref.toLowerCase()}`;
        const tb = this.db.tables.get(key);
        const col = tb && tb.parsed.columns.get(column);
        if (!col) return null;
        return this.target(tb.rel, col.line, col.character, col.length, 'column', { name: `${tb.parsed.table}.${column}`, type: col.type, column: col });
    }

    /** Model qaysi jadvalga bog'langan: `@Mapper(User)` dagi `map` bloki. */
    tableMapOf(model) {
        for (const [, f] of this.files) {
            const d = f.decls[0];
            if (d && d.role === 'Mapper' && d.mapperModel === model && f.tableMap) return f.tableMap;
        }
        return null;
    }

    /** Ro'yxatdagi jadval fayli: `public.users` yoki `main.public.users` -> `users.bekdb` */
    tableTarget(ref) {
        if (!this.db) return null;
        const key = ref.split('.').length === 3 ? ref.toLowerCase() : `main.${ref.toLowerCase()}`;
        const t = this.db.tables.get(key);
        if (!t) return null;
        const at = t.parsed.tableAt || { line: 0, character: 0, length: 1 };
        return this.target(t.rel, at.line, at.character, at.length, 'table', {
            name: key.replace(/^main\./, ''),
            columns: [...t.parsed.columns.values()],
        });
    }

    localTarget(info, word, v) {
        const p = this.posOf(info, v.offset);
        return this.target(info.rel, p.line, p.character, word.length, v.kind === 'inject' ? 'inject' : 'variable', { name: word, type: v.type });
    }

    uniqueEnumValue(word) {
        const hits = [];
        for (const [rel, f] of this.files) {
            const v = f.enumValues.find((x) => x.name === word);
            if (v) hits.push(this.target(rel, v.line, v.character, word.length, 'enumValue', { name: word, type: f.decls[0] && f.decls[0].name }));
        }
        return hits.length === 1 ? hits[0] : (hits.length ? hits : null);
    }

    resolveSqlPath(info, s, sq) {
        const [root, ...rest] = sq.path;
        const v = this.variable(info, root, s);
        if (!v) return null;
        if (sq.index === 0) return this.localTarget(info, root, v);
        let type = v.type;
        let target = null;
        for (let k = 0; k < rest.length && k < sq.index; k++) {
            target = this.member(type, rest[k]);
            if (!target) return null;
            type = target.type;
        }
        return target;
    }

    resolveAnnotationArg(info, ann, s, e, word) {
        const after = this.annotatedMember(info, ann.close + 1);
        // `name =` ko'rinishidagi argument nomining o'zi — navigatsiya yo'q
        let q = e;
        while (q < info.masked.length && /\s/.test(info.masked[q])) q++;
        if (info.masked[q] === '=' && info.masked[q + 1] !== '=') return null;

        switch (ann.name) {
            case 'Expose': {
                if (!after) return null;
                // `insert as insertTerm`: chap tomon — mapper amali, o'ng tomon — o'zi
                const pre = info.masked.slice(ann.open + 1, s);
                const isAlias = /\bas\s+$/.test(pre);
                if (isAlias) return this.member(this.ownType(info), word);
                return this.member(after.type, word);
            }
            case 'One': {
                // by = userId — shu modelning field'i
                return this.member(this.ownType(info), word);
            }
            case 'Many': {
                // by = orderId — bola modelning field'i
                const child = after ? elementType(after.type) || after.type : null;
                return child ? this.member(child, word) : null;
            }
            case 'With': {
                if (!after) return null;
                const model = elementType(after.type) || after.type;
                // items.product: nuqtagacha bo'lgan yo'l bo'yicha
                const pre = info.masked.slice(ann.open + 1, s).split(/,/).pop().trim();
                let type = model;
                for (const part of pre.split('.').filter(Boolean)) {
                    const m = this.member(type, part);
                    if (!m) return null;
                    type = elementType(m.type) || m.type;
                }
                return this.member(type, word);
            }
            case 'Sort': {
                if (!after) return null;
                return this.member(elementType(after.type) || after.type, word);
            }
            case 'Crud':
                return this.member(this.ownType(info), word);
            default:
                return undefined;
        }
    }

    // --- Ishlatilgan joylar (Find Usages) ---------------------------------------

    /**
     * Berilgan nishonga ishora qiluvchi barcha joylar.
     * @returns {Array<{rel, line, character, length}>}
     */
    references(target, includeDeclaration = true, onlyRel = null) {
        const out = [];
        const name = target.name || null;
        const local = target.kind === 'variable' || target.kind === 'inject';
        // @Crud amallari bitta joyga (@Crud) ishora qiladi — nom bo'yicha ham ajratamiz
        const same = (r) => r && !Array.isArray(r) && r.rel === target.rel && r.line === target.line
            && r.character === target.character && (target.kind !== 'crud' || r.name === target.name);
        const files = onlyRel ? [onlyRel] : local ? [target.rel] : [...this.files.keys()];
        if (local && onlyRel && onlyRel !== target.rel) return out;
        for (const rel of files) {
            const info = this.info(rel);
            const word = name || info.text.split('\n')[target.line].substr(target.character, target.length);
            const re = new RegExp(`\\b${word}\\b`, 'g');
            for (const m of info.text.matchAll(re)) {
                const r = this.resolve(rel, m.index);
                if (same(r)) {
                    const p = this.posOf(info, m.index);
                    const isDecl = rel === target.rel && p.line === target.line && p.character === target.character;
                    if (!isDecl || includeDeclaration) out.push({ rel, line: p.line, character: p.character, length: word.length });
                }
            }
        }
        return out;
    }
}

module.exports = { Resolver, elementType, baseName };
