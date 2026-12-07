# BekLang — VS Code kengaytmasi

<img src="icons/icon.png" width="96" align="right" alt="BekLang logosi">

`.bek` kod va `.bekdb` jadval fayllari uchun to'liq qo'llab-quvvatlash (BekLang v0.3).

## Imkoniyatlar

- **Sintaksis ranglari** — annotation'lar, `data`/`unit`/`enum`/`error`/`event`, `internal`, `emit`,
  `or`/`as`/`with`/`new`, tiplar (`Long`, `String`, `Duration`, `File`, `List<T>` …), tayyor modullar
  (`log`, `time`, `hash`, `storage`…), davomiyliklar (`5s`, `1m`), enum qiymatlari, `"Salom, {user.name}"`
  ichidagi interpolatsiya, `///` hujjat izohlari, kirish adapteri bog'lanishlari (`get -> GetUser;`),
  jadval map'i (`map public.users { … }`), test so'zlari (`given`, `expect`, `verify`).
  Annotation'lar istalgan mavzuda sariq (`#E5C07B`, yorug' mavzularda `#A67C00`). O'zgartirish uchun `settings.json`:
  ```json
  "workbench.colorCustomizations": { "beklang.annotationForeground": "#FFCC00" }
  ```
- **SQL bloklari** — `sql { }` ichi SQL sifatida ranglanadi; `:param`, `:f.status?`, `%:q%` va `#if / #else` alohida ajraladi;
  so'rovdan keyingi `} map { roleName = role_name; }` bloki ham.
- **Baza sxemasi (`.bekdb`)** — `database/<ulanish>/<sxema>/<jadval>.bekdb` fayllari o'z ranglari va ikonkasi bilan:
  - har jadvalning kanonik ko'rinishi va SHA-256 hashi hisoblanadi va `bek.lock` bilan solishtiriladi (E1001);
    cheklovdagi `-> ErrorNomi` hashga kirmaydi;
  - `unique -> EmailTaken`, `references ... -> RoleNotFound`, `on delete restrict -> RoleInUse`, `check (...) -> X`:
    error mavjudligi tekshiriladi (E1008);
  - ro'yxatdan o'tmagan jadval — mapper SQL'i, `map` bloki, `references` (E1003);
  - `Ctrl+Click`: SQL'dagi `FROM users` va `map public.users` → `users.bekdb`; `map` ichidagi ustun → ustun qatori;
    `.bekdb` ichida `references public.users` → jadval fayli, `enum(UserRole)` → enum; hover jadval ustunlarini ko'rsatadi.
- **Jadval map'i — ustun ↔ field faqat qo'lda** (nom bo'yicha avtomatik moslash yo'q):
  - har field aniq bir marta bog'lanadi, ustun mavjud, tip va `NULL` mos (E0503, E0505, E0506, E0507, E1004);
  - `not null` va standart qiymatsiz ustun map'da bo'lishi shart (E1004);
  - `Alt+Enter` — *Jadval map'iga yetishmagan qatorlarni qo'shish*;
  - so'rov natijasi: `*` jadval map'i bo'yicha yoyiladi, qolgan har ustun `} map { }` blokida bog'lanadi; bog'lanmagan
    field (E0503), ishlatilmagan ustun (E0504), noma'lum ustun (E0502);
  - DbModel field'iga hover — qaysi ustundan kelgani (`← public.users.full_name`).
- **Kirish adapterlari** — Controller, Job, Listener: `nom -> UseCase;`
  - har `run` parametri qayerdan olinishi hisoblanadi: yo'l, so'rov satri, tana, joriy foydalanuvchi; hover jadval
    ko'rinishida ko'rsatadi (`bek routes --params` kabi);
  - yo'ldagi `{nom}` uchun `run` parametri yo'q (E0702), manba aniqlanmadi yoki tanaga ikki model (E0703),
    takroriy yo'l (E0701), Job/Listener'ning usecase'i noto'g'ri imzoda (E0704), `@On` hodisa emas (E0307);
  - `Ctrl+Click` bog'lanish nomida → usecase'ning `run` amali; `-> ` dan keyin avtoto'ldirish shu feature'ning usecase'larini beradi.
