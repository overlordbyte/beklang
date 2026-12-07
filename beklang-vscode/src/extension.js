'use strict';
// BekLang uchun VS Code kengaytmasi.

const vscode = require('vscode');
const fs = require('fs');
const path = require('path');
const A = require('./analyzer');
const { ProjectTree, RoutesTree } = require('./views');
const { createImports } = require('./imports');
const { Resolver } = require('./resolver');

const LANG = 'beklang';
const CRUD_METHODS = ['insert', 'insertAll', 'update', 'deleteById', 'get', 'require', 'findById', 'findByIds', 'findAll', 'findPage', 'existsById', 'count'];
const SOURCE_TEXT = { path: 'yo\'l', query: 'so\'rov satri', body: 'tana (JSON)', auth: 'joriy foydalanuvchi', header: 'sarlavha', cookie: 'cookie' };

const PRIMITIVE_DOCS = {
    Integer: '32-bit butun son · PostgreSQL `integer`',
    Long: '64-bit butun son · `bigint`',
    Double: '64-bit kasr son · `double precision`',
    Decimal: 'Aniq kasr son (pul uchun) · `numeric`',
    Boolean: '`true` yoki `false` · `boolean`',
    String: 'Matn (UTF-8) · `text`, `varchar`',
    UUID: 'UUID · `uuid`',
    Date: 'Sana · `date`',
    Time: 'Vaqt · `time`',
    DateTime: 'Sana va vaqt, doim UTC · `timestamptz`',
    Duration: 'Davomiylik: `500ms`, `5s`, `1m`, `2h`, `7d` · `interval`',
    Json: 'Ixtiyoriy JSON qiymat · `jsonb`',
    Bytes: 'Baytlar · `bytea`',
    List: 'Tartibli ro\'yxat: `List<T>`',
    Set: 'Takrorsiz to\'plam: `Set<T>`',
    Map: 'Kalit va qiymat: `Map<K, V>`',
    void: 'Kalit so\'z: amal hech narsa qaytarmaydi (controller\'da 204)',
};
const NULL_NOTE = '\n\n`null` bo\'lmaydi — bo\'sh qiymat faqat `@Optional` bilan.';

const KEYWORD_DOCS = {
    or: '`@Optional` qiymatni yechadi: `x or \"standart\"`, `x or throw E {}`, `x or return ...`',
    as: 'Bir shakldan boshqasiga: `user as UserResponse`. `@Secret` field ko\'chmaydi',
    with: 'O\'zgartirilgan nusxa: `user with { status = BLOCKED }`, `user with request`',
    new: 'Bazaga hali yozilmagan qator: `new User { ... }`',
    from: 'Boshqa modeldan yasash: `data A from B { omit x; }`',
    pick: 'Faqat sanalgan field\'lar',
    omit: 'Sanalgan field\'lardan boshqa hammasi',
    rule: 'Field\'lararo validatsiya: `rule nom: ifoda;`',
    sql: 'SQL bloki: kompilyatsiyada tekshiriladi, `:param` xavfsiz bog\'lanadi',
    match: 'Enum\'ning barcha qiymatini qamrashi shart',
    map: 'Ustun ↔ field bog\'lanishi, faqat qo\'lda: mapper\'da `map public.users { name = full_name; }`, so\'rovdan keyin `} map { roleName = role_name; }`',
    event: 'Hodisa — sodir bo\'lgan fakt: `event InvoicePaid(Long invoiceId);` (`Events.bek`)',
    emit: 'Hodisani chiqarish: tranzaksiya tasdiqlangach, kamida bir marta yetkaziladi',
    internal: 'Faqat shu feature ichida ko\'rinadi (E0110)',
};

/** @type {Map<string, Project>} root -> Project */
const projects = new Map();
let diagnostics;
let statusItem;
let diagTimer;
let terminal;
let projectTree;
let routesTree;
let annotationDecoration;
const decorateTimers = new Map();
// Avtomatik import (src/imports.js). `context` — quyidagi hujjat konteksti funksiyasi.
const imports = createImports({ getContext: (doc) => context(doc) });

// ---------------------------------------------------------------------------
// Annotation ranglari
// ---------------------------------------------------------------------------
// Rang TextMate mavzusiga emas, kengaytmaning o'z rangiga (`beklang.annotationForeground`) bog'langan:
// shuning uchun istalgan mavzuda sariq bo'ladi. O'zgartirish: settings.json →
// "workbench.colorCustomizations": { "beklang.annotationForeground": "#FFCC00" }

function decorate(editor) {
    if (!editor || editor.document.languageId !== LANG) return;
    const doc = editor.document;
    const ranges = A.annotationRanges(doc.getText()).map((r) =>
        new vscode.Range(doc.positionAt(r.offset), doc.positionAt(r.offset + r.length)));
    editor.setDecorations(annotationDecoration, ranges);
}

function decorateDocumentSoon(doc) {
    const key = doc.uri.toString();
    clearTimeout(decorateTimers.get(key));
    decorateTimers.set(key, setTimeout(() => {
        decorateTimers.delete(key);
        for (const ed of vscode.window.visibleTextEditors) if (ed.document === doc) decorate(ed);
    }, 50));
}

