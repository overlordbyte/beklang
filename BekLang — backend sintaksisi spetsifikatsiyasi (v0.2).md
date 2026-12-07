# BekLang — backend sintaksisi spetsifikatsiyasi (v0.2)

Dec 3, 2026 · @Abduraxmon

## 1. Bir qarashda

BekLang'da faqat ikkita qurilish bloki bor: `data` (faqat ma'lumot, amalsiz) va `unit` (faqat amal, holatsiz). Ularning rolini annotation belgilaydi, qatlam qoidalarini esa kompilyator majburlaydi.

Shu sababli til na OOP, na funksional. Class, meros, `this`, konstruktor yo'q. Funksiyani o'zgaruvchiga solish, currying, monad ham yo'q. Sintaksis C oilasidan: `{ }`, majburiy `;`, tip nomdan oldin.

```
@UseCase
unit GetUser {
    @Inject UserRepository users;

    UserResponse run(Long id) {
        User user = users.get(id);          // topilmasa — UserNotFound(id)
        return user as UserResponse;
    }
}
```

Shu sakkiz qatorda tilning beshta asosiy g'oyasi ko'rinadi:

- `unit` + `@UseCase` — rol annotation'da, kalit so'z neytral.
- `@Inject` — bog'liqlik annotation orqali ulanadi, `new` yozilmaydi.
- `users.get(id)` — bu amalni `@Crud` yozib bergan; `User` modelida `notFound = UserNotFound` turgani uchun qator topilmasa error o'zi chiqadi.
- `@Throws` yo'q — usecase qaysi errorlarni chiqarishini kompilyator o'zi hisoblaydi va `bek docs`ga chiqaradi.
- `as UserResponse` — DB modelidan API modeliga o'tish; `@Secret` field (`password`) hech qachon o'tmaydi.

### Asosiy qarorlar

| Mavzu | BekLang qarori | G'oya manbai |
| --- | --- | --- |
| Qurilish bloki | `data` + `unit` + rol annotation'i | BekLang'ning o'zi |
| Ko'rinish | `{ }`, majburiy `;`, tip nomdan oldin, probel ahamiyatsiz, `$` yo'q | Java |
| Null | `@Optional` bo'lmagan qiymat hech qachon null emas; `or` va `?.` bilan yechiladi | Kotlin, TypeScript |
| Ifodalar | `if` va `match` qiymat qaytaradi; kutilgan tip enum bo'lsa qiymat nomi yolg'iz yoziladi (`PAID`) | Kotlin `when`, Swift |
| Modellar | `@DbModel` va `@ApiModel` majburan alohida; `from / pick / omit` bilan bir qatorda yasaladi; bog'lanishlar `@One` / `@Many` bilan modelning o'zida | TypeScript (`Pick`, `Omit`) |
| Baza sxemasi | Har jadval `database/<ulanish>/<sxema>/<jadval>.bekdb` faylida ro'yxatdan o'tadi; hash `bek.lock`'da, kompilyatsiyada va ishga tushishda haqiqiy baza bilan solishtiriladi; ro'yxatda yo'q jadvalni ishlatib bo'lmaydi | Prisma, Atlas, sqlx (offline) |
| SQL | ORM yo'q; `sql { }` bloki, `:param?` ixtiyoriy shart; `@Crud`, nomdan yasaladigan so'rovlar (`findAllByStatus`) va pagination | MyBatis, Spring Data, Laravel Eloquent |
| Validatsiya | ApiModel field'i ustidagi annotation; controller'gacha tekshiriladi | Spring Validation, Laravel FormRequest |
| Dependency injection | `@Inject`; kompilyatsiya vaqtida ulanadi, reflection yo'q | Spring (g'oya) |
| Errorlar | Bir qatorli `error` e'loni, feature'ning `Errors.bek` faylida; chiqadigan errorlarni kompilyator o'zi hisoblaydi; HTTP javobga avtomatik aylanadi | Kotlin, NestJS |
| Ruxsatlar | Uch yo'l: `@Roles` annotation'i, `@Rbac` bilan ulanadigan tayyor modul, o'z koding; modulda har endpoint o'zi ruxsat bo'ladi | Spring Security, Django ruxsatlari |
| Parallel ishlash | `async / await` yo'q; har so'rov yengil task | Go |
| Asbob | hammasi bitta `bek` buyrug'ida | Cargo, Laravel Artisan |
| Arxitektura | Clean Architecture qatlamlari kompilyator qoidasi: Controller → UseCase → Repository → Mapper → baza | Clean Architecture, ArchUnit |
| Qat'iylik | papka, fayl nomi, qatlam bog'liqligi, ro'yxatdan o'tmagan jadval — kompilyatsiya xatosi | BekLang'ning o'zi |

### Beshta tamoyil

1. **Sintaksisda bitta yozilish.** Bir narsani ikki xil yozish mumkin bo'lgan joyda til bittasini tanlab qo'ygan.
2. **Yashirin sehr yo'q.** Avtomatik bajariladigan har narsa annotation'da ko'rinib turadi.
3. **Xato ishga tushishdan oldin ushlanadi.** Null, noto'g'ri qatlam, yetishmayotgan field, SQL'dagi noma'lum ustun — hammasi kompilyatsiya xatosi.
4. **Tayyor yechim majburiy emas.** `@Crud`, `@Rbac` kabi tayyor modullar bitta annotation bilan ulanadi, lekin har birining qo'lda yoziladigan yo'li doim ochiq.
5. **Kam va chiroyli kod.** Takrorlanadigan narsani til o'zi yozadi: `get`/`require` amallari, error'lar ro'yxati, "topilmadi" tekshiruvi, oddiy so'rovlar. Dasturchi faqat biznes qoidani yozadi.

## 2. `bek` buyrug'i

Butun ish jarayoni bitta `bek` buyrug'idan o'tadi: loyiha yaratish, paket, ishga tushirish, debug, build. Boshqa asbob o'rnatish kerak emas.

| Buyruq | Nima qiladi |
| --- | --- |
| `bek new shop-api` | Yangi loyiha: to'liq papka tuzilmasi, `Main.bek`, `bek.toml` |
| `bek gen feature user` | `feature/user/` va uning rol papkalarini yaratadi |
| `bek gen usecase user/CreateUser` | Bitta usecase fayli: to'g'ri papkada, to'g'ri nom bilan |
| `bek gen crud user` | `User` DbModel'i asosida ApiModel, mapper, repository, beshta usecase va controller yozib beradi |
| `bek add jwt` · `bek remove jwt` | Paket qo'shish yoki o'chirish (`bek.toml` va `bek.lock` yangilanadi) |
| `bek eject rbac` | Paket kodini loyihaga oddiy BekLang kodi qilib ko'chirish |
| `bek install` | `bek.lock` bo'yicha barcha paketlarni o'rnatish |
| `bek run` | Loyihani ishga tushirish; `bek run Main.bek` ham ishlaydi |
| `bek dev` | Kuzatuv rejimi: fayl o'zgarsa qayta yuklaydi, xatoni va har bir SQL'ni terminalga chiqaradi |
| `bek debug` | Debugger bilan ishga tushirish: breakpoint, qadamlab yurish |
| `bek check` | Build qilmasdan barcha qoidalarni tekshirish (CI uchun) |
| `bek build` | `target/` ichiga bitta bajariladigan fayl |
| `bek test` | `test/` ichidagi testlarni yurgizish |
| `bek fmt` | Kodni yagona uslubga keltirish, import'larni tartiblash va keraksizlarini o'chirish; sozlamasi yo'q |
| `bek routes` | Barcha endpointlar: metod, yo'l, kirish talabi |
| `bek docs` | Koddan OpenAPI hujjati |
| `bek sql UserMapper.search` | Mapper amalining yakuniy SQL'i va har ustun qaysi field'ga tushishi |
| `bek db diff` | `database/` dagi jadval fayllari bilan haqiqiy baza orasidagi farq va uni tuzatadigan SQL |
| `bek db apply` | Farqni tasdiqlab bazaga qo'llash va `bek.lock`'dagi hashlarni yangilash |
| `bek db lock` | Bazani tekshirib, mos bo'lsa hashlarni `bek.lock`'ga yozish |
| `bek db pull public.roles` | Mavjud jadvaldan `.bekdb` fayl va `@DbModel` yozib berish |
| `bek db sql` · `bek db seed` | Barcha jadvallar uchun `CREATE TABLE`; `seed.sql`'ni yurgizish |
| `bek throws CreateUser` | Usecase chiqarishi mumkin bo'lgan errorlar va har biri qayerdan kelishi |
| `bek rbac schema` · `bek rbac sync` | RBAC jadval fayllarini yozish; ruxsat nomi o'zgarganda katalogni va bazani moslash |
| `bek explain E0301` | Xato kodining to'liq izohi va tuzatish namunasi |

`bek gen` yozgan narsa oddiy BekLang kodi: keyin o'zing tahrirlaysan. Til o'zi yozadigan SQL faqat annotation so'ragan yoki nomdan yasaladigan joyda bo'ladi (`@Crud`, `@With`, `@Rbac`, `findAllByStatus`), va `bek sql` uni har doim ko'rsatib beradi.

### `bek.toml` — loyiha manifesti

```toml
[project]
name    = "shop-api"
version = "0.1.0"
bek     = "0.2"

[dependencies]
jwt   = "1.2"
redis = "0.9"
```

### `env/` — sozlama qiymatlari

`env/default.toml` asos, `env/dev.toml` va `env/prod.toml` uni ustidan yozadi. Tanlash: `bek run --env prod`. Maxfiy qiymat faylga yozilmaydi, muhit o'zgaruvchisidan olinadi.

```toml
# env/default.toml
[server]
port = 8080

[database.main]
url      = "postgres://localhost:5432/shop"
user     = "shop"
password = "${DB_PASSWORD}"
pool     = 10

[page]
defaultSize = 20
maxSize     = 100
```

## 3. Loyiha tuzilmasi

Uchta qoida hamma narsani belgilaydi, va uchalasi ham kompilyatsiya xatosi darajasida majburiy:

