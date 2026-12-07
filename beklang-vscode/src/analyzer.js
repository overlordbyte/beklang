'use strict';
// BekLang fayllarini tahlil qiluvchi modul. VS Code'ga bog'liq emas: alohida sinash mumkin.

const path = require('path');
const S = require('./schema');

// ---------------------------------------------------------------------------
// Til haqidagi ma'lumot
// ---------------------------------------------------------------------------

/** Rol annotation'lari: qaysi kalit so'z, qaysi papka, qanday nom (spetsifikatsiya v0.3, 3-bo'lim). */
const ROLES = {
    DbModel:     { kind: 'data', dir: 'dbmodel' },
    ApiModel:    { kind: 'data', dir: 'apimodel',    suffix: /(Request|Response)$/, suffixText: '`Request` yoki `Response`' },
    Model:       { kind: 'data', dir: 'model',       notSuffix: /(Request|Response)$/ },
    ClientModel: { kind: 'data', dir: 'clientmodel', notSuffix: /(Request|Response)$/ },
    Config:      { kind: 'data', dir: 'config',      suffix: /Config$/,       suffixText: '`Config`',       core: true },
    Principal:   { kind: 'data', dir: 'principal',   core: true },
    Mapper:      { kind: 'unit', dir: 'mapper',      suffix: /Mapper$/,       suffixText: '`Mapper`' },
    Client:      { kind: 'unit', dir: 'client',      suffix: /Client$/,       suffixText: '`Client`' },
    Repository:  { kind: 'unit', dir: 'repository',  suffix: /Repository$/,   suffixText: '`Repository`' },
    UseCase:     { kind: 'unit', dir: 'usecase' },
    Service:     { kind: 'unit', dir: 'service',     suffix: /Service$/,      suffixText: '`Service`' },
    Controller:  { kind: 'unit', dir: 'controller',  suffix: /Controller$/,   suffixText: '`Controller`',   adapter: true },
    Job:         { kind: 'unit', dir: 'job',         suffix: /Jobs$/,         suffixText: '`Jobs`',         adapter: true },
    Listener:    { kind: 'unit', dir: 'listener',    suffix: /Listeners$/,    suffixText: '`Listeners`',    adapter: true },
    Filter:      { kind: 'unit', dir: 'filter',      suffix: /Filter$/,       suffixText: '`Filter`',       core: true },
    App:         { kind: 'unit' },
};

/** Qatlam qoidasi: kim nimani @Inject qila oladi (spetsifikatsiya, 3-bo'lim). Kirish adapterlari hech narsani. */
const INJECT_RULES = {
    Controller: [],
    Job:        [],
    Listener:   [],
    UseCase:    ['Repository', 'Service', 'Config'],
    Service:    ['Repository', 'Service', 'Config'],
    Repository: ['Mapper', 'Client', 'Config'],
    Client:     ['Config'],
    Filter:     ['Service', 'Config'],
    Mapper:     [],
};

const BUILTIN_ERRORS = ['BadRequest', 'Unauthorized', 'Forbidden', 'NotFound', 'ValidationFailed', 'TooManyRequests', 'InternalError',
    'UpstreamFailed', 'UpstreamTimeout'];
const BUILTIN_TYPES = ['Page', 'PageRequest', 'Slice', 'CursorRequest', 'Request', 'Response', 'Next', 'Weekday', 'File'];
const PRIMITIVES = ['Integer', 'Long', 'Double', 'Decimal', 'Boolean', 'String', 'UUID', 'Date', 'Time', 'DateTime', 'Duration', 'Json', 'Bytes', 'List', 'Set', 'Map', 'void'];

/** Eski (kichik harfli) tip nomlari va ularning yangi nomlari — E0205. */
const OLD_TYPES = {
    int: 'Integer', bigint: 'Long', float: 'Double', decimal: 'Decimal', boolean: 'Boolean',
    string: 'String', uuid: 'UUID', date: 'Date', time: 'Time', datetime: 'DateTime',
    json: 'Json', bytes: 'Bytes', list: 'List', set: 'Set', map: 'Map',
};
const OLD_TYPE_RE = /\b(int|bigint|float|decimal|boolean|string|uuid|date|time|datetime|json|bytes|list|set|map)\b/g;
const OLD_COLLECTIONS = new Set(['list', 'set', 'map']);
// Tipdan keyin kelsa ham o'zgaruvchi nomi emas
const NOT_A_NAME = new Set(['or', 'as', 'with', 'in', 'from']);
const KEYWORDS = ['import', 'data', 'unit', 'enum', 'annotation', 'error', 'event', 'if', 'else', 'for', 'in', 'while', 'match', 'return', 'throw', 'try', 'catch', 'finally',
    'or', 'as', 'with', 'new', 'from', 'pick', 'omit', 'rule', 'var', 'private', 'internal', 'sql', 'map', 'emit', 'true', 'false', 'null',
    'given', 'returns', 'throws', 'expect', 'emitted', 'verify', 'once', 'never', 'times', 'any', 'it'];

/** Tayyor modullar va ularning amallari. */
const MODULES = {
    log:        { doc: 'Log yozish', members: ['info', 'warn', 'error', 'debug'] },
    time:       { doc: 'Vaqt: hammasi UTC', members: ['now', 'today', 'since'] },
    hash:       { doc: 'Parol xeshlash', members: ['password', 'verify'] },
    jwt:        { doc: 'JWT token', members: ['sign', 'read'] },
    json:       { doc: 'JSON bilan ishlash', members: ['parse', 'stringify'] },
    uuid:       { doc: 'UUID yasash', members: ['new'] },
    storage:    { doc: 'Fayl saqlash (`env/` dagi `[storage]`)', members: ['put', 'get', 'delete', 'url'] },
    permission: { doc: 'Ruxsatlar katalogi', members: ['catalog', 'exists'] },
};

/** Tayyor annotation'lar: qisqa izoh bilan (hover va avtoto'ldirish uchun). */
const ANNOTATIONS = {
    DbModel: 'Baza bilan almashiladigan model (`dbmodel/`). Bazani bilmaydi: ustunlar mapper\'dagi `map` blokida bog\'lanadi. `@DbModel(notFound = UserNotFound)`',
    ApiModel: 'Mijoz bilan almashiladigan model, nomi `Request`/`Response` bilan tugaydi',
    Model: 'Ilova ichidagi qiymat (`model/`): jadval ham, API ham emas',
    ClientModel: 'Tashqi API bilan almashiladigan model (`clientmodel/`); Client va Repository\'dan nariga o\'tmaydi',
    Config: 'Sozlama bo\'limi: `@Config("auth")` → env/ dagi `[auth]`',
    Principal: 'Joriy foydalanuvchi shakli; loyihada bitta',
    Mapper: 'SQL amallari va jadval map\'i: `@Mapper(User)`',
    Client: 'Tashqi API: `@Client("${payme.url}")`; faqat Repository ichidan chaqiriladi',
    Repository: 'Ma\'lumotga (baza, tashqi API) kirishning yagona eshigi; qoida bilmaydi',
    UseCase: 'Foydalanuvchining bitta amali; bitta ochiq `run`',
    Service: 'Bir nechta usecase\'ga kerak bo\'lgan biznes qoida',
    Controller: 'HTTP yo\'llar jadvali: `@Controller("/users")`, har qator `get -> GetUser;`',
    Job: 'Rejali ishlar: har qator `@Cron("0 2 * * *") nom -> UseCase;`',
    Listener: 'Hodisaga javob: har qator `@On(InvoicePaid) nom -> UseCase;`',
    Filter: 'Har so\'rovga tegishli ish: `Response handle(Request req, Next next)`',
    App: 'Kirish nuqtasi (`Main.bek`)',
    Inject: 'Boshqa unit\'ni ulaydi; kompilyatsiya vaqtida, tip bo\'yicha',
    Expose: 'Mapper yoki Client amallarini repository amaliga aylantiradi: `@Expose(insert, findById, x as y)`',
    Optional: 'Qiymat bo\'sh (`null`) bo\'lishi mumkin; `or` yoki `!= null` bilan yechiladi',
    Partial: 'PATCH so\'rovi: har field berilmagan, qiymat yoki `null` bo\'la oladi',
    Secret: 'Javobga, logga va `as` nusxasiga tushmaydi',
    Deprecated: 'Ishlatilgan joyda ogohlantirish',
    Id: 'Principal\'dagi foydalanuvchi kaliti',
    UpdatedAt: 'Har yangilashda vaqt qo\'yiladi; qo\'lda yozilgan `UPDATE` ham uni yozishi shart (E0524)',
    Version: 'Optimistik qulf; `UPDATE` uni `SET`\'da oshirishi shart (E0524)',
    SoftDelete: 'O\'chirish — belgilash; o\'qishda `deleted_at` sharti majburiy (E0530)',
    WithDeleted: '`@SoftDelete` jadvalidan o\'chirilganlarini ham o\'qish',
    HardDelete: '`@SoftDelete` jadvalidan haqiqatan o\'chirish',
    One: 'Bitta bog\'langan model: `@One(by = userId)`',
    Many: 'Bog\'langan modellar ro\'yxati: `@Many(by = orderId)`',
    Computed: 'Ustuni yo\'q, so\'rov hisoblab beradigan qiymat',
    Length: 'Matn uzunligi: `@Length(min = 2, max = 60)`',
    Min: 'Eng kichik qiymat',
    Max: 'Eng katta qiymat',
    Email: 'Email formati',
    Phone: 'Telefon formati',
    Url: 'URL formati',
    Pattern: 'Regex bilan tekshirish',
    OneOf: 'Ruxsat etilgan qiymatlar',
    Size: 'Ro\'yxat elementlari soni',
    Past: 'O\'tgan sana',
    Future: 'Kelajakdagi sana',
    Trim: 'Chetdagi bo\'shliqlarni olib tashlash',
    Lower: 'Kichik harfga o\'tkazish',
    Upper: 'Katta harfga o\'tkazish',
    MaxSize: 'Fayl hajmi chegarasi: `@MaxSize(mb = 5)`',
    ContentType: 'Ruxsat etilgan fayl turlari: `@ContentType("image/png")`',
    Json: 'JSON\'dagi nom boshqacha bo\'lsa',
    Crud: 'Tayyor CRUD amallari (jadval map\'i bo\'yicha): `@Crud`, `@Crud(only = [...])`, `@Crud(except = [...])`',
    With: 'Yuklanadigan bog\'lanishlar: `@With(buyer, items)`',
    Sort: 'Saralash: `@Sort(allow = [name], default = "-createdAt")`',
    Timeout: 'So\'rov vaqti chegarasi: `@Timeout(5s)`',
    Transactional: 'Bitta tranzaksiya; error bo\'lsa rollback. Faqat usecase `run` amalida',
    Throws: 'Chiqishi mumkin bo\'lgan errorlar ro\'yxati; kompilyator tekshiradi',
    Get: 'HTTP GET', Post: 'HTTP POST', Put: 'HTTP PUT', Patch: 'HTTP PATCH', Delete: 'HTTP DELETE',
    Status: 'Muvaffaqiyat kodi: `@Status(201)`',
    Redirect: 'Usecase qaytargan `String` manzilga yo\'naltiradi (302)',
    Idempotent: '`Idempotency-Key` majburiy; takroriy so\'rov birinchisining javobini oladi',
    Path: 'Yo\'ldagi nom `run` parametri nomidan farq qilsa: `@Path("user_id")`',
    Query: 'So\'rov satri: nom farq qilsa yoki standart qiymat kerak bo\'lsa',
    Body: 'Tana qaysi parametrga tushishini aniqlashtirish',
    Header: 'Sarlavha: `@Header("X-Device")`', Cookie: 'Cookie: `@Cookie("session")`',
    Auth: 'Joriy foydalanuvchi (Principal)',
    Public: 'Auth talab qilinmaydi',
    Authenticated: 'Tizimga kirgan har kim',
    Roles: 'Ruxsat etilgan rollar — Principal\'ning `@Role` tipidagi qiymatlar: `@Roles(ADMIN)`',
    Permission: 'Kerakli ruxsat nomi',
    DefinePermission: 'Endpoint\'ga bog\'lanmagan ruxsat',
    RateLimit: 'So\'rovlar chegarasi: `@RateLimit(60, per = 1m)`',
    Role: 'Principal\'dagi rol field\'i',
    Permissions: 'Principal\'dagi ruxsatlar field\'i',
    Rbac: 'Tayyor RBAC modulini ulaydi',
    Filters: 'Global filter zanjiri: `@Filters(A, B)`',
    Use: 'Shu yo\'l uchun qo\'shimcha filter',
    Cors: 'CORS qoidalari',
    OnStart: 'Ishga tushganda', OnStop: 'To\'xtaganda',
    Cron: 'Qachon ishga tushishi: `@Cron("0 2 * * *")` (besh maydon)',
    Every: 'Oldingisi tugagach shuncha vaqtdan keyin: `@Every(5m)`',
    On: 'Qaysi hodisaga javob berishi: `@On(InvoicePaid)`',
    Retry: 'Xato bo\'lsa qayta urinish: `@Retry(3, backoff = 30s)`',
    OnStatus: 'Tashqi API javob kodini error\'ga aylantiradi: `@OnStatus(402, PaymentDeclined)`',
    Cache: 'Natijani keshlash: `@Cache(ttl = 1m, key = "...")`',
    CacheEvict: 'Keshni tozalash',
    Test: 'Test unit\'i: `@Test(PayInvoice)`',
    ApiTest: 'HTTP\'dan bazagacha test',
    Case: 'Test holati: `@Case("tavsif")`',
    Mock: 'Soxta unit',
};