class Project {
    constructor(root) {
        this.root = root;
        /** @type {Map<string, object>} rel -> parsed */
        this.files = new Map();
        /** @type {Map<string, vscode.Uri>} rel -> uri */
        this.uris = new Map();
        /** Har o'zgarishda oshadi: resolver keshini yangilash uchun */
        this.version = 0;
        /** @type {Map<string, string>} database/.../<jadval>.bekdb -> matn */
        this.schemas = new Map();
        /** bek.lock matni (yo'q bo'lsa null) */
        this.lockText = null;
    }
    /** Ro'yxatdagi jadvallar va lock (jadval fayli bo'lmasa — null: baza tekshiruvlari o'chiq). */
    db() {
        if (!this.schemas.size) return null;
        if (!this._db || this._dbVersion !== this.version) {
            this._db = A.loadDb(this.schemas, this.lockText);
            this._dbVersion = this.version;
        }
        return this._db;
    }
    declEntries(name) {
        const out = [];
        for (const [rel, f] of this.files) {
            for (const d of f.decls) if (d.name === name) out.push({ rel, file: f, decl: d });
        }
        return out;
    }
    allDecls() {
        const out = [];
        for (const [rel, f] of this.files) for (const d of f.decls) out.push({ rel, file: f, decl: d });
        return out;
    }
    features() {
        const set = new Set();
        for (const rel of this.files.keys()) {
            const m = rel.match(/^feature\/([^/]+)\//);
            if (m) set.add(m[1]);
        }
        return [...set].sort();
    }
}

// ---------------------------------------------------------------------------
// Indeks
// ---------------------------------------------------------------------------

function findRoot(fsPath) {
    const folder = vscode.workspace.getWorkspaceFolder(vscode.Uri.file(fsPath));
    const stop = folder ? folder.uri.fsPath : path.parse(fsPath).root;
    let dir = path.dirname(fsPath);
    while (true) {
        if (fs.existsSync(path.join(dir, 'bek.toml'))) return dir;
        if (dir === stop || path.dirname(dir) === dir) break;
        dir = path.dirname(dir);
    }
    return folder ? folder.uri.fsPath : path.dirname(fsPath);
}

/** Fayl turi: .bek kod, .bekdb jadval yoki bek.lock */
function kindOf(fsPath) {
    if (fsPath.endsWith('.bek')) return 'code';
    if (fsPath.endsWith('.bekdb')) return 'schema';
    if (path.basename(fsPath) === 'bek.lock') return 'lock';
    return null;
}

function locate(uri) {
    if (uri.scheme !== 'file') return null;
    const kind = kindOf(uri.fsPath);
    if (!kind) return null;
    const root = kind === 'lock' ? path.dirname(uri.fsPath) : findRoot(uri.fsPath);
    if (!projects.has(root)) projects.set(root, new Project(root));
    const project = projects.get(root);
    const rel = path.relative(root, uri.fsPath).split(path.sep).join('/');
    return { project, rel, kind };
}

function load(uri, text) {
    const loc = locate(uri);
    if (!loc) return;
    if (text === undefined) {
        try {
            text = fs.readFileSync(uri.fsPath, 'utf8');
        } catch {
            return;
        }
    }
    if (loc.kind === 'code') loc.project.files.set(loc.rel, A.parseFile(text, loc.rel));
    else if (loc.kind === 'schema') loc.project.schemas.set(loc.rel, text);
    else loc.project.lockText = text;
    loc.project.version++;
    loc.project.uris.set(loc.rel, uri);
    scheduleDiagnostics();
}

function unload(uri) {
    const loc = locate(uri);
    if (!loc) return;
    if (loc.kind === 'code') loc.project.files.delete(loc.rel);
    else if (loc.kind === 'schema') loc.project.schemas.delete(loc.rel);
    else loc.project.lockText = null;
    loc.project.version++;
    loc.project.uris.delete(loc.rel);
    diagnostics.delete(uri);
    scheduleDiagnostics();
}

function openText(uri) {
    const doc = vscode.workspace.textDocuments.find((d) => d.uri.toString() === uri.toString());
    return doc ? doc.getText() : undefined;
}

async function indexWorkspace() {
    const exclude = '**/{node_modules,target,.git}/**';
    const found = [
        ...await vscode.workspace.findFiles('**/*.{bek,bekdb}', exclude),
        ...await vscode.workspace.findFiles('**/bek.lock', exclude),
    ];
    for (const uri of found) load(uri, openText(uri));
    scheduleDiagnostics();
}

/** Hujjat uchun loyiha va tahlil natijasi (ochiq bo'lsa yangi matn bilan). Faqat .bek kod fayllari. */
function context(doc) {
    const loc = locate(doc.uri);
    if (!loc || loc.kind !== 'code') return null;
    let file = loc.project.files.get(loc.rel);
    if (!file) {
        file = A.parseFile(doc.getText(), loc.rel);
        loc.project.files.set(loc.rel, file);
        loc.project.uris.set(loc.rel, doc.uri);
    }
    return { ...loc, file };
}

// ---------------------------------------------------------------------------
// Diagnostika
// ---------------------------------------------------------------------------

function scheduleDiagnostics() {
    clearTimeout(diagTimer);
    diagTimer = setTimeout(runDiagnostics, 250);
}

function runDiagnostics() {
    const enabled = vscode.workspace.getConfiguration('beklang').get('diagnostics.enable', true);
    diagnostics.clear();
    let errors = 0, warnings = 0, files = 0;
    for (const project of projects.values()) {
        files += project.files.size;
        if (!enabled) continue;
        const result = A.diagnose(project.files, project.db());
        for (const [rel, list] of result) {
            const uri = project.uris.get(rel);
            if (!uri) continue;
            diagnostics.set(uri, list.map((d) => {
                const range = new vscode.Range(d.line, d.character, d.line, d.character + Math.max(d.length, 1));
                const diag = new vscode.Diagnostic(range, d.message,
                    d.severity === 'warning' ? vscode.DiagnosticSeverity.Warning : vscode.DiagnosticSeverity.Error);
                diag.code = d.code;
                diag.source = 'beklang';
                if (d.severity === 'warning') warnings++; else errors++;
                return diag;
            }));
        }
    }
    updateStatus(files, errors, warnings);
    if (projectTree) projectTree.refresh();
    if (routesTree) routesTree.refresh();
}

function updateStatus(files, errors, warnings) {
    if (!statusItem) return;
    if (files === 0) {
        statusItem.hide();
        return;
    }
    if (errors > 0) {
        statusItem.text = `$(error) BekLang ${errors}`;
        statusItem.backgroundColor = new vscode.ThemeColor('statusBarItem.errorBackground');
    } else if (warnings > 0) {
        statusItem.text = `$(warning) BekLang ${warnings}`;
        statusItem.backgroundColor = new vscode.ThemeColor('statusBarItem.warningBackground');
    } else {
        statusItem.text = '$(check) BekLang';
        statusItem.backgroundColor = undefined;
    }
    statusItem.tooltip = `${files} ta .bek fayl · ${errors} xato · ${warnings} ogohlantirish\nBosing: Problems paneli`;
    statusItem.show();
}

// ---------------------------------------------------------------------------
// Qidiruv yordamchilari
// ---------------------------------------------------------------------------

function locationOf(project, rel, line, character, length = 0) {
    const uri = project.uris.get(rel);
    if (!uri) return null;
    return new vscode.Location(uri, new vscode.Range(line, character, line, character + length));
}

/**
 * `Type.member` ta'rifini topadi: o'z amali, `@Expose` orqali mapper amali yoki `@Crud` amali.
 * @returns {{rel, file, line, character, name, signature?, doc?} | null}
 */
function findMember(project, typeName, member, seen = new Set()) {
    if (seen.has(typeName)) return null;
    seen.add(typeName);
    const [entry] = project.declEntries(typeName);
    if (!entry) return null;
    const { rel, file } = entry;

    const method = file.methods.find((m) => m.name === member);
    if (method) return { rel, file, line: method.line, character: method.character, name: member };

    const field = file.fields.find((f) => f.name === member);
    if (field) return { rel, file, line: field.line, character: field.character, name: member };

    const value = file.enumValues.find((v) => v.name === member);
    if (value) return { rel, file, line: value.line, character: value.character, name: member };

    for (const inj of file.injects) {
        const exp = inj.exposes.find((e) => e.name === member);
        if (exp) {
            return findMember(project, inj.type, exp.source, seen)
                || { rel, file, line: inj.line, character: inj.character, name: member };
        }
    }

    // `from` bilan olingan field'lar
    const decl = file.decls[0];
    if (decl && decl.from) {
        const inherited = findMember(project, decl.from, member, seen);
        if (inherited) return inherited;
    }

    if (CRUD_METHODS.includes(member)) {
        const crud = file.annotationsUsed.find((a) => a.name === 'Crud');
        if (crud) return { rel, file, line: crud.line, character: crud.character - 1, name: member, crud: true };
    }
    return null;
}

/** Kursor oldidagi `qabul.` ifodasining qabul qiluvchisi. */
function receiverBefore(doc, range) {
    const before = doc.lineAt(range.start.line).text.slice(0, range.start.character);
    const m = before.match(/([A-Za-z_]\w*)\s*\.\s*$/);
    return m ? m[1] : null;
}

/** Qabul qiluvchi nomidan tipni topadi: @Inject field, parametr yoki lokal o'zgaruvchi. */
function typeOfReceiver(doc, ctx, name, beforeLine) {
    if (/^[A-Z]/.test(name)) return name;
    const inj = ctx.file.injects.find((i) => i.field === name);
    if (inj) return inj.type;
    const field = ctx.file.fields.find((f) => f.name === name);
    if (field) return baseType(field.type);
    // Parametr yoki lokal o'zgaruvchi: `Type name` ko'rinishini yuqoridan qidiramiz
    const re = new RegExp(`\\b([A-Z][\\w<>]*)\\s+${name}\\b\\s*[=,;)]`);
    for (let i = beforeLine; i >= Math.max(0, beforeLine - 80); i--) {
        const m = doc.lineAt(i).text.match(re);
        if (m) return baseType(m[1]);
    }
    return null;
}

function baseType(t) {
    const inner = t.match(/<\s*([A-Z]\w*)\s*>/);
    return inner ? inner[1] : t.replace(/<.*$/, '');
}

function lineText(project, rel, line) {
    const uri = project.uris.get(rel);
    if (!uri) return '';
    const text = openText(uri) ?? safeRead(uri.fsPath);
    return (text.split(/\r?\n/)[line] || '').trim();
}

function docAboveLine(project, rel, line) {
    const uri = project.uris.get(rel);
    if (!uri) return '';
    const lines = (openText(uri) ?? safeRead(uri.fsPath)).split(/\r?\n/);
    const out = [];
    for (let i = line - 1; i >= 0; i--) {
        const t = lines[i].trim();
        if (t.startsWith('@')) continue;
        if (t.startsWith('///')) { out.unshift(t.slice(3).trim()); continue; }
        break;
    }
    return out.join('\n');
}

function safeRead(p) {
    try { return fs.readFileSync(p, 'utf8'); } catch { return ''; }
}

// ---------------------------------------------------------------------------
// Provayderlar
// ---------------------------------------------------------------------------

const WORD = /[A-Za-z_]\w*/;

/** Loyiha uchun resolver (indeks o'zgarguncha keshlanadi). */
function resolverFor(project) {
    if (!project.resolver || project.resolverVersion !== project.version) {
        project.resolver = new Resolver(project.files, (rel) => {
            const uri = project.uris.get(rel);
            return (uri && openText(uri)) ?? (uri ? safeRead(uri.fsPath) : '');
        }, project.db());
        project.resolverVersion = project.version;
    }
    return project.resolver;
}

/** Kursor ostidagi so'z nimaga ishora qiladi (IntelliJ: Ctrl+Click). */
function resolveAt(doc, position) {
    const ctx = context(doc);
    if (!ctx) return null;
    const resolver = resolverFor(ctx.project);
    return { ctx, resolver, target: resolver.resolve(ctx.rel, doc.offsetAt(position)) };
}

function targetLocations(project, target) {
    const list = Array.isArray(target) ? target : [target];
    return list.map((t) => locationOf(project, t.rel, t.line, t.character, t.length)).filter(Boolean);
}

const definitionProvider = {
    provideDefinition(doc, position) {
        const r = resolveAt(doc, position);
        if (!r || !r.target) return null;
        // E'lonning o'ziga bosilsa ham shu joy qaytadi — VS Code bu holda ishlatilgan joylarni ko'rsatadi (IntelliJ kabi)
        return targetLocations(r.ctx.project, r.target);
    },
};

/** Jadval ustunlari: hover uchun qisqa jadval. */
function columnsMarkdown(md, target) {
    md.appendMarkdown(`$(database) **${target.name}**\n\n`);
    md.appendMarkdown('| ustun | tip | |\n| --- | --- | --- |\n');
    for (const c of target.columns) {
        const flags = [c.primaryKey ? 'PK' : '', c.notNull && !c.primaryKey ? 'not null' : '', c.unique ? 'unique' : '',
            c.references ? `→ ${c.references}` : ''].filter(Boolean).join(', ');
        md.appendMarkdown(`| \`${c.name}\` | ${c.enumName ? `enum(${c.enumName})` : c.type} | ${flags} |\n`);
    }
    md.appendMarkdown(`\n$(file) \`${target.rel}\``);
    return md;
}

/** `.bekdb` ichidagi so'z: enum(X) -> enum e'loni, references s.t -> jadval fayli. */
function schemaTargetAt(doc, position) {
    const loc = locate(doc.uri);
    if (!loc) return null;
    const range = doc.getWordRangeAtPosition(position, WORD);
    if (!range) return null;
    const word = doc.getText(range);
    const line = doc.lineAt(position.line).text;
    const before = line.slice(0, range.start.character);
    const after = line.slice(range.end.character);
    const project = loc.project;
    if (/enum\(\s*$/.test(before)) {
        const [e] = project.declEntries(word);
        return e ? { project, range, decl: e } : null;
    }
    const ref = before.match(/references\s+(?:([a-z_]\w*)\.)?$/i);
    if (ref) {
        const t = resolverFor(project).tableTarget(ref[1] ? `${ref[1]}.${word}` : `public.${word}`);
        return t ? { project, range, table: t } : null;
    }
    if (/references\s+$/i.test(before) && /^\.\w+/.test(after)) {
        const t = resolverFor(project).tableTarget(`${word}.${after.match(/^\.(\w+)/)[1]}`);
        return t ? { project, range, table: t } : null;
    }
    return null;
}

const schemaDefinitionProvider = {
    provideDefinition(doc, position) {
        const hit = schemaTargetAt(doc, position);
        if (!hit) return null;
        if (hit.decl) return locationOf(hit.project, hit.decl.rel, hit.decl.decl.line, hit.decl.decl.character, hit.decl.decl.name.length);
        return locationOf(hit.project, hit.table.rel, hit.table.line, hit.table.character, hit.table.length);
    },
};

const schemaHoverProvider = {
    provideHover(doc, position) {
        const hit = schemaTargetAt(doc, position);
        if (!hit) return null;
        const md = new vscode.MarkdownString();
        md.supportThemeIcons = true;
        if (hit.table) return new vscode.Hover(columnsMarkdown(md, hit.table), hit.range);
        const values = hit.decl.file.enumValues.filter((v) => v.owner === hit.decl.decl.name).map((v) => `'${v.name}'`);
        md.appendCodeblock(hit.decl.decl.header, LANG);
        md.appendMarkdown(`\nBazada: \`text\` + \`CHECK (... IN (${values.join(', ')}))\`. Enum o'zgarsa jadval hashi ham o'zgaradi.`);
        return new vscode.Hover(md, hit.range);
    },
};

/** Shift+F12 / Ctrl+Click e'longa: ishlatilgan joylar (Find Usages). */
const referenceProvider = {
    provideReferences(doc, position, refContext) {
        const r = resolveAt(doc, position);
        if (!r || !r.target) return [];
        const target = Array.isArray(r.target) ? r.target[0] : r.target;
        return r.resolver.references(target, refContext.includeDeclaration)
            .map((x) => locationOf(r.ctx.project, x.rel, x.line, x.character, x.length)).filter(Boolean);
    },
};

/** Kursor turgan belgining fayldagi barcha joylarini ajratib ko'rsatish. */
const highlightProvider = {
    provideDocumentHighlights(doc, position) {
        const r = resolveAt(doc, position);
        if (!r || !r.target || Array.isArray(r.target)) return [];
        return r.resolver.references(r.target, true, r.ctx.rel).map((x) =>
            new vscode.DocumentHighlight(new vscode.Range(x.line, x.character, x.line, x.character + x.length)));
    },
};

const hoverProvider = {
    provideHover(doc, position) {
        const ctx = context(doc);
        if (!ctx) return null;
        const range = doc.getWordRangeAtPosition(position, WORD);
        if (!range) return null;
        const word = doc.getText(range);
        const { project } = ctx;
        const prev = range.start.character > 0 ? doc.lineAt(range.start.line).text[range.start.character - 1] : '';
        const md = new vscode.MarkdownString();
        md.supportThemeIcons = true;

        // Annotation
        if (prev === '@') {
            if (A.ANNOTATIONS[word]) {
                md.appendMarkdown(`**@${word}** — ${A.ANNOTATIONS[word]}`);
                return new vscode.Hover(md, range);
            }
            const [custom] = project.declEntries(word);
            if (custom) {
                md.appendCodeblock(lineText(project, custom.rel, custom.decl.line), LANG);
                md.appendMarkdown(`\n$(file) \`${custom.rel}\``);
                return new vscode.Hover(md, range);
            }
            return null;
        }

        // Modul a'zosi: time.now
        const recv = receiverBefore(doc, range);
        if (recv && A.MODULES[recv]) {
            md.appendMarkdown(`**${recv}.${word}** — tayyor modul: ${A.MODULES[recv].doc}`);
            return new vscode.Hover(md, range);
        }

        // Bog'lanish: `get -> GetUser;` — yo'l, parametrlar qayerdan olinishi, javob
        const pfile = project.files.get(ctx.rel);
        const binding = pfile && (pfile.bindings || []).find((b) => (b.line === range.start.line && b.character === range.start.character)
            || (b.targetLine === range.start.line && b.targetCharacter === range.start.character));
        if (binding) return new vscode.Hover(bindingMarkdown(md, project, ctx.rel, binding), range);

        // A'zo, field, o'zgaruvchi — resolver orqali (zanjirlar, literal, lambda, SQL parametri)
        const resolved = resolveAt(doc, position);
        const hit = resolved && resolved.target && !Array.isArray(resolved.target) ? resolved.target : null;
        if (hit && hit.kind === 'table') {
            return new vscode.Hover(columnsMarkdown(md, hit), range);
        }
        if (hit && hit.kind !== 'type') {
            if (hit.kind === 'crud') {
                md.appendMarkdown(`**${hit.owner}.${word}** — \`@Crud\` yasagan tayyor amal${hit.type ? ` → \`${hit.type}\`` : ''}`);
            } else if (hit.kind === 'variable' || hit.kind === 'inject') {
                md.appendCodeblock(`${hit.type || 'var'} ${word}`, LANG);
                md.appendMarkdown(hit.kind === 'inject' ? '\n`@Inject` field' : '\nlokal o\'zgaruvchi yoki parametr');
            } else {
                md.appendCodeblock(signatureAt(project, hit.rel, hit.line), LANG);
                const doc2 = docAboveLine(project, hit.rel, hit.line);
                if (doc2) md.appendMarkdown(`\n${doc2}\n`);
                md.appendMarkdown(`\n$(symbol-${hit.kind === 'method' ? 'method' : hit.kind === 'enumValue' ? 'enum-member' : 'field'}) \`${hit.owner || ''}\` · $(file) \`${hit.rel}\``);
                const tm = hit.kind === 'field' && hit.owner ? resolverFor(project).tableMapOf(hit.owner) : null;
                const me = tm && tm.entries.find((x) => x.field === hit.name);
                if (me) md.appendMarkdown(`\n\n$(database) ← \`${tm.ref}.${me.column}\` (jadval map'i)`);
            }
            return new vscode.Hover(md, range);
        }

        // E'lon
        const [entry] = project.declEntries(word);
        if (entry) {
            const d = entry.decl;
            md.appendCodeblock(d.header, LANG);
            if (d.doc) md.appendMarkdown(`\n${d.doc}\n`);
            const extra = [];
            if (d.role) extra.push(`rol: **${d.role}**`);
            const f = entry.file;
            if (f.fields.length && d.kind === 'data') extra.push(`${f.fields.length} ta field`);
            if (f.methods.length) extra.push(`${f.methods.length} ta amal`);
            if (f.enumValues.length) extra.push(f.enumValues.map((v) => `\`${v.name}\``).join(', '));
            if (extra.length) md.appendMarkdown(`\n${extra.join(' · ')}\n`);
            md.appendMarkdown(`\n$(file) \`${entry.rel}\``);
            return new vscode.Hover(md, range);
        }

        if (A.MODULES[word]) {
            md.appendMarkdown(`**${word}** — tayyor modul: ${A.MODULES[word].doc}\n\n`);
            md.appendMarkdown(A.MODULES[word].members.map((m) => `\`${word}.${m}()\``).join(' · '));
            return new vscode.Hover(md, range);
        }
        if (A.OLD_TYPES[word]) {
            md.appendMarkdown(`**${word}** — eski tip nomi, endi \`${A.OLD_TYPES[word]}\` yoziladi (E0205)`);
            return new vscode.Hover(md, range);
        }
        if (PRIMITIVE_DOCS[word]) {
            md.appendMarkdown(`**${word}** — ${PRIMITIVE_DOCS[word]}${word === 'void' ? '' : NULL_NOTE}`);
            return new vscode.Hover(md, range);
        }
        if (KEYWORD_DOCS[word]) {
            md.appendMarkdown(`**${word}** — ${KEYWORD_DOCS[word]}`);
            return new vscode.Hover(md, range);
        }
        if (A.BUILTIN_ERRORS.includes(word)) {
            md.appendMarkdown(`**${word}** — tayyor error`);
            return new vscode.Hover(md, range);
        }
        return null;
    },
};

/** Amal yoki field sarlavhasi: annotation'lar bilan, tanasiz. */
function signatureAt(project, rel, line) {
    const uri = project.uris.get(rel);
    const lines = (openText(uri) ?? safeRead(uri.fsPath)).split(/\r?\n/);
    let start = line;
    while (start > 0 && lines[start - 1].trim().startsWith('@')) start--;
    const sig = [];
    for (let i = start; i <= line + 3 && i < lines.length; i++) {
        sig.push(lines[i].trim());
        if (i >= line && /[{;]\s*$/.test(lines[i])) break;
    }
    return sig.join('\n').replace(/\s*(sql\s*)?\{\s*$/, '');
}

/** Bog'lanish haqida: `bek routes --params` ko'rinishi. */
function bindingMarkdown(md, project, rel, b) {
    const [target] = project.declEntries(b.target);
    const run = target && target.file.methods.find((x) => x.name === 'run');
    const ctx = A.projectContext(project.files);
    const route = ctx.routes.find((r) => r.rel === rel && r.binding.line === b.line);
    if (route) {
        const status = (b.annotationText.match(/@Status\((\d{3})\)/) || [])[1] || (run && run.type === 'void' ? '204' : '200');
        md.appendMarkdown(`**${route.method} ${route.path}** → \`${b.target}.run\`\n\n`);
        if (route.params.length) {
            md.appendMarkdown('| parametr | tip | qayerdan |\n| --- | --- | --- |\n');
            for (const p of route.params) {
                const src = p.source ? `${SOURCE_TEXT[p.source] || p.source}${p.detail && p.detail !== p.name ? ` (\`${p.detail}\`)` : ''}` : '❌ aniqlanmadi';
                md.appendMarkdown(`| \`${p.name}\` | \`${p.type}\` | ${src} |\n`);
            }
        }
        md.appendMarkdown(`\njavob: \`${run ? run.type : '?'}\` · ${status}`);
    } else if (run) {
        md.appendCodeblock(`${run.type} ${b.target}.run(${(run.params || []).map((p) => `${p.type} ${p.name}`).join(', ')})`, LANG);
        const when = b.annotationText.match(/@(Cron|Every|On)\(([^)]*)\)/);
        if (when) md.appendMarkdown(`\n${when[1] === 'On' ? 'hodisa' : 'qachon'}: \`${when[2]}\``);
    }
    if (b.doc) md.appendMarkdown(`\n\n${b.doc}`);
    if (target) md.appendMarkdown(`\n\n$(file) \`${target.rel}\``);
    return md;
}

const completionProvider = {
    provideCompletionItems(doc, position) {
        const ctx = context(doc);
        if (!ctx) return [];
        const { project } = ctx;
        const linePrefix = doc.lineAt(position.line).text.slice(0, position.character);
        const K = vscode.CompletionItemKind;
        const items = [];
        const importer = imports.completionImporter(doc);
        /** Boshqa feature'dagi tip tanlansa, import o'zi qo'shiladi (IntelliJ kabi). */
        const withImport = (it, name) => {
            const imp = importer(name);
            if (!imp) return it;
            it.label = { label: name, description: imp.edit ? `${imp.feature} · import` : imp.feature };
            if (imp.edit) it.additionalTextEdits = [imp.edit];
            return it;
        };

        // import qatori: `import ` -> feature'lar, `import user.` -> shu feature'ning tiplari
        const importLine = linePrefix.match(/^\s*import\s+([a-z][\w-]*)?(\.(\w*))?$/);
        if (importLine) {
            if (!importLine[2]) {
                const features = new Set(['core', ...project.features()]);
                features.delete(A.featureOf(ctx.rel));
                return [...features].map((f) => new vscode.CompletionItem(f, K.Module));
            }
            return project.allDecls()
                .filter((e) => A.featureOf(e.rel) === importLine[1] && !e.file.isTest)
                .map((e) => {
                    const it = new vscode.CompletionItem(e.decl.name, e.decl.kind === 'enum' ? K.Enum : e.decl.kind === 'data' ? K.Struct : K.Class);
                    it.detail = e.decl.role ? `@${e.decl.role}` : e.decl.kind;
                    it.insertText = new vscode.SnippetString(`${e.decl.name};`);
                    return it;
                });
        }

        // Bog'lanish: `get -> ` — shu feature'ning usecase'lari
        if (/^\s*[a-z]\w*(\([^)]*\))?\s*->\s*\w*$/.test(linePrefix)) {
            const feature = A.featureOf(ctx.rel);
            return project.allDecls()
                .filter((e) => e.decl.role === 'UseCase' && A.featureOf(e.rel) === feature)
                .map((e) => {
                    const it = new vscode.CompletionItem(e.decl.name, K.Class);
                    const run = e.file.methods.find((x) => x.name === 'run');
                    it.detail = run ? `${run.type} run(${(run.params || []).map((p) => `${p.type} ${p.name}`).join(', ')})` : '@UseCase';
                    it.insertText = new vscode.SnippetString(`${e.decl.name};`);
                    return it;
                });
        }

        // @Annotation
        if (/@\w*$/.test(linePrefix)) {
            for (const [name, docText] of Object.entries(A.ANNOTATIONS)) {
                const it = new vscode.CompletionItem(name, K.Property);
                it.detail = 'annotation';
                it.documentation = new vscode.MarkdownString(docText);
                items.push(it);
            }
            for (const e of project.allDecls().filter((x) => x.decl.kind === 'annotation')) {
                const it = withImport(new vscode.CompletionItem(e.decl.name, K.Property), e.decl.name);
                it.detail = 'o\'z annotation\'ing';
                it.documentation = new vscode.MarkdownString().appendCodeblock(lineText(project, e.rel, e.decl.line), LANG);
                items.push(it);
            }
            return items;
        }

        // a'zo: zanjirni ham tushunadi — `teachers.get(id).account.`
        const member = linePrefix.match(/([A-Za-z_]\w*|\))\s*\.\s*(\w*)$/);
        if (member) {
            const dotOffset = doc.offsetAt(position) - member[2].length - 1;
            const resolver = resolverFor(project);
            const info = resolver.info(ctx.rel);
            // Ochiq hujjat matni indeksdagidan yangiroq bo'lishi mumkin
            if (info.text !== doc.getText()) resolver.cache.delete(ctx.rel);
            const chainType = member[1] && A.MODULES[member[1]] ? null : resolver.chainType(resolver.info(ctx.rel), dotOffset);
            if (chainType) {
                const { elementType } = require('./resolver');
                const owner = elementType(chainType) && !project.declEntries(chainType.replace(/<.*$/, '')).length
                    ? elementType(chainType) : chainType.replace(/<.*$/, '');
                const list = membersOf(project, owner);
                if (list.length) return list.map(({ name, kind, detail }) => {
                    const it = new vscode.CompletionItem(name, kind);
                    it.detail = detail;
                    return it;
                });
            }
            const recv = member[1];
            if (A.MODULES[recv]) {
                return A.MODULES[recv].members.map((m) => {
                    const it = new vscode.CompletionItem(m, K.Function);
                    it.detail = `${recv} moduli`;
                    return it;
                });
            }
            const type = typeOfReceiver(doc, ctx, recv, position.line);
            if (type) return membersOf(project, type).map(({ name, kind, detail }) => {
                const it = new vscode.CompletionItem(name, kind);
                it.detail = detail;
                return it;
            });
            return [];
        }

