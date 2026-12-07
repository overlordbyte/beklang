'use strict';
// Uchidan-uchiga: to'liq kengaytma soxta VS Code'da ishga tushadi, school-api'ni indekslaydi,
// keyin Ctrl+Click (definition), Shift+F12 (references), hover va highlight provayderlari chaqiriladi.
// node test/e2e.js

const fs = require('fs');
const path = require('path');
const Module = require('module');
const assert = require('assert');
const mock = require('./vscode-mock');

const SAMPLE = path.resolve(__dirname, '..', '..', 'school-api');
const v = mock.vscode;
const noop = () => ({ dispose() {} });
const providers = {};

// --- Kengaytmaga kerak bo'ladigan qolgan API'lar --------------------------------
class Uri {
    constructor(fsPath) { this.fsPath = fsPath; this.scheme = 'file'; }
    toString() { return this.fsPath; }
    static file(p) { return new Uri(p); }
}
class Location { constructor(uri, range) { this.uri = uri; this.range = range; } }
class Hover { constructor(contents, range) { this.contents = contents; this.range = range; } }
class MarkdownString {
    constructor(s = '') { this.value = s; }
    appendMarkdown(s) { this.value += s; return this; }
    appendCodeblock(s) { this.value += '\n```\n' + s + '\n```\n'; return this; }
}
Object.assign(v, {
    Uri, Location, Hover, MarkdownString,
    DocumentHighlight: class { constructor(range) { this.range = range; } },
    ThemeColor: class { constructor(id) { this.id = id; } },
    ThemeIcon: class {},
    StatusBarAlignment: { Left: 1 },
    DiagnosticSeverity: { Error: 0, Warning: 1 },
    CompletionItemKind: new Proxy({}, { get: (_, k) => k }),
    CompletionItem: class { constructor(label, kind) { this.label = label; this.kind = kind; } },
    SnippetString: class { constructor(v) { this.value = v; } },
});
// .bek va .bekdb uchun alohida provayderlar: `hover` — beklang, `hover:db` — beklang-db
const reg = (name) => (sel, provider) => {
    providers[sel && sel.language === 'beklang-db' ? `${name}:db` : name] = provider;
    return { dispose() {} };
};
Object.assign(v.languages, {
    createDiagnosticCollection: () => ({ set() {}, clear() {}, delete() {}, dispose() {} }),
    registerDefinitionProvider: reg('definition'),
    registerReferenceProvider: reg('references'),
    registerDocumentHighlightProvider: reg('highlight'),
    registerHoverProvider: reg('hover'),
    registerCompletionItemProvider: reg('completion'),
    registerDocumentSymbolProvider: noop,
    registerWorkspaceSymbolProvider: noop,
});
Object.assign(v.window, {
    createStatusBarItem: () => ({ show() {}, hide() {}, dispose() {} }),
    createTextEditorDecorationType: () => ({ dispose() {} }),
    registerTreeDataProvider: noop,
    visibleTextEditors: [],
    onDidChangeVisibleTextEditors: noop,
    onDidChangeActiveTextEditor: noop,
});
const allFiles = [];
(function walk(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const f = path.join(d, e.name);
        if (e.isDirectory()) walk(f); else if (/\.bek(db)?$/.test(f) || e.name === 'bek.lock') allFiles.push(f);
    }
})(SAMPLE);
Object.assign(v.workspace, {
    createFileSystemWatcher: () => ({ onDidCreate: noop, onDidChange: noop, onDidDelete: noop, dispose() {} }),
    onDidOpenTextDocument: noop,
    onDidCloseTextDocument: noop,
    onDidChangeConfiguration: noop,
    findFiles: async (pattern) => allFiles
        .filter((f) => (pattern.includes('bek.lock') ? path.basename(f) === 'bek.lock' : path.basename(f) !== 'bek.lock'))
        .map((f) => Uri.file(f)),
    textDocuments: [],
    getWorkspaceFolder: () => ({ uri: Uri.file(SAMPLE) }),
    workspaceFolders: [{ uri: Uri.file(SAMPLE) }],
});
const realLoad = Module._load;
Module._load = function (request, ...rest) {
    return request === 'vscode' ? v : realLoad.call(this, request, ...rest);
};