1. **Bitta fayl — bitta e'lon.** Faylda bitta `data` yoki bitta `unit` bo'ladi. Istisno — feature ildizidagi ikki fayl: `Errors.bek` (shu feature'ning barcha `error`'lari) va `Enums.bek` (barcha `enum`'lari). Ularning har biri bir qator, alohida faylda turishi faqat shovqin.
2. **Papka nomi — rol nomi.** `@Mapper` faqat `mapper/` ichida, `@ApiModel` faqat `apimodel/` ichida turadi.
3. **Fayl nomi — e'lon nomi.** Fayl nomi aynan e'lon nomi bilan bir xil, PascalCase'da: `CreateUserRequest` e'loni `CreateUserRequest.bek` faylida bo'ladi. `create-user-request.bek` yoki `createUserRequest.bek` — xato E0103. Papka nomlari esa kichik harfda qoladi: `feature/order-item/usecase/`.

```
shop-api/
├── bek.toml                 # manifest
├── bek.lock                 # paket versiyalari va jadval hashlari
├── Main.bek                 # @App — kirish nuqtasi
├── env/                     # sozlama qiymatlari (.toml)
├── database/                # ro'yxatdan o'tgan jadvallar (7-bo'lim)
│   └── main/                # ulanish nomi
│       ├── public/          # PostgreSQL sxemasi
│       │   ├── users.bekdb
│       │   └── orders.bekdb
│       └── seed.sql
├── core/                    # barcha feature'lar uchun umumiy kod
│   ├── Enums.bek
│   ├── Errors.bek           # umumiy error'lar
│   ├── annotation/          # o'zing yasagan annotation'lar
│   ├── config/              # @Config
│   ├── filter/              # @Filter: CorsFilter.bek, AuthFilter.bek
│   ├── principal/           # @Principal: AuthUser.bek
│   └── service/             # umumiy @Service'lar
├── feature/
│   └── user/
│       ├── Enums.bek        # enum UserStatus { ACTIVE, BLOCKED }
│       ├── Errors.bek       # error UserNotFound(Long id) = 404 "...";
│       ├── apimodel/        # @ApiModel
│       │   ├── CreateUserRequest.bek
│       │   ├── UpdateUserRequest.bek
│       │   ├── UserFilterRequest.bek
│       │   ├── UserDetailResponse.bek
│       │   └── UserResponse.bek
│       ├── controller/      # @Controller
│       │   └── UserController.bek
│       ├── dbmodel/         # @DbModel
│       │   ├── User.bek
│       │   └── UserWithRole.bek
│       ├── mapper/          # @Mapper
│       │   └── UserMapper.bek
│       ├── repository/      # @Repository
│       │   └── UserRepository.bek
│       ├── service/         # @Service (kerak bo'lsa)
│       └── usecase/         # @UseCase — har amal alohida fayl
│           ├── CreateUser.bek
│           ├── DeleteUser.bek
│           ├── GetUser.bek
│           ├── ListUsers.bek
│           └── UpdateUser.bek
├── test/                    # feature/ tuzilmasini takrorlaydi
└── target/                  # build natijasi
```

Ildizda va `feature/<nom>/` ichida ro'yxatdan tashqari papka yoki fayl bo'lsa, loyiha kompilyatsiya bo'lmaydi.

### Nomlash qoidalari

| Rol | Kalit so'z | Papka | Nom qoidasi | Misol |
| --- | --- | --- | --- | --- |
| `@DbModel` | `data` | `dbmodel/` | ot, qo'shimchasiz | `User`, `UserWithRole` |
| `@ApiModel` | `data` | `apimodel/` | `Request` yoki `Response` bilan tugaydi | `CreateUserRequest`, `UserResponse` |
| — | `error` | `Errors.bek` (feature ildizi) | nima bo'lganini aytadi | `UserNotFound`, `EmailTaken` |
| `@Config` | `data` | `core/config/` | `Config` bilan tugaydi | `DbConfig` |
| `@Principal` | `data` | `core/principal/` | loyihada bitta | `AuthUser` |
| `@Mapper` | `unit` | `mapper/` | `Mapper` bilan tugaydi | `UserMapper` |
| `@Repository` | `unit` | `repository/` | `Repository` bilan tugaydi | `UserRepository` |
| `@UseCase` | `unit` | `usecase/` | fe'l + ot, qo'shimchasiz | `CreateUser`, `ListUsers` |
| `@Service` | `unit` | `service/` | `Service` bilan tugaydi | `PriceService` |
| `@Controller` | `unit` | `controller/` | `Controller` bilan tugaydi | `UserController` |
| `@Filter` | `unit` | `core/filter/` | `Filter` bilan tugaydi | `AuthFilter` |
| `@App` | `unit` | `Main.bek` | loyihada bitta | `Main` |
| — | `enum` | `Enums.bek` (feature ildizi) | ot | `UserStatus` |

Loyiha ichida barcha nomlar yagona: `UserResponse` degan nom butun loyihada bitta narsani bildiradi. Shuning uchun `export` degan tushuncha yo'q, `import` esa faqat feature'lar orasidagi bog'liqlikni ko'rsatadi.

### Import

```
import core.AuthUser;
import academic-year.Term;
import student.StudentRepository;

@UseCase
unit AddGrade { ... }
```

- Shakli bitta: `import <feature>.<Tip>;` — feature papkasining nomi va tip nomi. Rol papkasi (`dbmodel/`, `usecase/`) va fayl (`Errors.bek`) yozilmaydi: nom feature ichida yagona. `core/` dagi e'lonlar `core.` bilan olinadi.
- **O'z feature'i ichidagi tiplar import qilinmaydi.** Import faqat boshqa feature'dan va `core`'dan olinadigan tiplar uchun. `core` ichidagi fayllar bir-birini importsiz ko'radi.
- Har tip alohida qatorda. `*` (hammasi), guruhlash (`user.{A, B}`) va boshqa nom berish (`as`) yo'q — bir narsani bir xil yozish.
- Import'lar fayl boshida, e'londan oldin turadi. Tartibi: avval `core`, keyin feature'lar alifbo bo'yicha, ichida tip nomi bo'yicha. `bek fmt` ularni o'zi tartiblaydi va keraksizlarini o'chiradi.
- Import qilinmaydi: tayyor tiplar (`String`, `Long`, `Page<T>`, `Forbidden` …), tayyor modullar (`log`, `time` …) va annotation'lar (`@UseCase`, `@Get` …). O'zing yasagan annotation (`core/annotation/`) — oddiy e'lon, u import qilinadi: `import core.AdminOnly;`.
- Test fayli o'zi sinayotgan feature'ga tegishli: `test/feature/finance/...` uchun `finance` tiplari importsiz.

Nom yagona bo'lgani uchun import doim bir ma'noli: IDE uni o'zi yozadi (`bek` VS Code kengaytmasi tip tanlanganda yoki yozilganda import'ni avtomatik qo'shadi).

| Xato | Qachon |
| --- | --- |
| E0107 | Boshqa feature'dagi tip import qilinmasdan ishlatilgan |
| E0108 | Ishlatilmagan, takroriy yoki o'z feature'idan import (ogohlantirish) |
| E0109 | Noto'g'ri import: tip bunday feature'da yo'q yoki shakl xato |

### Clean Architecture: qatlamlar va bog'liqlik

BekLang loyihasi Clean Architecture qatlamlariga bo'lingan va bu kelishuv emas, kompilyator qoidasi. Bog'liqlik faqat ichkariga — biznes qoidaga qarab yo'naladi: tashqi qatlam ichkisini biladi, ichkisi tashqisini bilmaydi.

| Clean Architecture qatlami | BekLang | Vazifasi |
| --- | --- | --- |
| Interface adapters (kirish) | Controller, Filter, Job | HTTP, cron va boshqa tashqi signalni usecase chaqiruviga aylantiradi |
| Application | UseCase, Service | Foydalanuvchi amali va biznes qoida |
| Domain | `Errors.bek`, `Enums.bek`, DbModel, ApiModel | Ma'lumot shakllari, qoidalar tili |
| Gateway (port) | Repository | Ma'lumotga kirishning yagona eshigi |
| Infrastructure | Mapper, `database/` | SQL va jadvallar — faqat Repository orqali ko'rinadi |

- UseCase hech qachon SQL ham, HTTP ham ko'rmaydi: Mapper unga ko'rinmaydi (E0301), `Request`/`Response` esa faqat ApiModel.
- Jadval fayllari faqat Mapper va DbModel'ga ko'rinadi; ro'yxatdan o'tmagan jadvalga murojaat — E1003.
- Repository — port: usecase "ma'lumot qayerdan kelishini" bilmaydi; keshni qo'shish yoki SQL'ni almashtirish usecase'ga tegmaydi.

Har qatlam faqat jadvalda ko'rsatilgan narsani `@Inject` qila oladi. Boshqasi — kompilyatsiya xatosi.

| Qatlam | `@Inject` qila oladi | Qaysi modelni ko'radi |
| --- | --- | --- |
| Controller | faqat UseCase | ApiModel, Principal |
| UseCase | Repository, Service, Config | ApiModel, DbModel, Principal |
| Service | Repository, Service, Config | ApiModel, DbModel |
| Repository | o'z feature'ining Mapper'lari, Config | DbModel; ApiModel faqat parametr sifatida |
| Mapper | hech narsa | DbModel; ApiModel faqat parametr sifatida |
| Filter | Service, Config | Principal |

Model qoidasi bitta gapda: **ApiModel ichkariga parametr bo'lib kira oladi, DbModel tashqariga chiqa olmaydi.** Controller `User` degan nomni umuman ko'rmaydi, shuning uchun parol tasodifan javobga tushib qolishi mumkin emas.

Feature'lar orasida: boshqa feature'ning Repository va Service'ini inject qilish mumkin, Mapper'ini — yo'q. UseCase boshqa UseCase'ni chaqira olmaydi; umumiy qoida `@Service`'ga chiqariladi.

&#91;embedded content: qatlamlar va model zonalari · 7 qadam\]

So'rov yuqoridan pastga, javob pastdan yuqoriga o'tadi. Ikki model faqat UseCase'da uchrashadi: `as` aynan shu yerda yoziladi. Service chizmada ko'rsatilmagan; u UseCase yonida turadi va ikkala modelni ham ko'radi.

## 4. Til asoslari

Til ataylab kichik: o'n ikkita oddiy tip, uchta kolleksiya va to'rtta maxsus so'z — `or`, `as`, `with`, `new` — hamda `?.` operatori. Qolgani Java va Kotlin'dan tanish.

### Yozuv qoidalari

- Har bir ko'rsatma `;` bilan tugaydi. `}` dan keyin `;` qo'yilmaydi.
- Probel va qator tashlash ma'noga ta'sir qilmaydi.
- Tip nomdan oldin yoziladi: `String name`, `User run(Long id)`.
- Nomlar: tip `PascalCase`, field va amal `camelCase`, enum qiymati `UPPER_SNAKE`. Boshqacha yozilsa — xato.
- Izoh: `//` va `/* */`. `///` — hujjat izohi, `bek docs` uni OpenAPI'ga chiqaradi.

### Tiplar

Barcha tip nomlari katta harf bilan boshlanadi — Java'dagi kabi: `String`, `Long`, `Boolean`, `List<T>`.

| Tip | Ma'nosi | PostgreSQL'dagi jufti |
| --- | --- | --- |
| `Integer` | 32-bit butun son | `integer` |
| `Long` | 64-bit butun son | `bigint` |
| `Double` | 64-bit kasr son | `double precision` |
| `Decimal` | aniq kasr son (pul uchun) | `numeric` |
| `Boolean` | `true` yoki `false` | `boolean` |
| `String` | matn (UTF-8) | `text`, `varchar` |
| `UUID` | UUID | `uuid` |
| `Date` | sana | `date` |
| `Time` | vaqt | `time` |
| `DateTime` | sana va vaqt, doim UTC | `timestamptz` |
| `Json` | ixtiyoriy JSON qiymat | `jsonb` |
| `Bytes` | baytlar | `bytea` |
| `List<T>` | tartibli ro'yxat | massiv |
| `Set<T>` | takrorsiz to'plam | — |
| `Map<K, V>` | kalit va qiymat | — |

**Java'dan farqi: bu tiplar `null` bo'la olmaydi.** Java'da `Integer`, `Long`, `Boolean` — o'ralgan (boxed) tiplar va
`null` qabul qiladi. BekLang'da nom o'xshash, lekin qoida boshqa: `Long id` doim qiymatga ega. Bo'sh bo'lishi mumkin
qiymat faqat `@Optional` bilan e'lon qilinadi (`@Optional Long roleId;`) va `or` yoki `!= null` bilan yechiladi.
Shuning uchun alohida `int` / `Integer` kabi ikki xil yozilish ham yo'q — har tipning bitta nomi bor.

Kichik harfli eski nom (`int`, `bigint`, `string` …) ishlatilsa — xato E0205, to'g'ri nom taklif qilinadi.
Kichik harfli nomlar tayyor modullarga tegishli: `time.now()` — modul, `Time` — tip.

Tayyor tiplar: `Page<T>`, `PageRequest`, `Request`, `Response`. `void` — tip emas, kalit so'z: amal hech narsa
qaytarmaydi. Dasturchi o'z generic tipini yasay olmaydi — til sodda qolishi uchun.

### O'zgaruvchi

```
Integer count = 0;
String name = "Ali";
var user = users.get(id);        // tip o'ng tomondan aniqlanadi
count = count + 1;               // lokal o'zgaruvchini qayta yozish mumkin
```

`data` field'lari o'zgarmas: `user.name = "Vali";` — xato, o'rniga `with` ishlatiladi. Parametrni ham qayta yozib bo'lmaydi.

### `data` qiymatini yaratish

```
AuthUser me    = AuthUser { id = 1, role = ADMIN };
Money price    = Money { amount, currency = "UZS" };   // o'zgaruvchi nomi field nomi bilan bir xil bo'lsa
```

Field doim nomi bilan beriladi, tartib ahamiyatsiz. Majburiy field tushib qolsa — kompilyatsiya xatosi. Konstruktor yo'q. (Error esa `data` emas — u chaqiruv kabi yasaladi: `UserNotFound(id)`, 13-bo'lim.)

### Null xavfsizligi: `@Optional` va `or`

Qiymat faqat `@Optional` deb belgilangan bo'lsagina bo'sh (`null`) bo'la oladi. Belgilanmagan har qanday field, parametr va natija doim mavjud.

```
@Optional String phone;                    // field bo'sh bo'lishi mumkin

@Select
@Optional
User findByEmail(String email) sql { ... } // natija bo'lmasligi mumkin
```

`@Optional` qiymatni tekshirmasdan ishlatib bo'lmaydi. Uni hal qilishning uch yo'li bor:

```
var found = users.findByEmail(email);              // found — @Optional User

log.info(found.name);                              // XATO E0201: found bo'sh bo'lishi mumkin

User user    = found or throw UserNotFound(id);    // 1. bo'sh bo'lsa — error
String phone = user.phone or "kiritilmagan";       // 2. bo'sh bo'lsa — standart qiymat

if (found != null) {                               // 3. tekshiruv: blok ichida found oddiy User
    log.info(found.name);
}
```

`or` dan keyin qiymat, `throw` yoki `return` kelishi mumkin. Majburlab ochish (`!!` kabi) yo'q, demak null xatosi ishlab turgan dasturda chiqishi mumkin emas. Kolleksiya ichida `null` bo'lmaydi; "topilmadi" — bo'sh ro'yxat.

### `?.` — bo'sh bo'lishi mumkin qiymatning ichiga kirish

```
String city      = user.address?.city or "—";            // address bo'sh bo'lsa — "—"
@Optional Long id = teachers.findByUserId(me.id)?.id;   // o'qituvchi bo'lmasa — bo'sh
String email     = order?.buyer?.email or throw BuyerMissing;
Integer length   = user.phone?.length() or 0;
```

- `a?.b` — `a` bo'sh bo'lsa natija ham bo'sh, aks holda `a.b`. Natija doim `@Optional`, shuning uchun oxirida odatda `or` turadi.
- Zanjirda bir marta bo'sh qiymat chiqsa, qolgan qismi hisoblanmaydi.
- `@Optional` qiymatga oddiy `.` bilan murojaat — xato E0201; kompilyator `?.` yoki `or` ni taklif qiladi.
- `?.` faqat `@Optional` qiymatda ishlatiladi; majburiy qiymatda yozilsa — ogohlantirish (keraksiz).

### `as` — bir shakldan boshqasiga

```
UserResponse one        = user as UserResponse;
Page<UserResponse> many = rows as Page<UserResponse>;
UserDetailResponse full = user as UserDetailResponse { roleName = role.name, orderCount = 0 };
```

Nishon tipning har bir field'i shu tartibda to'ldiriladi: qavs ichida yozilgan qiymat, manbadagi bir xil nomli field, field'ning standart qiymati. Hech biri topilmasa — kompilyatsiya xatosi, yetishmayotgan field'lar ro'yxati bilan.

- Manbadagi ortiqcha field'lar tashlab yuboriladi: "qirqish" shu.
- `@Secret` field hech qachon avtomatik ko'chmaydi; faqat qo'lda yoziladi.
- `List<T>`, `Page<T>` va `@Optional` ustidan o'zi ishlaydi.

### `with` — o'zgartirilgan nusxa

```
User blocked = user with { status = BLOCKED };      // kutilgan tip enum — qiymat nomi yetadi
User updated = user with request;      // request'ning bo'sh bo'lmagan field'lari ustidan yoziladi
```

Ikkinchi shakl PATCH uchun: `request`'dagi `@Optional` field bo'sh bo'lsa, eski qiymat qoladi.

### Boshqaruv oqimi

```
if (order.total > limit) {
    ...
} else if (order.items.isEmpty()) {
    ...
} else {
    ...
}

for (item in order.items) { ... }
for (i in 0..10) { ... }               // 0 dan 9 gacha
while (attempt < 3) { ... }

match (order.status) {
    NEW        -> startPayment(order);
    PAID, SENT -> notifyUser(order);
    CANCELLED  -> {
        refund(order);
        log.warn("buyurtma bekor qilindi: {order.id}");
    }
}
```

`match` enum'ning barcha qiymatini qamrashi shart. Enum'ga yangi qiymat qo'shilsa, kompilyator unutilgan har bir `match`'ni ko'rsatadi.

### `if` va `match` — qiymat qaytaradigan ifoda

Kotlin'dagi kabi `if` va `match` qiymat ham qaytaradi. O'zgaruvchini e'lon qilib, keyin har tarmoqda qayta yozish shart emas.

```
String label = if (user.status == ACTIVE) "faol" else "bloklangan";

InvoiceStatus status = match {
    paid == invoice.amount       -> PAID;
    invoice.dueOn < time.today() -> OVERDUE;
    else                         -> PARTIAL;
};

List<Audience> audiences = match (me.role) {
    ADMIN      -> [EVERYONE, STAFF, STUDENTS, PARENTS, CLASSROOM];
    ACCOUNTANT -> [EVERYONE, STAFF];
    TEACHER    -> [EVERYONE, STAFF];
    STUDENT    -> [EVERYONE, STUDENTS];
    PARENT     -> [EVERYONE, PARENTS];
};
```

- `if` ifoda sifatida doim `else` bilan yoziladi; ikkala tarmoq bir tipda bo'lishi shart.
- `match (x) { ... }` — qiymat bo'yicha; `match { ... }` — shart bo'yicha (birinchi rost shart). Ifoda sifatidagi `match` barcha holatni qamrashi shart: enum'ning hamma qiymati yoki `else` (E0206).
- Ifoda tarmog'i bitta ifoda. Bir nechta ko'rsatma kerak bo'lsa — oddiy `match` ko'rsatmasi yoki `private` amal.

### Enum qiymatini qisqa yozish

Kutilgan tip ma'lum bo'lsa, enum qiymati tip nomisiz yoziladi: `status = PAID`, `role == ADMIN`, `[EVERYONE, STAFF]`, `match` tarmoqlari. Kutilgan tip noma'lum yoki ikki enum'da bir xil nomli qiymat bo'lib, tanlov aniq bo'lmasa — to'liq yoziladi: `InvoiceStatus.PAID`.

### Kolleksiya amallari

```
List<Long> ids  = orders.map(o -> o.userId);
List<Order> paid  = orders.filter(o -> o.status == OrderStatus.PAID);
Decimal total     = orders.sum(o -> o.total);
Boolean hasBig    = orders.any(o -> o.total > limit);
```

`o -> ...` yozuvi faqat tayyor kolleksiya amallariga argument bo'la oladi. Uni o'zgaruvchiga solib yoki o'z amalingga uzatib bo'lmaydi — til funksional emas.

### Matn

```
String text = "Salom, {user.name}! Buyurtmalar soni: {orders.size()}";
```

`$` belgisi ishlatilmaydi. Figurali qavsning o'zi kerak bo'lsa `\{` yoziladi. `==` matnni ham, `data`'ni ham mazmuni bo'yicha solishtiradi; `.equals()` yo'q.

### Amal — `unit` ichidagi funksiya

```
Decimal total(Order order) { ... }
private Decimal discount(Order order, AuthUser buyer) { ... }
```

- `fn` yoki `function` kabi kalit so'z yo'q; qaytish tipi nomdan oldin turadi.
- `private` — faqat shu unit ichida ko'rinadi.
- `this` yo'q: shu unit'ning boshqa amali va inject qilingan unit to'g'ridan-to'g'ri nomi bilan chaqiriladi.
- Bir nomli ikkita amal (overload) bo'lmaydi. Unit'dan tashqarida amal bo'lmaydi.
- `async` va `await` yo'q. Baza yoki tarmoq kutilayotganda so'rov o'zi to'xtab turadi, boshqa so'rovlar ishlayveradi.

### Tayyor modullar

`log`, `time`, `hash`, `jwt`, `json`, `http`, `uuid`, `permission` — import'siz, kichik harfli nom bilan chaqiriladi: `log.info(...)`, `time.now()`, `hash.password(...)`. `bek add` bilan qo'shilgan paket ham shunday ko'rinadi.

## 5. Annotation tizimi

Annotation BekLang'ning asosiy boshqaruv vositasi: rol, bog'liqlik, yo'l, validatsiya, tranzaksiya, error — hammasi annotation bilan beriladi. Kodni o'qigan odam annotation'larga qarab nima bo'layotganini tushunadi.

### Yozilish qoidalari