        // Umumiy
        for (const e of project.allDecls()) {
            const kind = e.decl.kind === 'enum' ? K.Enum
                : e.decl.kind === 'annotation' ? K.Property
                : e.decl.role === 'Error' ? K.Event
                : e.decl.kind === 'data' ? K.Struct : K.Class;
            const it = withImport(new vscode.CompletionItem(e.decl.name, kind), e.decl.name);
            it.detail = e.decl.role ? `@${e.decl.role}` : e.decl.kind;
            it.documentation = new vscode.MarkdownString(`\`${e.rel}\``);
            items.push(it);
        }
        for (const k of A.KEYWORDS) items.push(new vscode.CompletionItem(k, K.Keyword));
        for (const p of A.PRIMITIVES) {
            const it = new vscode.CompletionItem(p, K.TypeParameter);
            it.detail = PRIMITIVE_DOCS[p];
            items.push(it);
        }
        for (const t of [...A.BUILTIN_TYPES, ...A.BUILTIN_ERRORS]) items.push(new vscode.CompletionItem(t, K.Class));
        for (const m of Object.keys(A.MODULES)) {
            const it = new vscode.CompletionItem(m, K.Module);
            it.detail = A.MODULES[m].doc;
            items.push(it);
        }
        return items;
    },
};

function membersOf(project, typeName, seen = new Set()) {
    if (seen.has(typeName)) return [];
    seen.add(typeName);
    const [entry] = project.declEntries(typeName);
    if (!entry) return [];
    const K = vscode.CompletionItemKind;
    const f = entry.file;
    const out = [];
    for (const m of f.methods.filter((x) => !x.isPrivate)) out.push({ name: m.name, kind: K.Method, detail: `${m.type} ${typeName}.${m.name}(...)` });
    if (entry.decl.kind === 'data') for (const fl of f.fields) out.push({ name: fl.name, kind: K.Field, detail: `${fl.type}${fl.annotations.includes('Optional') ? ' (@Optional)' : ''}` });
    for (const v of f.enumValues) out.push({ name: v.name, kind: vscode.CompletionItemKind.EnumMember, detail: typeName });
    for (const inj of f.injects) {
        for (const e of inj.exposes) out.push({ name: e.name, kind: K.Method, detail: `@Expose → ${inj.type}.${e.source}` });
    }
    if (f.annotationsUsed.some((a) => a.name === 'Crud')) {
        for (const c of CRUD_METHODS) out.push({ name: c, kind: K.Method, detail: '@Crud' });
    }
    if (entry.decl.from) out.push(...membersOf(project, entry.decl.from, seen));
    return out;
}