/** school-api faylidan soxta hujjat: offsetAt/positionAt bilan */
function openDoc(rel) {
    const fsPath = path.join(SAMPLE, ...rel.split('/'));
    const doc = mock.makeDoc(fs.readFileSync(fsPath, 'utf8'), fsPath);
    doc.uri = Uri.file(fsPath);
    const starts = [0];
    for (let i = 0; i < doc.text.length; i++) if (doc.text[i] === '\n') starts.push(i + 1);
    doc.offsetAt = (p) => starts[p.line] + p.character;
    doc.positionAt = (o) => {
        let l = 0;
        while (l + 1 < starts.length && starts[l + 1] <= o) l++;
        return new v.Position(l, o - starts[l]);
    };
    return doc;
}
const at = (doc, context) => {
    const plain = context.replace(/[«»]/g, '');
    const i = doc.text.indexOf(plain);
    assert.ok(i >= 0, `kontekst topilmadi: ${plain}`);
    return doc.positionAt(i + context.indexOf('«'));
};
const where = (loc) => {
    const rel = path.relative(SAMPLE, loc.uri.fsPath).split(path.sep).join('/');
    const line = fs.readFileSync(loc.uri.fsPath, 'utf8').split('\n')[loc.range.start.line].trim();
    return `${rel}:${loc.range.start.line + 1} ${line}`;
};

let passed = 0, failed = 0;
async function test(name, fn) {
    try { await fn(); passed++; console.log(`  ✓ ${name}`); }
    catch (e) { failed++; console.log(`  ✗ ${name}\n    ${e.message}`); }
}