/** v0.3'da olib tashlangan annotation'lar: o'rniga nima yoziladi. `where` — qaysi rolda xato. */
const REMOVED = {
    Generated:  { hint: 'qiymatni baza beradi — jadval faylidagi `bigserial` / identity ustundan ma\'lum bo\'ladi', where: ['DbModel'] },
    CreatedAt:  { hint: 'jadval faylidagi `default now()` yetadi', where: ['DbModel'] },
    Id:         { hint: 'kalit jadval faylidagi `primary key` dan ma\'lum bo\'ladi', where: ['DbModel'] },
    Unique:     { hint: 'jadval faylida yoziladi: `email text not null unique -> EmailTaken;`', where: null },
    Column:     { hint: 'ustun mapper\'dagi `map` blokida bog\'lanadi: `name = full_name;`', where: null },
    Select:     { hint: 'so\'rov turi SQL\'ning birinchi so\'zidan olinadi', where: null },
    Insert:     { hint: 'so\'rov turi SQL\'ning birinchi so\'zidan olinadi', where: null },
    Update:     { hint: 'so\'rov turi SQL\'ning birinchi so\'zidan olinadi', where: null },
    Delete:     { hint: 'mapper\'da so\'rov turi SQL\'ning birinchi so\'zidan olinadi', where: ['Mapper'] },
    TestOf:     { hint: '`@Test(Unit)` yozing', where: null },
    Subject:    { hint: 'sinalayotgan unit\'ning amallari test ichida to\'g\'ridan-to\'g\'ri chaqiriladi: `run(...)`', where: null },
};

// ---------------------------------------------------------------------------
// Yordamchilar
// ---------------------------------------------------------------------------

function kebab(name) {
    return name.replace(/(?<!^)(?=[A-Z])/g, '-').toLowerCase();
}

/**
 * Izoh, matn va `sql { }` bloklari ichini bo'shliq bilan almashtiradi.
 * Qator va ustunlar o'zgarmaydi, shuning uchun regex natijasi asl matnga to'g'ri keladi.
 */