const documentSymbolProvider = {
    provideDocumentSymbols(doc) {
        const file = A.parseFile(doc.getText(), doc.uri.fsPath);
        const S = vscode.SymbolKind;
        return file.decls.map((d) => {
            const kind = d.kind === 'enum' ? S.Enum : d.kind === 'annotation' ? S.Interface : d.kind === 'data' ? S.Struct : S.Class;
            const end = doc.lineCount - 1;
            const full = new vscode.Range(d.line, 0, end, doc.lineAt(end).text.length);
            const sel = new vscode.Range(d.line, d.character, d.line, d.character + d.name.length);
            const sym = new vscode.DocumentSymbol(d.name, d.role ? `@${d.role}` : d.kind, kind, full, sel);
            const child = (name, detail, k, line, ch) => {
                const r = new vscode.Range(line, ch, line, ch + name.length);
                return new vscode.DocumentSymbol(name, detail, k, new vscode.Range(line, 0, line, doc.lineAt(line).text.length), r);
            };
            for (const f of file.fields) sym.children.push(child(f.name, f.type, f.annotations.includes('Inject') ? S.Property : S.Field, f.line, f.character));
            for (const m of file.methods) sym.children.push(child(m.name, `${m.isPrivate ? 'private ' : ''}${m.type}`, S.Method, m.line, m.character));
            for (const b of file.bindings || []) sym.children.push(child(b.name, `-> ${b.target}`, S.Method, b.line, b.character));
            for (const v of file.enumValues) sym.children.push(child(v.name, '', S.EnumMember, v.line, v.character));
            return sym;
        });
    },
};