- **BekLang paneli**
  - *Loyiha*: `Main.bek`, `core`, har bir feature → rol papkalari (adapterlardan ichkariga tartibda) → e'lonlar; `database`.
  - *Yo'llar*: barcha controller bog'lanishlaridan yig'ilgan `METHOD /yo'l` ro'yxati, usecase va kirish talabi bilan.
- **Avtomatik import (IntelliJ IDEA kabi)** — BekLang'da nomlar yagona, shuning uchun import doim bir ma'noli:
  - avtoto'ldirishda boshqa feature'dagi tip tanlansa, `import user.User;` o'zi qo'shiladi;
  - yozish yoki joylashtirish paytida yetishmagan import'lar o'zi qo'shiladi — `beklang.imports.addOnTheFly`;
  - `Alt+Enter` / `Ctrl+.`: *Import `feature.Tip`*, *Barcha yetishmagan import'larni qo'shish*, *Keraksiz import'larni olib tashlash*;
  - **Optimize Imports** — `Ctrl+Alt+O` (yoki `Shift+Alt+O`); saqlashda — `beklang.imports.optimizeOnSave`.
- **Navigatsiya (`Ctrl+Click` / `F12`)** — tip, unit, enum, annotation; amal chaqiruvi aynan o'sha unit'ning amaliga
  (`@Expose` orqali mapper'ning SQL amaliga yoki `@Crud`'ga); zanjirlar, `var`, `for`, lambda, `from` merosi; data literal
  va `with { }` ichidagi field; enum qiymati; annotation argumentlari; SQL parametrlari; `map` bloklari; lokal
  o'zgaruvchilar; Find Usages (`Shift+F12`) va highlight.
- **Hover** — e'lon sarlavhasi va `///` izohi, annotation'lar va kalit so'zlar izohi, amal imzosi, bog'lanish yo'li.
- **Qoidalar tekshiruvi** (yozish paytida, Problems panelida):

  | Kod | Nima tekshiriladi |
  | --- | --- |
  | E0101 | Noma'lum annotation; v0.3'da olib tashlanganlari (`@Id`/`@Generated`/`@CreatedAt`/`@Unique`/`@Column`/`@Select`/`@Insert`/`@Update`, mapper'dagi `@Delete`, `@TestOf`) — nima yozilishi bilan |
  | E0102 · E0103 · E0104 | Faylda bitta e'lon (`Errors.bek`, `Enums.bek`, `Events.bek` bundan mustasno); fayl nomi; rol papkasi |
  | E0105 | Nom qoidalari (`Request`/`Response`, `Controller`, `Jobs`, `Listeners`, `Client`…), UseCase'da bitta ochiq `run`, `@Partial` faqat Request'da |
  | E0106 · E0107 · E0108 · E0109 | Nom takrori; import'lar |
  | E0110 | Boshqa feature'ning `internal` e'loni ishlatilgan |
  | E0205 | Eski kichik harfli tip nomi (`Ctrl+.` bilan tuzatiladi) |
  | E0301 | Qatlam qoidasi: kim nimani `@Inject` qila oladi; boshqa feature'ning mapper/client'i; adapter boshqa feature usecase'iga bog'langan |
  | E0303 | Controller/Job/Listener'da tana yoki `@Inject` |
  | E0304 · E0305 | `@Transactional` faqat usecase'da; unit'da faqat `@Inject` field'lar |
  | E0306 | Usecase ikki yoki undan ko'p yozish amalini (siklda — har doim) `@Transactional`'siz chaqiradi |
  | E0307 | `emit` faqat UseCase/Service'da, faqat `event`; `event` parametrlari oddiy tip |
  | E0401 · E0402 | DbModel/Model/ClientModel usecase chegarasidan chiqmaydi; ClientModel faqat Client va Repository'da |
  | E0501–E0507 | Map qatori shakli, ustun bog'lanishi, tip va `NULL` |
  | E0522 · E0523 | Bitta qatorli `SELECT` va `notFound`; nomdan yasaladigan so'rov |
  | E0524 | `UPDATE` `@UpdatedAt` ustunini yozmagan yoki `@Version`'ni oshirmagan |
  | E0530 · E0531 | `@SoftDelete` jadvali filtrsiz o'qilgan; unga `DELETE` |
  | E0610 · E0611 | `@Throws`; `error` e'loni joyi va shakli |
  | E0701–E0704 | Yo'llar, parametr manbalari, Job va Listener imzosi |
  | E0804 | `@Roles` qiymati Principal'ning `@Role` enum'ida yo'q yoki qo'shtirnoqda |
  | E1001 · E1003 · E1004 · E1005 · E1006 · E1008 | Baza: hash, ro'yxat, jadval map'i, jadval fayli, enum, cheklov error'i |

  Holat satrida `✓ BekLang` yoki xatolar soni ko'rinadi.
- **Snippetlar** — `usecase`, `controller`, `get`/`post`/`patch`/`delete`, `route`, `job`, `listener`, `event`, `emit`,
  `repository`, `mapper`, `map`, `select`, `selectmap`, `search`, `update`, `client`, `dbmodel`, `model`, `request`,
  `partial`, `response`, `error`, `enum`, `filter`, `orthrow`, `match`, `test`; `.bekdb` uchun `table`, `col`, `fk`,
  `uniquecol`, `unique`, `enum`, `index`, `deleted`.
- **Buyruqlar** (`Ctrl+Shift+P` → BekLang) — *Yangi e'lon* (`bek gen` kabi: rol, nom, feature tanlanadi; Controller, Job,
  Listener, Client, Model, ClientModel, Event ham), `bek run` (`Ctrl+F5`), `bek dev`, `bek check`, `bek test`, `bek fmt`, `bek routes`.

## O'rnatish

```bash
npm run package                          # beklang-0.5.0.vsix yasaladi
code --install-extension beklang-0.5.0.vsix
```

Yoki ishlab chiqish rejimida: bu papkani VS Code'da ochib `F5` bosing.

## Ishlab chiqish

```bash
npm install
npm test            # tahlilchi, grammatika (vscode-textmate bilan), yo'llar paneli va uchidan-uchiga testlar
npm run logo        # icons/*.svg ni qayta yasash
```

| Fayl | Vazifasi |
| --- | --- |
| `syntaxes/beklang.tmLanguage.json` | TextMate grammatikasi |
| `language-configuration.json` | Izohlar, qavslar, avto-yopish, `///` davomi |
| `snippets/beklang.code-snippets` | Snippetlar |
| `src/analyzer.js` | Fayl tahlili va qoidalar (VS Code'ga bog'liq emas) |
| `src/extension.js` | Indeks, provayderlar, buyruqlar |
| `src/views.js` | Loyiha va yo'llar paneli |
| `src/schema.js` | `.bekdb` o'qish, `-> Error`, kanonik ko'rinish, hash, `bek.lock` |
| `src/resolver.js` | Navigatsiya: ifoda tiplari, `?.`, jadvallar, `map` bloklari, bog'lanishlar |
| `src/imports.js` | Avtomatik import, Optimize Imports |
| `scripts/make-logo.js` | Logo geometriyasi |