- Annotation elementning **ustiga** yoziladi, Java'dagidek. Parametr va lokal o'zgaruvchida esa oldiga, shu qatorda.
- Bir nechta annotation alohida qatorlarda yoki bitta qatorda yozilishi mumkin. Tartibi ahamiyatsiz.
- Asosiy bitta argument nomsiz beriladi: `@Get("/{id}")`. Qolganlari nomi bilan: `@RateLimit(60, per = "1m")`.
- Argument kerak bo'lmasa qavs yozilmaydi: `@Crud`, `@Public`.
- Ro'yxat `[a, b]` ko'rinishida. Sozlamadan qiymat `"${cors.origins}"` ko'rinishida olinadi.
- Har annotation'ning joyi qat'iy. Noto'g'ri joyga qo'yilsa, kompilyator to'g'ri joyni aytadi.
- Bir xil nom kontekstga qarab ishlaydi: `@Delete` mapper ichida SQL `DELETE`, controller ichida HTTP `DELETE`.

```
@Controller("/users")
unit UserController {
    @Inject GetUser getUser;

    @Get("/{id}")
    @Roles("ADMIN", "MANAGER") @RateLimit(60, per = "1m")
    UserResponse get(@Path Long id) {
        return getUser.run(id);
    }
}
```

### To'liq ro'yxat (v0.2)

Rol annotation'lari (`@DbModel`, `@ApiModel`, `@Mapper` va boshqalar) 3-bo'limdagi jadvalda. Qolganlari:

| Guruh | Annotation | Qayerga qo'yiladi | Vazifasi |
| --- | --- | --- | --- |
| Bog'liqlik | `@Inject` | unit ichidagi field | Boshqa unit'ni ulaydi |
| Bog'liqlik | `@Expose(a, b)` | repository'dagi `@Inject` field | Mapper amallarini qayta yozmasdan repository amaliga aylantiradi |
| Umumiy | `@Optional` | field, parametr, amal, o'zgaruvchi | Qiymat bo'sh bo'lishi mumkin |
| Umumiy | `@Secret` | field | Javobga, logga va `as` nusxasiga tushmaydi |
| Umumiy | `@Deprecated("sabab")` | istalgan e'lon | Ishlatilgan joyda ogohlantirish |
| DbModel | `@DbModel(public.users, notFound = UserNotFound)` | data | Ro'yxatdagi jadval va "topilmadi" error'i (7- va 8-bo'lim) |
| DbModel | `@Id` | field | Birlamchi kalit |
| DbModel | `@Generated` | field | Qiymatni baza beradi; `new` shaklida bo'lmaydi |
| DbModel | `@Column("full_name")` | field | Ustun nomi qoidadan farq qilsa |
| DbModel | `@Unique(error = EmailTaken)` | field | Unique buzilsa shu error chiqadi |
| DbModel | `@CreatedAt`, `@UpdatedAt` | `DateTime` field | Vaqtni o'zi qo'yadi |
| DbModel | `@Version` | `Integer` field | Optimistik qulf |
| DbModel | `@One(by)`, `@Many(by)` | field | Bog'langan model yoki modellar ro'yxati |
| DbModel | `@Computed` | field | Ustuni yo'q, so'rov hisoblab beradigan qiymat |
| ApiModel | `@Length(min, max)` | `String` | Uzunlik chegarasi |
| ApiModel | `@Min(n)`, `@Max(n)` | son | Qiymat chegarasi |
| ApiModel | `@Email`, `@Phone`, `@Url` | `String` | Format tekshiruvi |
| ApiModel | `@Pattern("regex")` | `String` | Regex bilan tekshirish |
| ApiModel | `@OneOf("a", "b")` | `String` | Ruxsat etilgan qiymatlar |
| ApiModel | `@Size(min, max)` | `List` | Elementlar soni |
| ApiModel | `@Past`, `@Future` | `Date`, `DateTime` | Sana yo'nalishi |
| ApiModel | `@Trim`, `@Lower`, `@Upper` | `String` | Tekshirishdan oldin tozalash |
| ApiModel | `@Json("user_name")` | field | JSON'dagi nom boshqacha bo'lsa |
| Mapper | `@Crud` | mapper unit | Tayyor CRUD amallari |
| Mapper | `@Select`, `@Insert`, `@Update`, `@Delete` | mapper amali | SQL turi; blok bilan mosligi tekshiriladi |
| Mapper | `@With(buyer, items)` | `@Select` amali | Qaysi bog'lanishlar yuklanishini aytadi |
| Mapper | `@Sort(allow, default)` | `@Select` amali | Saralashga ruxsat etilgan field'lar |
| Mapper | `@Timeout("5s")` | mapper amali | So'rov vaqti chegarasi |
| UseCase | `@Transactional` | usecase `run` amali | Bitta tranzaksiya; error bo'lsa rollback |
| UseCase | `@Throws(A, B)` | usecase va service amali | Ixtiyoriy: errorlar shartnomasi (13-bo'lim); yozilmasa kompilyator o'zi hisoblaydi |
| Controller | `@Get`, `@Post`, `@Put`, `@Patch`, `@Delete` | controller amali | HTTP metod va yo'l |
| Controller | `@Status(201)` | controller amali | Muvaffaqiyat kodi |
| Controller | `@Path`, `@Query`, `@Body`, `@Header`, `@Cookie` | parametr | Qiymat so'rovning qayeridan olinadi |
| Controller | `@Auth` | parametr | Joriy foydalanuvchi (Principal) |
| Xavfsizlik | `@Public` | controller yoki amal | Auth talab qilinmaydi |
| Xavfsizlik | `@Authenticated` | controller yoki amal | Tizimga kirgan har kim kira oladi |
| Xavfsizlik | `@Roles("ADMIN")` | controller yoki amal | Ruxsat etilgan rollar |
| Xavfsizlik | `@Permission("report.view")` | controller yoki amal | Kerakli ruxsat nomi; bir xil nom bir nechta amalni birlashtiradi |
| Xavfsizlik | `@DefinePermission(nom, tavsif)` | usecase unit | Endpoint'ga bog'lanmagan ruxsatni e'lon qiladi |
| Xavfsizlik | `@RateLimit(60, per = "1m")` | controller yoki amal | So'rovlar soni chegarasi |
| Xavfsizlik | `@Role`, `@Permissions` | Principal field'i | Rol va ruxsatlar qaysi field'da turishini bildiradi |
| Xavfsizlik | `@Rbac` | `@App` unit | Tayyor RBAC modulini ulaydi |
| Filter | `@Filters(A, B, C)` | `@App` unit | Global filter zanjiri, tartibi bilan |
| Filter | `@Use(AuditFilter)` | controller yoki amal | Shu yo'l uchun qo'shimcha filter |
| Filter | `@Cors(...)` | filter unit | CORS qoidalari |
| App | `@OnStart`, `@OnStop` | `@App` amali | Ishga tushganda va to'xtaganda bajariladi |
| Kesh | `@Cache(ttl, key)`, `@CacheEvict(key)` | repository amali | Natijani keshlash va tozalash |
| Test | `@Test`, `@Mock` | test fayli | Test amali va soxta unit |

### O'z annotation'ingni yasash

Takrorlanadigan annotation to'plamiga bitta nom berish mumkin. Bu `core/annotation/` ichida, har biri alohida faylda turadi.

```
// core/annotation/AdminOnly.bek
annotation AdminOnly = @Roles("ADMIN") @RateLimit(30, per = "1m");

// core/annotation/Money.bek
annotation Money = @Min(0) @Max(1000000000);
```

```
@Delete("/{id}")
@AdminOnly
void delete(@Path Long id) { ... }

@Money Decimal price;
```

v0.1'da o'z annotation'ing faqat mavjudlarining to'plami bo'la oladi. Parametrli va o'z xatti-harakatiga ega annotation keyingi bosqich.

## 6. Modellar: `@DbModel` va `@ApiModel`

Model ikki xil va ular majburan alohida: `@DbModel` baza bilan gaplashadi, `@ApiModel` mijoz bilan. Birini ikkinchisidan yasash `from` orqali bir-ikki qator, shuning uchun ajratish qimmatga tushmaydi.

| Yo'nalish | Qaysi model | Misol |
| --- | --- | --- |
| Mijoz → controller → usecase | `@ApiModel`, nomi `Request` bilan tugaydi | `CreateUserRequest` |
| Usecase → baza | `@DbModel` yoki uning `new` shakli | `new User { ... }` |
| Baza → usecase | `@DbModel` | `User`, `UserWithRole` |
| Usecase → controller → mijoz | `@ApiModel`, nomi `Response` bilan tugaydi | `UserResponse` |

### `@DbModel` — jadval modeli

```
// feature/user/dbmodel/User.bek
@DbModel(public.users, notFound = UserNotFound)
data User {
    @Id @Generated
    Long id;

    String name;

    @Unique(error = EmailTaken)
    String email;

    @Secret
    String password;

    @Optional
    String phone;

    UserStatus status = UserStatus.ACTIVE;

    Long roleId;

    @CreatedAt
    DateTime createdAt;

    @UpdatedAt
    DateTime updatedAt;
}
```

- Ustun nomi o'zi aniqlanadi: `createdAt` ↔ `created_at`. Farq qilsa `@Column("...")` yoziladi.
- `@Optional` field bazadagi `NULL` ustunga, qolganlari `NOT NULL` ustunga mos keladi.
- Enum bazada matn bo'lib saqlanadi (`'ACTIVE'`).
- `public.users` — `database/main/public/users.bekdb` da ro'yxatdan o'tgan jadval (7-bo'lim). Ro'yxatda yo'q bo'lsa — E1003. Field va ustunlar (nomi, tipi, `NULL` bo'lishi) shu fayl bo'yicha, bazaga ulanmasdan kompilyatsiyada solishtiriladi.
- `notFound = UserNotFound` — bitta qator kutilgan joyda qator topilmasa chiqadigan error. `@Crud`'ning `get`/`require` amallari va `@Optional` bo'lmagan bitta qatorli `@Select`'lar shuni ishlatadi (8-bo'lim).

### `@DbModel` — so'rov modeli

Jadval berilmagan DbModel jadval emas, so'rov natijasi. U faqat `@Select` amalidan qaytadi. JOIN'dan kelgan qo'shimcha ustunlar shu yerda e'lon qilinadi.

```
// feature/user/dbmodel/UserWithRole.bek
@DbModel
data UserWithRole from User {
    String roleName;
    Integer orderCount;
}
```

### Bog'lanishlar: `@One`, `@Many`, `@Computed`

Model boshqa modelni o'z ichiga olishi mumkin va buning uchun alohida o'rovchi model yozilmaydi. Bog'lanish jadval modelining o'zida e'lon qilinadi va uni so'ragan so'rovdagina to'ldiriladi.

```
// feature/order/dbmodel/Order.bek
import user.User;

@DbModel(public.orders, notFound = OrderNotFound)
data Order {
    @Id @Generated
    Long id;

    Long userId;
    Decimal total;
    OrderStatus status;

    @CreatedAt
    DateTime createdAt;

    @One(by = userId)
    User buyer;

    @Many(by = orderId)
    List<OrderItem> items;

    @Computed
    Integer itemCount;
}
```

| Annotation | Ma'nosi | `by` nimani bildiradi |
| --- | --- | --- |
| `@One(by = userId)` | Bitta bog'langan model | Shu modeldagi kalit field: `Order.userId` → `User.id` |
| `@Many(by = orderId)` | Bog'langan modellar ro'yxati | Bola modeldagi kalit field: `OrderItem.orderId` → `Order.id` |
| `@Computed` | Jadvalda ustuni yo'q, so'rov hisoblab beradigan qiymat | — |

- Bu uch turdagi field jadval ustuni emas: `insert` va `update` ularga tegmaydi, `new Order` shaklida ular yo'q.
- Ular faqat so'rov so'raganda to'ldiriladi (8-bo'lim, `@With`). Yashirin so'rov yo'q: bog'lanish birinchi murojaatda o'z-o'zidan yuklanmaydi.
- Kompilyator har bir qiymat qaysi so'rovdan kelganini kuzatadi. Yuklanmagan field'ni o'qish — kompilyatsiya xatosi E0508; u hech qachon jimgina `null` yoki bo'sh ro'yxat bo'lib ko'rinmaydi.

Javob modeli ichki modellarni Response tiplari bilan e'lon qiladi, `as` esa ularni ham o'giradi. `from` faqat ustun field'larini ko'chiradi; bog'lanish va `@Computed` field'lar kerak bo'lsa qo'lda yoziladi.

```
// feature/order/apimodel/OrderDetailResponse.bek
import user.UserResponse;

@ApiModel
data OrderDetailResponse from Order {
    UserResponse buyer;
    List<OrderItemResponse> items;
}
```

```
return order as OrderDetailResponse;     // User -> UserResponse, OrderItem -> OrderItemResponse
```

Alohida so'rov modeli (yuqoridagi `UserWithRole`) ham o'z kuchida: u hisobot va agregat kabi bitta jadvalga to'g'ri kelmaydigan natijalar uchun qoladi.

### `from`, `pick`, `omit`

```
data A from B { }                        // B'ning hamma field'i
data A from B { omit x, y; }             // x va y'dan boshqa hammasi
data A from B { pick id, name; }         // faqat shu ikkitasi
data A from B { omit x; String extra; }  // qirqish va yangi field qo'shish
```

- `pick` va `omit` birga ishlatilmaydi.
- Manbaga field qo'shilsa, `omit` ishlatgan hosilada u paydo bo'ladi, `pick` ishlatganida yo'q.
- Field'ning annotation'lari (validatsiya, `@Optional`) hosilaga ham o'tadi.
- `data` ustiga `@Optional` qo'yilsa, uning **barcha** field'lari bo'sh bo'lishi mumkin bo'ladi.

### `@ApiModel` — javob (Response)

```
// feature/user/apimodel/UserResponse.bek
@ApiModel
data UserResponse from User {
    omit roleId, updatedAt;
}
```

```
// feature/user/apimodel/UserDetailResponse.bek
@ApiModel
data UserDetailResponse from UserWithRole {
    omit updatedAt;
}
```

`password` bu yerda yozilmagan, lekin baribir yo'q: `@Secret` field hech qachon Response ichiga kirmaydi. `pick password;` deb yozilsa — xato E0412. Keyinroq `User`'ga yangi `@Secret` field qo'shilsa ham, u o'z-o'zidan tashqariga chiqmaydi.

### `@ApiModel` — so'rov (Request)

```
// feature/user/apimodel/CreateUserRequest.bek
@ApiModel
data CreateUserRequest {
    @Trim @Length(min = 2, max = 60)
    String name;

    @Trim @Lower @Email
    String email;

    @Secret @Length(min = 8, max = 72)
    String password;

    @Optional @Phone
    String phone;

    Long roleId;
}
```

```
// feature/user/apimodel/UpdateUserRequest.bek
@ApiModel
@Optional
data UpdateUserRequest from CreateUserRequest {
    omit password;
}
```

```
// feature/user/apimodel/UserFilterRequest.bek
@ApiModel
@Optional
data UserFilterRequest {
    @Trim @Length(min = 2)
    String search;
    UserStatus status;
    Long roleId;
    Date createdFrom;
    Date createdTo;
}
```

Request qoidalari:

- Validatsiya controller amali chaqirilishidan **oldin** ishlaydi. Xato bo'lsa barcha field xatolari yig'ilib, 422 javob qaytadi. Amal faqat to'g'ri ma'lumotni ko'radi.
- JSON'da e'lon qilinmagan ortiqcha field kelsa — 422. Mijoz `role` yoki `isAdmin` kabi field'ni "qo'shib yuborishi" mumkin emas.
- Request'ni javob qilib qaytarib bo'lmaydi, Response'ni `@Body` qilib qabul qilib bo'lmaydi.
- JSON nomlari standart holda `camelCase`, sana va vaqt ISO 8601 ko'rinishida.

### `new` — hali bazada yo'q qator

`User` qiymatida `id` va `createdAt` doim bor, lekin yangi qatorda ular hali yo'q. Shuning uchun har bir jadval modelining `new` shakli bor: `@Generated`, `@CreatedAt` va `@UpdatedAt` field'larsiz `User`.

```
User saved = users.insert(new User {
    name     = "Ali",
    email    = "ali@mail.uz",
    password = hash.password(raw),
    roleId   = 2,
});
```

Request'dan to'g'ridan-to'g'ri yasash yanada qisqa:

```
User saved = users.insert(request as new User {
    password = hash.password(request.password),
});
```

`name`, `email`, `phone`, `roleId` nomi mos kelgani uchun o'zi ko'chadi. `password` `@Secret` bo'lgani uchun o'zi ko'chmaydi: uni qo'lda yozmasang, kompilyator "`password` berilmagan" deydi. Demak parolni xeshlashni unutib, ochiq holda saqlab qo'yish qiyin.

Bu yerdagi `new` object yaratmaydi — BekLang'da object yo'q. U faqat "bazaga hali yozilmagan qator" degan ma'noni beradi.

## 7. Baza sxemasi: `database/`

Ilova ishlatadigan har bir jadval kodda ro'yxatdan o'tadi. Ro'yxat — haqiqat manbai: kompilyator ustun va field'larni shu fayllar bo'yicha bazaga ulanmasdan tekshiradi, ishga tushishda esa haqiqiy baza ro'yxatga mosligi hash orqali tasdiqlanadi. Ro'yxatda yo'q jadvalga mapper ham, DbModel ham murojaat qila olmaydi.

### Tuzilma

```
database/
├── main/                     # ulanish: env/ dagi [database.main]
│   ├── public/               # PostgreSQL sxemasi
│   │   ├── users.bekdb       # bitta fayl — bitta jadval
│   │   └── orders.bekdb
│   ├── reports/              # boshqa sxema
│   │   └── daily_sales.bekdb
│   └── seed.sql              # boshlang'ich ma'lumot (ixtiyoriy)
└── analytics/                # ikkinchi ulanish: [database.analytics]
    └── public/
        └── events.bekdb
```

Papka — ulanish, ichidagi papka — sxema, fayl — jadval. Fayl nomi jadval nomining aynan o'zi (`snake_case`). Bitta faylda bitta jadval.

### Sintaksis

```
-- database/main/public/users.bekdb
table users {
    id             bigserial          primary key;
    full_name      text               not null;
    email          text               not null unique;
    password       text               not null;
    phone          text;
    role           enum(UserRole)     not null;
    status         enum(UserStatus)   not null default 'ACTIVE';
    role_id        bigint             references public.roles (id);
    last_login_at  timestamptz;
    created_at     timestamptz        not null default now();
    updated_at     timestamptz        not null default now();

    index (role);
    check (email <> '');
}
```

- Ustun qatori — PostgreSQL'ning `CREATE TABLE` ichidagi ustun ta'rifining o'zi, oxirida `;`. Yangi til o'rganish shart emas.
- Ustun cheklovlari: `primary key`, `not null`, `unique`, `default <ifoda>`, `references <sxema>.<jadval> (<ustun>)`, `check (<ifoda>)`.
- Jadval darajasida: `primary key (a, b);`, `unique (a, b);`, `index (a, b);`, `index (a) where <shart>;`, `unique index (a) where <shart>;` (qisman unique — masalan, "joriy yil bittadan ko'p bo'lmasin"), `check (<ifoda>);`.
- `enum(UserStatus)` — matn ustun va BekLang enum'idan yasalgan `CHECK`. Enum'ga qiymat qo'shilsa, jadval hashi o'zgaradi — bazadagi `CHECK`'ni yangilash esdan chiqmaydi.
- `references` faqat ro'yxatdan o'tgan jadvalga ko'rsatadi; boshqa sxemadagisi to'liq yoziladi: `references reports.daily_sales (id)`.
- Izoh: `--` (SQL'dagi kabi).

### Hash: kod va baza bir xilmi

Har jadval faylidan **kanonik ko'rinish** yasaladi: ustunlar nomi bo'yicha tartiblanadi, tiplar bitta shaklga keltiriladi (`int4` → `integer`, `bigserial` → `bigint` + ketma-ketlik), cheklov nomlari, bo'shliqlar va izohlar hisobga olinmaydi. Kanonik ko'rinishning SHA-256'i — jadval hashi. Xuddi shu ko'rinish bazaning o'zidan (`pg_catalog`) ham yasaladi, shuning uchun ikki hash bir xil bo'lsa — kod va baza aynan bir xil.

```toml
# bek.lock
[database.main]
"public.users"  = "sha256:4f1c0b…"
"public.orders" = "sha256:9a02e7…"
```

| Qachon | Nima solishtiriladi | Mos kelmasa |
| --- | --- | --- |
| `bek check`, `bek build` | `.bekdb` fayl hashi ↔ `bek.lock` | E1001: fayl o'zgargan, lekin baza bilan tasdiqlanmagan — `bek db diff` / `bek db apply` |
| `bek check`, `bek build` — bazaga ulanish bor bo'lsa (dev muhit, CI) | `.bekdb` fayl hashi ↔ bazaning hashi | E1002: farq ustunma-ustun ko'rsatiladi |
| `bek run` — ishga tushishda | har ro'yxatdagi jadval: `bek.lock` ↔ bazaning hashi | dastur ishga tushmaydi, farq logga yoziladi |

```
error[E1002]: `public.users` jadvali bazada boshqacha
  --> database/main/public/users.bekdb
   |
   = faylda:   phone   text
   = bazada:   phone   varchar(20)   not null
   = yordam:   `bek db diff` bazani faylga moslaydigan SQL'ni ko'rsatadi
```

Bazaga ulanib bo'lmaydigan joyda (ofline CI) kompilyator `bek.lock`'ga tayanadi. Lock'ni faqat `bek db apply` yoki `bek db lock` yozadi va faqat bazani tekshirgandan keyin — demak lock'dagi hash "bazada haqiqatan shu turibdi" degan isbot.

### Buyruqlar

| Buyruq | Nima qiladi |
| --- | --- |
| `bek db diff` | Jadval fayllari va baza orasidagi farq; bazani moslaydigan SQL (`CREATE TABLE`, `ALTER TABLE ...`) |
| `bek db apply` | Diff'ni ko'rsatadi, tasdiqlangach bazaga qo'llaydi va `bek.lock`'ni yangilaydi. Ustun o'chiriladigan yoki tipi o'zgaradigan holatda alohida tasdiq so'raydi |
| `bek db lock` | Bazani tekshiradi; mos bo'lsa `bek.lock`'ni yozadi (jadval qo'lda yaratilgan bo'lsa) |
| `bek db pull public.roles` | Mavjud jadvaldan `.bekdb` fayl va `@DbModel` yozib beradi — jadvalni ro'yxatga olishning eng tez yo'li |
| `bek db sql` | Barcha jadvallar uchun `CREATE TABLE` (yangi baza uchun) |
| `bek db seed` | `seed.sql`'ni yurgizadi |

Alohida migratsiya fayllari yo'q: jadval fayli — haqiqat manbai, `bek db diff` esa kerakli `ALTER`'ni o'zi chiqaradi (Prisma va Atlas'dagi deklarativ usul). Tarix Git'da: jadval faylining diff'i — sxemaning diff'i.

### Faqat ro'yxatdagi jadval

- `@DbModel(public.users)` — jadval `database/main/public/users.bekdb`'da bo'lishi shart. Boshqa ulanish to'liq yoziladi: `@DbModel(analytics.public.events)`.
- Mapper `sql { }` blokidagi har bir jadval (`FROM`, `JOIN`, `INSERT INTO`, `UPDATE`, `DELETE FROM`) ro'yxatda bo'lishi shart. Sxemasiz nom `public` deb olinadi.
- DbModel field'lari ustunlar bilan solishtiriladi: har field'ga ustun bor, tip mos (`Long` ↔ `bigint`, `String` ↔ `text`, enum ↔ `enum(...)` …), `@Optional` field ↔ `NULL` bo'lishi mumkin ustun. Bular bazaga ulanmasdan, faqat jadval fayli bo'yicha tekshiriladi.

```
error[E1003]: `public.roles` jadvali ro'yxatdan o'tmagan
  --> feature/role/mapper/RoleMapper.bek:6:23
   |
 6 |         SELECT * FROM roles WHERE id = :id
   |                       ^^^^^ database/main/public/ ichida roles.bekdb yo'q
   |
   = yordam: `bek db pull public.roles` jadvalni bazadan o'qib ro'yxatga oladi
```

## 8. Mapper va SQL

SQL BekLang'da satr emas, tilning bir qismi. `sql { }` bloki kompilyatsiya vaqtida tahlil qilinadi, parametrlar doim xavfsiz bog'lanadi, filter yozish uchun esa bitta `?` belgisi yetadi. ORM yo'q: bazaga aynan sen yozgan SQL ketadi.

### Mapper ko'rinishi

```
// feature/user/mapper/UserMapper.bek
@Mapper(User)
@Crud
unit UserMapper {

    @Select
    List<User> findAllByStatusAndRole(UserStatus status, UserRole role);   // tanasi nomdan yasaladi

    @Update
    Integer block(Long id) sql {
        UPDATE users SET status = 'BLOCKED', updated_at = now() WHERE id = :id
    }
}
```

- Amal tanasi `{ }` o'rniga `sql { }`. Ichida bitta SQL ko'rsatma, oxirida `;` yo'q.
- Mapper'da `if`, `for` kabi oddiy kod yozilmaydi — faqat SQL.
- `@Select` qo'yilgan amalda `SELECT`'dan boshqa narsa bo'lsa — xato. Shu sabab o'qish so'rovlarini replikaga yo'naltirish xavfsiz.

### `@Crud` — avtomatik amallar

`@Mapper(User)` ustiga `@Crud` qo'yilsa, quyidagi amallar SQL yozmasdan paydo bo'ladi. `notFound` — modeldagi `@DbModel(..., notFound = UserNotFound)`.

| Amal | Natija | Izoh |
| --- | --- | --- |
| `insert(new User)` | `User` | Baza to'ldirgan field'lar bilan qaytadi |
| `insertAll(List<new User>)` | `List<User>` | Bitta so'rovda |
| `update(User)` | `User` | `id` bo'yicha; `@UpdatedAt` yangilanadi, `@Version` tekshiriladi |
| `deleteById(id)` | `Boolean` | O'chirilgan bo'lsa `true` |
| `get(id)` | `User` | Topilmasa — `notFound` error'i: `UserNotFound(id)` |
| `require(id)` | `void` | Mavjudligini tekshiradi; yo'q bo'lsa — `notFound` |
| `findById(id)` | `@Optional User` |  |
| `findByIds(List<id>)` | `List<User>` |  |
| `findAll()` | `List<User>` | Kichik ma'lumotnoma jadvallari uchun |
| `findPage(PageRequest)` | `Page<User>` |  |
| `existsById(id)` | `Boolean` |  |
| `count()` | `Long` |  |
| `findBy<Field>(x)` | `@Optional User` | Har bir `@Unique` field uchun: `findByEmail`, `findByUserId` |
| `existsBy<Field>(x)` | `Boolean` | Har bir `@Unique` field uchun: `existsByEmail` |

Sozlash: `@Crud(only = [insert, get])` yoki `@Crud(except = [deleteById, findAll])`. Model'da `notFound` bo'lmasa `get` va `require` yaratilmaydi.

### Nomdan yasaladigan so'rov

Oddiy so'rov uchun SQL yozish shart emas: amalning nomi va imzosi yetarli, tanasi yo'q (`;` bilan tugaydi). Spring Data'dagi usul.

```
@Select
List<Student> findAllByClassroomIdAndStatus(Long classroomId, StudentStatus status);

@Select
@Optional
Teacher findByUserId(Long userId);

@Select
Page<Invoice> findAllByStudentIdOrderByDueOnDesc(Long studentId, PageRequest page);

@Select
Boolean existsBySubjectId(Long subjectId);

@Select
Long countByClassroomIdAndStatus(Long classroomId, StudentStatus status);

@Delete
Integer deleteByStudentIdAndGuardianId(Long studentId, Long guardianId);
```

| Boshlanishi | Natija |
| --- | --- |
| `findBy` | bitta qator: `@Optional Model` yoki `Model` (topilmasa — `notFound`) |
| `findAllBy` | `List<Model>` yoki `Page<Model>` (`PageRequest` parametri bilan) |
| `existsBy` · `countBy` | `Boolean` · `Long` |
| `deleteBy` | `Integer` — o'chirilgan qatorlar soni |

- Shartlar `And` bilan qo'shiladi, har biri `=`; parametrlar nomdagi tartibda. `OrderBy<Field>[Desc]` — saralash.
- Har bir field modelda bo'lishi va parametr tipi mos kelishi kompilyatsiyada tekshiriladi (E0523). Yakuniy SQL'ni `bek sql` ko'rsatadi.
- `Or`, `LIKE`, `JOIN` kerak bo'lsa — oddiy `sql { }` yoziladi. Nomdan so'rov faqat oddiy holat uchun; uzun nom ko'rsangiz — SQL vaqti kelgan.

### Bitta qatorli natija

`@Select` amalining natijasi bitta model bo'lsa, ikki holat bor:

```
@Select
@Optional
StudentRow findRow(Long id) sql { ... }     // qator bo'lmasa — bo'sh qiymat

@Select
StudentRow row(Long id) sql { ... }          // qator bo'lmasa — StudentNotFound(id)
```

`@Optional` yozilmagan bitta qatorli `@Select` qator topilmasa modelning `notFound` error'ini chiqaradi. Error parametrlari amal parametrlaridan nomi bo'yicha olinadi (`StudentNotFound(Long id)` ← `row(Long id)`). So'rov modeli (`StudentRow from Student`) `notFound`'ni manbasidan oladi. Model'da `notFound` bo'lmasa yoki parametr nomi mos kelmasa — E0522. Bir nechta qator kelsa — `TooManyRows` (ishlash vaqtida).

Istisno — `GROUP BY`'siz agregat so'rov (`count`, `sum`, `avg`, `min`, `max`): u doim aynan bitta qator qaytaradi, shuning uchun unga na `@Optional`, na `notFound` kerak (`FinanceSummary summary(...)`).

### Parametrlar

- `:email`, `:f.status` — amal parametri yoki uning field'i. Doim tayyorlangan so'rov parametri bo'lib ketadi, matnga yopishtirilmaydi. SQL injection yozishning imkoni yo'q.
- `IN (:ids)` — ro'yxat o'zi yoyiladi. Ro'yxat bo'sh bo'lsa shart `false` bo'ladi.
- `LIKE` uchun `%` to'g'ridan-to'g'ri parametr yoniga yoziladi: `%:q%` (ichida bor), `:q%` (shundan boshlanadi), `%:q` (shu bilan tugaydi). Qiymat ichidagi `%` va `_` o'zi ekranlanadi.

### `*` — natija tipining barcha field'lari

Bazaga hech qachon `SELECT *` ketmaydi. Kompilyator `*`'ni amalning natija tipidagi field'larga yoyadi; `u.*` esa natija tipining `User`'dan olingan field'larini bildiradi. Qo'shimcha ustun `AS role_name` deb yozilsa, `roleName` field'iga tushadi.

Bog'langan modellar `@With` bilan yuklanadi; bu quyida, natijani bog'lash qismida ko'rsatilgan.

### Natijani modelga bog'lash (`resultMap` o'rniga)

Alohida `resultMap` yozilmaydi. Qoida bitta: ustun nomi field nomiga teng bo'lishi kerak (`role_name` ↔ `roleName`). Bu kompilyatsiya vaqtida ikki tomonlama tekshiriladi, shuning uchun mos kelmagan ustun MyBatis'dagidek jimgina `null` bo'lib qolmaydi: loyiha kompilyatsiya bo'lmaydi va xabar aynan qaysi ustun ekanini aytadi.

Nom qoidaga mos kelmagan holatlar uchun yechimlar:

| Holat | Yechim | Misol |
| --- | --- | --- |
| Ustun nomi doim boshqacha | DbModel field'ida `@Column` | `@Column("full_name") String name;` |
| Faqat shu so'rovda boshqacha | SQL'da `AS` | `u.full_name AS name` |
| Hisoblangan qiymat | Modelda `@Computed` field, SQL'da `AS` | `count(*) AS item_count` |
| Bog'langan model yoki ro'yxat | Modelda `@One` / `@Many`, amalda `@With` | `@With(buyer, items)` |
| Qiymatni o'zgartirib yozish | `map { }` bloki | `itemCount = row.itemsRaw;` |
| Bitta ustunli natija | Amalning tipi oddiy tip bo'ladi | `List<String>`, `Long`, `Boolean` |

#### Bog'langan modellarni yuklash: `@With`

MyBatis'dagi `<association>` va `<collection>` o'rnida bitta annotation turadi. Bog'lanish modelda e'lon qilingan (6-bo'lim), so'rovda faqat qaysilari kerakligi aytiladi. Natija tipi o'sha `Order`ning o'zi.

```
// feature/order/mapper/OrderMapper.bek
@Mapper(Order)
@Crud
unit OrderMapper {

    @Select
    @Optional
    @With(buyer, items)
    Order findFull(Long id) sql {
        SELECT * FROM orders WHERE id = :id
    }

    @Select
    @With(buyer)
    @Sort(allow = [createdAt, total], default = "-createdAt")
    Page<Order> search(OrderFilterRequest f, PageRequest page) sql {
        SELECT * FROM orders
        WHERE status      = :f.status?
          AND user_id     = :f.userId?
          AND created_at >= :f.createdFrom?
    }
}
```

- `@One` bog'lanish shu so'rovning o'zida `JOIN` bilan olinadi.
- `@Many` bog'lanish ikkinchi so'rov bilan olinadi (`WHERE order_id IN (...)`). Qatorlar ko'paymaydi, shuning uchun `Page` va `LIMIT` to'g'ri ishlaydi, N+1 muammosi ham bo'lmaydi.
- Ichma-ich yuklash nuqta bilan yoziladi: `@With(buyer, items.product)`.
- Bazaga aynan qaysi SQL ketishini `bek sql OrderMapper.findFull` ko'rsatadi.

JOIN'ni o'zing yozmoqchi bo'lsang, jadvalga bog'lanish nomini alias qilib berasan. Bunda `@With` kerak emas: til `buyer.*` qaysi field'ga tegishli ekanini nomidan biladi.

```
@Select
List<Order> expensive(Decimal min) sql {
    SELECT o.*, buyer.*
    FROM orders o
    JOIN users buyer ON buyer.id = o.user_id
    WHERE o.total >= :min AND buyer.status = 'ACTIVE'
}
```

Yuklanmagan bog'lanishni o'qishga urinish kompilyatsiya vaqtida ushlanadi:

```
error[E0508]: `order.items` yuklanmagan
  --> feature/order/usecase/GetOrder.bek:11:22
   |
 9 |         Order order = orders.get(id);
   |                       -------------- bu qiymat OrderMapper.findById'dan kelgan, u `items`'ni yuklamaydi
10 |
11 |         for (item in order.items) {
   |                      ^^^^^^^^^^^
   |
   = yordam: OrderMapper.findFull'ni chaqiring yoki so'rovga @With(items) qo'shing
```

#### `map` bloki: bog'lash paytida qiymatni o'zgartirish

Nom bo'yicha bog'lash yetmasa, `sql { }` dan keyin `map { }` bloki yoziladi. Unda natija modelining field'iga ifoda beriladi; `row` — tanlangan qatorning o'zi. Blokda tilga olinmagan field'lar odatdagidek nomi bo'yicha to'ldiriladi.

```
@Select
List<Order> daily(Date day) sql {
    SELECT o.*,
           (SELECT count(*) FROM order_items i WHERE i.order_id = o.id) AS items_raw,
           o.discount_percent
    FROM orders o
    WHERE o.created_at::date = :day
} map {
    itemCount = row.itemsRaw;
    total     = (row.total - row.total * row.discountPercent / 100).round(2);
}
```

- `row` ichida tanlangan barcha ustunlar bor, modelda field'i yo'qlari ham (`discountPercent`). Bunday ortiqcha ustun faqat `map` blokida ishlatilgandagina ruxsat etiladi.
- Blok ichida oddiy BekLang ifodalari, `if`, `match` va tayyor modullar (`json`, `time`) ishlaydi. Baza so'rovi yuborilmaydi, boshqa unit chaqirilmaydi.
- Tiplar tekshiriladi: `itemCount` `Integer` bo'lsa, o'ng tomon ham `Integer` bo'lishi shart.

Ikki tomonlama tekshiruv quyidagilarni talab qiladi:

- Natija tipining har bir field'iga aynan bitta ustun to'g'ri keladi.
- Tanlangan har bir ustun biror field'ga tushadi; ortiqcha ustun — xato.
- Ikki ustun bitta field'ga tushmaydi. JOIN'dagi `u.id` va `r.id` to'qnashuvi shu yerda ushlanadi va `AS` so'raladi.
- Ustun tipi field tipiga mos keladi.
- `LEFT JOIN`'dan kelgan ustun bo'sh bo'lishi mumkin, shuning uchun uning field'i `@Optional` bo'lishi shart.

Xato xabari qaysi ustun, qaysi field va qanday tuzatishni aytadi:

```
error[E0503]: `UserWithRole.roleName` uchun ustun tanlanmagan
  --> feature/user/mapper/UserMapper.bek:22:27
   |
22 |            r.name AS role_nam,
   |                      ^^^^^^^^ bu nom hech qaysi field'ga mos kelmadi
   |
   = ehtimol: role_name  (field: roleName)
   = yordam:  `AS role_name` deb yozing yoki field ustiga @Column("role_nam") qo'ying
```

### `bek sql` — so'rovni ko'z bilan tekshirish

`bek sql` mapper amalining yakuniy SQL'ini, tushib qolgan shartlarni va har ustun qaysi field'ga tushishini ko'rsatadi. Bazaga ulanmasdan ishlaydi.

```
$ bek sql UserMapper.search --f.status=ACTIVE

SELECT u.id, u.name, u.email, /* ... */ r.name AS role_name, (SELECT count(*) ...) AS order_count
FROM users u
JOIN roles r ON r.id = u.role_id
WHERE u.status = $1                       -- $1 = 'ACTIVE'

tushib qolgan shartlar: f.search, f.roleId, f.createdFrom, f.createdTo

ustun                     field                      tip
u.id                      UserWithRole.id            Long
u.name                    UserWithRole.name          String
r.name AS role_name       UserWithRole.roleName      String
(...) AS order_count      UserWithRole.orderCount    Integer
```

`bek dev` rejimida bajarilgan har bir so'rov logga shu ko'rinishda yoziladi: yakuniy SQL, parametrlar, tushib qolgan shartlar va sarflangan vaqt.

### Baza koddan keyin o'zgarsa

Jadvalni kimdir koddan keyin o'zgartirsa, uning hashi `bek.lock`'dagisiga mos kelmay qoladi va dastur ishga tushmaydi (7-bo'lim). Hash tekshiruvini chetlab o'tgan holat (masalan, ishlab turgan paytda ustun o'zgartirilgan) uchun ishlash vaqtidagi aniq xabar ham bor — noto'g'ri qiymat jimgina o'tib ketmaydi:

```
MappingError: UserMapper.search
  ustun:  users.phone      varchar, NULL bo'lishi mumkin
  field:  User.phone       String, majburiy
  sabab:  bazadan NULL keldi, lekin field @Optional emas
  yordam: field'ga @Optional qo'ying yoki ustunni NOT NULL qiling
```

### Mapper ushlaydigan mayda xatolar

| Xato | Qachon ushlanadi | Kod |
| --- | --- | --- |
| Ustun yoki `AS` nomida imlo xatosi | Kompilyatsiya | E0502, E0503 |
| Field uchun ustun tanlanmagan | Kompilyatsiya | E0503 |
| Hech qaysi field'ga tushmaydigan ortiqcha ustun | Kompilyatsiya | E0504 |
| Ikki ustun bitta field'ga tushgan | Kompilyatsiya | E0505 |
| Ustun va field tipi mos emas | Kompilyatsiya (jadval fayli bo'yicha) | E0506 |
| Bo'sh bo'lishi mumkin ustun majburiy field'ga tushgan | Kompilyatsiya (jadval fayli bo'yicha) | E0507 |
| Yuklanmagan bog'lanish yoki `@Computed` field o'qilgan | Kompilyatsiya | E0508 |
| `:param` nomi xato yoki tipi mos emas | Kompilyatsiya | E0502 |
| Bo'sh filter `= NULL` bo'lib ketishi | Kompilyatsiya | E0520 |
| `WHERE`'siz qolishi mumkin bo'lgan `UPDATE` yoki `DELETE` | Kompilyatsiya | E0521 |
| Bitta qator kutilgan joyga bir nechta qator kelgan | Ishlash vaqtida | `TooManyRows` |
| Ro'yxatdan o'tmagan jadval | Kompilyatsiya | E1003 |
| Baza sxemasi jadval faylidan farq qiladi | Kompilyatsiya (ulanish bo'lsa), ishga tushishda | E1002 |

### Filterlash: `:param?`

Parametr `?` bilan tugasa va qiymati bo'sh bo'lsa, u turgan shart butunlay tushib qoladi. Hamma shart tushsa `WHERE` ham tushadi.

```
@Select
@Sort(allow = [name, email, createdAt], default = "-createdAt")
Page<UserWithRole> search(UserFilterRequest f, PageRequest page) sql {
    SELECT u.*,
           r.name AS role_name,
           (SELECT count(*) FROM orders o WHERE o.user_id = u.id) AS order_count
    FROM users u
    JOIN roles r ON r.id = u.role_id
    WHERE (u.name ILIKE %:f.search?% OR u.email ILIKE %:f.search?%)
      AND u.status      = :f.status?
      AND u.role_id     = :f.roleId?
      AND u.created_at >= :f.createdFrom?
      AND u.created_at <  :f.createdTo?
}
```

Mijoz `GET /users?search=ali&status=ACTIVE&page=2&size=20&sort=name` yuborsa, bazaga shu ikki so'rov ketadi:

```sql
SELECT u.id, u.name, u.email, /* ... */ r.name AS role_name, (SELECT count(*) ...) AS order_count
FROM users u
JOIN roles r ON r.id = u.role_id
WHERE (u.name ILIKE $1 OR u.email ILIKE $1)
  AND u.status = $2
ORDER BY u.name ASC
LIMIT 20 OFFSET 20;

SELECT count(*)
FROM users u
JOIN roles r ON r.id = u.role_id
WHERE (u.name ILIKE $1 OR u.email ILIKE $1)
  AND u.status = $2;
```

`?` qoidalari:

- `?` faqat `@Optional` parametrga qo'yiladi. Majburiy parametrga qo'yilsa — xato.
- `@Optional` parametr `?`'siz taqqoslashda ishlatilsa — xato E0520: `= NULL` hech qachon rost bo'lmaydi.
- `OR` guruhida har qism alohida tushadi; guruh bo'shab qolsa, o'zi ham tushadi.
- `SET` ichida ham ishlaydi: bo'sh field yangilanmaydi.
- `UPDATE` va `DELETE`'da `WHERE` butunlay tushib qolishi mumkin bo'lsa — kompilyatsiya xatosi. Butun jadvalni tasodifan o'chirib bo'lmaydi.

### `#if` — murakkabroq shart

`?` yetmagan joyda SQL ichida `#if` ishlatiladi. Qavs ichida oddiy BekLang ifodasi turadi.

```
WHERE u.status = 'ACTIVE'
  #if (onlyBuyers) {
      AND EXISTS (SELECT 1 FROM orders o WHERE o.user_id = u.id)
  }
  #if (roleIds.notEmpty()) {
      AND u.role_id IN (:roleIds)
  } #else {
      AND u.role_id IS NOT NULL
  }
```

### Pagination

Amalning natijasi `Page<T>` bo'lib, parametrlarida `PageRequest` bo'lsa, qolganini til o'zi qiladi: `LIMIT` va `OFFSET` qo'shadi, jami sonni sanaydigan so'rovni yasaydi, saralashni qo'llaydi. SQL'ga hech narsa yozilmaydi.

- `PageRequest` so'rov satridan o'qiladi: `?page=2&size=20&sort=-createdAt,name`. `page` 1 dan boshlanadi, `-` kamayish tartibini bildiradi.
- `size` standart qiymati va yuqori chegarasi `env/`'dagi `[page]` bo'limida. Chegaradan oshsa — 422.
- Cheksiz lenta uchun `CursorRequest` va `Slice<T>` bor: sahifa raqami o'rniga kursor, sanash so'rovisiz.

```json
{
  "items": [],
  "page": 2,
  "size": 20,
  "total": 134,
  "totalPages": 7
}
```

### Saralash: `@Sort`

`allow` — mijoz saralashi mumkin bo'lgan field'lar ro'yxati. Ro'yxatda yo'q nom kelsa — 422. Field nomini ustun nomiga kompilyator o'giradi, mijoz yuborgan matn SQL'ga tushmaydi. Blokda `ORDER BY` yozilgan bo'lsa, u teng qiymatlar uchun oxirgi tartib bo'lib qoladi.

### Yozish so'rovlari

```
@Update
User patch(Long id, UpdateUserRequest r) sql {
    UPDATE users
    SET name       = :r.name?,
        email      = :r.email?,
        phone      = :r.phone?,
        role_id    = :r.roleId?,
        updated_at = now()
    WHERE id = :id
    RETURNING *
}

@Delete
Integer deleteBlocked(Date before) sql {
    DELETE FROM users WHERE status = 'BLOCKED' AND updated_at < :before
}
```

Natija tipi nimani qaytarishni belgilaydi: `Integer` — o'zgargan qatorlar soni, model — `RETURNING` natijasi, `void` — hech narsa.

### Kompilyatsiya vaqtida nima tekshiriladi

- SQL sintaksisi va amal ustidagi annotation bilan mosligi.
- Har bir `:param` amal parametrlarida borligi va tipi.
- Natija tipining har bir field'i `SELECT` ro'yxatida borligi.
- Jadval `database/` da ro'yxatdan o'tganligi, ustun nomlari, tiplari va `NULL` bo'lishi — jadval fayli bo'yicha, bazaga ulanmasdan.

Bazaning o'zi bilan solishtirish hash orqali bo'ladi (7-bo'lim).

## 9. Repository, UseCase, Service

Biznes logika faqat UseCase va Service'da yoziladi. Repository ma'lumotga kirishni yig'adi, lekin qoida bilmaydi. Qaysi kod qayerga tushishi quyidagi jadval bilan hal bo'ladi:

| Savol | Javob "ha" bo'lsa |
| --- | --- |
| Bu SQL'mi? | Mapper |
| So'rovlarni birlashtirish yoki keshmi? | Repository |
| Foydalanuvchining bitta amali (ro'yxatdan o'tish, buyurtma berish)mi? | UseCase |
| Bir nechta usecase'da takrorlanadigan qoidami? | Service |
| HTTP'ga tegishlimi (yo'l, status, header)? | Controller |
| Har bir so'rovga tegishlimi (auth, CORS, log)? | Filter |

### Dependency injection

```
@Inject UserRepository users;
```

- Ulash tip bo'yicha; field nomini o'zing tanlaysan.
- Har unit loyihada bitta nusxada yashaydi va holat saqlamaydi. Unit ichida `@Inject`'dan boshqa field bo'lmaydi.
- Scope, bean, lifecycle kabi tushunchalar yo'q.
- Ulash kompilyatsiya vaqtida bajariladi. Aylanma bog'liqlik (A → B → A) va qatlam qoidasining buzilishi — kompilyatsiya xatosi.

### Repository

```
// feature/user/repository/UserRepository.bek
@Repository
unit UserRepository {
    @Inject
    @Expose(insert, update, get, require, findByEmail, search)
    UserMapper mapper;
}
```

`@Expose` sanab o'tilgan mapper amallarini o'sha imzo bilan repository amaliga aylantiradi: `users.get(id)`, `users.search(...)`. Uzatib beradigan kod ham, "topilmadi" tekshiruvi ham yozilmaydi — `get` uni o'zi qiladi. Repository'da qo'lda amal faqat haqiqiy ish bo'lganda yoziladi: bir nechta so'rovni birlashtirish, kesh, bir nechta mapper'ni bitta tranzaksiyaviy amalga yig'ish. Ikki mapper'da bir xil nomli amal bo'lsa: `@Expose(insert as insertTerm)`.

Mapper faqat o'z feature'ining repository'siga ko'rinadi. Boshqa feature `UserRepository`'ni inject qiladi, `UserMapper`'ni emas.

### UseCase

- Bitta fayl, bitta usecase, bitta ochiq amal: `run`. Yordamchi amallar `private`.
- Kiradi: Request, oddiy tiplar, Principal. Chiqadi: Response, oddiy tip yoki `void`. DbModel qaytarib bo'lmaydi.
- `@Throws` yozilmaydi: chiqishi mumkin bo'lgan errorlarni kompilyator o'zi hisoblaydi (13-bo'lim). `bek throws CreateUser` ularni manbasi bilan ko'rsatadi.
- Tranzaksiya faqat shu yerda ochiladi.

```
// feature/user/usecase/CreateUser.bek
import role.RoleNotFound;
import role.RoleRepository;

@UseCase
unit CreateUser {
    @Inject UserRepository users;
    @Inject RoleRepository roles;

    @Transactional
    UserResponse run(CreateUserRequest request) {
        roles.require(request.roleId);

        User user = users.insert(request as new User {
            password = hash.password(request.password),
        });

        log.info("yangi foydalanuvchi: {user.id}");
        return user as UserResponse;
    }
}
```

`EmailTaken` bu yerda qo'lda tekshirilmagan: `User.email` ustida `@Unique(error = EmailTaken)` turgani uchun `insert` uni o'zi chiqaradi. `RoleNotFound` esa `roles.require(...)` dan keladi — ikkalasini ham kompilyator ko'radi va `bek docs`'ga yozadi. "Avval tekshir, keyin yoz" orasidagi poyga holati ham shu bilan yopiladi.

```
// feature/user/usecase/UpdateUser.bek
import core.AuthUser;

@UseCase
unit UpdateUser {
    @Inject UserRepository users;

    @Transactional
    UserResponse run(Long id, UpdateUserRequest request, AuthUser me) {
        User user = users.get(id);

        if (me.id != user.id && !me.hasRole("ADMIN")) {
            throw Forbidden;
        }

        User saved = users.update(user with request);
        return saved as UserResponse;
    }
}
```

"O'z profilini o'zi o'zgartiradi, administrator hammanikini" — biznes qoida, shuning uchun usecase'da. Rol nomini kodga yozmasdan, ish vaqtida sozlanadigan ruxsat bilan tekshirish ham mumkin: `me.can(...)` (12-bo'lim). Token tekshirish bu yerda yo'q: `AuthUser` tayyor qiymat bo'lib keladi.

### `@Transactional`

`run` boshida tranzaksiya ochiladi, oxirida tasdiqlanadi. Ichidan istalgan error chiqsa — hammasi bekor qilinadi. Shu `run` chaqirgan barcha repository va service amallari bitta tranzaksiyada ishlaydi.

Sozlash: `@Transactional(readOnly = true)`, `@Transactional(isolation = "serializable")`.

### Service

Service — bir nechta usecase'ga kerak bo'lgan biznes qoida. Unda bir nechta amal bo'lishi mumkin. O'zi tranzaksiya ochmaydi, chaqirgan usecase'nikiga qo'shiladi.

```
// feature/order/service/PriceService.bek
import core.AuthUser;
import discount.DiscountRepository;

@Service
unit PriceService {
    @Inject DiscountRepository discounts;

    Decimal total(List<OrderItem> items, AuthUser buyer) {
        Decimal sum = items.sum(i -> i.price * i.quantity);
        var discount = discounts.findActiveFor(buyer.id);

        if (discount == null) {
            return sum;
        }
        return sum - sum * discount.percent / 100;
    }
}
```

## 10. Controller

Controller faqat tarjimon: HTTP so'rovni usecase chaqiruviga, natijani HTTP javobga aylantiradi. Unda `if`, `for`, `throw` yozib bo'lmaydi — biznes logika controller'ga sizib kirishining oldi til darajasida olingan.

```
// feature/user/controller/UserController.bek
import core.AuthUser;

@Controller("/users")
unit UserController {
    @Inject ListUsers listUsers;
    @Inject GetUser getUser;
    @Inject CreateUser createUser;
    @Inject UpdateUser updateUser;
    @Inject DeleteUser deleteUser;

    /// Foydalanuvchilar ro'yxati
    @Get
    Page<UserDetailResponse> list(@Query UserFilterRequest filter, @Query PageRequest page) {
        return listUsers.run(filter, page);
    }

    /// Bitta foydalanuvchi
    @Get("/{id}")
    UserResponse get(@Path Long id) {
        return getUser.run(id);
    }

    /// Foydalanuvchi yaratish
    @Post
    @Status(201)
    UserResponse create(@Body CreateUserRequest request) {
        return createUser.run(request);
    }

    /// Foydalanuvchini o'zgartirish
    @Patch("/{id}")
    UserResponse update(@Path Long id, @Body UpdateUserRequest request, @Auth AuthUser me) {
        return updateUser.run(id, request, me);
    }

    /// Foydalanuvchini o'chirish
    @Delete("/{id}")
    void delete(@Path Long id) {
        deleteUser.run(id);
    }
}
```

Bu controller'da kirish cheklovi yozilmagan, shuning uchun tizimga kirgan har bir foydalanuvchi uni ishlata oladi. Cheklashning ikki yo'li bor: amal ustiga `@Roles("ADMIN")` yozish yoki RBAC modulini ulash. Modul ulansa, har amal o'zi ruxsat bo'ladi (`user.list`, `user.create` va hokazo) va kimga berilishi ish vaqtida sozlanadi. Ikkalasi 12-bo'limda.

### So'rovdan qiymat olish

| Annotation | Qayerdan oladi | Misol |
| --- | --- | --- |
| `@Path` | Yo'ldagi `{id}` | `@Path Long id` |
| `@Query` | So'rov satri: bitta qiymat yoki butun Request modeli | `@Query String q`, `@Query UserFilterRequest filter` |
| `@Body` | JSON tana, Request modeliga | `@Body CreateUserRequest request` |
| `@Header("X-Device")` | Sarlavha | `@Header("X-Device") String device` |
| `@Cookie("session")` | Cookie | `@Cookie("session") String session` |
| `@Auth` | Auth filteri qo'ygan joriy foydalanuvchi | `@Auth AuthUser me` |

- Tip o'zi o'giriladi: `"15"` → `Long`, `"2026-01-05"` → `Date`, `"ACTIVE"` → enum. O'girib bo'lmasa — 422, qaysi parametr ekani ko'rsatiladi.
- `@Path` nomi yo'ldagi `{ }` ichidagi nom bilan mos kelishi kompilyatsiya vaqtida tekshiriladi.
- Majburiy parametr kelmasa — 422. Ixtiyoriy qilish: `@Optional` yoki standart qiymat (`@Query Integer limit = 10`).
- So'rov satridagi ro'yxat: `?roleId=1,2,3` → `List<Long>`.

### Javob

- Qaytgan qiymat JSON'ga aylanadi, status 200. Boshqasi kerak bo'lsa `@Status(201)`. `void` amal 204 qaytaradi.
- Qaytarish mumkin: Response modeli, `Page<...>`, `List<...>`, oddiy tip.
- Fayl, yo'naltirish yoki maxsus sarlavha uchun tayyor `Response` tipi bor: `Response.file(bytes, "hisobot.xlsx")`, `Response.redirect(url)`.

### Controller cheklovlari

- Faqat UseCase inject qilinadi.
- Amal ichida `if`, `for`, `while`, `match`, `throw`, `try` ishlatilmaydi.
- Bitta amal bitta usecase'ni chaqiradi.
- DbModel nomi controller faylida uchramaydi.
- Ikki amal bir xil metod va yo'lga ega bo'lsa — kompilyatsiya xatosi.

### `bek routes`

Barcha yo'llar koddan o'qiladi, alohida route fayli yo'q. Umumiy old qo'shimcha (`/api/v1`) `env/`'dagi `[server]` bo'limida beriladi.

```
GET     /api/v1/users         UserController.list      user.list
GET     /api/v1/users/{id}    UserController.get       user.get
POST    /api/v1/users         UserController.create    user.create
PATCH   /api/v1/users/{id}    UserController.update    user.update
DELETE  /api/v1/users/{id}    UserController.delete    user.delete
POST    /api/v1/auth/login    AuthController.login     @Public
```

Oxirgi ustun kirish talabini ko'rsatadi. Bu misolda RBAC moduli ulangan, shuning uchun har amalning ruxsat nomi chiqqan. Modul ulanmagan loyihada bu yerda `auth` yoki `@Roles`'dagi rollar turadi.

`bek docs` shu ma'lumotdan OpenAPI hujjatini yasaydi: tiplar modeldan, cheklovlar validatsiya annotation'laridan, xato javoblari `@Throws`'dan, tavsif `///` izohlardan olinadi.

## 11. Filterlar: CORS va auth

Auth, CORS va har bir so'rovga tegishli boshqa ishlar filterda yashaydi. Biznes kod token, sarlavha yoki origin haqida hech narsa bilmaydi: unga tayyor `AuthUser` qiymati keladi.

### Filter zanjiri bitta joyda

```
// Main.bek
import core.AuthFilter;
import core.CorsFilter;
import core.RequestIdFilter;

@App
@Filters(RequestIdFilter, CorsFilter, AuthFilter)
unit Main {

    @OnStart
    void start() {
        log.info("shop-api ishga tushdi");
    }
}
```

Filterlar shu ro'yxatdagi tartibda, chapdan o'ngga ishlaydi. Tartibni bilish uchun boshqa faylga qarash kerak emas.

### Filter yozish

Har filterda bitta amal bor: `handle`. `next.run` gacha yozilgan kod so'rov kirayotganda, undan keyingisi javob chiqayotganda ishlaydi. `next.run` chaqirilmasa, so'rov shu yerda to'xtaydi.

```
// core/filter/RequestIdFilter.bek
@Filter
unit RequestIdFilter {

    Response handle(Request req, Next next) {
        String id = req.header("X-Request-Id") or uuid.new().toString();
        Response res = next.run(req.withTraceId(id));
        return res.withHeader("X-Request-Id", id);
    }
}
```

### CORS

`@Cors` qo'yilgan filterga `handle` yozilmaydi, uni annotation yasaydi. `OPTIONS` so'rovlariga ham o'zi javob beradi.

```
// core/filter/CorsFilter.bek
@Filter
@Cors(
    origins     = "${cors.origins}",
    methods     = [GET, POST, PATCH, DELETE],
    headers     = ["Authorization", "Content-Type"],
    credentials = true,
    maxAge      = 3600
)
unit CorsFilter { }
```

### Auth

Auth uch qismga bo'lingan va har biri o'z joyida hal bo'ladi:

| Savol | Qayerda hal bo'ladi |
| --- | --- |
| Bu kim? (token, sessiya, API kalit) | `AuthFilter` |
| Bu yo'lga kirishga haqqi bormi? | Til o'zi tekshiradi: `@Public`, `@Authenticated`, `@Roles` yoki ruxsat (12-bo'lim) |
| Aynan shu yozuvga haqqi bormi? (o'z buyurtmasi, o'z profili) | UseCase |

Joriy foydalanuvchining shakli loyihada bir marta e'lon qilinadi:

```
// core/principal/AuthUser.bek
@Principal
data AuthUser {
    Long id;

    @Role
    String role;
}
```

```
// core/config/AuthConfig.bek
@Config("auth")
data AuthConfig {
    @Secret
    String secret;

    Integer tokenMinutes = 60;
}
```

```
// core/filter/AuthFilter.bek
@Filter
unit AuthFilter {
    @Inject AuthConfig config;

    Response handle(Request req, Next next) {
        var header = req.header("Authorization");
        if (header == null) {
            return next.run(req);
        }

        String token = header.removePrefix("Bearer ");
        AuthUser me = jwt.read(token, config.secret, AuthUser) or throw Unauthorized;

        return next.run(req.withAuth(me));
    }
}
```

Bu eng sodda ko'rinish: rol tokenning o'zida keladi. Rol va ruxsatlarni bazada saqlab, ish vaqtida o'zgartirish kerak bo'lsa, shu filterga tegmasdan RBAC moduli ulanadi (12-bo'lim).

Filter faqat "bu kim" degan savolga javob beradi. Token bo'lmasa so'rovni o'tkazib yuboradi, chunki yo'l ochiq bo'lishi mumkin. Qolganini til o'zi tekshiradi:

1. Yo'l `@Public` — tekshiruvsiz o'tadi.
2. `AuthUser` qo'yilmagan — 401 `Unauthorized`.
3. Yo'l `@Authenticated` — o'tadi.
4. `@Roles` yoki ruxsat talabi bajarilmagan — 403 `Forbidden`.
5. Aks holda controller amali chaqiriladi.

**Standart holat — yopiq.** Annotation qo'yilmagan har bir yo'l kamida tizimga kirishni talab qiladi, RBAC ulangan bo'lsa o'z ruxsatini ham. Ochiq yo'l `@Public` bilan aniq belgilanadi. Annotation'ni unutish ochiq endpoint'ga emas, yopiq endpoint'ga olib keladi.

```
// feature/auth/controller/AuthController.bek
@Controller("/auth")
@Public
unit AuthController {
    @Inject LoginUser loginUser;

    @Post("/login")
    @RateLimit(5, per = "1m")
    TokenResponse login(@Body LoginRequest request) {
        return loginUser.run(request);
    }
}
```

`@Config("auth")` `env/` faylidagi `[auth]` bo'limiga bog'lanadi. Majburiy qiymat yo'q bo'lsa, dastur ishga tushmaydi va qaysi kalit yetishmayotganini aytadi.

Bitta yo'lga qo'shimcha filter kerak bo'lsa: `@Use(AuditFilter)`.

## 12. RBAC: rollar va ruxsatlar

Kirishni cheklashning uch yo'li bor va qaysi biridan yurishni dasturchi o'zi tanlaydi: annotation'da yozilgan rollar, bitta annotation bilan ulanadigan tayyor RBAC moduli yoki o'zing yozgan RBAC. Bu tilning umumiy qoidasi: tayyor yechim bor, lekin qo'lda yozish yo'li doim ochiq. `@Crud` va qo'lda SQL qanday yonma-yon tursa, `@Roles` va `@Rbac` ham shunday.

| Yo'l | Nima yoziladi | Rol va ruxsatlar qayerda turadi | Qachon mos |
| --- | --- | --- | --- |
| 1. Annotation | Amal ustida `@Roles("ADMIN")` | Kodda va tokenda | Rollar kam va kamdan-kam o'zgaradi |
| 2. Tayyor modul | `bek add rbac` va `Main.bek`'da `@Rbac` | Bazada; ish vaqtida API orqali o'zgaradi | Admin paneldan sozlanadigan dinamik ruxsatlar |
| 3. O'z RBAC'ing | `bek eject rbac` yoki noldan yozilgan kod | O'zing hal qilasan | Tayyor modul yetmaganda |

Uchalasini aralashtirish mumkin: modul ulangan loyihada ham ayrim amallarga `@Roles` yozsa bo'ladi.

### Kirish darajalari

| Amal ustidagi yozuv | Kim kira oladi |
| --- | --- |
| `@Public` | Hamma, tokensiz ham |
| `@Authenticated` | Tizimga kirgan har bir foydalanuvchi |
| `@Roles("ADMIN", "MANAGER")` | Shu rollardan biriga ega foydalanuvchi |
| `@Permission("report.view")` | Shu nomdagi ruxsatga ega foydalanuvchi |
| hech narsa | RBAC ulanmagan bo'lsa: tizimga kirgan har kim. Ulangan bo'lsa: shu amalning avtomatik ruxsatiga ega foydalanuvchi |

"RBAC ulangan" degani bitta narsa: `@Principal` modelida `@Permissions` field'i bor. Annotation controller ustiga qo'yilsa, uning barcha amallariga tegishli bo'ladi.

### 1-yo'l: annotation'da yozilgan rollar

Jadval ham, paket ham kerak emas. Rol tokenning ichida keladi, `jwt.read` uni `@Role` field'iga o'qiydi.

```
// core/principal/AuthUser.bek
@Principal
data AuthUser {
    Long id;

    @Role
    String role;
}
```

```
/// Foydalanuvchini o'chirish
@Delete("/{id}")
@Roles("ADMIN")
void delete(@Path Long id) {
    deleteUser.run(id);
}
```

Kod ichida rol `me.hasRole("ADMIN")` bilan tekshiriladi. Kamchiligi bitta: kim nima qila olishini o'zgartirish uchun kodni o'zgartirib, qayta deploy qilish kerak.

### 2-yo'l: tayyor RBAC moduli

`@Crud` mapper'ga tayyor amallarni bergani kabi, `@Rbac` loyihaga tayyor RBAC'ni beradi. Ulash uch qadam: paket, jadvallar, annotation.

```bash
bek add rbac      # paketni o'rnatish
bek rbac schema   # uchta jadval faylini database/main/public/ ga yozadi
bek db apply      # jadvallarni bazada yaratadi va hashlarni bek.lock'ga yozadi
```

```
// Main.bek
import core.AuthFilter;
import core.CorsFilter;
import core.RequestIdFilter;

@App
@Filters(RequestIdFilter, CorsFilter, AuthFilter)
@Rbac
unit Main { }
```

```
// core/principal/AuthUser.bek
@Principal
data AuthUser {
    @Id
    Long id;

    @Role
    List<String> roles = [];

    @Permissions
    Set<String> permissions = [];
}
```

Shundan keyin boshqa kod yozilmaydi:

- Har bir controller amali o'zi ruxsatga aylanadi.
- `@Rbac` har so'rovda, `AuthFilter`'dan keyin, foydalanuvchining rollari va ruxsatlarini bazadan (kesh orqali) o'qib, `@Role` va `@Permissions` field'lariga yozadi. Foydalanuvchini `@Id` field'i bo'yicha topadi. `AuthFilter` o'zgarmaydi.
- Rol va ruxsatlarni boshqaradigan API `/rbac` ostida paydo bo'ladi.

| Tushuncha | Qayerda yashaydi | Kim va qachon o'zgartiradi |
| --- | --- | --- |
| Ruxsat (permission) | Kodda: har controller amali bitta ruxsat | Dasturchi; amal yozilganda o'zi paydo bo'ladi |
| Rol | Bazada: `roles` | Administrator, ish vaqtida |
| Rolning ruxsatlari | Bazada: `role_permissions` | Administrator, ish vaqtida |
| Foydalanuvchining rollari | Bazada: `user_roles` | Administrator, ish vaqtida |

#### Ruxsat nomi o'zi yasaladi

Nom qoidasi: controller nomi va amal nomi. `UserController.create` → `user.create`, `OrderItemController.list` → `order-item.list`. Controller'ga buning uchun hech narsa yozilmaydi.

```
@Controller("/users")
unit UserController {
    @Inject ListUsers listUsers;
    @Inject CreateUser createUser;

    /// Foydalanuvchilar ro'yxati
    @Get
    Page<UserDetailResponse> list(@Query UserFilterRequest filter, @Query PageRequest page) {
        return listUsers.run(filter, page);      // ruxsat: user.list
    }

    /// Foydalanuvchi yaratish
    @Post
    @Status(201)
    UserResponse create(@Body CreateUserRequest request) {
        return createUser.run(request);          // ruxsat: user.create
    }
}
```

`///` izoh ruxsatning tavsifi bo'ladi: admin panel ro'yxatda aynan shuni ko'rsatadi.

`@Permission` nomni qo'lda beradi. Bir nechta amalga bir xil nom berilsa, ular bitta ruxsat bo'ladi. Controller ustiga qo'yilsa, uning barcha amallariga tegishli:

```
@Controller("/reports")
@Permission("report.view")
unit ReportController { ... }
```

#### Jadvallar va boshqaruv API'si

`bek rbac schema` quyidagi uchta jadval faylini `database/main/public/` ga yozadi; `bek db apply` ularni bazada yaratadi. Jadvallar boshqa ro'yxatdagi jadvallar kabi hash bilan tekshiriladi.

| Jadval | Ustunlar | Ma'nosi |
| --- | --- | --- |
| `roles` | `id`, `code`, `name` | Rollar: `admin`, `manager`, `operator` |
| `role_permissions` | `role_id`, `permission` | Rolga berilgan ruxsat nomlari |
| `user_roles` | `user_id`, `role_id` | Foydalanuvchiga biriktirilgan rollar |

Boshqaruv API'si `/rbac` ostida paydo bo'ladi. Hammasi bitta `rbac.manage` ruxsati bilan himoyalangan:

| Metod va yo'l | Vazifasi |
| --- | --- |
| `GET /rbac/permissions` | Koddan yig'ilgan ruxsatlar katalogi: nom, guruh, tavsif, metod, yo'l |
| `GET /rbac/roles` | Rollar ro'yxati |
| `POST /rbac/roles` | Yangi rol |
| `DELETE /rbac/roles/{id}` | Rolni o'chirish |
| `GET /rbac/roles/{id}/permissions` | Rolning ruxsatlari |
| `PUT /rbac/roles/{id}/permissions` | Rolning ruxsatlarini belgilash |
| `GET /rbac/users/{id}/roles` | Foydalanuvchining rollari |
| `PUT /rbac/users/{id}/roles` | Foydalanuvchining rollarini belgilash |

Admin panel katalogni o'qiydi, belgilash katakchalarini chizadi va ikki so'rov bilan hammasini sozlaydi:

```
PUT /api/v1/rbac/roles/3/permissions
{ "permissions": ["user.list", "user.get", "order.*"] }

PUT /api/v1/rbac/users/15/roles
{ "roleIds": [3, 5] }
```

- O'zgarish uchun qayta deploy ham, qayta login ham kerak emas: tokenda faqat foydalanuvchi `id`'si turadi, rol va ruxsatlar har so'rovda bazadan (kesh orqali) olinadi.
- `order.*` — `order` guruhidagi barcha ruxsatlar, keyin qo'shiladiganlari ham.
- `*` — barcha ruxsatlar. Birinchi administrator shunday yaratiladi: `bek rbac schema` yozgan `seed.sql` oxirida `admin` roli, unga `*` ruxsati va uni birinchi foydalanuvchiga biriktirish bor.

#### Modulni sozlash

| Nima kerak | Qanday qilinadi |
| --- | --- |
| API yo'lini o'zgartirish | `@Rbac(path = "/admin/access")` |
| Jadval nomlariga old qo'shimcha | `@Rbac(prefix = "acl_")` |
| Kesh muddati | `@Rbac(cache = "5m")` |
| Tayyor API o'rniga o'zingnikini yozish | `@Rbac(api = false)`; o'z usecase'laringda `rbac.createRole(...)`, `rbac.setPermissions(...)`, `rbac.setRoles(...)` chaqiriladi |
| Hammasini o'zgartirish | `bek eject rbac` (3-yo'l) |

### 3-yo'l: o'z RBAC'ing

`bek eject rbac` modul kodini `feature/rbac/` papkasiga oddiy BekLang kodi qilib ko'chiradi: modellar, mapper'lar, repository, usecase'lar, controller. Shundan keyin kod seniki, `@Rbac` esa kerak emas. Bu `@Crud`'dan qo'lda yozilgan SQL'ga o'tishning o'zi. Kodning yuragi uchta fayl. Foydalanuvchining ruxsatlari bitta so'rov bilan olinadi:

```
// feature/rbac/mapper/RolePermissionMapper.bek
@Mapper(RolePermission)
@Crud(only = [insertAll])
unit RolePermissionMapper {

    @Select
    List<String> ofUser(Long userId) sql {
        SELECT DISTINCT rp.permission
        FROM user_roles ur
        JOIN role_permissions rp ON rp.role_id = ur.role_id
        WHERE ur.user_id = :userId
    }

    @Delete
    Integer clear(Long roleId) sql {
        DELETE FROM role_permissions WHERE role_id = :roleId
    }
}
```

Repository keshlaydi va o'zgarishda keshni tozalaydi:

```
// feature/rbac/repository/RbacRepository.bek
@Repository
unit RbacRepository {
    @Inject RoleMapper roles;
    @Inject RolePermissionMapper rolePermissions;
    @Inject UserRoleMapper userRoles;

    @Cache(ttl = "1m", key = "permissions:{userId}")
    Set<String> permissionsOf(Long userId) {
        return rolePermissions.ofUser(userId).toSet();
    }

    @CacheEvict("permissions:*")
    void replacePermissions(Long roleId, List<String> names) {
        rolePermissions.clear(roleId);
        rolePermissions.insertAll(names.map(n -> new RolePermission { roleId, permission = n }));
    }
}
```

Usecase mavjud bo'lmagan ruxsat nomini rolga yozib qo'yishga yo'l qo'ymaydi:

```
// feature/rbac/usecase/SetRolePermissions.bek
@UseCase
unit SetRolePermissions {
    @Inject RbacRepository rbac;

    @Transactional
    void run(Long roleId, SetPermissionsRequest request) {
        rbac.requireRole(roleId);

        for (name in request.permissions) {
            if (!permission.exists(name)) {
                throw UnknownPermission(name);
            }
        }

        rbac.replacePermissions(roleId, request.permissions);
    }
}
```

`permission` — tayyor modul. `permission.catalog()` koddan yig'ilgan ro'yxatni beradi, `permission.exists(name)` nom yoki `order.*` kabi shablon katalogda borligini tekshiradi.

Kesh bitta nusxa ichida ishlaydi. Dastur bir nechta nusxada yurgan bo'lsa, o'zgarish boshqa nusxalarda ko'pi bilan `ttl` muddatida (bir daqiqa) kuchga kiradi.

Noldan yozsang ham til faqat bitta narsani so'raydi: Principal'ning `@Permissions` field'i to'ldirilgan bo'lsin. Qayerdan to'ldirish sening ishing: o'z jadvallaring, tashqi servis yoki LDAP. `@Rbac` bo'lmaganda buni `AuthFilter` qiladi; `access` bu yerda `feature/rbac/` ichidagi `AccessService`:

```
AuthUser me = jwt.read(token, config.secret, AuthUser) or throw Unauthorized;
Set<String> permissions = access.permissionsOf(me.id);

return next.run(req.withAuth(me with { permissions }));
```

### Kod ichida tekshirish: `me.can`

"Faqat o'z yozuvini o'zgartira oladi, lekin maxsus ruxsati borlar hammanikini" kabi qoida endpoint darajasida hal bo'lmaydi. U usecase'da tekshiriladi:

```
if (me.id != user.id && !me.can("user.update-any")) {
    throw Forbidden;
}
```

- Endpoint'ga bog'lanmagan bunday ruxsat `@DefinePermission("user.update-any", "Istalgan foydalanuvchini o'zgartirish")` bilan e'lon qilinadi. U shu ruxsatni tekshiradigan usecase ustiga yoziladi va katalogda paydo bo'ladi.
- `me.can(...)` — Principal'ning tayyor amali. `*` va `order.*` shablonlarini tushunadi.
- Katalogda yo'q nom yozilsa — kompilyatsiya xatosi E0801, eng yaqin nom taklif qilinadi. Imlo xatosi tufayli hech kimga berilmagan ruxsat tekshirilib qolmaydi.
- 1-yo'lda xuddi shu qoida rol bilan yoziladi: `me.hasRole("ADMIN")`.

### Amal nomi o'zgarsa

Ruxsat nomi amal nomidan yasalgani uchun, amalni qayta nomlash rollardan ruxsatni jimgina olib qo'yishi mumkin edi. Bunga yo'l qo'yilmaydi: katalog nusxasi `bek.lock` ichida saqlanadi, va ruxsat koddan yo'qolsa `bek check` E0803 bilan to'xtaydi.

`bek rbac sync` nima bo'lganini so'raydi (o'chirildi yoki nomi o'zgardi), `bek.lock`'ni yangilaydi va bazani tuzatadigan SQL'ni chiqaradi:

```sql
UPDATE role_permissions SET permission = 'user.search' WHERE permission = 'user.list';
```

## 13. Errorlar

Error — `error` kalit so'zi bilan bir qatorda e'lon qilinadi. Uni `throw` qilasan, qolganini til bajaradi: yuqoriga uzatadi, tranzaksiyani bekor qiladi, HTTP javobga aylantiradi. Controller'da ham, usecase'da ham `try / catch` yozish odatda kerak bo'lmaydi.

### E'lon qilish

Feature'ning barcha error'lari bitta faylda — feature ildizidagi `Errors.bek`'da. Umumiylari — `core/Errors.bek`'da.

```
// feature/user/Errors.bek
error UserNotFound(Long id)              = 404 "Foydalanuvchi topilmadi: {id}";
error EmailTaken(String email)           = 409 "Bu email band: {email}";
error CannotBlockSelf                    = 409 "O'zingizni bloklay olmaysiz";
error LoginBlocked(@Secret String email) = 403 "Hisob bloklangan";
```

- Qavs ichida — error'ning parametrlari; ular javobdagi `details`'ga tushadi. `@Secret` parametr tushmaydi. Parametrsiz error qavssiz yoziladi.
- `=` dan keyin — HTTP status va odam o'qiydigan matn; `{ }` ichiga parametrlar qo'yiladi.
- `code` alohida yozilmaydi: u nomdan yasaladi (`UserNotFound` → `USER_NOT_FOUND`). Nom loyihada yagona, demak `code` ham yagona.

### Chiqarish

```
throw EmailTaken(request.email);
throw ClassroomFull(classroomId, capacity = classroom.capacity);   // nomli argument ham bo'ladi
throw CannotBlockSelf;

User user = users.findById(id) or throw UserNotFound(id);
```

### Mijoz ko'radigan javob

```json
{
  "code": "USER_NOT_FOUND",
  "message": "Foydalanuvchi topilmadi: 15",
  "details": { "id": 15 },
  "traceId": "8f1c2a7e"
}
```

Validatsiya xatosi ham shu shaklda, faqat field'lar bo'yicha:

```json
{
  "code": "VALIDATION_FAILED",
  "message": "So'rov ma'lumotlari noto'g'ri",
  "fields": {
    "email": "EMAIL",
    "name": "LENGTH_MIN"
  },
  "traceId": "8f1c2a7f"
}
```

`details` — error'ning field'lari. `@Secret` field bu yerga ham chiqmaydi.

### Errorlar ro'yxatini kompilyator hisoblaydi

Har bir amal chiqarishi mumkin bo'lgan errorlar to'plami chaqiruvlar zanjiri bo'yicha o'zi hisoblanadi: `throw`, `or throw`, `@Unique(error = ...)`, `get`/`require` va bitta qatorli `@Select`'ning `notFound`'i, chaqirilgan repository va service amallari. `@Throws` yozish shart emas.

- `bek docs` har endpoint'ning xato javoblarini shu to'plamdan oladi — ro'yxat hech qachon eskirmaydi.
- `bek throws CreateLesson` to'plamni manbasi bilan ko'rsatadi: `ScheduleConflict` ← `schedule.requireFree` ← `ScheduleService:18`.
- `@Throws(A, B)` ixtiyoriy shartnoma: usecase yoki service ustiga yozilsa, hisoblangan to'plamning har bir error'i ro'yxatda bo'lishi shart (E0610). Ro'yxatdagi ortiqcha error — xato emas. Bu katta jamoada "bu usecase'dan yangi xato chiqmasin" degan kelishuvni qotirish uchun.

### Tutish

```
try {
    payments.charge(order);
} catch (PaymentDeclined e) {
    orders.update(order with { status = FAILED });
    throw OrderNotPaid(order.id, reason = e.reason);
}
```

- `try / catch` faqat UseCase, Service va Filter'da ishlatiladi.
- Faqat nomi aniq error tutiladi. "Hammasini tut" degan shakl yo'q, shuning uchun xato jimgina yutilib ketmaydi.
- `finally` bor.

### Tayyor errorlar

| Error | Status | Qachon chiqadi |
| --- | --- | --- |
| `BadRequest` | 400 | So'rovni o'qib bo'lmadi (buzilgan JSON) |
| `Unauthorized` | 401 | Yo'l yopiq, foydalanuvchi aniqlanmagan |
| `Forbidden` | 403 | Rol mos emas |
| `NotFound` | 404 | Bunday yo'l yo'q |
| `ValidationFailed` | 422 | Validatsiya yoki tip o'girish o'tmadi |
| `TooManyRequests` | 429 | `@RateLimit` chegarasi |
| `InternalError` | 500 | Kutilmagan xato |

`Unauthorized` va `Forbidden`'ni o'z kodingda ham `throw` qilish mumkin.

### Kutilmagan xatolar

Baza uzilishi, tashqi servisning javob bermasligi, sonning tipga sig'may qolishi — bular `InternalError` (500) bo'lib chiqadi. Mijozga faqat `code` va `traceId` ketadi, tafsilot logga yoziladi. Ular errorlar to'plamiga kirmaydi.

## 14. To'liq misol: `user` feature

Qidiruv, pagination, saralash, validatsiya, ruxsatlar va tranzaksiyaga ega to'liq CRUD taxminan 200 qator BekLang kodiga sig'adi. Modellar, mapper, repository, controller va uchta usecase yuqoridagi bo'limlarda ko'rsatilgan; quyida qolgan fayllar va bitta so'rovning to'liq yo'li.

### Qolgan fayllar

```
// feature/user/Enums.bek
enum UserStatus { ACTIVE, BLOCKED }
```

```
// feature/user/usecase/ListUsers.bek
@UseCase
unit ListUsers {
    @Inject UserRepository users;

    Page<UserDetailResponse> run(UserFilterRequest filter, PageRequest page) {
        return users.search(filter, page) as Page<UserDetailResponse>;
    }
}
```

`GetUser` usecase'i 1-bo'limdagi misolning o'zi.

```
// feature/user/usecase/DeleteUser.bek
@UseCase
unit DeleteUser {
    @Inject UserRepository users;

    @Transactional
    void run(Long id) {
        if (!users.deleteById(id)) {
            throw UserNotFound(id);
        }
    }
}
```


### Bitta so'rovning yo'li

`GET /api/v1/users?search=ali&status=ACTIVE&page=2&size=20&sort=name`

1. `RequestIdFilter` so'rovga `traceId` beradi.
2. `CorsFilter` origin'ni tekshiradi.
3. `AuthFilter` tokendan `AuthUser` yasaydi.
4. Til kirish talabini tekshiradi: yo'l `@Public` emas, demak `AuthUser` bo'lishi shart. RBAC moduli ulangan bo'lsa, `user.list` ruxsati ham tekshiriladi.
5. So'rov satri `UserFilterRequest` va `PageRequest`'ga o'giriladi: `search` kesiladi va uzunligi tekshiriladi, `"ACTIVE"` enum'ga aylanadi, `sort=name` ruxsat etilgan ro'yxatdan qidiriladi.
6. `UserController.list` chaqiriladi va `ListUsers.run`'ga uzatadi.
7. `ListUsers` `UserRepository.search`'ni chaqiradi; u `@Expose` orqali `UserMapper.search`'ning o'zi.
8. Mapper bo'sh kelgan filterlarning (`roleId`, `createdFrom`, `createdTo`) shartlarini tashlab, ikkita SQL yuboradi va `Page<UserWithRole>` qaytaradi.
9. `as Page<UserDetailResponse>` har bir qatordan `password` va `updatedAt`'ni qirqadi.
10. Natija JSON bo'lib, 200 status bilan qaytadi.

Istalgan qadamda error chiqsa, zanjir to'xtaydi va error JSON javobga aylanadi.

### Dasturchi nimani yozmadi

- `count(*)` so'rovi, `LIMIT`, `OFFSET`, `ORDER BY`.
- Har bir filter uchun "bo'sh bo'lmasa qo'sh" sharti.
- So'rov satrini tipga o'girish va validatsiya kodi.
- DbModel'dan Response'ga field'ma-field ko'chirish.
- Token o'qish va rol tekshirish (biznes kod ichida).
- `try / catch`, HTTP status tanlash, xato javobini yig'ish.
- `@Throws` ro'yxati, `get`/`require` amallari, "topilmadi" tekshiruvi, oddiy `SELECT`'lar.
- Migratsiya fayllari: jadval fayli o'zgaradi, `ALTER`'ni `bek db diff` yozadi.
- Getter, setter, konstruktor, DI sozlamasi, route fayli. `import` faqat feature'lar orasida va uni IDE o'zi yozadi.

## 15. Kompilyator majburlaydigan qoidalar

Quyidagi har bir qoida buzilsa, loyiha kompilyatsiya bo'lmaydi. Bular ogohlantirish emas, xato — Spring'da kelishuv bo'lgan narsa BekLang'da qonun.

| Kod | Guruh | Qoida |
| --- | --- | --- |
| E0101 | Tuzilma | Ruxsat etilmagan papka yoki fayl |
| E0102 | Tuzilma | Faylda bittadan ortiq e'lon (`Errors.bek` va `Enums.bek`'dan tashqari) |
| E0103 | Tuzilma | Fayl nomi e'lon nomi bilan aynan bir xil emas (PascalCase: `CreateUser.bek`) |
| E0104 | Tuzilma | E'lon o'z rolining papkasida emas |
| E0105 | Tuzilma | Nom qoidasi buzilgan (`Request` / `Response`, `Controller`, harf uslubi) |
| E0106 | Tuzilma | Loyihada bir xil nomli ikkita e'lon |
| E0107 | Tuzilma | Boshqa feature yoki `core` tipi import qilinmagan |
| E0108 | Tuzilma | Ishlatilmagan, takroriy yoki o'z feature'idan import (ogohlantirish) |
| E0109 | Tuzilma | Noto'g'ri import: tip ko'rsatilgan feature'da yo'q yoki shakl `import feature.Tip;` emas |
| E0201 | Tip | `@Optional` qiymat tekshirilmasdan ishlatilgan |
| E0202 | Tip | Majburiy field berilmagan |
| E0203 | Tip | `match` enum'ning hamma qiymatini qamramagan |
| E0204 | Tip | `data` field'ini yoki parametrni qayta yozishga urinish |
| E0205 | Tip | Kichik harfli eski tip nomi (`int` → `Integer`, `bigint` → `Long`, `string` → `String` …) |
| E0206 | Tip | Ifoda sifatidagi `if`'da `else` yo'q yoki `match` barcha holatni qamramagan |
| E0301 | Qatlam | Ruxsat etilmagan unit inject qilingan |
| E0302 | Qatlam | Aylanma bog'liqlik |
| E0303 | Qatlam | Controller amalida `if`, sikl, `throw` yoki `try` |
| E0304 | Qatlam | `@Transactional` usecase'dan boshqa joyda |
| E0305 | Qatlam | Unit ichida `@Inject`'dan boshqa field |
| E0401 | Model | DbModel controller'da uchragan yoki usecase'dan qaytgan |
| E0412 | Model | `@Secret` field Response'ga kiritilgan |
| E0413 | Model | `as` uchun field yetishmaydi |
| E0414 | Model | Request javob qilib qaytarilgan yoki Response `@Body` bo'lgan |
| E0501 | SQL | Sintaksis xato yoki annotation bilan mos emas |
| E0502 | SQL | Noma'lum jadval, ustun yoki `:param` |
| E0503 | SQL | Natija tipining field'i `SELECT`'da yo'q |
| E0504 | SQL | Hech qaysi field'ga tushmaydigan ortiqcha ustun |
| E0505 | SQL | Ikki ustun bitta field'ga tushgan |
| E0506 | SQL | Ustun va field tipi mos emas |
| E0507 | SQL | Bo'sh bo'lishi mumkin ustun majburiy field'ga tushgan |
| E0508 | SQL | Yuklanmagan bog'lanish yoki `@Computed` field o'qilgan |
| E0520 | SQL | `@Optional` parametr `?`'siz ishlatilgan |
| E0521 | SQL | `UPDATE` yoki `DELETE`'da `WHERE` tushib qolishi mumkin |
| E0522 | SQL | Bitta qatorli `@Select` `@Optional` emas, lekin model'da `notFound` yo'q yoki uning parametrlari amal parametrlariga mos emas |
| E0523 | SQL | Nomdan yasaladigan so'rov: nomdagi field modelda yo'q yoki parametr mos emas |
| E0610 | Error | `@Throws` yozilgan, lekin chiqishi mumkin bo'lgan error'ni qamramagan |
| E0611 | Error | `error` e'loni noto'g'ri joyda (`Errors.bek`'dan tashqarida) yoki argumentlar parametrlarga mos emas |
| E0701 | HTTP | Ikki amal bir xil metod va yo'lga ega |
| E0702 | HTTP | `@Path` nomi yo'lda yo'q |
| E0801 | Ruxsat | `me.can` ichida katalogda yo'q ruxsat nomi |
| E0802 | Ruxsat | `@DefinePermission` nomi mavjud ruxsat bilan to'qnashgan |
| E0803 | Ruxsat | Ruxsat koddan yo'qolgan, `bek rbac sync` bajarilmagan |
| E1001 | Baza | Jadval fayli hashi `bek.lock`'dagisiga mos emas (fayl baza bilan tasdiqlanmagan) |
| E1002 | Baza | Jadval fayli haqiqiy bazadagi jadvaldan farq qiladi |
| E1003 | Baza | Ro'yxatdan o'tmagan jadval yoki sxema (mapper, `@DbModel`, `references`) |
| E1004 | Baza | DbModel field'i ustunga mos emas: ustun yo'q, tip yoki `NULL` bo'lishi farq qiladi |
| E1005 | Baza | Jadval fayli: nomi jadval nomiga teng emas, joyi yoki sintaksisi xato |
| E1006 | Baza | `enum(...)` ichida noma'lum enum |

### Xato xabari qanday ko'rinadi

Qat'iy til faqat xato xabari yaxshi bo'lsagina qulay bo'ladi. Har xabar uch narsani aytadi: nima buzildi, nega bunday qoida bor, qanday tuzatiladi.

```
error[E0301]: Controller Mapper'ni inject qila olmaydi
  --> feature/user/controller/UserController.bek:4:13
   |
 4 |     @Inject UserMapper mapper;
   |             ^^^^^^^^^^ bu yerda faqat @UseCase bo'lishi mumkin
   |
   = qoida:  Controller -> UseCase -> Repository -> Mapper
   = yordam: `bek gen usecase user/<nom>` bilan usecase yarating va o'shani inject qiling
   = batafsil: bek explain E0301
```

## 16. Rust'da qurish tartibi va ochiq qarorlar

Tilni olti bosqichda qurish mumkin: uchinchi bosqichdan keyin `bek check` ishlaydi, beshinchidan keyin birinchi HTTP so'rovga javob qaytadi.

1. **Lexer va parser.** `.bek` va `.bekdb` fayllarni AST'ga aylantirish; `sql { }` bloki uchun alohida kichik parser. Birinchi natija: `bek fmt`.
2. **Tuzilma va baza ro'yxati.** Papka, fayl va nom qoidalari (E01xx); jadval fayllari, kanonik ko'rinish va hash (E10xx). Yozish eng oson qism, lekin tilning yuzini aynan shu belgilaydi.
3. **Semantik tekshiruv.** Tiplar, `@Optional` va `?.`, ifodalar, qatlamlar, modellar, errorlar to'plamini hisoblash (E02xx–E06xx). Natija: `bek check`.
4. **SQL tahlili.** Parametrlar, `?` shartlari, `*`'ni yoyish, sanash so'rovini yasash.
5. **Ishga tushirish muhiti.** HTTP server, baza ulanishlari havzasi, filter zanjiri, JSON. Avval AST'ni bevosita bajaradigan interpretator: `bek run` va `bek dev`.
6. **Asboblar.** `bek gen`, `bek routes`, `bek docs`, IDE uchun LSP, debugger. Undan keyin bitta bajariladigan faylga kompilyatsiya (`bek build`).

Interpretatordan boshlashni tavsiya qilaman: tez quriladi, `bek dev` bir zumda qayta yuklaydi, sintaksis hali ko'p o'zgaradi. Backend'da vaqtning katta qismi baza va tarmoqni kutishga ketadi, shuning uchun boshida bu sezilarli yo'qotish bermaydi.

Rust tomonda ko'rib chiqishga arziydigan tayyor kutubxonalar: `tokio` (asinxron muhit), `hyper` yoki `axum` (HTTP), `sqlx` yoki `tokio-postgres` (PostgreSQL), `logos` (lexer), `miette` yoki `ariadne` (xato xabarlarini chizish), `tower-lsp` (LSP), `cranelift` (keyinchalik mashina kodiga o'tish). Bular nomzodlar; tanlash paytida hozirgi holatini tekshirib ol.

### Tasdiqlashing kerak bo'lgan qarorlar

Quyidagilarni men tanladim, lekin har birining jiddiy muqobili bor. Qaysi biri yoqmasa ayt, hujjatni shunga moslayman.

| Mavzu | Hujjatdagi tanlov | Muqobil | Nega shunday tanladim |
| --- | --- | --- | --- |
| Bo'sh qiymat belgisi | `@Optional` annotation | `String?` | Oldin tipdagi `?` belgisini rad etganding; annotation uslubiga ham mos. Narxi: biroz uzunroq |
| Kalit so'zlar | `data` va `unit` | kalit so'zsiz: `@Controller UserController { }` | Annotation rolni aytadi, kalit so'z "ma'lumotmi yoki amalmi"ni ko'rsatadi |
| UseCase shakli | bitta fayl, bitta `run` | bir unit'da bir nechta amal | Hamma narsani biladigan ulkan servis paydo bo'lmaydi |
| Filter modeli | ApiModel mapper'gacha parametr bo'lib boradi | filter uchun alohida DbModel | Filterlash qisqa qoladi; DbModel baribir tashqariga chiqmaydi |
| Bog'lanish yuklanganini tekshirish | kompilyatsiya vaqtida (E0508) | ishlash vaqtida `NotLoaded` xatosi | Xato erta ushlanadi. Narxi: kompilyator har qiymat qaysi so'rovdan kelganini kuzatishi kerak, bu qurishda eng murakkab qismlardan biri |
| Ruxsat nomi | amal nomidan avtomatik (`user.create`) | har amalga qo'lda `@Permission` | Hech narsa yozilmaydi; nom o'zgarishini `bek rbac sync` ushlaydi |
| Tayyor RBAC | alohida paket, `@Rbac` bilan ulanadi | tilning o'ziga qurilgan | Kerak bo'lmagan loyihada yo'q; `bek eject` bilan kodi ochiladi |
| Import | `import feature.Tip;`, faqat boshqa feature va `core` uchun; `export` yo'q | import'siz (nomlar yagona) yoki Java'dagi to'liq yo'l (`feature.user.dbmodel.User`) | Feature'lar orasidagi bog'liqlik fayl boshida ko'rinadi, o'z feature'i ichida shovqin yo'q. Nom yagona bo'lgani uchun import doim bir ma'noli va IDE uni o'zi yozadi |
| Tip nomlari | katta harf bilan: `Long`, `Integer`, `String`, `Boolean` | kichik harf: `bigint`, `int`, `string`, `boolean` | Java'ga yaqin va tip modul nomidan (`time` / `Time`) ajralib turadi. Java'dan farqi: `null` bo'lmaydi, bo'sh qiymat faqat `@Optional` bilan |
| Baza | avval faqat PostgreSQL | MySQL, SQLite ham | Bitta SQL dialektini tahlil qilish ancha oson |
| Errorlar ro'yxati | kompilyator hisoblaydi, `@Throws` ixtiyoriy | har amalda majburiy `@Throws` (v0.1) | Majburiy aniq ro'yxat kodni qiyshaytirardi ("bo'lishi mumkin emas" errorni yozishga majburlardi). Hisoblangan ro'yxat `bek docs` va `bek throws`'da baribir ko'rinadi |
| Error e'loni | bir qatorli `error`, `Errors.bek`'da | har error alohida `@Error data` faylida (v0.1) | 49 ta 4 qatorli fayl o'rniga feature boshiga bitta fayl |
| Jadval sxemasi | `database/.../<jadval>.bekdb`, hash bilan tekshiriladi | migratsiya fayllari yoki faqat `bek db check` | Kompilyator bazaga ulanmasdan ustunlarni biladi; baza bilan farq ishga tushishdan oldin ushlanadi; ro'yxatdan tashqari jadvalga yozib bo'lmaydi |
| Oddiy so'rovlar | `@Crud` + nomdan yasaladigan so'rov | har so'rovga `sql { }` | Kod kamayadi; murakkab holatda SQL yozish yo'li ochiq |
| Bajarish usuli | avval interpretator | darhol mashina kodiga | Yuqorida aytilgan sabablar |

### Keyingi bosqichga qoldirilganlar

- Tashqi API'ga so'rov yuborish uchun `@Client`.
- Rejali ishlar (`@Job`, cron) va hodisalar (`@Event`, `@Listener`).
- WebSocket va fayl yuklash.
- Ko'p tilli error xabarlari (uz, ru, en).
- Parametrli va o'z xatti-harakatiga ega annotation'lar.
- Test sintaksisining tafsiloti (`@Test`, `@Mock`).