/** E0205: eski tip nomini yangisiga almashtirish (bittasini yoki fayldagi hammasini). */
const codeActionProvider = {
    provideCodeActions(doc, range, context) {
        const actions = [];
        const olds = context.diagnostics.filter((d) => d.code === 'E0205');
        for (const diag of olds) {
            const word = doc.getText(diag.range);
            const replacement = A.OLD_TYPES[word];
            if (!replacement) continue;
            const fix = new vscode.CodeAction(`\`${word}\` → \`${replacement}\``, vscode.CodeActionKind.QuickFix);
            fix.diagnostics = [diag];
            fix.isPreferred = true;
            fix.edit = new vscode.WorkspaceEdit();
            fix.edit.replace(doc.uri, diag.range, replacement);
            actions.push(fix);
        }
        // E0503: jadval map'iga yetishmagan field'larni qo'shish
        const mapDiag = context.diagnostics.find((d) => d.code === 'E0503' && /jadval map'ida yo'q/.test(d.message));
        const loc = mapDiag && locate(doc.uri);
        if (loc) {
            const file = A.parseFile(doc.getText(), loc.rel);
            const tm = file.tableMap;
            const [model] = tm && file.decls[0] ? loc.project.declEntries(file.decls[0].mapperModel) : [];
            if (tm && model) {
                const mapped = new Set(tm.entries.filter((x) => !x.invalid).map((x) => x.field));
                const rows = model.file.fields.filter((x) => !mapped.has(x.name) && !x.annotations.some((a) => ['One', 'Many', 'Computed'].includes(a)));
                if (rows.length) {
                    const width = Math.max(...[...mapped, ...rows.map((x) => x.name)].map((x) => x.length));
                    const snake = (n) => n.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase();
                    const fix = new vscode.CodeAction(`Jadval map'iga yetishmagan qatorlarni qo'shish (${rows.length})`, vscode.CodeActionKind.QuickFix);
                    fix.diagnostics = [mapDiag];
                    fix.isPreferred = true;
                    fix.edit = new vscode.WorkspaceEdit();
                    fix.edit.insert(doc.uri, new vscode.Position(tm.end.line, 0),
                        rows.map((x) => `        ${x.name.padEnd(width)} = ${snake(x.name)};\n`).join(''));
                    actions.push(fix);
                }
            }
        }
        const all = A.parseFile(doc.getText(), doc.uri.fsPath).oldTypes;
        if (olds.length && all.length > 1) {
            const fixAll = new vscode.CodeAction(`Fayldagi barcha eski tip nomlarini almashtirish (${all.length})`, vscode.CodeActionKind.QuickFix);
            fixAll.edit = new vscode.WorkspaceEdit();
            for (const o of all) {
                fixAll.edit.replace(doc.uri, new vscode.Range(o.line, o.character, o.line, o.character + o.length), o.replacement);
            }
            actions.push(fixAll);
        }
        return actions;
    },
};

