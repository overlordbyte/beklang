'use strict';
// Kengaytma testlari: node test/run.js
// 1) tahlilchi school-api ustida xatosiz o'tadi va buzilgan kodni ushlaydi
// 2) grammatika VS Code'ning TextMate dvigatelida kutilgan scope'larni beradi
// 3) yo'llar paneli controller'lardan yo'llarni to'g'ri o'qiydi

const fs = require('fs');
const path = require('path');
const Module = require('module');
const assert = require('assert');

// `vscode` modulini soxtalashtiramiz (test/vscode-mock.js)
const mock = require('./vscode-mock');
const realLoad = Module._load;
Module._load = function (request, ...rest) {
    if (request === 'vscode') return mock.vscode;
    return realLoad.call(this, request, ...rest);
};

const A = require('../src/analyzer');
const { routesOf } = require('../src/views');
const { createImports } = require('../src/imports');
const vsctm = require('vscode-textmate');
const oniguruma = require('vscode-oniguruma');

const ROOT = path.join(__dirname, '..');
const SAMPLE = path.join(ROOT, '..', 'school-api');
let passed = 0;
let failed = 0;

function test(name, fn) {
    return Promise.resolve()
        .then(fn)
        .then(() => { passed++; console.log(`  ✓ ${name}`); })
        .catch((e) => { failed++; console.log(`  ✗ ${name}\n    ${e.message.split('\n').join('\n    ')}`); });
}

function loadProject(root) {
    const files = new Map();
    const texts = new Map();
    const schemas = new Map();
    (function walk(dir) {
        for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
            const full = path.join(dir, e.name);
            const rel = path.relative(root, full).split(path.sep).join('/');
            if (e.isDirectory()) walk(full);
            else if (e.name.endsWith('.bek')) {
                const text = fs.readFileSync(full, 'utf8');
                texts.set(rel, text);
                files.set(rel, A.parseFile(text, rel));
            } else if (e.name.endsWith('.bekdb')) {
                schemas.set(rel, fs.readFileSync(full, 'utf8'));
                texts.set(rel, schemas.get(rel));
            }
        }
    })(root);
    const lockPath = path.join(root, 'bek.lock');
    const lockText = fs.existsSync(lockPath) ? fs.readFileSync(lockPath, 'utf8') : null;
    return { files, texts, schemas, lockText, db: A.loadDb(schemas, lockText) };
}

let registry = null;
async function makeGrammar(scopeName = 'source.beklang') {
    if (!registry) {
        const wasm = fs.readFileSync(require.resolve('vscode-oniguruma/release/onig.wasm')).buffer;
        await oniguruma.loadWASM(wasm);
        const files = { 'source.beklang': 'beklang.tmLanguage.json', 'source.bekdb': 'bekdb.tmLanguage.json' };
        registry = new vsctm.Registry({
            onigLib: Promise.resolve({
                createOnigScanner: (p) => new oniguruma.OnigScanner(p),
                createOnigString: (s) => new oniguruma.OnigString(s),
            }),
            loadGrammar: async (scope) => {
                if (!files[scope]) return null; // source.sql testda yo'q — VS Code'da o'zi bor
                const file = path.join(ROOT, 'syntaxes', files[scope]);
                return vsctm.parseRawGrammar(fs.readFileSync(file, 'utf8'), file);
            },
        });
    }
    return registry.loadGrammar(scopeName);
}

function tokenize(grammar, text) {
    let stack = vsctm.INITIAL;
    const tokens = [];
    text.split(/\r?\n/).forEach((line, i) => {
        const r = grammar.tokenizeLine(line, stack);
        for (const t of r.tokens) {
            tokens.push({ line: i, text: line.slice(t.startIndex, t.endIndex), scopes: t.scopes });
        }
        stack = r.ruleStack;
    });
    return { tokens, stack };
}

function scopeOf(tokens, text, nth = 0) {
    const hits = tokens.filter((t) => t.text.trim() === text);
    assert.ok(hits[nth], `token topilmadi: "${text}"`);
    return hits[nth].scopes.join(' ');
}

function expectScope(tokens, text, scope, nth = 0) {
    const s = scopeOf(tokens, text, nth);
    assert.ok(s.includes(scope), `"${text}" uchun ${scope} kutilgan edi, keldi: ${s}`);
}