(async () => {
    const ext = require('../src/extension');
    ext.activate({ subscriptions: [] });
    await new Promise((r) => setTimeout(r, 400));   // indeks yig'ilishi

    console.log('Uchidan-uchiga (to\'liq kengaytma, soxta VS Code)');

    await test('Ctrl+Click: users.findByEmail(...) → UserMapper @Crud (User.email @Unique)', () => {
        const doc = openDoc('feature/auth/usecase/LoginUser.bek');
        const locs = providers.definition.provideDefinition(doc, at(doc, 'users.«findByEmail»('));
        assert.strictEqual(locs.length, 1);
        assert.ok(where(locs[0]).startsWith('feature/user/mapper/UserMapper.bek') && where(locs[0]).includes('@Crud'), where(locs[0]));
    });

    await test('Ctrl+Click: students.row(id) → StudentMapper.row (SQL amali)', () => {
        const doc = openDoc('feature/student/usecase/GetStudent.bek');
        const [loc] = providers.definition.provideDefinition(doc, at(doc, 'students.«row»(id)'));
        assert.ok(where(loc).startsWith('feature/student/mapper/StudentMapper.bek') && where(loc).includes('StudentRow row(Long id) sql'), where(loc));
    });

    await test('Ctrl+Click: teachers.findByUserId(...)?.id → Teacher.id (?. zanjiri)', () => {
        const doc = openDoc('feature/auth/usecase/LoginUser.bek');
        const [loc] = providers.definition.provideDefinition(doc, at(doc, 'teachers.findByUserId(user.id)?.«id»'));
        assert.ok(where(loc).startsWith('feature/teacher/dbmodel/Teacher.bek') && where(loc).includes('Long id'), where(loc));
    });

    await test('Ctrl+Click: SQL\'dagi jadval nomi → database/main/public/users.bekdb', () => {
        const doc = openDoc('feature/user/mapper/UserMapper.bek');
        const [loc] = providers.definition.provideDefinition(doc, at(doc, 'SELECT * FROM «users»'));
        assert.ok(where(loc).startsWith('database/main/public/users.bekdb') && where(loc).includes('table users'), where(loc));
    });

    await test('.bekdb: references → jadval fayli, enum(...) → Enums.bek', () => {
        const doc = openDoc('database/main/public/teachers.bekdb');
        const [ref] = [providers['definition:db'].provideDefinition(doc, at(doc, 'references public.«users» (id)'))];
        assert.ok(ref && where(ref).startsWith('database/main/public/users.bekdb'), ref && where(ref));
        const usersDoc = openDoc('database/main/public/users.bekdb');
        const en = providers['definition:db'].provideDefinition(usersDoc, at(usersDoc, 'enum(«UserRole»)'));
        assert.ok(en && where(en).startsWith('core/Enums.bek') && where(en).includes('enum UserRole'), en && where(en));
        const h = providers['hover:db'].provideHover(doc, at(doc, 'references public.«users» (id)'));
        assert.ok(h && h.contents.value.includes('`email`') && h.contents.value.includes('unique'), h && h.contents.value);
    });

    await test('Ctrl+Click: `get -> GetUser` → GetUser.run tanasi', () => {
        const doc = openDoc('feature/user/controller/UserController.bek');
        const [loc] = providers.definition.provideDefinition(doc, at(doc, '«get» -> GetUser'));
        assert.ok(where(loc).startsWith('feature/user/usecase/GetUser.bek') && where(loc).includes('UserResponse run(Long id)'), where(loc));
    });

    await test('Hover: bog\'lanish — yo\'l, har parametr qayerdan, javob', () => {
        const doc = openDoc('feature/user/controller/UserController.bek');
        const h = providers.hover.provideHover(doc, at(doc, '«update» -> UpdateUser'));
        const md = h && h.contents.value;
        assert.ok(md && md.includes('PATCH /users/{id}') && md.includes('UpdateUser.run'), md);
        assert.ok(md.includes('| `id` | `Long` | yo\'l |') && md.includes('tana (JSON)'), md);
        const hs = providers.hover.provideHover(doc, at(doc, '«setStatus» -> SetUserStatus'));
        assert.ok(hs && hs.contents.value.includes('| `me` | `AuthUser` | joriy foydalanuvchi |'), hs && hs.contents.value);
        const sheet = openDoc('feature/attendance/controller/AttendanceController.bek');
        const h2 = providers.hover.provideHover(sheet, at(sheet, '«sheet»(@Query'));
        assert.ok(h2 && h2.contents.value.includes('so\'rov satri (`day`)'), h2 && h2.contents.value);
    });

    await test('Hover: DbModel field\'i qaysi ustunga bog\'langani (jadval map\'i)', () => {
        const doc = openDoc('feature/user/mapper/UserMapper.bek');
        const h = providers.hover.provideHover(doc, at(doc, '«fullName»    = full_name'));
        assert.ok(h && h.contents.value.includes('public.users.full_name'), h && h.contents.value);
    });

    await test('Quick fix: jadval map\'iga yetishmagan qatorlarni qo\'shish', () => {
        const doc = openDoc('feature/finance/mapper/PaymentMapper.bek');
        const lines = doc.text.split('\n').filter((l) => !/receivedBy|paidAt/.test(l));
        const broken = mock.makeDoc(lines.join('\n'), doc.uri.fsPath);
        broken.uri = doc.uri;
        const diag = { code: 'E0503', message: "`Payment` field'lari jadval map'ida yo'q: `receivedBy`, `paidAt`", range: new v.Range(new v.Position(4, 4), new v.Position(4, 7)) };
        const actions = mock.registered.codeActions.flatMap((p) => p.provideCodeActions(broken, diag.range, { diagnostics: [diag] }) || []);
        const fix = actions.find((a) => /Jadval map'iga/.test(a.title));
        assert.ok(fix, actions.map((a) => a.title).join(', '));
        const [edits] = fix.edit.entries();
        const out = mock.applyEdits(broken.text, edits);
        assert.ok(/receivedBy\s+= received_by;\n\s+paidAt\s+= paid_at;\n    \}/.test(out), out);
    });

    await test('Avtoto\'ldirish: `-> ` dan keyin shu feature\'ning usecase\'lari', async () => {
        const doc = openDoc('feature/user/controller/UserController.bek');
        const pos = at(doc, 'get -> «GetUser»');
        const items = await providers.completion.provideCompletionItems(doc, pos);
        const names = items.map((i) => (typeof i.label === 'string' ? i.label : i.label.label));
        assert.ok(names.includes('GetUser') && names.includes('CreateUser') && !names.includes('GetStudent'), names.join(', '));
    });

    await test('Ctrl+Click e\'longa: o\'zi qaytadi (VS Code shunda Find Usages ochadi)', () => {
        const doc = openDoc('feature/student/mapper/StudentMapper.bek');
        const pos = at(doc, 'StudentRow «row»(Long id)');
        const [loc] = providers.definition.provideDefinition(doc, pos);
        assert.strictEqual(loc.range.start.line, pos.line);
    });

    await test('Shift+F12: StudentMapper.row ishlatilgan joylar (@Expose orqali)', () => {
        const doc = openDoc('feature/student/mapper/StudentMapper.bek');
        const refs = providers.references.provideReferences(doc, at(doc, 'StudentRow «row»(Long id)'), { includeDeclaration: false });
        const files = new Set(refs.map((l) => path.basename(l.uri.fsPath)));
        for (const f of ['GetStudent.bek', 'UpdateStudent.bek', 'TransferStudent.bek', 'CreateStudent.bek']) assert.ok(files.has(f), [...files].join(', '));
    });

    await test('Diagnostika: school-api\'da xato yo\'q (baza sxemasi va bek.lock bilan)', () => {
        const ext = require('../src/extension');
        void ext;
        // diagnostics.set chaqiruvlari kuzatilmaydi; o'rniga tahlilchining o'zi bilan tekshiramiz
        const A = require('../src/analyzer');
        const files = new Map(), schemas = new Map();
        for (const f of allFiles) {
            const rel = path.relative(SAMPLE, f).split(path.sep).join('/');
            if (f.endsWith('.bek')) files.set(rel, A.parseFile(fs.readFileSync(f, 'utf8'), rel));
            else if (f.endsWith('.bekdb')) schemas.set(rel, fs.readFileSync(f, 'utf8'));
        }
        const out = A.diagnose(files, A.loadDb(schemas, fs.readFileSync(path.join(SAMPLE, 'bek.lock'), 'utf8')));
        assert.strictEqual([...out.values()].flat().length, 0);
    });

    await test('Hover: lokal o\'zgaruvchi tipi va a\'zo imzosi', () => {
        const doc = openDoc('feature/schedule/service/ScheduleService.bek');
        const h1 = providers.hover.provideHover(doc, at(doc, 'if («clash» == null)'));
        assert.ok(h1 && h1.contents.value.includes('Lesson clash'), h1 && h1.contents.value);
        const h2 = providers.hover.provideHover(doc, at(doc, 'lessons.«findConflict»('));
        assert.ok(h2 && h2.contents.value.includes('Lesson findConflict('), h2 && h2.contents.value);
    });

    await test('Highlight: kursor ostidagi o\'zgaruvchining fayldagi barcha joylari', () => {
        const doc = openDoc('feature/finance/usecase/PayInvoice.bek');
        const hs = providers.highlight.provideDocumentHighlights(doc, at(doc, 'Invoice «invoice» = invoices.lock'));
        assert.ok(hs.length >= 8, String(hs.length));
    });

    await test('Avtoto\'ldirish zanjirda: students.get(id). → Student field\'lari', async () => {
        const doc = openDoc('feature/schedule/usecase/GetMySchedule.bek');
        const pos = at(doc, 'students.get(studentId).«classroomId»');
        const items = await providers.completion.provideCompletionItems(doc, pos);
        const names = items.map((i) => (typeof i.label === 'string' ? i.label : i.label.label));
        assert.ok(names.includes('classroomId') && names.includes('firstName') && !names.includes('hiredOn'), names.join(', '));
    });

    await test('Hover: SQL\'dagi jadval nomi ustunlarni ko\'rsatadi', () => {
        const doc = openDoc('feature/user/mapper/UserMapper.bek');
        const h = providers.hover.provideHover(doc, at(doc, 'SELECT * FROM «users»'));
        assert.ok(h && h.contents.value.includes('public.users') && h.contents.value.includes('`full_name`'), h && h.contents.value);
    });

    console.log(`\n${passed} o'tdi, ${failed} yiqildi`);
    process.exit(failed ? 1 : 0);
})();