const workspaceSymbolProvider = {
    provideWorkspaceSymbols(query) {
        const q = query.toLowerCase();
        const out = [];
        for (const project of projects.values()) {
            for (const e of project.allDecls()) {
                if (q && !e.decl.name.toLowerCase().includes(q)) continue;
                const loc = locationOf(project, e.rel, e.decl.line, e.decl.character, e.decl.name.length);
                if (!loc) continue;
                const S = vscode.SymbolKind;
                const kind = e.decl.kind === 'enum' ? S.Enum : e.decl.kind === 'data' ? S.Struct : S.Class;
                out.push(new vscode.SymbolInformation(e.decl.name, kind, e.decl.role ? `@${e.decl.role}` : '', loc));
            }
        }
        return out;
    },
};

// ---------------------------------------------------------------------------
// Buyruqlar
// ---------------------------------------------------------------------------

const TEMPLATES = {
    UseCase: { dir: 'usecase', body: (n) => `@UseCase\nunit ${n} {\n    @Inject UserRepository users;\n\n    @Transactional\n    void run() {\n    }\n}\n` },
    Controller: { dir: 'controller', suffix: 'Controller', body: (n) => `@Controller("/${A.kebab(n.replace(/Controller$/, ''))}")\nunit ${n} {\n\n    /// Ro'yxat\n    @Get\n    list -> List${n.replace(/Controller$/, '')}s;\n}\n` },
    Job: { dir: 'job', suffix: 'Jobs', body: (n) => `@Job\nunit ${n} {\n\n    /// Har kuni 02:00 da\n    @Cron("0 2 * * *")\n    nightly -> UseCaseNomi;\n}\n` },
    Listener: { dir: 'listener', suffix: 'Listeners', body: (n) => `@Listener\nunit ${n} {\n\n    /// Hodisaga javob\n    @On(HodisaNomi) @Retry(5, backoff = 1m)\n    react -> UseCaseNomi;\n}\n` },
    Repository: { dir: 'repository', suffix: 'Repository', body: (n) => `@Repository\nunit ${n} {\n    @Inject\n    @Expose(insert, update, get, require, deleteById)\n    ${n.replace(/Repository$/, 'Mapper')} mapper;\n}\n` },
    Mapper: { dir: 'mapper', suffix: 'Mapper', body: (n) => {
        const model = n.replace(/Mapper$/, '');
        return `@Mapper(${model})\n@Crud\nunit ${n} {\n\n    map public.${A.kebab(model).replace(/-/g, '_')}s {\n        id        = id;\n        createdAt = created_at;\n        updatedAt = updated_at;\n    }\n}\n`;
    } },
    Client: { dir: 'client', suffix: 'Client', body: (n) => `@Client("\${${A.kebab(n.replace(/Client$/, ''))}.url}")\n@Timeout(5s)\nunit ${n} {\n\n    @Get("/items/{id}")\n    @Optional\n    ItemResult find(@Path String id);\n}\n` },
    Service: { dir: 'service', suffix: 'Service', body: (n) => `@Service\nunit ${n} {\n\n}\n` },
    DbModel: { dir: 'dbmodel', body: (n) => `@DbModel(notFound = ${n}NotFound)\ndata ${n} {\n    Long id;\n    DateTime createdAt;\n\n    @UpdatedAt\n    DateTime updatedAt;\n}\n` },
    Model: { dir: 'model', body: (n) => `@Model\ndata ${n} {\n\n}\n` },
    ClientModel: { dir: 'clientmodel', body: (n) => `@ClientModel\ndata ${n} {\n\n}\n` },
    'ApiModel (Request)': { dir: 'apimodel', suffix: 'Request', body: (n) => `@ApiModel\ndata ${n} {\n\n}\n` },
    'ApiModel (Response)': { dir: 'apimodel', suffix: 'Response', body: (n) => `@ApiModel\ndata ${n} from ${n.replace(/Response$/, '')} {\n    omit updatedAt;\n}\n` },
    // Error, Enum va Event alohida fayl emas: feature ildizidagi Errors.bek / Enums.bek / Events.bek'ka qator qo'shiladi
    Error: { group: 'Errors', line: (n) => `error ${n}(Long id) = 404 "${n}: {id}";` },
    Enum: { group: 'Enums', line: (n) => `enum ${n} { }` },
    Event: { group: 'Events', line: (n) => `event ${n}(Long id);` },
    'Jadval (.bekdb)': { table: true },
    Filter: { dir: 'filter', suffix: 'Filter', core: true, body: (n) => `@Filter\nunit ${n} {\n\n    Response handle(Request req, Next next) {\n        return next.run(req);\n    }\n}\n` },
    Config: { dir: 'config', suffix: 'Config', core: true, body: (n) => `@Config("${A.kebab(n.replace(/Config$/, ''))}")\ndata ${n} {\n\n}\n` },
    Annotation: { dir: 'annotation', core: true, body: (n) => `annotation ${n} = @Roles(ADMIN);\n` },
};