function mask(text) {
    const out = text.split('');
    const n = text.length;
    let i = 0;
    const blank = (from, to) => {
        for (let k = from; k < to; k++) if (out[k] !== '\n' && out[k] !== '\r') out[k] = ' ';
    };
    while (i < n) {
        const c = text[i];
        const d = text[i + 1];
        if (c === '/' && d === '/') {
            const e = text.indexOf('\n', i);
            const end = e < 0 ? n : e;
            blank(i, end);
            i = end;
        } else if (c === '/' && d === '*') {
            const e = text.indexOf('*/', i + 2);
            const end = e < 0 ? n : e + 2;
            blank(i, end);
            i = end;
        } else if (c === '"') {
            let j = i + 1;
            while (j < n && text[j] !== '"' && text[j] !== '\n') j += text[j] === '\\' ? 2 : 1;
            blank(i + 1, Math.min(j, n));
            i = j + 1;
        } else if (c === 's' && /^sql\s*\{/.test(text.slice(i, i + 40)) && !/\w/.test(text[i - 1] || '')) {
            const open = text.indexOf('{', i);
            let depth = 1;
            let j = open + 1;
            while (j < n && depth > 0) {
                const ch = text[j];
                if (ch === '\'') {
                    const e = text.indexOf('\'', j + 1);
                    j = e < 0 ? n : e + 1;
                    continue;
                }
                if (ch === '-' && text[j + 1] === '-') {
                    const e = text.indexOf('\n', j);
                    j = e < 0 ? n : e;
                    continue;
                }
                if (ch === '{') depth++;
                else if (ch === '}') depth--;
                j++;
            }
            // `sql {` va yopuvchi `}` qoladi, ichi tozalanadi
            blank(open + 1, j - 1);
            i = j;
        } else {
            i++;
        }
    }
    return out.join('');
}

/** `sql { ... }` bloklarining ichki qismi: [{start, end}] (qavslar kirmaydi). */
function sqlBlocks(text) {
    const out = [];
    const masked = mask(text);
    const re = /\bsql\s*\{/g;
    let m;
    while ((m = re.exec(masked))) {
        const open = m.index + m[0].length - 1;
        // mask() sql ichini tozalaydi, yopuvchi `}` esa qoladi: birinchi `}` — blok oxiri
        const close = masked.indexOf('}', open + 1);
        if (close < 0) break;
        out.push({ start: open + 1, end: close });
        re.lastIndex = close;
    }
    return out;
}

function lineStarts(text) {
    const starts = [0];
    for (let i = 0; i < text.length; i++) if (text[i] === '\n') starts.push(i + 1);
    return starts;
}

function makePos(starts) {
    return (offset) => {
        let lo = 0, hi = starts.length - 1;
        while (lo < hi) {
            const mid = (lo + hi + 1) >> 1;
            if (starts[mid] <= offset) lo = mid; else hi = mid - 1;
        }
        return { line: lo, character: offset - starts[lo] };
    };
}

/** Har bir pozitsiyadagi `{ }` chuqurligi. */
function depthMap(masked) {
    const depth = new Int16Array(masked.length + 1);
    let d = 0;
    for (let i = 0; i < masked.length; i++) {
        depth[i] = d;
        if (masked[i] === '{') d++;
        else if (masked[i] === '}') d--;
    }
    depth[masked.length] = d;
    return depth;
}

/** Faylning `feature/<nom>/` qismidagi feature nomi (core uchun 'core'). */
function featureOf(relPath) {
    const parts = relPath.split('/');
    const fi = parts.indexOf('feature');
    if (fi >= 0 && parts[fi + 1]) return parts[fi + 1];
    if (parts.includes('core')) return 'core';
    return '';
}

// ---------------------------------------------------------------------------
// Bitta faylni tahlil qilish
// ---------------------------------------------------------------------------

/**
 * @param {string} text  fayl matni
 * @param {string} relPath  ish papkasiga nisbatan yo'l, `/` bilan
 */
function parseFile(text, relPath) {
    const masked = mask(text);
    const pos = makePos(lineStarts(text));
    const depth = depthMap(masked);
    const lines = text.split(/\r?\n/);

    const result = {
        relPath,
        isTest: relPath.split('/')[0] === 'test',
        decls: [],
        injects: [],
        throws: [],
        methods: [],
        fields: [],
        enumValues: [],
        annotationsUsed: [],
        imports: [],
        usedTypes: new Map(),
    };

    // Import'lar: `import user.User;` — faqat fayl boshida, e'londan oldin
    const importRe = /^[ \t]*import\b[^\n;]*;?/gm;
    let imp;
    let codeForUse = masked;
    while ((imp = importRe.exec(masked))) {
        const p = pos(imp.index);
        const exact = imp[0].match(/^[ \t]*import[ \t]+([a-z][a-z0-9-]*)[ \t]*\.[ \t]*([A-Z]\w*)[ \t]*;$/);
        const indent = imp[0].length - imp[0].trimStart().length;
        result.imports.push(exact
            ? { feature: exact[1], name: exact[2], line: p.line, character: p.character + indent, length: imp[0].trim().length,
                nameCharacter: p.character + imp[0].lastIndexOf(exact[2]) }
            : { malformed: true, line: p.line, character: p.character + indent, length: imp[0].trim().length });
        // Ishlatilgan tiplarni sanashda import qatorining o'zi hisobga olinmaydi
        codeForUse = codeForUse.slice(0, imp.index) + ' '.repeat(imp[0].length) + codeForUse.slice(imp.index + imp[0].length);
    }

    // Koddagi tip havolalari (PascalCase so'zlar); har biri uchun birinchi uchragan joy
    for (const t of codeForUse.matchAll(/\b[A-Z][A-Za-z0-9]*\b/g)) {
        if (codeForUse[t.index - 1] === '.') continue;
        if (!result.usedTypes.has(t[0])) {
            const p = pos(t.index);
            result.usedTypes.set(t[0], { line: p.line, character: p.character, length: t[0].length });
        }
    }

    // E'lonlar
    const declRe = /^[ \t]*(?:internal[ \t]+)?(data|unit|enum|annotation|error|event)[ \t]+([A-Za-z_]\w*)/gm;
    let m;
    let prevEnd = 0;
    while ((m = declRe.exec(masked))) {
        const internal = /^[ \t]*internal\b/.test(m[0]);
        const nameOffset = m.index + m[0].length - m[2].length;
        const head = masked.slice(prevEnd, m.index);
        const rawHead = text.slice(prevEnd, m.index);
        const roleAnns = [...head.matchAll(/@([A-Z]\w*)/g)].map((a) => a[1]);
        const role = m[1] === 'enum' ? 'enum'
            : m[1] === 'annotation' ? 'annotation'
            : m[1] === 'error' ? 'Error'
            : m[1] === 'event' ? 'Event'
            : roleAnns.find((a) => ROLES[a] && ROLES[a].kind === m[1])
                || (m[1] === 'unit' && roleAnns.some((a) => ['Test', 'ApiTest', 'TestOf'].includes(a)) ? 'Test' : null);
        const start = pos(nameOffset);
        const decl = {
            name: m[2],
            kind: m[1],
            role,
            internal,
            line: start.line,
            character: start.character,
            offset: nameOffset,
            doc: docAbove(lines, pos(m.index).line, prevEnd === 0),
            header: m[1] === 'error' || m[1] === 'event' ? lines[start.line].trim() : headerOf(lines, pos(m.index).line),
            from: (masked.slice(nameOffset).match(/^\w+\s+from\s+([A-Z]\w*)/) || [])[1],
        };

        // error Nom(Tip a, Tip b) = 404 "matn";   event Nom(Tip a, Tip b);
        if (m[1] === 'error' || m[1] === 'event') {
            const after = masked.slice(nameOffset + m[2].length);
            const params = after.match(/^\s*\(([^)]*)\)/);
            decl.params = [];
            if (params) {
                const base = nameOffset + m[2].length + after.indexOf('(') + 1;
                for (const p of params[1].matchAll(/((?:@\w+\s+)*)([A-Z][\w<>, ]*?)\s+([a-z_]\w*)\s*(?:,|$)/g)) {
                    const at = pos(base + p.index + p[0].lastIndexOf(p[3]));
                    decl.params.push({ name: p[3], type: p[2].trim(), secret: /@Secret/.test(p[1]), line: at.line, character: at.character });
                }
            }
            const st = after.match(/^\s*(?:\([^)]*\))?\s*=\s*(\d{3})/);
            decl.status = st ? Number(st[1]) : null;
        }

        // @DbModel(public.users, notFound = UserNotFound)
        const dbm = rawHead.match(/@DbModel\(([^)]*)\)/);
        if (dbm) {
            const args = dbm[1];
            const tbl = args.match(/^\s*([a-z_][\w]*(?:\.[a-z_][\w]*){1,2})/);
            if (tbl) {
                const parts = tbl[1].split('.');
                decl.table = parts.length === 3 ? parts.join('.') : `main.${parts.join('.')}`;
                const at = pos(prevEnd + rawHead.indexOf(dbm[0]) + '@DbModel('.length + tbl.index + (tbl[0].length - tbl[1].length));
                decl.tableRef = { text: tbl[1], line: at.line, character: at.character, length: tbl[1].length };
            }
            if (/table\s*=/.test(args)) decl.legacyTable = true;
            const nf = args.match(/notFound\s*=\s*([A-Z]\w*)/);
            if (nf) {
                const at = pos(prevEnd + rawHead.indexOf(dbm[0]) + '@DbModel('.length + nf.index + nf[0].length - nf[1].length);
                decl.notFound = { name: nf[1], line: at.line, character: at.character, length: nf[1].length };
            }
        }
        const tst = rawHead.match(/@Test\(\s*([A-Z]\w*)\s*\)/);
        if (tst) decl.testOf = tst[1];
        // @Mapper(User) va @Crud(only = [...]) / @Crud(except = [...])
        const mp = rawHead.match(/@Mapper\(\s*([A-Z]\w*)\s*\)/);
        if (mp) decl.mapperModel = mp[1];
        const crud = rawHead.match(/@Crud\b(?:\(([^)]*)\))?/);
        if (crud) {
            const list = (key) => {
                const x = (crud[1] || '').match(new RegExp(`${key}\\s*=\\s*\\[([^\\]]*)\\]`));
                return x ? x[1].split(',').map((s) => s.trim()).filter(Boolean) : null;
            };
            decl.crud = { only: list('only'), except: list('except') };
        }

        result.decls.push(decl);
        prevEnd = m.index + m[0].length;
    }

    // @Inject maydonlari (ixtiyoriy @Expose bilan)
    const injRe = /@Inject((?:\s*@[A-Z]\w*(?:\([^)]*\))?)*)\s+([A-Z]\w*)\s+([a-z]\w*)\s*;/g;
    while ((m = injRe.exec(masked))) {
        const typeOffset = m.index + m[0].indexOf(m[2], 7 + m[1].length);
        const exposeMatch = m[1].match(/@Expose\(([^)]*)\)/);
        const exposes = exposeMatch
            ? exposeMatch[1].split(',').map((s) => s.trim()).filter(Boolean).map((s) => {
                const parts = s.split(/\s+as\s+/);
                return { source: parts[0].trim(), name: (parts[1] || parts[0]).trim() };
            })
            : [];
        const p = pos(typeOffset);
        result.injects.push({ type: m[2], field: m[3], exposes, line: p.line, character: p.character, length: m[2].length });
    }

    // @Throws ro'yxatlari
    const thrRe = /@Throws\(([^)]*)\)/g;
    while ((m = thrRe.exec(masked))) {
        const inner = m[1];
        const base = m.index + '@Throws('.length;
        for (const e of inner.matchAll(/[A-Za-z_]\w*/g)) {
            const p = pos(base + e.index);
            result.throws.push({ name: e[0], line: p.line, character: p.character, length: e[0].length });
        }
    }

    // Ishlatilgan annotation'lar
    for (const a of masked.matchAll(/@([A-Z]\w*)/g)) {
        const p = pos(a.index + 1);
        result.annotationsUsed.push({ name: a[1], line: p.line, character: p.character, length: a[1].length });
    }

    // Amallar va field'lar: faqat e'lonning birinchi darajasida (chuqurlik 1)
    const mlines = text.split(/\r?\n/);
    const memberRe = /^[ \t]*((?:@[A-Z]\w*(?:\([^)]*\))?[ \t]*)*)((?:private|internal)[ \t]+)?([A-Za-z_][\w<>, ]*?[\w>])[ \t]+([a-z_]\w*)[ \t]*(\(|=|;)/gm;
    while ((m = memberRe.exec(masked))) {
        const exactName = masked.lastIndexOf(m[4], m.index + m[0].length - 1);
        if (depth[exactName] !== 1) continue;
        const type = m[3].trim();
        if (/^(return|throw|if|for|while|match|else|var|new|or|as|with|omit|pick|rule)$/.test(type)) continue;
        const p = pos(exactName);
        // Yuqoridagi qatorlardagi annotation'lar ham shu a'zoga tegishli: `@Optional` \n `String phone;`
        const above = [];
        for (let li = p.line - 1; li >= 0; li--) {
            const t = mlines[li].trim();
            if (t.startsWith('@')) { above.unshift(t); continue; }
            if (t.startsWith('//') || t === '') {
                if (t === '') break;
                continue;
            }
            break;
        }
        const annText = above.join(' ') + ' ' + m[1];
        const entry = {
            name: m[4],
            type,
            isPrivate: Boolean(m[2]) && m[2].trim() === 'private',
            isInternal: Boolean(m[2]) && m[2].trim() === 'internal',
            annotations: [...annText.matchAll(/@([A-Z]\w*)/g)].map((a) => a[1]),
            annotationText: annText,
            line: p.line,
            character: p.character,
        };
        if (m[5] === '(') {
            // Parametrlar va tana turi: `{ ... }` (kod), `sql { ... }` yoki `;` (nomdan yasaladigan so'rov)
            let close = exactName + m[4].length, dd = 0;
            for (; close < masked.length; close++) {
                if (masked[close] === '(') dd++;
                else if (masked[close] === ')' && --dd === 0) break;
            }
            const open = masked.indexOf('(', exactName);
            entry.params = masked.slice(open + 1, close).split(',').map((x) => x.trim()).filter(Boolean).map((x) => {
                const pm = x.match(/^(?:@\w+(?:\([^)]*\))?\s+)*(?:new\s+)?([A-Z][\w<>, ]*?)\s+([a-z_]\w*)$/);
                return pm ? { type: pm[1].trim(), name: pm[2], optional: /@Optional/.test(x) } : { type: null, name: x };
            });
            const tail = masked.slice(close + 1).match(/^\s*(sql\b|\{|;)/);
            entry.body = tail ? (tail[1] === ';' ? 'none' : tail[1] === '{' ? 'code' : 'sql') : 'code';
            result.methods.push(entry);
        } else {
            result.fields.push(entry);
        }
    }

    // Enum qiymatlari (Enums.bek'da bir nechta enum bo'ladi)
    for (const enumDecl of result.decls.filter((d) => d.kind === 'enum')) {
        const open = masked.indexOf('{', enumDecl.offset);
        const close = masked.indexOf('}', open);
        if (open >= 0 && close > open) {
            for (const v of masked.slice(open + 1, close).matchAll(/[A-Z][A-Z0-9_]*/g)) {
                const p = pos(open + 1 + v.index);
                result.enumValues.push({ name: v[0], line: p.line, character: p.character, owner: enumDecl.name });
            }
        }
    }

    // SQL bloklaridagi jadval nomlari: FROM / JOIN / INSERT INTO / UPDATE / DELETE FROM
    result.sqlTables = [];
    const blocks = sqlBlocks(text);
    const starts0 = lineStarts(text);
    for (const mt of result.methods.filter((x) => x.body === 'sql')) {
        const at = starts0[mt.line] + mt.character;
        const blk = blocks.find((b) => b.start > at);
        if (!blk) continue;
        mt.sql = text.slice(blk.start, blk.end);
        mt.sqlKind = sqlKindOf(mt.sql);
        mt.sqlOffset = blk.start;
        // `} map { field = ustun; }` — so'rov natijasini bog'lash
        const after = masked.slice(blk.end + 1);
        const qm = after.match(/^\s*map\s*\{/);
        if (qm) {
            const open = blk.end + 1 + qm[0].length;
            const close = masked.indexOf('}', open);
            mt.queryMap = { entries: parseMapEntries(masked, text, open, close < 0 ? masked.length : close, pos, true), ...pos(blk.end + 1 + qm[0].indexOf('map')) };
        }
    }
    for (const mt of result.methods.filter((x) => x.body === 'none')) {
        mt.sqlKind = /^deleteBy/.test(mt.name) ? 'delete' : 'select';
    }
    for (const blk of blocks) {
        const body = text.slice(blk.start, blk.end)
            .replace(/'(?:[^']|'')*'/g, (q) => ' '.repeat(q.length))
            .replace(/--[^\n]*/g, (c) => ' '.repeat(c.length));
        const ctes = new Set([...body.matchAll(/\b(\w+)\s+as\s*\(/gi)].map((x) => x[1].toLowerCase()));
        for (const t of body.matchAll(/\b(from|join|into|update)\s+([a-z_][\w]*(?:\.[a-z_][\w]*)?)/gi)) {
            const name = t[2].toLowerCase();
            if (['set', 'lateral', 'only', 'unnest', 'generate_series'].includes(name) || ctes.has(name)) continue;
            const at = pos(blk.start + t.index + t[0].length - t[2].length);
            result.sqlTables.push({
                name: name.includes('.') ? `main.${name}` : `main.public.${name}`,
                text: t[2], line: at.line, character: at.character, length: t[2].length,
            });
        }
    }

    // Tip o'rnida ishlatilgan eski nomlar: `bigint id`, `list<string>`
    result.oldTypes = [];
    for (const o of masked.matchAll(OLD_TYPE_RE)) {
        const i = o.index, w = o[1], end = i + w.length;
        if (masked.slice(i - 2, i) === '::' || /[.@#]/.test(masked[i - 1] || '')) continue;
        const after = masked.slice(end);
        if (/^\s*[.(]/.test(after)) continue;               // time.now(), json.parse()
        let isType = false;
        if (OLD_COLLECTIONS.has(w)) {
            isType = /^\s*</.test(after);
        } else {
            const decl = after.match(/^[ \t]+([A-Za-z_]\w*)/);
            if (decl && !NOT_A_NAME.has(decl[1])) isType = true;
            if (/^\s*[>,]/.test(after)) {
                const before = masked.slice(0, i);
                if (before.lastIndexOf('<') > before.lastIndexOf('>')) isType = true;
            }
        }
        if (!isType) continue;
        const p = pos(i);
        result.oldTypes.push({ name: w, replacement: OLD_TYPES[w], line: p.line, character: p.character, length: w.length });
    }

    // Kirish adapterlari: `nom -> UseCase;` yoki `nom(@Query("q") String text) -> UseCase;`
    result.bindings = [];
    const bindRe = /^[ \t]*([a-z]\w*)[ \t]*(?=\(|->)/gm;
    while ((m = bindRe.exec(masked))) {
        const nameOff = m.index + m[0].search(/\S/);
        if (depth[nameOff] !== 1) continue;
        let k = m.index + m[0].length;
        let paramsText = null, paramsAt = 0;
        if (masked[k] === '(') {
            let dd = 0, e = k;
            for (; e < masked.length; e++) {
                if (masked[e] === '(') dd++;
                else if (masked[e] === ')' && --dd === 0) break;
            }
            paramsText = text.slice(k + 1, e);
            paramsAt = k + 1;
            k = e + 1;
        }
        const arrow = masked.slice(k).match(/^\s*->\s*([A-Z]\w*)\s*;/);
        if (!arrow) continue;
        const p = pos(nameOff);
        const tp = pos(k + arrow[0].indexOf(arrow[1]));
        const anns = annotationLinesAbove(mlines, p.line);
        result.bindings.push({
            name: m[1], target: arrow[1], line: p.line, character: p.character,
            targetLine: tp.line, targetCharacter: tp.character,
            annotationText: anns.join(' '),
            annotations: [...anns.join(' ').matchAll(/@([A-Z]\w*)/g)].map((a) => a[1]),
            params: paramsText == null ? [] : splitTop(paramsText).map((x) => parseBindingParam(x.text, paramsAt + x.offset, pos)),
            doc: docAbove(lines, p.line, false),
        });
    }

    // Mapper'ning jadval map'i: `map public.users { name = full_name; }`
    const tmRe = /^[ \t]*map[ \t]+([a-z_]\w*(?:\.[a-z_]\w*){1,2})[ \t]*\{/gm;
    while ((m = tmRe.exec(masked))) {
        const kw = m.index + m[0].indexOf('map');
        if (depth[kw] !== 1) continue;
        const open = m.index + m[0].length;
        const close = masked.indexOf('}', open);
        const parts = m[1].split('.');
        const tp = pos(m.index + m[0].indexOf(m[1]));
        const mp = pos(kw);
        result.tableMap = {
            ref: m[1], table: parts.length === 3 ? m[1] : `main.${m[1]}`,
            line: mp.line, character: mp.character, tableLine: tp.line, tableCharacter: tp.character,
            end: pos(close < 0 ? masked.length : close),
            entries: parseMapEntries(masked, text, open, close < 0 ? masked.length : close, pos, false),
        };
        break;
    }

    // emit Hodisa(...)
    result.emits = [...masked.matchAll(/\bemit\s+([A-Z]\w*)/g)].map((e) => ({ name: e[1], ...pos(e.index + e[0].length - e[1].length), length: e[1].length }));

    result.masked = masked;
    result.text = text;
    return result;
}

/** So'rov turi: `WITH` ichidagi CTE'larni o'tkazib, birinchi asosiy so'z. */
function sqlKindOf(sql) {
    let s = sql.replace(/'(?:[^']|'')*'/g, "''").replace(/--[^\n]*/g, '').toLowerCase();
    let prev;
    do { prev = s; s = s.replace(/\([^()]*\)/g, ' '); } while (s !== prev);
    const k = s.match(/\b(select|insert|update|delete)\b/);
    return k ? k[1] : 'select';
}

/** Qavs chuqurligi 0 dagi vergullar bo'yicha bo'lish. */
function splitTop(s) {
    const out = [];
    let depth = 0, start = 0, inStr = false;
    for (let i = 0; i < s.length; i++) {
        const c = s[i];
        if (inStr) { if (c === '"' && s[i - 1] !== '\\') inStr = false; continue; }
        if (c === '"') inStr = true;
        else if (c === '(' || c === '<' || c === '[') depth++;
        else if (c === ')' || c === '>' || c === ']') depth--;
        else if (c === ',' && depth === 0) { out.push({ text: s.slice(start, i), offset: start }); start = i + 1; }
    }
    if (s.slice(start).trim()) out.push({ text: s.slice(start), offset: start });
    return out.map((x) => ({ text: x.text.trim(), offset: x.offset + (x.text.length - x.text.trimStart().length) }));
}

/** Bog'lanish qavsidagi parametr: `@Query("q") String text = "x"` */
function parseBindingParam(s, offset, pos) {
    const m = s.match(/^((?:@\w+(?:\([^)]*\))?\s+)*)([A-Z][\w<>, ]*?)\s+([a-z_]\w*)(?:\s*=\s*(.+))?$/);
    const at = pos(offset);
    if (!m) return { invalid: true, text: s, line: at.line, character: at.character, length: s.length };
    const src = m[1].match(/@(Path|Query|Body|Header|Cookie)\b(?:\(\s*"([^"]*)"\s*\))?/) || [];
    const nameIdx = m[1].length + s.slice(m[1].length).indexOf(m[3], m[2].length);
    const np = pos(offset + nameIdx);
    return { source: src[1] || null, key: src[2] || null, type: m[2].trim(), name: m[3], def: m[4] || null,
        optional: /@Optional/.test(m[1]), line: np.line, character: np.character, length: m[3].length };
}

/** `map { a = b; }` ichidagi qatorlar. `expr` — query map'da o'ng tomon ifoda bo'lishi mumkin. */
function parseMapEntries(masked, text, open, close, pos, expr) {
    const out = [];
    let start = open;
    for (let i = open; i <= close; i++) {
        if (i < close && masked[i] !== ';') continue;
        const chunk = masked.slice(start, i);
        const trimmed = chunk.trim();
        if (trimmed) {
            const lead = start + chunk.indexOf(trimmed);
            const mm = trimmed.match(/^([A-Za-z_]\w*)\s*=\s*([\s\S]+)$/);
            const at = pos(lead);
            if (!mm || i === close || (!expr && !/^[a-z_][a-z0-9_]*$/i.test(mm[2].trim()))) {
                out.push({ invalid: true, text: trimmed, line: at.line, character: at.character, length: Math.min(trimmed.length, 40) });
            } else {
                const rhsOff = lead + trimmed.indexOf(mm[2], mm[1].length);
                const rp = pos(rhsOff);
                const rhs = text.slice(rhsOff, rhsOff + mm[2].trimEnd().length);
                out.push({
                    field: mm[1], line: at.line, character: at.character, length: mm[1].length,
                    column: /^[a-z_][a-z0-9_]*$/i.test(rhs) ? rhs.toLowerCase() : null,
                    expr: rhs, columnLine: rp.line, columnCharacter: rp.character, columnLength: rhs.length,
                    columns: [...mm[2].matchAll(/(?<![.\w])([a-z_][a-z0-9_]*)\b(?!\s*\()/g)].map((c) => c[1])
                        .filter((c) => !['if', 'else', 'match', 'true', 'false', 'null', 'json', 'time', 'or', 'as', 'with'].includes(c)),
                });
            }
        }
        start = i + 1;
    }
    return out;
}

/** Qator ustidagi annotation qatorlari. */
function annotationLinesAbove(lines, line) {
    const out = [];
    for (let i = line - 1; i >= 0; i--) {
        const t = lines[i].trim();
        if (t.startsWith('@')) { out.unshift(t); continue; }
        break;
    }
    return out;
}

/** E'lon ustidagi `///` izohlar. */
function docAbove(lines, declLine, includeTop) {
    const docs = [];
    let i = declLine - 1;
    while (i >= 0) {
        const t = lines[i].trim();
        if (t.startsWith('@')) { i--; continue; }
        if (t.startsWith('///')) { docs.unshift(t.slice(3).trim()); i--; continue; }
        if (includeTop && t.startsWith('//')) { docs.unshift(t.slice(2).trim()); i--; continue; }
        break;
    }
    return docs.join('\n');
}

/** E'lon sarlavhasi: annotation'lar va `data X {` qatori. */
function headerOf(lines, declLine) {
    let i = declLine - 1;
    while (i >= 0) {
        const t = lines[i].trim();
        if (t.startsWith('@') || t.startsWith(')') || /^[a-z]+\s*=/.test(t) || t.endsWith(',')) { i--; continue; }
        break;
    }
    return lines.slice(i + 1, declLine + 1).map((l) => l.replace(/\s+$/, '')).join('\n').replace(/\s*\{\s*$/, '');
}

// ---------------------------------------------------------------------------
// Diagnostika
// ---------------------------------------------------------------------------

/**
 * @param {Map<string, object>} files  relPath -> parseFile natijasi
 * @returns {Map<string, Array<{code, message, line, character, length, severity}>>}
 */
function diagnose(files, db = null) {
    const out = new Map();
    const index = new Map();      // nom -> [{file, decl}]
    for (const [rel, f] of files) {
        out.set(rel, []);
        for (const d of f.decls) {
            if (!index.has(d.name)) index.set(d.name, []);
            index.get(d.name).push({ rel, decl: d, file: f });
        }
    }
    const roleOf = (name) => {
        const e = index.get(name);
        return e && e.length ? e[0].decl.role : undefined;
    };
    const featureOfName = (name) => {
        const e = index.get(name);
        return e && e.length ? featureOf(e[0].rel) : null;
    };
    const declOf = (name) => {
        const e = index.get(name);
        return e && e.length ? e[0] : null;
    };
    /** Modelning notFound error'i (`from` orqali manbadan ham olinadi). */
    const notFoundOf = (model, seen = new Set()) => {
        const e = declOf(model);
        if (!e || seen.has(model)) return null;
        seen.add(model);
        if (e.decl.notFound) return e.decl.notFound.name;
        return e.decl.from ? notFoundOf(e.decl.from, seen) : null;
    };
    /** Modelning field nomlari (`from` orqali meros ham). */
    const fieldsOf = (model, seen = new Set()) => {
        const e = declOf(model);
        if (!e || seen.has(model)) return new Set();
        seen.add(model);
        const set = new Set(e.file.fields.map((x) => x.name));
        if (e.decl.from) for (const x of fieldsOf(e.decl.from, seen)) set.add(x);
        return set;
    };
    const errorParams = (name) => {
        const e = declOf(name);
        return e && e.decl.params ? e.decl.params.map((p) => p.name) : [];
    };
    const ctx = projectContext(files, index);
    const routeKeys = new Map();     // "GET /x/{}" -> [{rel, binding}]
    for (const r of ctx.routes) {
        const key = `${r.method} ${r.path.replace(/\{[^}]*\}/g, '{}')}`;
        if (!routeKeys.has(key)) routeKeys.set(key, []);
        routeKeys.get(key).push(r);
    }

    // --- Jadval fayllari (.bekdb) --------------------------------------------
    if (db) {
        const enumValues = enumValuesOf(files);
        for (const [key, t] of db.tables) {
            const diags = [];
            out.set(t.rel, diags);
            const add = (code, message, at, severity = 'error') =>
                diags.push({ code, message, line: at.line, character: at.character, length: at.length || 1, severity });
            const top = t.parsed.tableAt || { line: 0, character: 0, length: 5 };
            if (!t.loc) add('E1005', 'Jadval fayli `database/<ulanish>/<sxema>/<jadval>.bekdb` ko\'rinishidagi joyda turadi', top);
            for (const e of t.parsed.errors) add('E1005', e.message, e);
            if (t.loc && t.parsed.table && t.parsed.table !== t.loc.table) {
                add('E1005', `Fayl nomi jadval nomiga teng bo'lishi kerak: \`${t.parsed.table}.bekdb\``, top);
            }
            for (const r of t.parsed.references) {
                const refKey = `${t.loc ? t.loc.connection : 'main'}.${r.table.toLowerCase()}`;
                if (!db.tables.has(refKey)) add('E1003', `\`${r.table}\` jadvali ro'yxatdan o'tmagan: \`references\` faqat ro'yxatdagi jadvalga ko'rsatadi`, r);
            }
            for (const en of t.parsed.enums) {
                if (!enumValues.has(en.name)) add('E1006', `Noma'lum enum: \`${en.name}\``, en);
            }
            for (const ce of t.parsed.constraintErrors || []) {
                const e = declOf(ce.error);
                if (!e) add('E1008', `\`${ce.error}\` error'i topilmadi: \`Errors.bek\`'da e'lon qiling`, ce);
                else if (e.decl.kind !== 'error') add('E1008', `\`${ce.error}\` error emas (${e.decl.kind})`, ce);
            }
            if (t.loc && !t.parsed.errors.length) {
                const hash = S.hashOf(S.canonical(t.parsed, t.loc.schema, enumValues));
                t.hash = hash;
                if (!db.lock) {
                    add('E1001', '`bek.lock` topilmadi: jadval hashlari baza bilan tasdiqlanmagan — `bek db apply` yoki `bek db lock`', top);
                } else if (!db.lock.has(key)) {
                    add('E1001', `\`${t.loc.schema}.${t.loc.table}\` \`bek.lock\`'da yo'q: jadval bazada yaratilmagan yoki tasdiqlanmagan — \`bek db apply\``, top);
                } else if (db.lock.get(key).hash !== hash) {
                    add('E1001', `\`${t.loc.schema}.${t.loc.table}\` fayli o'zgargan, lekin baza bilan tasdiqlanmagan (hash \`bek.lock\`'dagisiga mos emas) — \`bek db diff\`, keyin \`bek db apply\``, top);
                }
            }
        }
    }

    for (const [rel, f] of files) {
        const diags = out.get(rel);
        const add = (code, message, line, character, length, severity = 'error') => {
            const x = { code, message, line, character, length, severity };
            diags.push(x);
            return x;
        };

        const base = path.posix.basename(rel, '.bek');
        const dir = path.posix.basename(path.posix.dirname(rel));

        if (f.decls.length === 0) {
            add('E0102', 'Faylda e\'lon yo\'q: bitta `data`, `unit`, `enum` yoki `annotation` bo\'lishi kerak', 0, 0, 1, 'warning');
            continue;
        }
        const GROUP = { Errors: 'error', Enums: 'enum', Events: 'event' };
        if (!GROUP[base]) {
            f.decls.slice(1).forEach((d) =>
                add('E0102', `Faylda bittadan ortiq e'lon: \`${d.name}\` alohida faylga chiqarilishi kerak`, d.line, d.character, d.name.length));
        }

        // Import'lar
        const plan = planImports(f, featureOfName);
        for (const m of plan.missing) {
            add('E0107', `\`${m.name}\` import qilinmagan: \`import ${m.feature}.${m.name};\``, m.line, m.character, m.length);
        }
        for (const i of plan.unused) add('E0108', `Ishlatilmagan import: \`${i.feature}.${i.name}\``, i.line, i.character, i.length, 'warning');
        for (const i of plan.sameFeature) add('E0108', `\`${i.name}\` shu feature'ning o'zida: import kerak emas`, i.line, i.character, i.length, 'warning');
        for (const i of plan.duplicate) add('E0108', `Takroriy import: \`${i.feature}.${i.name}\``, i.line, i.character, i.length, 'warning');
        for (const i of plan.wrongFeature) add('E0109', `\`${i.name}\` \`${i.actual}\` feature'ida: \`import ${i.actual}.${i.name};\``, i.line, i.character, i.length);
        for (const i of plan.unknown) add('E0109', `\`${i.feature}.${i.name}\`: bunday tip topilmadi`, i.line, i.character, i.length);
        for (const i of plan.malformed) add('E0109', 'Import shakli: `import feature.Tip;` (masalan `import user.User;`)', i.line, i.character, i.length);

        for (const o of f.oldTypes) {
            add('E0205', `Tip nomi katta harf bilan yoziladi: \`${o.name}\` o'rniga \`${o.replacement}\``, o.line, o.character, o.length);
        }

        // v0.2: error/ va enum/ papkalari yo'q
        if (dir === 'error' || dir === 'enum') {
            const d0 = f.decls[0];
            add('E0104', `v0.2'da \`${dir}/\` papkasi yo'q: e'lonni feature ildizidagi \`${dir === 'error' ? 'Errors' : 'Enums'}.bek\` fayliga ko'chiring`, d0.line, d0.character, d0.name.length);
            continue;
        }

        // Errors.bek, Enums.bek, Events.bek — bir nechta e'lonli guruh fayllari
        if (GROUP[base]) {
            const wantKind = GROUP[base];
            if (!/^(feature\/[^/]+|core)\/(Errors|Enums|Events)\.bek$/.test(rel)) {
                const d0 = f.decls[0];
                add('E0104', `\`${base}.bek\` feature ildizida (\`feature/<nom>/${base}.bek\`) yoki \`core/${base}.bek\` da turadi`, d0.line, d0.character, d0.name.length);
            }
            for (const gd of f.decls) {
                if (gd.kind !== wantKind) {
                    add(wantKind === 'error' ? 'E0611' : 'E0102', `\`${base}.bek\` faqat \`${wantKind}\` e'lonlaridan iborat; \`${gd.name}\` alohida faylga`, gd.line, gd.character, gd.name.length);
                if (gd.kind === 'event' && !/^[A-Z][a-z]+[A-Z]?\w*(ed|en|Paid|Sent|Lost|Made|Done|Overdue|Expired|Failed|Changed)$/.test(gd.name) && !/(ed|en)$/.test(gd.name)) {
                    add('E0105', `Hodisa nomi o'tgan zamonda — nima bo'lganini aytadi: \`${gd.name}\` (masalan \`InvoicePaid\`, \`UserRegistered\`)`, gd.line, gd.character, gd.name.length, 'warning');
                }
                for (const p of (gd.kind === 'event' ? gd.params || [] : [])) {
                    const base = p.type.replace(/<.*$/, '');
                    if (!PRIMITIVES.includes(base) && roleOf(base) !== 'enum') {
                        add('E0307', `\`event\` parametri oddiy tip yoki enum bo'ladi: hodisa kalitni tashiydi (\`${p.type}\`)`, p.line, p.character, p.name.length);
                    }
                }
                }
                if (!/^[A-Z][A-Za-z0-9]*$/.test(gd.name)) add('E0105', `Nom PascalCase bo'lishi kerak: \`${gd.name}\``, gd.line, gd.character, gd.name.length);
                const dup = (index.get(gd.name) || []).filter((s) => s.rel !== rel || s.decl !== gd);
                if (dup.length) add('E0106', `Loyihada \`${gd.name}\` nomli boshqa e'lon bor: ${dup.map((x) => x.rel).join(', ')}`, gd.line, gd.character, gd.name.length);
                if (gd.kind === 'error' && (!gd.status || gd.status < 100 || gd.status > 599)) {
                    add('E0611', `Error shakli: \`error ${gd.name}(Tip param) = 404 "matn";\``, gd.line, gd.character, gd.name.length);
                }
            }
            continue;
        }
        for (const gd of f.decls.filter((x) => ['error', 'enum', 'event'].includes(x.kind))) {
            const file = { error: 'Errors', enum: 'Enums', event: 'Events' }[gd.kind];
            add(gd.kind === 'error' ? 'E0611' : 'E0104', `\`${gd.kind}\` e'loni feature ildizidagi \`${file}.bek\` faylida turadi`, gd.line, gd.character, gd.name.length);
        }

        const d = f.decls[0];
        const len = d.name.length;

        // Nom uslubi
        if (!/^[A-Z][A-Za-z0-9]*$/.test(d.name)) {
            add('E0105', `Tip nomi PascalCase bo'lishi kerak: \`${d.name}\``, d.line, d.character, len);
        }

        // Fayl nomi
        if (d.role === 'App') {
            if (rel.includes('/')) add('E0104', '`@App` loyiha ildizida turadi (`Main.bek`)', d.line, d.character, len);
        }
        if (base !== d.name) {
            const hint = base.toLowerCase().replace(/-/g, '') === d.name.toLowerCase() ? ' (PascalCase, defissiz)' : '';
            add('E0103', `Fayl nomi e'lon nomi bilan aynan bir xil bo'lishi kerak: \`${d.name}.bek\`${hint}`, d.line, d.character, len);
        }

        // Papka
        if (!f.isTest) {
            let wantDir = null;
            if (d.kind === 'annotation') wantDir = 'annotation';
            else if (d.role && ROLES[d.role] && ROLES[d.role].dir) wantDir = ROLES[d.role].dir;
            if (wantDir && dir !== wantDir) {
                add('E0104', `\`${d.role || d.kind}\` e'loni \`${wantDir}/\` papkasida turishi kerak`, d.line, d.character, len);
            }
            if (d.role && ROLES[d.role] && ROLES[d.role].core && !rel.startsWith('core/')) {
                add('E0104', `\`@${d.role}\` faqat \`core/${ROLES[d.role].dir}/\` ichida turadi`, d.line, d.character, len);
            }
            if (d.kind === 'annotation' && !rel.startsWith('core/annotation/')) {
                add('E0104', 'O\'z annotation\'ing faqat `core/annotation/` ichida turadi', d.line, d.character, len);
            }
            if ((d.kind === 'data' || d.kind === 'unit') && !d.role) {
                add('E0104', `\`${d.kind} ${d.name}\` uchun rol annotation'i yo'q (masalan \`@${d.kind === 'data' ? 'DbModel' : 'UseCase'}\`)`, d.line, d.character, len, 'warning');
            }
        }

        // Nom qo'shimchasi
        const role = d.role && ROLES[d.role];
        if (role && role.suffix && !role.suffix.test(d.name)) {
            add('E0105', `\`@${d.role}\` nomi ${role.suffixText} bilan tugashi kerak`, d.line, d.character, len);
        }
        if (role && role.notSuffix && role.notSuffix.test(d.name)) {
            add('E0105', `\`@${d.role}\` nomi \`Request\` / \`Response\` bilan tugamaydi — bu nomlar ApiModel'niki`, d.line, d.character, len);
        }

        // Takroriy nom
        const same = index.get(d.name) || [];
        if (same.length > 1) {
            const others = same.filter((s) => s.rel !== rel).map((s) => s.rel).join(', ');
            add('E0106', `Loyihada \`${d.name}\` nomli boshqa e'lon bor: ${others}`, d.line, d.character, len);
        }

        // `from` manbasi
        if (d.from && !index.has(d.from)) {
            add('E0502', `\`from ${d.from}\`: bunday model topilmadi`, d.line, d.character, len);
        }

        // Inject qoidalari
        const allowed = INJECT_RULES[d.role];
        for (const inj of f.injects) {
            const targetRole = roleOf(inj.type);
            if (ROLES[d.role] && ROLES[d.role].adapter && !f.isTest) {
                add('E0303', `${d.role}'da \`@Inject\` yozilmaydi: bog'lanish (\`nom -> UseCase;\`) bog'liqlikni o'zi aytadi`, inj.line, inj.character, inj.length);
                continue;
            }
            if (!index.has(inj.type)) {
                add('E0301', `\`${inj.type}\` topilmadi`, inj.line, inj.character, inj.length);
                continue;
            }
            if (f.isTest) continue;
            if (allowed && !allowed.includes(targetRole)) {
                const what = allowed.length ? allowed.join(', ') : 'hech narsa';
                add('E0301', `${d.role} ${targetRole}'ni inject qila olmaydi. Bu yerda faqat: ${what}`, inj.line, inj.character, inj.length);
            }
            if (targetRole === 'Mapper' || targetRole === 'Client') {
                const targetRel = index.get(inj.type)[0].rel;
                if (featureOf(targetRel) !== featureOf(rel)) {
                    add('E0301', `Boshqa feature'ning ${targetRole === 'Mapper' ? 'mapper' : 'client'}'i inject qilinmaydi; \`${featureOf(targetRel)}\` repository'sidan foydalaning`, inj.line, inj.character, inj.length);
                }
            }
        }

        // @Throws
        for (const t of f.throws) {
            if (BUILTIN_ERRORS.includes(t.name)) continue;
            if (!index.has(t.name)) add('E0610', `\`${t.name}\` error'i topilmadi`, t.line, t.character, t.length);
            else if (roleOf(t.name) !== 'Error') add('E0610', `\`${t.name}\` \`@Error\` emas`, t.line, t.character, t.length);
        }
        if (f.throws.length && !['UseCase', 'Service', 'Test'].includes(d.role)) {
            const t = f.throws[0];
            add('E0610', '`@Throws` faqat UseCase va Service amallarida yoziladi; boshqa joyda u o\'zi hisoblanadi', t.line, t.character, t.length, 'warning');
        }

        // Noma'lum annotation
        for (const a of f.annotationsUsed) {
            const removed = REMOVED[a.name];
            if (removed && (!removed.where || removed.where.includes(d.role))) {
                add('E0101', `\`@${a.name}\` v0.3'da yo'q: ${removed.hint}`, a.line, a.character, a.length);
                continue;
            }
            if (ANNOTATIONS[a.name] || ROLES[a.name] || REMOVED[a.name]) continue;
            const e = index.get(a.name);
            if (!e || e[0].decl.kind !== 'annotation') {
                add('E0101', `Noma'lum annotation: \`@${a.name}\``, a.line, a.character, a.length, 'warning');
            }
        }

        // @Transactional faqat usecase'da
        if (!f.isTest && d.role !== 'UseCase') {
            for (const a of f.annotationsUsed.filter((x) => x.name === 'Transactional')) {
                add('E0304', '`@Transactional` faqat usecase `run` amalida', a.line, a.character, a.length);
            }
        }

        // Unit ichida faqat @Inject field'lar
        if (d.kind === 'unit' && !f.isTest) {
            for (const fl of f.fields) {
                if (!f.injects.some((i) => i.field === fl.name)) {
                    add('E0305', `Unit ichida \`@Inject\`'dan boshqa field bo'lmaydi: \`${fl.name}\``, fl.line, fl.character, fl.name.length);
                }
            }
        }

        // Kirish adapterlari: Controller, Job, Listener — faqat `nom -> UseCase;`
        if (ROLES[d.role] && ROLES[d.role].adapter && !f.isTest) {
            for (const mm of f.methods) {
                add('E0303', `${d.role} amalining tanasi yo'q: \`${mm.name} -> UseCase;\` deb bog'lang`, mm.line, mm.character, mm.name.length);
            }
            for (const b of f.bindings) {
                const at = [b.line, b.character, b.name.length];
                const tAt = [b.targetLine, b.targetCharacter, b.target.length];
                const target = declOf(b.target);
                if (!target) { add('E0303', `\`${b.target}\` topilmadi`, ...tAt); continue; }
                if (target.decl.role !== 'UseCase') { add('E0303', `${d.role} faqat UseCase'ga bog'lanadi; \`${b.target}\` — ${target.decl.role || target.decl.kind}`, ...tAt); continue; }
                if (featureOf(target.rel) !== featureOf(rel)) {
                    add('E0301', `Faqat o'z feature'ining usecase'iga bog'lanadi; \`${b.target}\` \`${featureOf(target.rel)}\` feature'ida`, ...tAt);
                }
                const run = target.file.methods.find((x) => x.name === 'run' && !x.isPrivate);
                if (!run) continue;
                if (d.role === 'Controller') {
                    const route = ctx.routes.find((r) => r.rel === rel && r.binding === b);
                    if (!route) { add('E0703', '`@Get`, `@Post`, `@Put`, `@Patch` yoki `@Delete` yo\'q: yo\'l qaysi metodda?', ...at); continue; }
                    for (const pr of route.problems) add(pr.code, pr.message, pr.line, pr.character, pr.length, pr.severity || 'error');
                    const dup = (routeKeys.get(`${route.method} ${route.path.replace(/\{[^}]*\}/g, '{}')}`) || []).filter((x) => x !== route);
                    if (dup.length) add('E0701', `${route.method} ${route.path} ikki marta: ${dup.map((x) => `${x.controller}.${x.binding.name}`).join(', ')}`, ...at);
                } else if (d.role === 'Job') {
                    if (!b.annotations.some((a) => a === 'Cron' || a === 'Every')) add('E0704', 'Qachon ishga tushishi yozilmagan: `@Cron("0 2 * * *")` yoki `@Every(5m)`', ...at);
                    const cron = b.annotationText.match(/@Cron\(\s*"([^"]*)"\s*\)/);
                    if (cron && cron[1].trim().split(/\s+/).length !== 5) add('E0704', `Cron ifodasi besh maydonli: daqiqa soat kun oy hafta-kuni (\`${cron[1]}\`)`, ...at);
                    if (run.params.length) add('E0704', `Job'ga bog'langan usecase parametr olmaydi: \`${b.target}.run(${run.params.map((p) => p.name).join(', ')})\``, ...tAt);
                } else if (d.role === 'Listener') {
                    const on = b.annotationText.match(/@On\(\s*([A-Z]\w*)\s*\)/);
                    if (!on) { add('E0704', 'Qaysi hodisaga javob berishi yozilmagan: `@On(InvoicePaid)`', ...at); continue; }
                    const ev = declOf(on[1]);
                    if (!ev || ev.decl.kind !== 'event') add('E0307', `\`${on[1]}\` hodisa (\`event\`) emas yoki topilmadi`, ...at);
                    if (run.params.length !== 1 || run.params[0].type !== on[1]) {
                        add('E0704', `Listener'ga bog'langan usecase aynan bitta \`${on[1]}\` oladi: \`run(${on[1]} event)\``, ...tAt);
                    }
                }
            }
        }
        if (d.role === 'Controller') {
            const body = f.masked;
            const pos = makePos(lineStarts(body));
            for (const w of body.matchAll(/\b[A-Z]\w*\b/g)) {
                if (roleOf(w[0]) === 'DbModel') {
                    const p = pos(w.index);
                    add('E0401', `DbModel \`${w[0]}\` controller'da uchramaydi; ApiModel ishlating`, p.line, p.character, w[0].length);
                }
            }
        }

        // --- v0.2: DbModel, Mapper va baza sxemasi ---------------------------------
        if (d.role === 'DbModel') {
            if (d.notFound && roleOf(d.notFound.name) !== 'Error') {
                add('E0522', `\`notFound = ${d.notFound.name}\`: bunday error yo'q (\`Errors.bek\`'da e'lon qiling)`, d.notFound.line, d.notFound.character, d.notFound.length);
            }
            if (d.tableRef) {
                const r = d.tableRef;
                add('E0101', `v0.3: DbModel bazani bilmaydi — jadval mapper'da bog'lanadi: \`map ${r.text} { field = ustun; }\``, r.line, r.character, r.length);
            }
        }

        if (d.role === 'Mapper') {
            if (db) {
                for (const t of f.sqlTables) {
                    if (!db.tables.has(t.name)) {
                        add('E1003', `\`${t.name.replace(/^main\./, '')}\` jadvali ro'yxatdan o'tmagan: \`database/${t.name.replace(/\./g, '/')}.bekdb\` yo'q`, t.line, t.character, t.length);
                    }
                }
            }
            const model = d.mapperModel;
            const nf = notFoundOf(model);
            const crudAnn = f.annotationsUsed.find((x) => x.name === 'Crud');
            if (crudAnn && d.crud.only && !nf) {
                for (const g of ['get', 'require'].filter((x) => d.crud.only.includes(x))) {
                    add('E0522', `\`@Crud\`'ning \`${g}\` amali uchun \`${model}\` modelida \`notFound\` yo'q: \`@DbModel(..., notFound = ${model}NotFound)\``, crudAnn.line, crudAnn.character, crudAnn.length);
                }
            }
            if (f.tableMap) {
                checkTableMap(f, model, declOf(model), db, add, roleOf, ctx);
            } else if (crudAnn) {
                add('E1004', `\`@Crud\` jadval map'i bo'yicha ishlaydi: \`map public.<jadval> { field = ustun; }\` yozing`, crudAnn.line, crudAnn.character, crudAnn.length);
            }
            for (const mt of f.methods.filter((x) => x.body === 'sql')) checkSqlMethod(mt, f, add, ctx, roleOf, db);
            const modelFields = fieldsOf(model);
            for (const mt of f.methods) {
                // Nomdan yasaladigan so'rov
                if (mt.body === 'none') {
                    const msg = checkDerived(mt, modelFields, model);
                    if (msg) add('E0523', msg, mt.line, mt.character, mt.name.length);
                }
                // Bitta qatorli @Select natijasi
                const oneRow = (mt.body === 'sql' && mt.sqlKind === 'select') || (mt.body === 'none' && /^findBy/.test(mt.name));
                if (oneRow && !mt.annotations.includes('Optional') && roleOf(mt.type) === 'DbModel'
                    && !(mt.sql && isAggregate(mt.sql))) {
                    const err = notFoundOf(mt.type);
                    if (!err) {
                        add('E0522', `\`${mt.name}\` bitta qator qaytaradi, lekin \`${mt.type}\` modelida \`notFound\` yo'q: \`@Optional\` qo'ying yoki modelga \`notFound\` bering`, mt.line, mt.character, mt.name.length);
                    } else {
                        const missing = errorParams(err).filter((p) => !(mt.params || []).some((x) => x.name === p));
                        if (missing.length) {
                            add('E0522', `\`${err}\` uchun parametr yo'q: \`${missing.join(', ')}\` (error parametrlari amal parametrlaridan nomi bo'yicha olinadi)`, mt.line, mt.character, mt.name.length);
                        }
                    }
                }
            }
        }

        // UseCase: bitta ochiq `run`
        if (d.role === 'UseCase' && !f.isTest) {
            const pub = f.methods.filter((mm) => !mm.isPrivate);
            if (!pub.some((mm) => mm.name === 'run')) {
                add('E0105', 'UseCase\'da ochiq `run` amali bo\'lishi kerak', d.line, d.character, len);
            }
            for (const mm of pub.filter((x) => x.name !== 'run')) {
                add('E0105', `UseCase'da faqat \`run\` ochiq; \`${mm.name}\`'ni \`private\` qiling`, mm.line, mm.character, mm.name.length);
            }
            const run = pub.find((x) => x.name === 'run');
            if (run) {
                const inner = run.type.replace(/^.*<|>.*$/g, '');
                if (['DbModel', 'Model', 'ClientModel'].includes(roleOf(inner))) {
                    add('E0401', `UseCase ${roleOf(inner)} qaytarmaydi: \`${run.type}\` o'rniga Response`, run.line, run.character, run.name.length);
                }
                for (const p of run.params || []) {
                    const pi = (p.type || '').replace(/^.*<|>.*$/g, '');
                    if (['DbModel', 'Model', 'ClientModel'].includes(roleOf(pi))) {
                        add('E0401', `UseCase ${roleOf(pi)}'ni parametr qilib olmaydi: \`${p.type} ${p.name}\` — Request yoki oddiy tip`, run.line, run.character, run.name.length);
                    }
                }
                const writes = countWrites(f, run, ctx);
                if (writes.count >= 2 && !run.annotations.includes('Transactional')) {
                    add('E0306', `\`run\` ${writes.count} ta yozish amalini chaqiradi (${writes.calls.join(', ')}), lekin \`@Transactional\` emas: xato bo'lsa yarim yozilgan holat qoladi`, run.line, run.character, run.name.length);
                }
            }
        }

        // emit — faqat UseCase va Service'da, faqat event
        for (const e of f.emits || []) {
            if (!f.isTest && !['UseCase', 'Service'].includes(d.role)) add('E0307', '`emit` faqat UseCase va Service\'da yoziladi', e.line, e.character, e.length);
            const ev = declOf(e.name);
            if (!ev || ev.decl.kind !== 'event') add('E0307', `\`${e.name}\` hodisa emas: \`Events.bek\`'da \`event ${e.name}(...);\` e'lon qiling`, e.line, e.character, e.length);
        }

        // internal — boshqa feature'dan ko'rinmaydi (E0110)
        const own = featureOf(rel);
        for (const [name, at] of f.usedTypes) {
            const e = declOf(name);
            if (e && e.decl.internal && featureOf(e.rel) !== own) {
                add('E0110', `\`${name}\` — \`${featureOf(e.rel)}\` feature'ining ichki (\`internal\`) e'loni`, at.line, at.character, at.length);
            }
            if (e && e.decl.role === 'ClientModel' && !f.isTest && !['Client', 'Repository', 'ClientModel'].includes(d.role)) {
                add('E0402', `ClientModel \`${name}\` faqat Client va Repository'da ishlatiladi: uni DbModel yoki @Model'ga aylantiring`, at.line, at.character, at.length);
            }
        }

        // @Roles(...) — Principal'ning @Role tipidagi qiymatlar (E0804)
        for (const r of rolesArgs(f)) {
            const msg = ctx.checkRole(r.value, r.quoted);
            if (msg) add('E0804', msg, r.line, r.character, r.length);
        }

        // @Partial — faqat Request modelida
        if (f.annotationsUsed.some((a) => a.name === 'Partial') && !(d.role === 'ApiModel' && /Request$/.test(d.name))) {
            const a = f.annotationsUsed.find((x) => x.name === 'Partial');
            add('E0105', '`@Partial` faqat `Request` modelida (PATCH so\'rovi)', a.line, a.character, a.length);
        }
    }
    return out;
}

// ---------------------------------------------------------------------------
// v0.3: loyiha konteksti, yo'llar, jadval map'i, so'rov natijasi
// ---------------------------------------------------------------------------

const BODY_METHODS = new Set(['POST', 'PUT', 'PATCH']);
const elementOf = (type) => ((type || '').match(/^(?:List|Page|Slice|Set)<\s*(\w+)\s*>$/) || [null, (type || '').replace(/<.*$/, '')])[1];

/**
 * Loyiha bo'yicha umumiy ma'lumot: jadval map'lari, Principal roli, yo'llar va parametr manbalari.
 * @param {Map<string, object>} files
 * @param {Map<string, Array>} [index]
 */
function projectContext(files, index) {
    if (!index) {
        index = new Map();
        for (const [rel, f] of files) for (const d of f.decls) {
            if (!index.has(d.name)) index.set(d.name, []);
            index.get(d.name).push({ rel, decl: d, file: f });
        }
    }
    const declOf = (name) => { const e = index.get(name); return e && e.length ? e[0] : null; };
    const roleOf = (name) => { const e = declOf(name); return e ? e.decl.role : undefined; };
    const enums = enumValuesOf(files);

    // Model -> jadval map'i
    const tableMaps = new Map();
    for (const [rel, f] of files) {
        const d = f.decls[0];
        if (d && d.role === 'Mapper' && f.tableMap && d.mapperModel) tableMaps.set(d.mapperModel, { rel, file: f, map: f.tableMap });
    }
    const fieldList = (model, seen = new Set()) => {
        const e = declOf(model);
        if (!e || seen.has(model)) return [];
        seen.add(model);
        const own = e.file.fields;
        const base = e.decl.from ? fieldList(e.decl.from, seen) : [];
        const names = new Set(own.map((x) => x.name));
        return [...base.filter((x) => !names.has(x.name)), ...own];
    };

    // Principal'ning @Role field'i
    let roleType = null;
    for (const [, f] of files) {
        const d = f.decls[0];
        if (d && d.role === 'Principal') {
            const fl = f.fields.find((x) => x.annotations.includes('Role'));
            if (fl) roleType = fl.type;
        }
    }
    const principal = [...files.values()].map((f) => f.decls[0]).find((d) => d && d.role === 'Principal');
    const checkRole = (value, quoted) => {
        if (!roleType) return null;
        const el = elementOf(roleType);
        if (enums.has(el)) {
            if (quoted) return `\`@Roles\` qiymati \`${el}\` enum'i: qo'shtirnoqsiz yoziladi — \`${value}\``;
            if (!enums.get(el).includes(value)) return `\`${value}\` — \`${el}\` enum'ida bunday qiymat yo'q (${enums.get(el).join(', ')})`;
        }
        return null;
    };

    const isSimple = (type) => {
        const base = type.replace(/<.*$/, '');
        if (['List', 'Set'].includes(base)) return isSimple(elementOf(type));
        return (PRIMITIVES.includes(base) && !['Map', 'Json', 'Bytes', 'void'].includes(base)) || enums.has(base);
    };

    // Yo'llar
    const routes = [];
    for (const [rel, f] of files) {
        const d = f.decls[0];
        if (!d || d.role !== 'Controller' || f.isTest) continue;
        const ctl = (d.header || '').match(/@Controller\(\s*"([^"]*)"\s*\)/);
        const base = ctl ? ctl[1] : '';
        for (const b of f.bindings) {
            const http = b.annotationText.match(/@(Get|Post|Put|Patch|Delete)\b(?:\(\s*"([^"]*)"\s*\))?/);
            if (!http) continue;
            const method = http[1].toUpperCase();
            const path = joinPath(base, http[2] || '');
            const target = declOf(b.target);
            const run = target && target.decl.role === 'UseCase' ? target.file.methods.find((x) => x.name === 'run' && !x.isPrivate) : null;
            const route = { rel, controller: d.name, binding: b, method, path, usecase: b.target, run, params: [], problems: [] };
            if (run) resolveSources(route, run, { roleOf, isSimple, declOf });
            routes.push(route);
        }
    }
    return { tableMaps, fieldList, routes, checkRole, roleType, principal, declOf, roleOf, isSimple, enums };
}

function joinPath(...parts) {
    const p = parts.filter(Boolean).join('/').replace(/\/+/g, '/');
    return (p.startsWith('/') ? p : '/' + p).replace(/(.)\/$/, '$1');
}

/** `run` parametrlari so'rovning qayeridan olinadi (spetsifikatsiya, 10-bo'lim). */
function resolveSources(route, run, { roleOf, isSimple }) {
    const b = route.binding;
    const at = { line: b.line, character: b.character, length: b.name.length };
    const problem = (code, message, where = at) => route.problems.push({ code, message, ...where });
    const pathVars = [...route.path.matchAll(/\{([^}]+)\}/g)].map((x) => x[1]);
    const explicit = new Map();
    for (const p of b.params) {
        if (p.invalid) { problem('E0703', `Parametr shakli: \`@Query("q") String text\` (\`${p.text}\`)`, p); continue; }
        const rp = run.params.find((x) => x.name === p.name);
        if (!rp) { problem('E0703', `\`${route.usecase}.run\`'da \`${p.name}\` parametri yo'q`, p); continue; }
        if (rp.type !== p.type) problem('E0703', `\`${p.name}\`: \`run\`'da tipi \`${rp.type}\`, bu yerda \`${p.type}\``, p);
        if (!p.source) problem('E0703', `Qavsga faqat manbasi qo'lda aytilgan parametr yoziladi: \`@Query\`, \`@Path\`, \`@Body\`, \`@Header\` yoki \`@Cookie\``, p);
        explicit.set(p.name, p);
    }
    const bodies = [];
    for (const rp of run.params) {
        const type = rp.type || '';
        const base = type.replace(/<.*$/, '');
        const role = roleOf(base);
        const ex = explicit.get(rp.name);
        let source, detail;
        if (ex && ex.source) {
            source = ex.source.toLowerCase();
            detail = ex.key || rp.name;
            if (source === 'path' && !pathVars.includes(detail)) problem('E0702', `Yo'lda \`{${detail}}\` yo'q: ${route.path}`, ex);
            if (source === 'body') bodies.push(rp);
        } else if (pathVars.includes(rp.name)) {
            source = 'path'; detail = rp.name;
        } else if (role === 'Principal') {
            source = 'auth';
        } else if (base === 'PageRequest' || base === 'CursorRequest') {
            source = 'query';
        } else if (role === 'ApiModel' && /Request$/.test(base)) {
            source = BODY_METHODS.has(route.method) ? 'body' : 'query';
            if (source === 'body') bodies.push(rp);
        } else if (isSimple(type)) {
            source = 'query'; detail = rp.name;
        } else if (['DbModel', 'Model', 'ClientModel'].includes(role)) {
            problem('E0401', `\`${route.usecase}.run\` ${role} \`${base}\`'ni oladi: uni controller'ga bog'lab bo'lmaydi`);
            source = null;
        } else {
            problem('E0703', `\`${route.usecase}.run\`'ning \`${rp.name}\` (\`${type}\`) parametri so'rovning qayeridan olinishi aniqlanmadi — qavsda qo'lda ayting`);
            source = null;
        }
        route.params.push({ name: rp.name, type, source, detail, optional: rp.optional || Boolean(ex && (ex.optional || ex.def)) });
    }
    if (bodies.length > 1) problem('E0703', `Tanaga ikki model da'vogar: ${bodies.map((x) => `\`${x.name}\``).join(', ')} — bittasiga \`@Query\` yozing`);
    for (const v of pathVars) {
        if (!route.params.some((p) => p.source === 'path' && p.detail === v)) {
            problem('E0702', `Yo'ldagi \`{${v}}\` uchun \`${route.usecase}.run\`'da shu nomli parametr yo'q (${run.params.map((p) => p.name).join(', ') || 'parametrsiz'})`);
        }
    }
}

/** `@Roles(A, B)` argumentlari (annotation e'lonlari ichida ham). */
function rolesArgs(f) {
    const out = [];
    const pos = makePos(lineStarts(f.masked));
    for (const m of f.masked.matchAll(/@Roles\(([^)]*)\)/g)) {
        const base = m.index + "@Roles(".length;
        const raw = f.text.slice(base, base + m[1].length);
        let offset = 0;
        for (const part of raw.split(",")) {
            const trimmed = part.trim();
            if (trimmed) {
                const p = pos(base + offset + part.indexOf(trimmed));
                const quoted = /^"/.test(trimmed);
                out.push({ quoted, value: trimmed.replace(/"/g, ""), line: p.line, character: p.character, length: trimmed.length });
            }
            offset += part.length + 1;
        }
    }
    return out;
}

/** Mapper'ning jadval map'i (E0503, E0505, E0506, E0507, E1003, E1004). */
function checkTableMap(f, model, modelEntry, db, add, roleOf, ctx) {
    const tm = f.tableMap;
    const at = (e) => [e.line, e.character, e.length];
    const head = [tm.tableLine, tm.tableCharacter, tm.ref.length];
    const table = db ? db.tables.get(tm.table) : null;
    if (db && !table) {
        add('E1003', `\`${tm.ref}\` jadvali ro'yxatdan o'tmagan: \`database/${tm.table.replace(/\./g, '/')}.bekdb\` yo'q (\`bek db pull ${tm.ref}\`)`, ...head);
    }
    if (!modelEntry) return;
    const fields = modelEntry.file.fields.filter((x) => !x.annotations.some((a) => ['One', 'Many', 'Computed'].includes(a)));
    const seenF = new Map(), seenC = new Map();
    for (const e of tm.entries) {
        if (e.invalid) { add('E0501', `Jadval map'i qatori: \`field = ustun;\` (\`${e.text}\`)`, ...at(e)); continue; }
        const colAt = [e.columnLine, e.columnCharacter, e.columnLength];
        if (seenF.has(e.field)) add('E0505', `\`${e.field}\` ikki marta bog'langan`, ...at(e));
        seenF.set(e.field, e);
        if (seenC.has(e.column)) add('E0505', `\`${e.column}\` ustuni ikki field'ga bog'langan: \`${seenC.get(e.column).field}\` va \`${e.field}\``, ...colAt);
        seenC.set(e.column, e);
        const fl = modelEntry.file.fields.find((x) => x.name === e.field);
        if (!fl) { add('E0503', `\`${model}\` modelida \`${e.field}\` field'i yo'q`, ...at(e)); continue; }
        if (fl.annotations.some((a) => ['One', 'Many', 'Computed'].includes(a))) {
            add('E0503', `\`${e.field}\` ustun emas (\`@${fl.annotations.find((a) => ['One', 'Many', 'Computed'].includes(a))}\`): jadval map'ida bog'lanmaydi`, ...at(e));
            continue;
        }
        if (!table) continue;
        const col = table.parsed.columns.get(e.column);
        if (!col) { add('E1004', `\`${table.parsed.table}\` jadvalida \`${e.column}\` ustuni yo'q`, ...colAt); continue; }
        checkColumnType(fl, col, e.column, add, roleOf, colAt);
    }
    const missing = fields.filter((x) => !seenF.has(x.name));
    if (missing.length) {
        const d = { code: 'E0503', message: `\`${model}\` field'lari jadval map'ida yo'q: ${missing.map((x) => `\`${x.name}\``).join(', ')} — har field bitta qator bilan bog'lanadi`,
            line: tm.line, character: tm.character, length: 3, severity: 'error',
            data: { kind: 'mapRows', rows: missing.map((x) => x.name), endLine: tm.end.line } };
        const x = add(d.code, d.message, d.line, d.character, d.length);
        if (x) x.data = d.data;   // quick fix: yetishmagan qatorlarni qo'shish
    }
    if (table) {
        for (const col of table.parsed.columns.values()) {
            const generated = /^(big)?serial$/i.test((col.type || '').trim()) || col.default !== null || /generated/i.test(col.type || '');
            if (col.notNull && !generated && !seenC.has(col.name)) {
                add('E1004', `\`${table.parsed.table}.${col.name}\` \`not null\` va standart qiymatsiz, lekin map'da yo'q — \`insert\` ishlamaydi`, ...head);
            }
        }
    }
}

const TYPE_COMPAT = {
    Long: ['bigint'], Integer: ['integer', 'smallint'], String: ['text', 'character varying'],
    Boolean: ['boolean'], Decimal: ['numeric'], Double: ['double precision', 'real'], Date: ['date'],
    Time: ['time without time zone'], DateTime: ['timestamp with time zone'], UUID: ['uuid'],
    Json: ['jsonb', 'json'], Bytes: ['bytea'], Duration: ['interval'],
};

/** Field tipi va bo'shligi ↔ ustun (E0506, E0507, E1004). */
function checkColumnType(fl, col, colName, add, roleOf, colAt) {
    const pg = S.normalizeType(col.type);
    if (pg === 'timestamp without time zone') {
        add('E1004', `\`${colName}\`: zonasiz \`timestamp\` qo'llab-quvvatlanmaydi — \`timestamptz\` (DateTime doim UTC)`, ...colAt);
        return;
    }
    const fieldType = fl.type.replace(/<.*$/, '');
    const listEl = (fl.type.match(/^List<\s*(\w+)\s*>$/) || [])[1];
    if (roleOf(fieldType) === 'enum') {
        if (col.enumName && col.enumName !== fieldType) {
            add('E0506', `\`${fl.name}\`: field \`${fieldType}\`, ustun esa \`enum(${col.enumName})\``, ...colAt);
        } else if (!col.enumName && pg !== 'text' && !pg.startsWith('character varying')) {
            add('E0506', `\`${fl.name}\`: enum field matn ustunga bog'lanadi, ustun tipi \`${pg}\``, ...colAt);
        }
    } else if (listEl && TYPE_COMPAT[listEl]) {
        if (!TYPE_COMPAT[listEl].some((x) => pg === x + '[]')) add('E0506', `\`${fl.name}\`: \`${fl.type}\` massiv ustunga bog'lanadi (${TYPE_COMPAT[listEl][0]}[]), ustun \`${pg}\``, ...colAt);
    } else if (TYPE_COMPAT[fieldType] && !TYPE_COMPAT[fieldType].some((x) => pg === x || pg.startsWith(x + '('))) {
        add('E0506', `\`${fl.name}\`: field tipi \`${fieldType}\`, ustun tipi \`${pg}\` (${TYPE_COMPAT[fieldType].join(' / ')} kutilgan)`, ...colAt);
    }
    const optional = fl.annotations.includes('Optional');
    if (!optional && !col.notNull) {
        add('E0507', `\`${colName}\` ustuni NULL bo'la oladi, \`${fl.name}\` esa \`@Optional\` emas`, ...colAt);
    } else if (optional && col.notNull) {
        add('E0507', `\`${colName}\` ustuni NOT NULL — \`${fl.name}\`'dagi \`@Optional\` keraksiz`, ...colAt, 'warning');
    }
}

/** SQL'ning yuqori darajadagi `SELECT` (yoki `RETURNING`) ro'yxati. */
function selectItems(sql) {
    const s = sql.replace(/'(?:[^']|'')*'/g, (q) => ' '.repeat(q.length)).replace(/--[^\n]*/g, (c) => ' '.repeat(c.length));
    const lower = s.toLowerCase();
    const depthAt = [];
    let d = 0;
    for (let i = 0; i < s.length; i++) { depthAt[i] = d; if (s[i] === '(') d++; else if (s[i] === ')') d--; }
    const top = (re, from = 0) => {
        re.lastIndex = from;
        let m;
        while ((m = re.exec(lower))) if (depthAt[m.index] === 0) return m;
        return null;
    };
    let start = top(/\breturning\b/g);
    if (!start) start = top(/\bselect\b/g);
    if (!start) return null;
    let from = start.index + start[0].length;
    const distinct = lower.slice(from).match(/^\s*distinct(\s+on\s*\([^)]*\))?/);
    if (distinct) from += distinct[0].length;
    const end = top(/\b(from|where|group|order|limit|union|for)\b/g, from);
    const list = s.slice(from, end ? end.index : s.length);
    const out = [];
    let dd = 0, st = 0;
    for (let i = 0; i <= list.length; i++) {
        const c = list[i];
        if (c === '(') dd++;
        else if (c === ')') dd--;
        if ((c === ',' && dd === 0) || i === list.length) {
            const item = list.slice(st, i).trim();
            if (item) out.push(classifyItem(item));
            st = i + 1;
        }
    }
    return out;
}

function classifyItem(item) {
    let m;
    if ((m = item.match(/^(?:([a-z_]\w*)\.)?\*$/i))) return { kind: 'star', alias: m[1] ? m[1].toLowerCase() : null, text: item };
    if ((m = item.match(/\bas\s+([a-z_]\w*)\s*$/i))) return { kind: 'alias', name: m[1].toLowerCase(), text: item };
    if ((m = item.match(/^(?:([a-z_]\w*)\.)?([a-z_]\w*)$/i))) return { kind: 'column', alias: m[1] ? m[1].toLowerCase() : null, name: m[2].toLowerCase(), text: item };
    if ((m = item.match(/[)\w]\s+([a-z_]\w*)\s*$/i)) && !/::\s*\w+$/.test(item)) return { kind: 'alias', name: m[1].toLowerCase(), text: item };
    return { kind: 'expr', text: item };
}

/** Mapper'ning SQL amali: natijani bog'lash, E0524, E0530/E0531. */
function checkSqlMethod(mt, f, add, ctx, roleOf, db) {
    const at = [mt.line, mt.character, mt.name.length];
    const sql = mt.sql || '';
    const kind = mt.sqlKind;

    // --- yozish so'rovlari: @UpdatedAt / @Version (E0524), soft delete (E0531)
    const tableOfSql = (re) => { const x = sql.match(re); return x ? (x[1].includes('.') ? `main.${x[1].toLowerCase()}` : `main.public.${x[1].toLowerCase()}`) : null; };
    const modelOfTable = (table) => [...ctx.tableMaps].find(([, v]) => v.map.table === table);
    if (kind === 'update') {
        const table = tableOfSql(/\bupdate\s+([a-z_]\w*(?:\.[a-z_]\w*)?)/i);
        const mm = table && modelOfTable(table);
        if (mm) {
            const [model, { map }] = mm;
            const e = ctx.declOf(model);
            const setPart = (sql.match(/\bset\b([\s\S]*?)(\bwhere\b|\breturning\b|$)/i) || [null, ''])[1];
            for (const fl of e ? e.file.fields : []) {
                const entry = map.entries.find((x) => x.field === fl.name);
                if (!entry || !entry.column) continue;
                if (fl.annotations.includes('UpdatedAt') && !new RegExp(`\\b${entry.column}\\s*=`, 'i').test(setPart)) {
                    add('E0524', `\`${map.ref}\` yangilanganda \`${entry.column}\` ham yoziladi (\`@UpdatedAt ${fl.name}\`): \`SET ..., ${entry.column} = now()\``, ...at);
                }
                if (fl.annotations.includes('Version') && !new RegExp(`\\b${entry.column}\\s*=\\s*(\\w+\\.)?${entry.column}\\s*\\+\\s*1`, 'i').test(setPart)) {
                    add('E0524', `\`@Version ${fl.name}\`: \`UPDATE\` versiyani oshirishi shart — \`${entry.column} = ${entry.column} + 1\``, ...at);
                }
            }
        }
    }
    // soft delete
    for (const [model, { map }] of ctx.tableMaps) {
        const e = ctx.declOf(model);
        const sd = e && e.file.fields.find((x) => x.annotations.includes('SoftDelete'));
        if (!sd) continue;
        const entry = map.entries.find((x) => x.field === sd.name);
        if (!entry || !entry.column) continue;
        const tname = map.table.split('.').pop();
        const reads = new RegExp(`\\b(from|join)\\s+(\\w+\\.)?${tname}\\b`, 'i').test(sql);
        if (/\bdelete\s+from\s+(\w+\.)?/i.test(sql) && new RegExp(`\\bdelete\\s+from\\s+(\\w+\\.)?${tname}\\b`, 'i').test(sql) && !mt.annotations.includes('HardDelete')) {
            add('E0531', `\`${tname}\` — \`@SoftDelete\` jadvali: \`DELETE\` o'rniga \`${entry.column} = now()\`, haqiqatan o'chirish kerak bo'lsa \`@HardDelete\``, ...at);
        } else if (reads && kind === 'select' && !mt.annotations.includes('WithDeleted') && !new RegExp(`\\b${entry.column}\\b`, 'i').test(sql)) {
            add('E0530', `\`${tname}\` — \`@SoftDelete\` jadvali: so'rovda \`${entry.column} IS NULL\` sharti yo'q (o'chirilganlarini ham o'qish uchun \`@WithDeleted\`)`, ...at);
        }
    }

    // --- natijani bog'lash (E0503, E0504, E0502)
    if (kind !== 'select' && !/\breturning\b/i.test(sql)) return;
    const el = elementOf(mt.type);
    const e = ctx.declOf(el);
    if (!e || e.decl.role !== 'DbModel') return;
    const items = selectItems(sql);
    if (!items) return;
    const own = ctx.tableMaps.get(el);
    const base = e.decl.from ? ctx.tableMaps.get(e.decl.from) : null;
    const fields = ctx.fieldList(el);
    const relation = new Set(fields.filter((x) => x.annotations.some((a) => ['One', 'Many'].includes(a))).map((x) => x.name.toLowerCase()));
    const covered = new Set();
    const provided = new Set();
    const tableColumns = new Set();
    const usable = [own, base].filter(Boolean);
    const coverFromMaps = (column) => {
        for (const u of usable) for (const en of u.map.entries) if (en.column === column) covered.add(en.field);
    };
    let star = false;
    for (const it of items) {
        if (it.kind === 'star') {
            if (it.alias && relation.has(it.alias)) continue;
            if (!usable.length) {
                add('E0503', `\`${it.text}\`: \`${el}\`'ning jadval map'i yo'q — ustunlar \`map { }\` blokida bog'lanadi`, ...at);
                continue;
            }
            star = true;
            for (const u of usable) for (const en of u.map.entries) { covered.add(en.field); if (en.column) tableColumns.add(en.column); }
        } else if (it.kind === 'alias') {
            provided.add(it.name);
        } else if (it.kind === 'column') {
            provided.add(it.name);
            coverFromMaps(it.name);
        } else {
            add('E0504', `Nomsiz ustun: \`${it.text.slice(0, 40)}\` — \`AS nom\` bering va \`map { }\` blokida bog'lang`, ...at);
        }
    }
    const used = new Set();
    const qmFields = new Set();
    for (const en of (mt.queryMap ? mt.queryMap.entries : [])) {
        if (en.invalid) { add('E0501', `\`map\` qatori: \`field = ustun;\` yoki \`field = ifoda;\` (\`${en.text}\`)`, en.line, en.character, en.length); continue; }
        if (!fields.some((x) => x.name === en.field)) { add('E0503', `\`${el}\` modelida \`${en.field}\` field'i yo'q`, en.line, en.character, en.length); continue; }
        if (qmFields.has(en.field)) add('E0505', `\`${en.field}\` ikki marta bog'langan`, en.line, en.character, en.length);
        qmFields.add(en.field);
        covered.add(en.field);
        for (const c of en.columns) {
            used.add(c);
            if (!provided.has(c) && !(star && tableColumns.has(c))) {
                add('E0502', `So'rovda \`${c}\` degan ustun yo'q`, en.columnLine, en.columnCharacter, en.columnLength);
            }
        }
    }
    for (const fl of fields) {
        if (covered.has(fl.name) || fl.annotations.some((a) => ['One', 'Many', 'Computed'].includes(a))) continue;
        add('E0503', `\`${el}.${fl.name}\` hech qaysi ustunga bog'lanmagan: so'rovdan keyin \`map { ${fl.name} = ...; }\` yozing`, ...at);
    }
    for (const it of items.filter((x) => x.kind === 'alias')) {
        if (!used.has(it.name)) add('E0504', `\`${it.name}\` ustuni hech qaysi field'ga bog'lanmagan: \`map { }\` blokida ishlating yoki olib tashlang`, ...at);
    }
}

/** UseCase `run` amali chaqiradigan yozish amallari (E0306). */
function countWrites(f, run, ctx) {
    const masked = f.masked;
    const starts = lineStarts(masked);
    const from = starts[run.line];
    const nextMethod = f.methods.filter((x) => x.line > run.line).sort((a, b) => a.line - b.line)[0];
    const to = nextMethod ? starts[nextMethod.line] : masked.length;
    const body = masked.slice(from, to);
    const loops = [];
    for (const lp of body.matchAll(/\b(for|while)\s*\(/g)) {
        const open = body.indexOf('{', lp.index);
        if (open < 0) continue;
        let dd = 0, e = open;
        for (; e < body.length; e++) { if (body[e] === '{') dd++; else if (body[e] === '}' && --dd === 0) break; }
        loops.push([open, e]);
    }
    const calls = [];
    let count = 0;
    for (const c of body.matchAll(/\b([a-z]\w*)\.([a-z]\w*)\s*\(/g)) {
        const inj = f.injects.find((i) => i.field === c[1]);
        if (!inj || ctx.roleOf(inj.type) !== 'Repository') continue;
        if (!isWriteOp(inj.type, c[2], ctx)) continue;
        const inLoop = loops.some(([a, b]) => c.index > a && c.index < b) || /->/.test(body.slice(body.lastIndexOf('\n', c.index), c.index));
        count += inLoop ? 2 : 1;
        calls.push(`${c[1]}.${c[2]}${inLoop ? ' (siklda)' : ''}`);
    }
    return { count, calls };
}

const CRUD_WRITES = new Set(['insert', 'insertAll', 'update', 'deleteById']);
/** Repository amali bazaga yozadimi: @Expose qilingan mapper amali yoki qo'lda yozilgan amal ichidagi yozish. */
function isWriteOp(repoName, method, ctx, seen = new Set()) {
    const key = `${repoName}.${method}`;
    if (seen.has(key)) return false;
    seen.add(key);
    const repo = ctx.declOf(repoName);
    if (!repo) return false;
    const rf = repo.file;
    for (const inj of rf.injects) {
        const exp = inj.exposes.find((x) => x.name === method);
        if (exp && ctx.roleOf(inj.type) === 'Mapper') return mapperWrites(inj.type, exp.source, ctx);
    }
    const mm = rf.methods.find((x) => x.name === method);
    if (!mm) return false;
    const starts = lineStarts(rf.masked);
    const next = rf.methods.filter((x) => x.line > mm.line).sort((a, b) => a.line - b.line)[0];
    const body = rf.masked.slice(starts[mm.line], next ? starts[next.line] : rf.masked.length);
    for (const c of body.matchAll(/\b([a-z]\w*)\.([a-z]\w*)\s*\(/g)) {
        const inj = rf.injects.find((i) => i.field === c[1]);
        if (inj && ctx.roleOf(inj.type) === 'Mapper' && mapperWrites(inj.type, c[2], ctx)) return true;
    }
    for (const c of body.matchAll(/(?<![.\w])([a-z]\w*)\s*\(/g)) {
        if (c[1] !== method && rf.methods.some((x) => x.name === c[1]) && isWriteOp(repoName, c[1], ctx, seen)) return true;
    }
    return false;
}

function mapperWrites(mapperName, method, ctx) {
    const m = ctx.declOf(mapperName);
    if (!m) return false;
    const mt = m.file.methods.find((x) => x.name === method);
    if (mt) return ['insert', 'update', 'delete'].includes(mt.sqlKind);
    return CRUD_WRITES.has(method);
}

// ---------------------------------------------------------------------------
// v0.2 yordamchilari: enum qiymatlari, ustun tekshiruvi, nomdan so'rov
// ---------------------------------------------------------------------------

const BUILTIN_ENUMS = new Map([['Weekday', ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY']]]);

/** Loyihadagi barcha enum'lar: nom -> qiymatlar (e'lon tartibida). */
function enumValuesOf(files) {
    const out = new Map(BUILTIN_ENUMS);
    for (const f of files.values()) {
        for (const d of f.decls.filter((x) => x.kind === 'enum')) {
            out.set(d.name, f.enumValues.filter((v) => v.owner === d.name).map((v) => v.name));
        }
    }
    return out;
}

/** `.bekdb` matnlari va `bek.lock`'dan baza ro'yxati. */
function loadDb(schemaTexts, lockText) {
    const tables = new Map();
    for (const [rel, text] of schemaTexts) {
        const loc = S.locate(rel);
        const parsed = S.parseSchema(text, rel);
        tables.set(loc ? loc.key : rel, { rel, loc, parsed });
    }
    return { tables, lock: lockText == null ? null : S.parseLock(lockText) };
}

/** Har bir jadvalning hozirgi hashi (bek.lock'ni yozish uchun). */
function tableHashes(db, files) {
    const enumValues = enumValuesOf(files);
    const out = new Map();
    for (const [key, t] of db.tables) {
        if (t.loc && !t.parsed.errors.length) out.set(key, S.hashOf(S.canonical(t.parsed, t.loc.schema, enumValues)));
    }
    return out;
}

/** Nomdan yasaladigan so'rovni tekshiradi; xato bo'lsa matn qaytaradi (E0523). */
function checkDerived(mt, modelFields, model) {
    const m = mt.name.match(/^(findAll|find|exists|count|delete)By([A-Z]\w*?)(?:OrderBy([A-Z]\w*?)(Desc|Asc)?)?$/);
    if (!m) return `Tanasiz amal nomi \`findBy\`, \`findAllBy\`, \`existsBy\`, \`countBy\` yoki \`deleteBy\` bilan boshlanishi kerak; aks holda \`sql { }\` yozing`;
    const lower = (s) => s[0].toLowerCase() + s.slice(1);
    const conds = m[2].split(/And(?=[A-Z])/).map(lower);
    for (const c of conds) {
        if (!modelFields.has(c)) return `\`${model}\` modelida \`${c}\` field'i yo'q`;
    }
    if (m[3] && !modelFields.has(lower(m[3]))) return `Saralash uchun \`${model}\` modelida \`${lower(m[3])}\` field'i yo'q`;
    const params = (mt.params || []).filter((p) => p.type !== 'PageRequest');
    if (params.length !== conds.length) return `Nomda ${conds.length} ta shart (${conds.join(', ')}), parametrlar esa ${params.length} ta`;
    return null;
}

/** GROUP BY'siz agregat so'rov doim bitta qator qaytaradi (count, sum, avg, min, max). */
function isAggregate(sql) {
    const s = sql.replace(/\s+/g, ' ').toLowerCase();
    return /\b(count|sum|avg|min|max)\s*\(/.test(s) && !/\bgroup by\b/.test(s) && !/\blimit\b/.test(s)
        && !/select\s+[a-z_]+\.\*/.test(s) && !/select\s+\*/.test(s);
}

/**
 * Matndagi barcha annotation'larning (`@Nom`) o'rni. Izoh, matn va `sql { }` ichidagilar hisobga olinmaydi.
 * @returns {Array<{offset: number, length: number}>}
 */
function annotationRanges(text) {
    const masked = mask(text);
    const out = [];
    for (const m of masked.matchAll(/@[A-Za-z_]\w*/g)) out.push({ offset: m.index, length: m[0].length });
    return out;
}

// ---------------------------------------------------------------------------
// Import'lar
// ---------------------------------------------------------------------------

/**
 * Fayl qaysi "import makoni"ga tegishli: feature nomi, `core` yoki ildiz uchun ''.
 * Testlar o'zi sinayotgan feature'ga tegishli: test/feature/finance/... -> finance.
 */
function ownFeature(relPath) {
    return featureOf(relPath);
}

/**
 * Fayl uchun import holati.
 * @param {object} file  parseFile natijasi
 * @param {(name: string) => string|null} featureOfName  e'lon qaysi feature'da (yo'q bo'lsa null)
 */
function planImports(file, featureOfName) {
    const own = ownFeature(file.relPath);
    const plan = { own, missing: [], unused: [], sameFeature: [], wrongFeature: [], unknown: [], duplicate: [], malformed: [], wanted: [] };
    const seen = new Set();
    for (const imp of file.imports) {
        if (imp.malformed) { plan.malformed.push(imp); continue; }
        const key = `${imp.feature}.${imp.name}`;
        if (seen.has(key)) { plan.duplicate.push(imp); continue; }
        seen.add(key);
        const actual = featureOfName(imp.name);
        if (actual === null) plan.unknown.push(imp);
        else if (actual !== imp.feature) plan.wrongFeature.push({ ...imp, actual });
        else if (actual === own) plan.sameFeature.push(imp);
        else if (!file.usedTypes.has(imp.name)) plan.unused.push(imp);
    }
    const imported = new Set(file.imports.filter((i) => !i.malformed).map((i) => i.name));
    for (const [name, at] of file.usedTypes) {
        const feature = featureOfName(name);
        if (!feature || feature === own) continue;      // tayyor tip, o'z feature'i yoki ildizdagi e'lon
        plan.wanted.push({ feature, name });
        if (!imported.has(name)) plan.missing.push({ feature, name, ...at });
    }
    return plan;
}

/** Import'larni tartiblash: avval `core`, keyin feature'lar alifbo bo'yicha, ichida tip nomi bo'yicha. */
function sortImports(list) {
    return [...list].sort((a, b) => {
        const fa = a.feature === 'core' ? '' : a.feature, fb = b.feature === 'core' ? '' : b.feature;
        return fa.localeCompare(fb) || a.name.localeCompare(b.name);
    });
}

/**
 * Optimize Imports: keraksizlarni olib tashlaydi, yetishmaganlarni qo'shadi, tartiblaydi.
 * Natija — qatorlar oralig'ini almashtirish: [startLine, endLine) -> newText.
 * O'zgarish bo'lmasa null.
 * @param {{addOnly?: boolean}} opts  addOnly: faqat yetishmaganlarni qo'shish (yozish paytida)
 */
function organizeImports(text, file, featureOfName, opts = {}) {
    const plan = planImports(file, featureOfName);
    const lines = text.split(/\r?\n/);
    const eol = text.includes('\r\n') ? '\r\n' : '\n';
    const existing = file.imports.filter((i) => !i.malformed);

    let keep;
    if (opts.add) {
        // Aynan berilgan import'larni qo'shish (Alt+Enter → "Import user.User")
        const fresh = opts.add.filter((a) => !existing.some((e) => e.feature === a.feature && e.name === a.name));
        if (!fresh.length) return null;
        keep = [...existing.map(({ feature, name }) => ({ feature, name })), ...fresh];
    } else if (opts.addOnly) {
        if (!plan.missing.length) return null;
        keep = [...existing.map(({ feature, name }) => ({ feature, name })), ...plan.missing.map(({ feature, name }) => ({ feature, name }))];
    } else {
        keep = plan.wanted;
    }
    const unique = new Map(keep.map((k) => [`${k.feature}.${k.name}`, k]));
    const block = sortImports([...unique.values()]).map((i) => `import ${i.feature}.${i.name};`);

    if (file.imports.length) {
        const start = Math.min(...file.imports.map((i) => i.line));
        let end = Math.max(...file.imports.map((i) => i.line)) + 1;
        if (block.length === 0) {
            while (end < lines.length && lines[end].trim() === '') end++;   // bo'sh qolgan joyni ham olamiz
            return { startLine: start, endLine: end, newText: '' };
        }
        const current = lines.slice(start, end).join(eol);
        const next = block.join(eol);
        return current === next ? null : { startLine: start, endLine: end, newText: next + eol };
    }
    if (block.length === 0) return null;
    return { startLine: 0, endLine: 0, newText: block.join(eol) + eol + eol };
}

/** Matnga organizeImports natijasini qo'llaydi (skriptlar va testlar uchun). */
function applyImportEdit(text, edit) {
    if (!edit) return text;
    const eol = text.includes('\r\n') ? '\r\n' : '\n';
    const lines = text.split(/\r?\n/);
    const before = lines.slice(0, edit.startLine).join(eol);
    const after = lines.slice(edit.endLine).join(eol);
    return (edit.startLine > 0 ? before + eol : '') + edit.newText + after;
}

module.exports = {
    ownFeature, planImports, organizeImports, applyImportEdit, sortImports,
    loadDb, tableHashes, enumValuesOf, BUILTIN_ENUMS,
    ROLES, INJECT_RULES, ANNOTATIONS, MODULES, BUILTIN_ERRORS, BUILTIN_TYPES, PRIMITIVES, KEYWORDS, OLD_TYPES,
    kebab, mask, parseFile, diagnose, featureOf, annotationRanges,
    projectContext, selectItems, REMOVED, joinPath,
};