(async () => {
    console.log('Tahlilchi');
    const project = fs.existsSync(SAMPLE) ? loadProject(SAMPLE) : null;

    await test('school-api: barcha fayllar xatosiz', () => {
        assert.ok(project, 'school-api topilmadi');
        const out = A.diagnose(project.files, project.db);
        const all = [...out].flatMap(([rel, ds]) => ds.map((d) => `${rel}:${d.line + 1} ${d.code} ${d.message}`));
        assert.strictEqual(all.length, 0, all.join('\n'));
        assert.ok(project.files.size > 200);
    });

    await test('buzilgan kod ushlanadi', () => {
        const files = new Map();
        const add = (rel, text) => files.set(rel, A.parseFile(text, rel));
        add('feature/user/mapper/UserMapper.bek', '@Mapper(User)\nunit UserMapper {\n    @Select\n    List<Long> ids() sql {\n        SELECT id FROM users\n    }\n}');
        add('feature/user/dbmodel/User.bek', '@DbModel(public.users)\ndata User { Long id; }');
        add('feature/user/controller/user-ctl.bek',
            '@Controller("/u")\nunit UserController {\n    @Inject GetUser getUser;\n    UserDto get(@Path Long id) {\n        return getUser.run(id); // for\n    }\n\n    @Get("/{userId}")\n    one -> GetUser;\n}');
        add('feature/order/repository/OrderRepository.bek', '@Repository\nunit OrderRepository {\n    @Inject UserMapper m;\n    int counter;\n}');
        add('feature/user/usecase/GetUser.bek', '@UseCase\nunit GetUser {\n    @Throws(Nope)\n    User run(Long id) { }\n    void helper() { }\n}');
        add('feature/user/apimodel/UserDto.bek', '@ApiModel\ndata UserDto { }');
        const all = [...A.diagnose(files).values()].flat();
        const codes = all.map((d) => d.code).sort();
        for (const c of ['E0101', 'E0103', 'E0301', 'E0303', 'E0305', 'E0401', 'E0610', 'E0105', 'E0702']) {
            assert.ok(codes.includes(c), `${c} ushlanmadi: ${codes.join(', ')}`);
        }
        // E0303 ikki marta: @Inject va tana (izohdagi `for` hisobga olinmaydi)
        assert.strictEqual(codes.filter((c) => c === 'E0303').length, 2, all.map((d) => d.code + ' ' + d.message).join('\n'));
        assert.ok(all.some((d) => d.code === 'E0101' && d.message.includes('@Select')));
        assert.ok(all.some((d) => d.code === 'E0101' && d.message.includes('map public.users')));
    });

    await test('mask: matn, izoh va sql ichi tozalanadi, qatorlar saqlanadi', () => {
        const src = 'a "if" // if\nsql {\n SELECT \'}\' -- }\n} if';
        const m = A.mask(src);
        assert.strictEqual(m.length, src.length);
        assert.strictEqual(m.split('\n').length, src.split('\n').length);
        assert.strictEqual((m.match(/\bif\b/g) || []).length, 1);
    });

    await test('annotation ranglash: faqat koddagi @Nom', () => {
        const src = '@UseCase // @Izoh\nunit X {\n    @Inject Y y;\n    String s = "@Matn";\n    @Select\n    Integer n() sql {\n        SELECT \'@sql\' -- @izoh\n    }\n}';
        const got = A.annotationRanges(src).map((r) => src.slice(r.offset, r.offset + r.length));
        assert.deepStrictEqual(got, ['@UseCase', '@Inject', '@Select']);
    });

    await test('package.json: rang e\'lon qilingan, ishlamaydigan sozlama yo\'q', () => {
        const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
        const color = (pkg.contributes.colors || []).find((c) => c.id === 'beklang.annotationForeground');
        assert.ok(color && color.defaults.dark && color.defaults.light);
        assert.ok(!pkg.contributes.configurationDefaults['editor.tokenColorCustomizations']);
        const ext = fs.readFileSync(path.join(ROOT, 'src', 'extension.js'), 'utf8');
        assert.ok(ext.includes("new vscode.ThemeColor('beklang.annotationForeground')"));
    });

    await test('E0205: eski tip nomlari ushlanadi, modul va SQL tegilmaydi', () => {
        const src = [
            '@UseCase',
            'unit X {',
            '    bigint run(string name, List<int> ids, map<string, Long> m) {',
            '        datetime now = time.now();',
            '        var x = json.parse(name);',
            '        var y = items.map(i -> i);',
            '        return 1;',
            '    }',
            '    @Select',
            '    Integer n() sql {',
            '        SELECT count(*)::int, created_at::date FROM t',
            '    }',
            '}',
        ].join('\n');
        const found = A.parseFile(src, 'feature/x/usecase/x.bek').oldTypes.map((o) => `${o.name}->${o.replacement}`);
        assert.deepStrictEqual(found, ['bigint->Long', 'string->String', 'int->Integer', 'map->Map', 'string->String', 'datetime->DateTime']);
    });

    await test("E0103: fayl nomi PascalCase va e'lon nomi bilan aynan bir xil", () => {
        const check = (rel, src) => {
            const files = new Map([[rel, A.parseFile(src, rel)]]);
            return [...A.diagnose(files).values()].flat().filter((d) => d.code === 'E0103').map((d) => d.message);
        };
        const uc = ['@UseCase', 'unit CreateUser {', '    void run() { }', '}'].join('\n');
        assert.deepStrictEqual(check('feature/user/usecase/CreateUser.bek', uc), []);
        assert.strictEqual(check('feature/user/usecase/create-user.bek', uc).length, 1);
        assert.strictEqual(check('feature/user/usecase/createUser.bek', uc).length, 1);
        assert.ok(check('feature/user/usecase/create-user.bek', uc)[0].includes('CreateUser.bek'));
        const app = ['@App', 'unit Main { }'].join('\n');
        assert.deepStrictEqual(check('Main.bek', app), []);
        assert.strictEqual(check('main.bek', app).length, 1);
    });

    // --- Import'lar ---------------------------------------------------------
    const importFiles = () => {
        const files = new Map();
        const add = (rel, src) => files.set(rel, A.parseFile(src, rel));
        add('core/principal/AuthUser.bek', '@Principal\ndata AuthUser {\n    Long id;\n}');
        add('feature/user/dbmodel/User.bek', '@DbModel(table = "users")\ndata User {\n    Long id;\n}');
        add('feature/user/Errors.bek', 'error UserNotFound(Long id) = 404 "x {id}";');
        add('feature/academic-year/dbmodel/Term.bek', '@DbModel(table = "terms")\ndata Term {\n    Long id;\n}');
        add('feature/grade/dbmodel/Grade.bek', '@DbModel(table = "grades")\ndata Grade {\n    Long id;\n}');
        return files;
    };
    const codesOf = (files, rel) => (A.diagnose(files).get(rel) || []).map((d) => `${d.code} ${d.message}`);

    await test('import: yetishmagan (E0107), keraksiz va o\'z feature\'idan (E0108), noto\'g\'ri (E0109)', () => {
        const files = importFiles();
        const rel = 'feature/grade/usecase/AddGrade.bek';
        files.set(rel, A.parseFile([
            'import user.User;',
            'import user.User;',
            'import grade.Grade;',
            'import user.Term;',
            'import nowhere.Ghost;',
            'import user;',
            'import academic-year.Term;',
            '',
            '@UseCase',
            'unit AddGrade {',
            '    @Throws(UserNotFound)',
            '    Grade run(AuthUser me, Term term) { }',
            '}',
        ].join('\n'), rel));
        const got = codesOf(files, rel);
        const has = (code, text) => assert.ok(got.some((g) => g.startsWith(code) && g.includes(text)), `${code} ${text} yo'q:\n${got.join('\n')}`);
        has('E0107', 'import core.AuthUser;');
        has('E0107', 'import user.UserNotFound;');
        has('E0108', 'Takroriy import');
        has('E0108', 'Ishlatilmagan import: `user.User`');
        has('E0108', 'shu feature\'ning o\'zida');
        has('E0109', '`academic-year` feature\'ida');
        has('E0109', '`nowhere.Ghost`');
        has('E0109', 'Import shakli');
        // Term to'g'ri import qilingan, Grade — o'z feature'i: ular uchun E0107 bo'lmasligi kerak
        assert.ok(!got.some((g) => g.startsWith('E0107') && (g.includes('Term') || g.includes('Grade'))));
    });

    await test('import: matn, izoh va SQL ichidagi nomlar import talab qilmaydi', () => {
        const files = importFiles();
        const rel = 'feature/grade/usecase/X.bek';
        files.set(rel, A.parseFile([
            '// User haqida izoh',
            '@UseCase',
            'unit X {',
            '    void run() {',
            '        log.info("User topilmadi");',
            '    }',
            '}',
        ].join('\n'), rel));
        assert.deepStrictEqual(codesOf(files, rel).filter((c) => c.startsWith('E010')), []);
    });

    await test('Optimize Imports: qo\'shadi, o\'chiradi, tartiblaydi (core birinchi)', () => {
        const files = importFiles();
        const index = new Map();
        for (const [r, f] of files) for (const d of f.decls) index.set(d.name, r);
        const fo = (n) => (index.has(n) ? A.featureOf(index.get(n)) : null);
        const rel = 'feature/grade/usecase/AddGrade.bek';
        const src = [
            'import user.User;',
            'import academic-year.Term;',
            '',
            '// Baho qo\'yish',
            '@UseCase',
            'unit AddGrade {',
            '    @Throws(UserNotFound)',
            '    Grade run(AuthUser me, Term term) { }',
            '}',
        ].join('\n');
        const out = A.applyImportEdit(src, A.organizeImports(src, A.parseFile(src, rel), fo));
        assert.strictEqual(out.split('\n').slice(0, 5).join('\n'), [
            'import core.AuthUser;',
            'import academic-year.Term;',
            'import user.UserNotFound;',
            '',
            '// Baho qo\'yish',
        ].join('\n'));
        // Ikkinchi marta: o'zgarish yo'q
        assert.strictEqual(A.organizeImports(out, A.parseFile(out, rel), fo), null);
        // Import'siz faylga blok bo'sh qator bilan qo'shiladi
        const bare = src.split('\n').slice(3).join('\n');
        const added = A.applyImportEdit(bare, A.organizeImports(bare, A.parseFile(bare, rel), fo));
        assert.ok(added.startsWith('import core.AuthUser;\nimport academic-year.Term;\nimport user.UserNotFound;\n\n// Baho'));
        // Hammasi keraksiz bo'lsa blok va undan keyingi bo'sh qator olib tashlanadi
        const unused = 'import user.User;\n\n@UseCase\nunit AddGrade {\n}';
        assert.strictEqual(A.applyImportEdit(unused, A.organizeImports(unused, A.parseFile(unused, rel), fo)), '@UseCase\nunit AddGrade {\n}');
    });

    // --- v0.2: baza sxemasi, notFound, nomdan so'rov, guruh fayllari -------------
    console.log('v0.2: baza sxemasi va yangi qoidalar');
    const S = require('../src/schema');
    const v03Files = () => {
        const files = new Map();
        const add = (rel, src) => files.set(rel, A.parseFile(src, rel));
        add('core/Enums.bek', 'enum UserRole { ADMIN, TEACHER }');
        add('feature/user/Enums.bek', 'enum UserStatus { ACTIVE, BLOCKED }');
        add('feature/user/Errors.bek', 'error UserNotFound(Long id) = 404 "x {id}";\nerror EmailTaken(String email) = 409 "y";');
        add('feature/user/dbmodel/User.bek', [
            'import core.UserRole;', '',
            '@DbModel(notFound = UserNotFound)',
            'data User {', '    Long id;', '    String email;', '',
            '    @Optional', '    String phone;', '',
            '    UserRole role;', '    UserStatus status = ACTIVE;', '}'].join('\n'));
        add('feature/user/mapper/UserMapper.bek', userMapper());
        return files;
    };
    const userMapper = (...methods) => ['@Mapper(User)', '@Crud', 'unit UserMapper {', '',
        '    map public.users {', '        id     = id;', '        email  = email;', '        phone  = phone;',
        '        role   = role;', '        status = status;', '    }', ...methods, '}'].join('\n');
    const usersTable = [
        'table users {',
        '    id      bigserial         primary key;',
        '    email   text              not null unique -> EmailTaken;',
        '    phone   text;',
        '    role    enum(UserRole)    not null;',
        "    status  enum(UserStatus)  not null default 'ACTIVE';",
        '}'].join('\n');
    const dbOf = (files, tables, lock) => {
        const schemaTexts = new Map(Object.entries(tables).map(([t, txt]) => [`database/main/public/${t}.bekdb`, txt]));
        let lockText = lock;
        if (lock === undefined) {
            const tmp = A.loadDb(schemaTexts, null);
            lockText = S.renderLock('', A.tableHashes(tmp, files));
        }
        return A.loadDb(schemaTexts, lockText);
    };
    const codes = (out) => [...out.values()].flat().map((d) => `${d.code} ${d.message}`);

    await test('baza: to\'g\'ri sxema, lock va model — xatosiz', () => {
        const files = v03Files();
        const out = A.diagnose(files, dbOf(files, { users: usersTable }));
        assert.deepStrictEqual(codes(out), []);
    });

    await test('baza: jadval fayli o\'zgarsa hash mos kelmaydi (E1001), enum o\'zgarsa ham', () => {
        const files = v03Files();
        const db0 = dbOf(files, { users: usersTable });
        const lockText = S.renderLock('', A.tableHashes(db0, files));
        const changed = usersTable.replace('phone   text;', 'phone   varchar(20);');
        assert.ok(codes(A.diagnose(files, dbOf(files, { users: changed }, lockText))).some((c) => c.startsWith('E1001')));
        // Enum'ga qiymat qo'shildi — jadval fayli o'zgarmagan bo'lsa ham hash o'zgaradi
        files.set('feature/user/Enums.bek', A.parseFile('enum UserStatus { ACTIVE, BLOCKED, DELETED }', 'feature/user/Enums.bek'));
        assert.ok(codes(A.diagnose(files, dbOf(files, { users: usersTable }, lockText))).some((c) => c.startsWith('E1001')));
        // Lock'siz
        assert.ok(codes(A.diagnose(files, dbOf(files, { users: usersTable }, null))).some((c) => c.includes('bek.lock') && c.startsWith('E1001')));
    });

    await test('baza: ro\'yxatdan o\'tmagan jadval — mapper, @DbModel va references (E1003)', () => {
        const files = v03Files();
        files.set('feature/user/mapper/UserMapper.bek', A.parseFile(userMapper(
            '    List<User> withRoles() sql {',
            '        SELECT u.* FROM users u JOIN roles r ON r.id = u.id',
            '    }'), 'feature/user/mapper/UserMapper.bek'));
        files.set('feature/user/dbmodel/Role.bek', A.parseFile('@DbModel\ndata Role {\n    Long id;\n}', 'feature/user/dbmodel/Role.bek'));
        files.set('feature/user/mapper/RoleMapper.bek', A.parseFile('@Mapper(Role)\nunit RoleMapper {\n    map public.roles {\n        id = id;\n    }\n}', 'feature/user/mapper/RoleMapper.bek'));
        const orders = 'table orders {\n    id bigserial primary key;\n    user_id bigint not null references public.users (id);\n    coupon_id bigint references public.coupons (id);\n}';
        const got = codes(A.diagnose(files, dbOf(files, { users: usersTable, orders })));
        assert.ok(got.some((c) => c.startsWith('E1003') && c.includes('public.roles') && c.includes('ro\'yxatdan')), got.join('\n'));
        assert.ok(got.some((c) => c.startsWith('E1003') && c.includes('`public.roles` jadvali')) || got.filter((c) => c.startsWith('E1003')).length >= 2, got.join('\n'));
        assert.ok(got.some((c) => c.startsWith('E1003') && c.includes('coupons')), got.join('\n'));
        assert.ok(!got.some((c) => c.includes('public.users') && c.startsWith('E1003')), 'ro\'yxatdagi users xato deb topildi');
    });

    await test('jadval map\'i: tip (E0506), NULL (E0507), ustun (E1004), bog\'lanmagan field (E0503), enum (E1006)', () => {
        const files = v03Files();
        files.set('feature/user/dbmodel/User.bek', A.parseFile([
            'import core.UserRole;', '',
            '@DbModel(notFound = UserNotFound)', 'data User {',
            '    Long id;', '    Integer email;', '    String phone;',
            '    UserRole role;', '    UserStatus status;', '    String nickname;', '}'].join('\n'), 'feature/user/dbmodel/User.bek'));
        files.set('feature/user/mapper/UserMapper.bek', A.parseFile(['@Mapper(User)', '@Crud', 'unit UserMapper {',
            '    map public.users {', '        id       = id;', '        email    = email;', '        phone    = phone;',
            '        nickname = nick;', '        status   = status;', '        id       = email;', '    }', '}'].join('\n'), 'feature/user/mapper/UserMapper.bek'));
        const all = [...A.diagnose(files, dbOf(files, { users: usersTable.replace('enum(UserRole)', 'enum(Role)') })).values()].flat();
        const got = all.map((d) => `${d.code} ${d.message}`);
        for (const want of ['E0506 `email`: field tipi `Integer`', 'E0507 `phone` ustuni NULL', 'E1004 `users` jadvalida `nick` ustuni yo\'q',
            'E0503 `User` field\'lari jadval map\'ida yo\'q: `role`', 'E1006 Noma\'lum enum: `Role`', 'E0505 `id` ikki marta',
            'E1004 `users.role` `not null`']) {
            assert.ok(got.some((c) => c.startsWith(want)), `${want} yo'q:\n${got.join('\n')}`);
        }
        // quick fix uchun yetishmagan qatorlar
        const miss = all.find((d) => d.code === 'E0503' && d.data);
        assert.deepStrictEqual(miss.data.rows, ['role']);
    });

    await test('so\'rov natijasi: map bloki (E0503, E0504, E0502), * jadval map\'i bo\'yicha', () => {
        const files = v03Files();
        files.set('feature/user/dbmodel/UserRow.bek', A.parseFile('@DbModel\ndata UserRow from User {\n    String roleName;\n    Integer orders;\n}', 'feature/user/dbmodel/UserRow.bek'));
        files.set('feature/user/mapper/UserMapper.bek', A.parseFile(userMapper(
            '    List<UserRow> good() sql {', '        SELECT u.*, r.name AS role_name, (SELECT count(*) FROM users) AS order_count',
            '        FROM users u JOIN users r ON r.id = u.id', '    } map {', '        roleName = role_name;', '        orders   = order_count;', '    }',
            '    List<UserRow> bad() sql {', '        SELECT u.*, r.name AS role_nam, 1 AS extra FROM users u JOIN users r ON r.id = u.id',
            '    } map {', '        roleName = role_name;', '    }'), 'feature/user/mapper/UserMapper.bek'));
        const got = codes(A.diagnose(files, dbOf(files, { users: usersTable })));
        assert.ok(!got.some((c) => /good|order_count|role_name` ustuni hech/.test(c)), got.join('\n'));
        assert.ok(got.some((c) => c.startsWith('E0502') && c.includes('`role_name`')), got.join('\n'));
        assert.ok(got.some((c) => c.startsWith('E0503') && c.includes('UserRow.orders')), got.join('\n'));
        assert.ok(got.some((c) => c.startsWith('E0504') && c.includes('`role_nam`')), got.join('\n'));
        assert.ok(got.some((c) => c.startsWith('E0504') && c.includes('`extra`')), got.join('\n'));
    });

    await test('kirish adapterlari: parametr manbalari (E0702, E0703), takroriy yo\'l (E0701), Job/Listener (E0704, E0307)', () => {
        const files = new Map();
        const add = (rel, text) => files.set(rel, A.parseFile(text, rel));
        add('core/principal/AuthUser.bek', '@Principal\ndata AuthUser {\n    Long id;\n}');
        add('feature/user/apimodel/CreateUserRequest.bek', '@ApiModel\ndata CreateUserRequest {\n    String name;\n}');
        add('feature/user/apimodel/NoteRequest.bek', '@ApiModel\ndata NoteRequest {\n    String text;\n}');
        add('feature/user/Events.bek', 'event UserRegistered(Long userId);');
        add('feature/user/usecase/GetUser.bek', 'import core.AuthUser;\n@UseCase\nunit GetUser {\n    void run(Long id, AuthUser me) { }\n}');
        add('feature/user/usecase/Search.bek', '@UseCase\nunit Search {\n    void run(String text, Integer limit) { }\n}');
        add('feature/user/usecase/TwoBodies.bek', '@UseCase\nunit TwoBodies {\n    void run(CreateUserRequest a, NoteRequest b) { }\n}');
        add('feature/user/usecase/Nightly.bek', '@UseCase\nunit Nightly {\n    void run(Long x) { }\n}');
        add('feature/user/usecase/OnRegistered.bek', '@UseCase\nunit OnRegistered {\n    void run(UserRegistered event) { }\n}');
        add('feature/user/controller/UserController.bek', [
            '@Controller("/users")', 'unit UserController {',
            '    @Get("/{id}")', '    get -> GetUser;',
            '    @Get("/{userId}")', '    other -> GetUser;',
            '    @Get("/search")', '    search(@Query("q") String text, @Query Integer limit = 10) -> Search;',
            '    @Get("/search2")', '    search2(@Query("q") Long text) -> Search;',
            '    @Post', '    two -> TwoBodies;',
            '    @Get("/{id}")', '    dup -> GetUser;', '}'].join('\n'));
        add('feature/user/job/UserJobs.bek', '@Job\nunit UserJobs {\n    @Cron("0 0 2 * * *")\n    nightly -> Nightly;\n}');
        add('feature/user/listener/UserListeners.bek', '@Listener\nunit UserListeners {\n    @On(UserRegistered)\n    ok -> OnRegistered;\n    @On(UserRegistered)\n    wrong -> Nightly;\n    @On(Nope)\n    missing -> OnRegistered;\n}');
        const got = codes(A.diagnose(files));
        const has = (code, text) => assert.ok(got.some((c) => c.startsWith(code) && c.includes(text)), `${code} ${text} yo'q:\n${got.join('\n')}`);
        has('E0702', '`{userId}`');
        has('E0703', 'tipi `String`');
        has('E0703', 'Tanaga ikki model');
        has('E0701', 'GET /users/{id} ikki marta');
        has('E0704', 'besh maydonli');
        has('E0704', 'parametr olmaydi');
        has('E0704', 'aynan bitta `UserRegistered`');
        has('E0307', '`Nope`');
        assert.ok(!got.some((c) => c.includes('search(') || (c.startsWith('E0703') && c.includes('limit'))), got.join('\n'));
        // parametr manbalari
        const ctx = A.projectContext(files);
        const r = ctx.routes.find((x) => x.binding.name === 'search');
        assert.deepStrictEqual(r.params.map((p) => `${p.name}:${p.source}:${p.detail}`), ['text:query:q', 'limit:query:limit']);
        const g = ctx.routes.find((x) => x.binding.name === 'get');
        assert.deepStrictEqual(g.params.map((p) => `${p.name}:${p.source}`), ['id:path', 'me:auth']);
    });

    await test('qoidalar: E0306, E0524, E0530/E0531, E0110, E0402, E0804, E1008, E0307', () => {
        const files = v03Files();
        const add = (rel, text) => files.set(rel, A.parseFile(text, rel));
        add('core/principal/AuthUser.bek', 'import core.UserRole;\n@Principal\ndata AuthUser {\n    Long id;\n    @Role\n    UserRole role;\n}');
        add('feature/user/dbmodel/User.bek', ['import core.UserRole;', '@DbModel(notFound = UserNotFound)', 'data User {', '    Long id;', '    String email;',
            '    @Optional', '    String phone;', '    UserRole role;', '    UserStatus status = ACTIVE;', '    @UpdatedAt', '    DateTime updatedAt;',
            '    @SoftDelete @Optional', '    DateTime deletedAt;', '}'].join('\n'));
        add('feature/user/mapper/UserMapper.bek', ['@Mapper(User)', '@Crud', 'unit UserMapper {', '    map public.users {', '        id = id;', '        email = email;',
            '        phone = phone;', '        role = role;', '        status = status;', '        updatedAt = updated_at;', '        deletedAt = deleted_at;', '    }',
            '    Integer block(Long id) sql {', '        UPDATE users SET status = \'BLOCKED\' WHERE id = :id', '    }',
            '    List<User> all() sql {', '        SELECT * FROM users', '    }',
            '    Integer purge() sql {', '        DELETE FROM users WHERE id > 0', '    }', '}'].join('\n'));
        add('feature/user/repository/UserRepository.bek', '@Repository\nunit UserRepository {\n    @Inject\n    @Expose(insert, update, block)\n    UserMapper mapper;\n}');
        add('feature/user/usecase/TwoWrites.bek', '@UseCase\nunit TwoWrites {\n    @Inject UserRepository users;\n    void run(Long id) {\n        users.block(id);\n        users.block(id);\n    }\n}');
        add('feature/user/usecase/LoopWrite.bek', '@UseCase\nunit LoopWrite {\n    @Inject UserRepository users;\n    void run(List<Long> ids) {\n        for (id in ids) {\n            users.block(id);\n        }\n    }\n}');
        add('feature/user/usecase/OneWrite.bek', '@UseCase\nunit OneWrite {\n    @Inject UserRepository users;\n    void run(Long id) {\n        users.block(id);\n    }\n}');
        add('feature/billing/service/Secret.bek', '@Service\ninternal unit SecretService {\n}');
        add('feature/user/service/UsesSecret.bek', 'import billing.SecretService;\n@Service\nunit UsesSecretService {\n    @Inject SecretService s;\n}');
        add('feature/pay/clientmodel/ChargeResult.bek', '@ClientModel\ndata ChargeResult {\n    String id;\n}');
        add('feature/pay/usecase/Leaks.bek', '@UseCase\nunit Leaks {\n    void run() {\n        ChargeResult r = ChargeResult { id = "x" };\n        emit NotAnEvent(1);\n    }\n}');
        add('feature/pay/Errors.bek', 'error NotAnEvent(Long id) = 400 "x";');
        add('core/annotation/AdminOnly.bek', 'annotation AdminOnly = @Roles(ADMN, "ADMIN");');
        const table = usersTable.replace('}', '    updated_at timestamptz not null default now();\n    deleted_at timestamptz;\n    nick text unique -> NoSuchError;\n}');
        const got = codes(A.diagnose(files, dbOf(files, { users: table })));
        const has = (code, text) => assert.ok(got.some((c) => c.startsWith(code) && c.includes(text)), `${code} ${text} yo'q:\n${got.join('\n')}`);
        has('E0306', '2 ta yozish');
        has('E0306', '(siklda)');
        assert.ok(!got.some((c) => c.startsWith('E0306') && c.includes('OneWrite')), got.join('\n'));
        has('E0524', '`updated_at`');
        has('E0530', 'IS NULL');
        has('E0531', '@HardDelete');
        has('E0110', '`SecretService`');
        has('E0402', '`ChargeResult`');
        has('E0307', '`NotAnEvent` hodisa emas');
        has('E0804', '`ADMN`');
        has('E0804', 'qo\'shtirnoqsiz');
        has('E1008', '`NoSuchError`');
    });

    await test('.bekdb: `-> Error` o\'qiladi va hashga ta\'sir qilmaydi', () => {
        const withErr = S.parseSchema('table t {\n    id bigserial primary key;\n    a text not null unique -> ATaken;\n    b bigint references public.x (id) -> XNotFound on delete restrict -> XInUse;\n    unique (a, b) -> Pair;\n}');
        assert.deepStrictEqual(withErr.errors, []);
        assert.deepStrictEqual(withErr.constraintErrors.map((e) => `${e.kind}:${e.error}:${e.columns.join('+')}`),
            ['unique:ATaken:a', 'references:XNotFound:b', 'delete:XInUse:b', 'unique:Pair:a+b']);
        const plain = S.parseSchema('table t {\n    id bigserial primary key;\n    a text not null unique;\n    b bigint references public.x (id) on delete restrict;\n    unique (a, b);\n}');
        assert.strictEqual(S.hashOf(S.canonical(withErr, 'public')), S.hashOf(S.canonical(plain, 'public')));
    });

    await test('notFound (E0522) va nomdan yasaladigan so\'rov (E0523)', () => {
        const files = v03Files();
        files.set('feature/user/dbmodel/UserRow.bek', A.parseFile('@DbModel\ndata UserRow {\n    Long id;\n}', 'feature/user/dbmodel/UserRow.bek'));
        files.set('feature/user/mapper/UserMapper.bek', A.parseFile(userMapper(
            '    UserRow one(Long id) sql {', '        SELECT id FROM users WHERE id = :id', '    } map {', '        id = id;', '    }', '',
            '    User byEmail(String email) sql {', '        SELECT * FROM users WHERE email = :email', '    }', '',
            '    List<User> findAllByStatusAndAge(UserStatus status, Integer age);', '',
            '    List<User> findAllByStatus(UserStatus status, Integer extra);', '',
            '    List<User> findAllByStatusOrderByEmailDesc(UserStatus status);', '',
            '    Long countByRole(UserRole role);', '',
            '    FinanceTotal total() sql {', '        SELECT count(*) AS n FROM users', '    } map {', '        n = n;', '    }'),
        'feature/user/mapper/UserMapper.bek'));
        files.set('feature/user/dbmodel/FinanceTotal.bek', A.parseFile('@DbModel\ndata FinanceTotal {\n    Long n;\n}', 'feature/user/dbmodel/FinanceTotal.bek'));
        const got = codes(A.diagnose(files, dbOf(files, { users: usersTable })));
        assert.ok(got.some((c) => c.startsWith('E0522') && c.includes('`one`')), got.join('\n'));
        assert.ok(got.some((c) => c.startsWith('E0522') && c.includes('UserNotFound') && c.includes('`id`')), got.join('\n'));
        assert.ok(got.some((c) => c.startsWith('E0523') && c.includes('`age`')), got.join('\n'));
        assert.ok(got.some((c) => c.startsWith('E0523') && c.includes('parametrlar esa 2')), got.join('\n'));
        assert.ok(!got.some((c) => c.includes('findAllByStatusOrderByEmailDesc') || c.includes('countByRole')), got.join('\n'));
        assert.ok(!got.some((c) => c.includes('`total`')), 'agregat so\'rov notFound talab qilmasligi kerak: ' + got.join('\n'));
    });

    await test('guruh fayllari: Errors.bek/Enums.bek, eski error/ papkasi, joyidan tashqari error', () => {
        const files = v03Files();
        files.set('feature/user/error/OldError.bek', A.parseFile('@Error(status = 404)\ndata OldError {\n    Long id;\n}', 'feature/user/error/OldError.bek'));
        files.set('feature/user/usecase/X.bek', A.parseFile('error Stray = 400 "x";\n@UseCase\nunit X {\n    void run() { }\n}', 'feature/user/usecase/X.bek'));
        files.set('feature/user/Errors.bek', A.parseFile('error UserNotFound(Long id) = 404 "x";\nerror EmailTaken(String email) = 409 "y";\nenum Wrong { A }', 'feature/user/Errors.bek'));
        const got = codes(A.diagnose(files, null));
        assert.ok(got.some((c) => c.startsWith('E0104') && c.includes('`error/` papkasi')), got.join('\n'));
        assert.ok(got.some((c) => c.startsWith('E0611') && c.includes('Errors.bek')), got.join('\n'));
        assert.ok(got.some((c) => c.includes('`Wrong`')), got.join('\n'));
        assert.ok(!got.some((c) => c.startsWith('E0102') && c.includes('EmailTaken')), 'Errors.bek\'dagi bir nechta error xato emas');
    });

    await test('bek.lock: yozish va o\'qish (boshqa bo\'limlar saqlanadi)', () => {
        const prev = '[packages]\njwt = "1.2"\n\n[database.main]\n"public.old" = "sha256:00"\n';
        const text = S.renderLock(prev, new Map([['main.public.users', 'sha256:aa'], ['analytics.public.events', 'sha256:bb']]));
        assert.ok(text.startsWith('[packages]\njwt = "1.2"'));
        assert.ok(!text.includes('public.old'));
        const back = S.parseLock(text);
        assert.strictEqual(back.get('main.public.users').hash, 'sha256:aa');
        assert.strictEqual(back.get('analytics.public.events').hash, 'sha256:bb');
    });

    await test('kanonik ko\'rinish: ustun tartibi, izoh va bo\'shliq hashga ta\'sir qilmaydi; matn literali ta\'sir qiladi', () => {
        const h = (txt) => S.hashOf(S.canonical(S.parseSchema(txt), 'public', new Map([['UserRole', ['ADMIN']], ['UserStatus', ['ACTIVE']]])));
        const a = h(usersTable);
        const reordered = h(['-- izoh', 'table users {', "    status  enum(UserStatus)  NOT NULL DEFAULT 'ACTIVE';", '    role enum(UserRole) not null;',
            '    phone text;', '    email   TEXT  not null   unique;', '    id bigserial primary key;', '}'].join('\n'));
        assert.strictEqual(a, reordered);
        assert.notStrictEqual(a, h(usersTable.replace("'ACTIVE'", "'active'")));
    });

    console.log('Grammatika');
    const grammar = await makeGrammar();
    const sample = [
        '/// Foydalanuvchini qidirish',
        '@UseCase',
        'unit GetUser {',
        '    @Inject UserRepository users;',
        '',
        '    @Throws(UserNotFound)',
        '    UserResponse run(Long id) {',
        '        User user = users.findById(id) or throw UserNotFound { id };',
        '        log.info("topildi: {user.name}");',
        '        List<String> names = items.map(i -> i.name);',
        '        if (user.status == UserStatus.ACTIVE) { return user as UserResponse; }',
        '        DateTime now = time.now();',
        '    }',
        '',
        '    @Select',
        '    Page<User> search(UserFilterRequest f) sql {',
        '        SELECT u.* FROM users u',
        '        WHERE u.name ILIKE %:f.search?%',
        '          AND u.created_at::date = :day',
        '          #if (roleIds.notEmpty()) {',
        '              AND u.role_id IN (:roleIds)',
        '          } #else {',
        '              AND u.role_id IS NOT NULL',
        '          }',
        '    }',
        '',
        '    void helper() { }',
        '    rule notSame: a != b;',
        '}',
    ].join('\n');
    const { tokens, stack } = tokenize(grammar, sample);

    await test('kalit so\'zlar va e\'lonlar', () => {
        expectScope(tokens, 'unit', 'storage.type.unit');
        expectScope(tokens, 'GetUser', 'entity.name.type.class');
        expectScope(tokens, 'Inject', 'storage.type.annotation');
        expectScope(tokens, 'or', 'keyword.control.optional');
        expectScope(tokens, 'throw', 'keyword.control.flow');
        expectScope(tokens, 'as', 'keyword.operator.expression.as');
        expectScope(tokens, 'rule', 'keyword.other.rule');
        expectScope(tokens, 'notSame', 'entity.name.function.rule');
    });

    await test('tiplar, modullar, enum qiymati, lambda', () => {
        expectScope(tokens, 'Long', 'support.type.primitive');
        expectScope(tokens, 'String', 'support.type.primitive');
        expectScope(tokens, 'DateTime', 'support.type.primitive');
        expectScope(tokens, 'void', 'storage.type.void');
        expectScope(tokens, 'List', 'support.type.collection');
        expectScope(tokens, 'Page', 'support.type.builtin');
        expectScope(tokens, 'log', 'support.class.module');
        expectScope(tokens, 'time', 'support.class.module');
        expectScope(tokens, 'now', 'entity.name.function.member', 1);
        expectScope(tokens, 'ACTIVE', 'variable.other.enummember');
        expectScope(tokens, 'i', 'variable.parameter.lambda');
        expectScope(tokens, 'UserRepository', 'entity.name.type');
    });

    await test('izoh va matn interpolatsiyasi', () => {
        assert.ok(tokens.find((t) => t.text.includes('Foydalanuvchini')).scopes.join(' ').includes('comment.line.documentation'));
        const inner = tokens.find((t) => t.line === 8 && t.text === 'user');
        assert.ok(inner && inner.scopes.join(' ').includes('meta.embedded.line.interpolation'), 'interpolatsiya ichi');
    });

    await test('sql bloki: parametrlar, #if, va blokdan keyin kod', () => {
        expectScope(tokens, 'f.search', 'variable.parameter.sql');
        expectScope(tokens, 'day', 'variable.parameter.sql');
        expectScope(tokens, '#if', 'keyword.control.directive');
        expectScope(tokens, '#else', 'keyword.control.directive');
        const select = tokens.find((t) => t.text.includes('SELECT'));
        assert.ok(select.scopes.join(' ').includes('meta.embedded.block.sql'));
        // `::date` parametr emas
        assert.ok(!tokens.some((t) => t.text === 'date' && t.scopes.join(' ').includes('variable.parameter.sql')));
        // sql bloki to'g'ri yopildi: `rule` yana BekLang sifatida ranglanadi
        expectScope(tokens, 'rule', 'keyword.other.rule');
        assert.ok(!scopeOf(tokens, 'rule').includes('sql'), 'rule sql ichida qolib ketdi');
        assert.strictEqual(stack.depth, 1, 'fayl oxirida ochiq qolgan blok bor');
    });

    await test('school-api: har fayl oxirida grammatika holati yopiq', () => {
        assert.ok(project);
        const open = [];
        for (const [rel, text] of project.texts) {
            if (tokenize(grammar, text).stack.depth !== 1) open.push(rel);
        }
        assert.strictEqual(open.length, 0, open.join('\n'));
    });

    console.log('Yo\'llar paneli');
    await test('UserController yo\'llari', () => {
        const rel = 'feature/user/controller/UserController.bek';
        const routes = routesOf(project.texts.get(rel), project.files.get(rel), '/api/v1');
        const flat = routes.map((r) => `${r.method} ${r.path} ${r.handler} ${r.access}`);
        assert.deepStrictEqual(flat, [
            'GET /api/v1/users list @AdminOnly',
            'GET /api/v1/users/{id} get @AdminOnly',
            'POST /api/v1/users create @AdminOnly',
            'PATCH /api/v1/users/{id} update @AdminOnly',
            'PUT /api/v1/users/{id}/status setStatus @AdminOnly',
        ]);
    });

    await test('AuthController: amal darajasidagi kirish', () => {
        const rel = 'feature/auth/controller/AuthController.bek';
        const routes = routesOf(project.texts.get(rel), project.files.get(rel), '');
        assert.deepStrictEqual(routes.map((r) => `${r.method} ${r.path} ${r.access}`), [
            'POST /auth/login @Public',
            'GET /auth/me @Authenticated',
            'PUT /auth/password @Authenticated',
        ]);
    });

    await test('grammatika: error e\'loni va ?. operatori', () => {
        const { tokens } = tokenize(grammar, [
            'error UserNotFound(Long id) = 404 "Topilmadi: {id}";',
            'unit X {',
            '    void run() {',
            '        Long t = teachers.findByUserId(me.id)?.id;',
            '    }',
            '}'].join('\n'));
        expectScope(tokens, 'error', 'storage.type.error');
        expectScope(tokens, 'UserNotFound', 'entity.name.type.class.error');
        expectScope(tokens, '404', 'constant.numeric.status');
        expectScope(tokens, '?.', 'punctuation.accessor');
        const idTok = tokens.filter((x) => x.text === 'id' && x.line === 3).pop();
        assert.ok(idTok && idTok.scopes.join(' ').includes('variable.other.property'), idTok && idTok.scopes.join(' '));
    });

    await test('grammatika: .bekdb jadval fayli', async () => {
        const g = await makeGrammar('source.bekdb');
        const { tokens: tk, stack } = tokenize(g, usersTable.replace('role    enum(UserRole)    not null;',
            'role    enum(UserRole)    not null;\n    owner_id bigint references public.owners (id); -- izoh'));
        expectScope(tk, 'table', 'storage.type.table');
        expectScope(tk, 'users', 'entity.name.type.table');
        expectScope(tk, 'bigserial', 'support.type.sql');
        expectScope(tk, 'UserRole', 'entity.name.type.enum');
        expectScope(tk, 'owners', 'entity.name.type.table', 0);
        expectScope(tk, 'public', 'entity.name.namespace.schema');
        expectScope(tk, 'ACTIVE', 'string.quoted.single');
        expectScope(tk, 'email', 'variable.other.member.column');
        expectScope(tk, 'EmailTaken', 'entity.name.type.class.error');
        assert.ok(tk.some((x) => x.text.includes('izoh') && x.scopes.join(' ').includes('comment')));
        assert.strictEqual(stack.depth, 1);
    });

    await test('grammatika v0.3: bog\'lanish, map bloki, event/emit, internal, davomiylik', async () => {
        const g = await makeGrammar();
        const { tokens: tk, stack } = tokenize(g, [
            'event UserRegistered(Long userId);',
            '@Controller("/users")',
            'internal unit UserController {',
            '    @Get("/{id}") @RateLimit(60, per = 1m)',
            '    get -> GetUser;',
            '    map public.users {',
            '        fullName = full_name;',
            '    }',
            '    List<X> q() sql {',
            '        SELECT 1 AS n',
            '    } map {',
            '        n = n;',
            '    }',
            '    void run() {',
            '        emit UserRegistered(1);',
            '    }',
            '}'].join('\n'));
        expectScope(tk, 'event', 'storage.type.event');
        expectScope(tk, 'internal', 'storage.modifier');
        expectScope(tk, 'get', 'entity.name.function.binding');
        expectScope(tk, 'GetUser', 'entity.name.type.class.usecase');
        expectScope(tk, '1m', 'constant.numeric.duration');
        expectScope(tk, 'map', 'keyword.other.map-block');
        expectScope(tk, 'users', 'entity.name.type.table');
        expectScope(tk, 'map', 'keyword.other.map-block', 1);
        expectScope(tk, 'emit', 'keyword.other.emit');
        assert.strictEqual(stack.depth, 1);
    });

    await test('school-api: barcha .bekdb fayllari grammatika bo\'yicha yopiq', async () => {
        const g = await makeGrammar('source.bekdb');
        for (const [rel, text] of project.schemas) assert.strictEqual(tokenize(g, text).stack.depth, 1, rel);
    });

    await test('grammatika: import qatori', () => {
        const { tokens } = tokenize(grammar, 'import academic-year.Term;\n\n@UseCase\nunit X { }');
        expectScope(tokens, 'import', 'keyword.control.import');
        expectScope(tokens, 'academic-year', 'entity.name.namespace');
        expectScope(tokens, 'Term', 'entity.name.type');
    });

    // --- Avtomatik import (src/imports.js) soxta VS Code muhitida --------------
    console.log('Avtomatik import (IntelliJ uslubi)');
    const fakeProject = {
        declEntries: (name) => [...project.files].flatMap(([rel, file]) =>
            file.decls.filter((d) => d.name === name).map((decl) => ({ rel, file, decl }))),
    };
    const rel = 'feature/grade/usecase/AddGrade.bek';
    const original = project.texts.get(rel);
    const withoutImports = original.replace(/^(import [^\n]*\n)+\n/, '');
    const docFor = (text) => mock.makeDoc(text, path.join(SAMPLE, rel));
    const imports = createImports({ getContext: () => ({ project: fakeProject, rel }) });
    imports.register({ subscriptions: [] });
    const provider = mock.registered.codeActions[0];
    const applyAction = (doc, action) => mock.applyEdits(doc.getText(), action.edit.entries()[0]);
    const diagAt = (doc, word) => {
        const lines = doc.getText().split('\n');
        const line = lines.findIndex((l) => new RegExp(`\\b${word}\\b`).test(l));
        const ch = lines[line].search(new RegExp(`\\b${word}\\b`));
        return { code: 'E0107', range: new mock.vscode.Range(line, ch, line, ch + word.length) };
    };

    await test('Alt+Enter: "Import academic-year.Term" bitta import qo\'shadi', () => {
        const doc = docFor(withoutImports);
        const diag = diagAt(doc, 'Term');
        const actions = provider.provideCodeActions(doc, diag.range, { diagnostics: [diag] });
        const one = actions.find((a) => a.title === 'Import `academic-year.Term`');
        assert.ok(one, actions.map((a) => a.title).join(', '));
        assert.ok(applyAction(doc, one).startsWith('import academic-year.Term;\n\n@UseCase'));
    });

    await test('Alt+Enter: "Barcha yetishmagan import\'larni qo\'shish" asl faylni tiklaydi', () => {
        const doc = docFor(withoutImports);
        const diag = diagAt(doc, 'Term');
        const all = provider.provideCodeActions(doc, diag.range, { diagnostics: [diag] })
            .find((a) => a.title.startsWith('Barcha yetishmagan'));
        assert.ok(all);
        assert.strictEqual(applyAction(doc, all), original);
    });

    await test('Shift+Alt+O / Ctrl+Alt+O: Optimize Imports', async () => {
        const messy = 'import user.User;\n' + original.replace('import core.AccessService;\n', '');
        const doc = docFor(messy);
        const actions = provider.provideCodeActions(doc, new mock.vscode.Range(0, 0, 0, 0),
            { diagnostics: [], only: mock.vscode.CodeActionKind.SourceOrganizeImports });
        const organize = actions.find((a) => a.kind.value === 'source.organizeImports.beklang');
        assert.ok(organize);
        assert.strictEqual(applyAction(doc, organize), original);

        mock.vscode.window.activeTextEditor = mock.makeEditor(doc, new mock.vscode.Position(0, 0));
        await mock.registered.commands.get('beklang.optimizeImports')();
        assert.strictEqual(doc.getText(), original);
    });

    await test('saqlashda optimallashtirish', () => {
        const doc = docFor(withoutImports);
        let waited = null;
        mock.registered.onWillSave[0]({ document: doc, waitUntil: (p) => { waited = p; } });
        return waited.then((edits) => assert.strictEqual(mock.applyEdits(doc.getText(), edits), original));
    });

    await test('avtoto\'ldirish: boshqa feature\'dagi tip import bilan, o\'zinikisi importsiz', () => {
        const doc = docFor(withoutImports);
        const importer = imports.completionImporter(doc);
        const term = importer('Term');
        assert.strictEqual(term.feature, 'academic-year');
        assert.ok(mock.applyEdits(doc.getText(), [term.edit]).startsWith('import academic-year.Term;\n\n'));
        assert.strictEqual(importer('GradeRepository'), null);       // o'z feature'i
        assert.strictEqual(importer('Page'), null);                  // tayyor tip
        const already = imports.completionImporter(docFor(original))('Term');
        assert.strictEqual(already.edit, null);                      // allaqachon import qilingan
    });

    await test('yozish paytida (on the fly): yetishmaganlar qo\'shiladi, yozilayotgan so\'z tegilmaydi', async () => {
        const doc = docFor(withoutImports);
        // Kursor `Term` so'zining ichida turibdi — u hali yozilayotgan bo'lishi mumkin
        const termDiag = diagAt(doc, 'Term');
        mock.vscode.window.activeTextEditor = mock.makeEditor(doc,
            new mock.vscode.Position(termDiag.range.start.line, termDiag.range.start.character + 2));
        mock.registered.onChange[0]({ document: doc, contentChanges: [{}] });
        await new Promise((r) => setTimeout(r, 900));
        const text = doc.getText();
        assert.ok(text.startsWith('import core.AccessService;\nimport core.AuthUser;\nimport academic-year.AcademicYearRepository;'), text.slice(0, 200));
        assert.ok(!/^import academic-year\.Term;$/m.test(text), 'yozilayotgan so\'z import qilindi');
        assert.ok(/^import student\.StudentRepository;$/m.test(text));

        // Sozlama o'chirilsa hech narsa qo'shilmaydi
        mock.config['imports.addOnTheFly'] = false;
        const doc2 = docFor(withoutImports);
        mock.vscode.window.activeTextEditor = mock.makeEditor(doc2, new mock.vscode.Position(0, 0));
        mock.registered.onChange[0]({ document: doc2, contentChanges: [{}] });
        await new Promise((r) => setTimeout(r, 900));
        assert.strictEqual(doc2.getText(), withoutImports);
        mock.config['imports.addOnTheFly'] = true;
    });

    // --- Navigatsiya (Ctrl+Click), IntelliJ uslubi ----------------------------
    console.log('Navigatsiya (Ctrl+Click)');
    const { Resolver } = require('../src/resolver');
    const resolver = new Resolver(project.files, (r) => project.texts.get(r), project.db);
    const describe = (t) => {
        if (!t) return 'null';
        if (Array.isArray(t)) return `${t.length} ta nomzod`;
        const lineText = project.texts.get(t.rel).split('\n')[t.line];
        return `${t.rel}:${t.line + 1} [${t.kind}] ${lineText.trim()}`;
    };
    const expectedTarget = (spec) => {
        if (spec.startsWith('local:')) return { local: spec.slice(6) };
        if (spec.startsWith('column:')) {
            const [tbl, col] = spec.slice(7).split('.');
            const t = project.db.tables.get(`main.public.${tbl}`);
            assert.ok(t && t.parsed.columns.get(col), `${spec} ustuni yo'q`);
            return { rel: t.rel, line: t.parsed.columns.get(col).line };
        }
        if (spec.startsWith('table:')) {
            const t = project.db.tables.get(`main.public.${spec.slice(6)}`);
            assert.ok(t, `${spec} jadvali ro'yxatda yo'q`);
            return { rel: t.rel, line: t.parsed.tableAt.line };
        }
        if (spec.includes('@Crud')) {
            const type = spec.split('@')[0];
            const e = resolver.decl(type);
            const crud = e.file.annotationsUsed.find((a) => a.name === 'Crud');
            return { rel: e.rel, line: crud.line };
        }
        const [type, member] = spec.split('.');
        const e = resolver.decl(type);
        assert.ok(e, `${type} e'loni topilmadi`);
        if (!member) return { rel: e.rel, line: e.decl.line };
        const f = e.file;
        const hit = f.methods.find((x) => x.name === member) || f.fields.find((x) => x.name === member)
            || f.enumValues.find((x) => x.name === member);
        assert.ok(hit, `${spec} e'loni topilmadi`);
        return { rel: e.rel, line: hit.line };
    };
    for (const [rel, context, spec] of require('./resolver-cases')) {
        await test(`${path.posix.basename(rel)}: ${context.replace(/«|»/g, (c) => (c === '«' ? '[' : ']'))} → ${spec}`, () => {
            const text = project.texts.get(rel);
            assert.ok(text, `${rel} yo'q`);
            const plain = context.replace(/[«»]/g, '');
            const at = text.indexOf(plain);
            assert.ok(at >= 0, `kontekst topilmadi: ${plain}`);
            const offset = at + context.indexOf('«');
            const got = resolver.resolve(rel, offset);
            const want = expectedTarget(spec);
            if (want.local) {
                assert.ok(got && got.rel === rel && got.kind === 'variable', `kutilgan: o'zgaruvchi e'loni, keldi: ${describe(got)}`);
                const line = text.split('\n')[got.line];
                assert.ok(line.includes(want.local), `kutilgan qator "${want.local}", keldi: ${describe(got)}`);
                return;
            }
            assert.ok(got && !Array.isArray(got) && got.rel === want.rel && got.line === want.line,
                `kutilgan: ${want.rel}:${want.line + 1}, keldi: ${describe(got)}`);
        });
    }

    await test('Find Usages: StudentRepository.get ishlatilgan joylar', () => {
        const target = resolver.member('StudentRepository', 'get');
        const refs = resolver.references(target, false).map((r) => path.posix.basename(r.rel));
        for (const f of ['AddGrade.bek', 'AccessService.bek', 'TransferStudent.bek', 'IssueInvoice.bek']) {
            assert.ok(refs.includes(f), `${f} topilmadi: ${refs.join(', ')}`);
        }
        // StudentRepository.get emas, boshqa `get` lar (UserRepository.get, TeacherRepository.get) kirmasligi kerak
        assert.ok(!refs.includes('CreateTeacher.bek') && !refs.includes('GetUser.bek'), refs.join(', '));
    });

    await test('Find Usages: @Crud amallari bir-biridan ajraladi', () => {
        const insert = resolver.member('GradeMapper', 'insert');
        const refs = resolver.references(insert, false).map((r) => `${path.posix.basename(r.rel)}:${r.line + 1}`);
        assert.ok(refs.some((r) => r.startsWith('AddGrade.bek')), refs.join(', '));
        assert.ok(!refs.some((r) => r.startsWith('UpdateGrade.bek')), 'update insert sifatida sanaldi: ' + refs.join(', '));
    });

    await test('Find Usages: lokal o\'zgaruvchi faqat o\'z faylida', () => {
        const rel = 'feature/auth/usecase/LoginUser.bek';
        const text = project.texts.get(rel);
        const decl = resolver.resolve(rel, text.indexOf('user.password'));
        const refs = resolver.references(decl);
        assert.ok(refs.length >= 5 && refs.every((r) => r.rel === rel), JSON.stringify(refs));
    });

    console.log(`\n${passed} o'tdi, ${failed} yiqildi`);
    process.exit(failed ? 1 : 0);
})();