async function newFileCommand(folderUri) {
    const roleName = await vscode.window.showQuickPick(Object.keys(TEMPLATES), { placeHolder: 'Qanday e\'lon yaratilsin?' });
    if (!roleName) return;
    const t = TEMPLATES[roleName];

    const name = await vscode.window.showInputBox({
        prompt: `${roleName} nomi (PascalCase)`,
        placeHolder: t.suffix ? `Masalan: Student${t.suffix}` : 'Masalan: CreateStudent',
        validateInput: (v) => {
            if (t.table) return /^[a-z][a-z0-9_]*$/.test(v) ? null : 'Jadval nomi snake_case: `users`, `order_items` (E1005)';
            if (!/^[A-Z][A-Za-z0-9]*$/.test(v)) return 'Nom PascalCase bo\'lishi kerak (E0105)';
            if (t.suffix && !v.endsWith(t.suffix)) return `Nom \`${t.suffix}\` bilan tugashi kerak (E0105)`;
            return null;
        },
    });
    if (!name) return;

    const start = folderUri || (vscode.window.activeTextEditor && vscode.window.activeTextEditor.document.uri)
        || (vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders[0].uri);
    if (!start) return;
    const root = findRoot(/\.bek(db)?$/.test(start.fsPath) ? start.fsPath : path.join(start.fsPath, 'x.bek'));

    // Jadval fayli: database/main/public/<nom>.bekdb
    if (t.table) {
        const file = path.join(root, 'database', 'main', 'public', `${name}.bekdb`);
        if (fs.existsSync(file)) {
            vscode.window.showErrorMessage(`Jadval allaqachon ro'yxatda: ${path.relative(root, file)}`);
            return;
        }
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, `table ${name} {\n    id          bigserial    primary key;\n\n    created_at  timestamptz  not null default now();\n    updated_at  timestamptz  not null default now();\n}\n`, 'utf8');
        const uri = vscode.Uri.file(file);
        load(uri);
        await vscode.window.showTextDocument(uri);
        vscode.window.showInformationMessage('Jadval ro\'yxatga qo\'shildi. Bazada yaratish va hashni yozish: `bek db apply`');
        return;
    }

    let dir;
    if (t.core) {
        dir = path.join(root, 'core', t.dir);
    } else {
        const project = projects.get(root) || new Project(root);
        const current = start.fsPath.split(path.sep).join('/').match(/\/feature\/([^/]+)/);
        const options = project.features();
        const NEW = '$(add) Yangi feature...';
        const pick = await vscode.window.showQuickPick(
            [...(current ? [current[1]] : []), ...options.filter((f) => !current || f !== current[1]), NEW],
            { placeHolder: 'Qaysi feature?' });
        if (!pick) return;
        let feature = pick;
        if (pick === NEW) {
            feature = await vscode.window.showInputBox({
                prompt: 'Feature nomi (kebab-case)',
                validateInput: (v) => (/^[a-z][a-z0-9-]*$/.test(v) ? null : 'kebab-case: kichik harf va `-`'),
            });
            if (!feature) return;
        }
        dir = path.join(root, 'feature', feature, t.dir || '');
    }

    // Errors.bek / Enums.bek: qator qo'shish
    if (t.group) {
        const groupFile = path.join(dir, `${t.group}.bek`);
        const prev = fs.existsSync(groupFile) ? fs.readFileSync(groupFile, 'utf8') : '';
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(groupFile, prev.replace(/\s*$/, '') + (prev.trim() ? '\n' : '') + t.line(name) + '\n', 'utf8');
        const uri = vscode.Uri.file(groupFile);
        load(uri);
        const editor = await vscode.window.showTextDocument(uri);
        const last = editor.document.lineCount - 2;
        editor.selection = new vscode.Selection(last, 0, last, editor.document.lineAt(last).text.length);
        return;
    }

    const file = path.join(dir, `${name}.bek`);
    if (fs.existsSync(file)) {
        vscode.window.showErrorMessage(`Fayl allaqachon bor: ${path.relative(root, file)}`);
        return;
    }
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(file, t.body(name), 'utf8');
    const uri = vscode.Uri.file(file);
    load(uri);
    await vscode.window.showTextDocument(uri);
}

function bekCommand(args) {
    return () => {
        const bek = vscode.workspace.getConfiguration('beklang').get('bekPath', 'bek');
        const active = vscode.window.activeTextEditor && vscode.window.activeTextEditor.document.uri;
        let cwd;
        if (active && active.fsPath.endsWith('.bek')) cwd = findRoot(active.fsPath);
        else if (projects.size) cwd = [...projects.keys()][0];
        else if (vscode.workspace.workspaceFolders) cwd = vscode.workspace.workspaceFolders[0].uri.fsPath;
        if (!terminal || terminal.exitStatus !== undefined) {
            terminal = vscode.window.createTerminal({ name: 'bek', cwd, iconPath: new vscode.ThemeIcon('rocket') });
        }
        terminal.show();
        const quoted = cwd ? `cd "${cwd}"; ` : '';
        terminal.sendText(`${quoted}${bek} ${args}`);
    };
}

// ---------------------------------------------------------------------------
// Faollashtirish
// ---------------------------------------------------------------------------

function activate(context) {
    diagnostics = vscode.languages.createDiagnosticCollection(LANG);
    statusItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 50);
    statusItem.command = 'workbench.actions.view.problems';

    const selector = { language: LANG, scheme: 'file' };
    const watcher = vscode.workspace.createFileSystemWatcher('**/{*.bek,*.bekdb,bek.lock}');
    projectTree = new ProjectTree(projects);
    routesTree = new RoutesTree(projects);
    annotationDecoration = vscode.window.createTextEditorDecorationType({
        color: new vscode.ThemeColor('beklang.annotationForeground'),
    });

    context.subscriptions.push(
        annotationDecoration,
        vscode.window.onDidChangeVisibleTextEditors((editors) => editors.forEach(decorate)),
        vscode.window.onDidChangeActiveTextEditor(decorate),
        vscode.workspace.onDidChangeTextDocument((e) => {
            if (e.document.languageId === LANG) decorateDocumentSoon(e.document);
        }),
        diagnostics,
        statusItem,
        watcher,
        vscode.window.registerTreeDataProvider('beklang.project', projectTree),
        vscode.window.registerTreeDataProvider('beklang.routes', routesTree),
        vscode.commands.registerCommand('beklang.refreshViews', () => { projectTree.refresh(); routesTree.refresh(); }),
        vscode.languages.registerDefinitionProvider(selector, definitionProvider),
        vscode.languages.registerReferenceProvider(selector, referenceProvider),
        vscode.languages.registerDocumentHighlightProvider(selector, highlightProvider),
        vscode.languages.registerHoverProvider(selector, hoverProvider),
        vscode.languages.registerCompletionItemProvider(selector, completionProvider, '@', '.'),
        vscode.languages.registerDocumentSymbolProvider(selector, documentSymbolProvider),
        vscode.languages.registerWorkspaceSymbolProvider(workspaceSymbolProvider),
        vscode.languages.registerCodeActionsProvider(selector, codeActionProvider, {
            providedCodeActionKinds: [vscode.CodeActionKind.QuickFix],
        }),

        watcher.onDidCreate((uri) => load(uri, openText(uri))),
        watcher.onDidChange((uri) => { if (!openText(uri)) load(uri); }),
        watcher.onDidDelete((uri) => unload(uri)),
        vscode.workspace.onDidChangeTextDocument((e) => {
            if (kindOf(e.document.uri.fsPath)) load(e.document.uri, e.document.getText());
        }),
        vscode.workspace.onDidOpenTextDocument((doc) => {
            if (kindOf(doc.uri.fsPath)) load(doc.uri, doc.getText());
        }),
        vscode.workspace.onDidCloseTextDocument((doc) => {
            if (kindOf(doc.uri.fsPath)) load(doc.uri);
        }),
        vscode.languages.registerDefinitionProvider({ language: 'beklang-db', scheme: 'file' }, schemaDefinitionProvider),
        vscode.languages.registerHoverProvider({ language: 'beklang-db', scheme: 'file' }, schemaHoverProvider),
        vscode.workspace.onDidChangeConfiguration((e) => {
            if (e.affectsConfiguration('beklang')) scheduleDiagnostics();
        }),

        vscode.commands.registerCommand('beklang.newFile', newFileCommand),
        vscode.commands.registerCommand('beklang.reindex', async () => {
            projects.clear();
            await indexWorkspace();
        }),
        vscode.commands.registerCommand('beklang.run', bekCommand('run')),
        vscode.commands.registerCommand('beklang.dev', bekCommand('dev')),
        vscode.commands.registerCommand('beklang.check', bekCommand('check')),
        vscode.commands.registerCommand('beklang.test', bekCommand('test')),
        vscode.commands.registerCommand('beklang.fmt', bekCommand('fmt')),
        vscode.commands.registerCommand('beklang.routes', bekCommand('routes')),
    );

    imports.register(context);
    vscode.window.visibleTextEditors.forEach(decorate);
    indexWorkspace();
}

function deactivate() {
    clearTimeout(diagTimer);
}

module.exports = { activate, deactivate };
