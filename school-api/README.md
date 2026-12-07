# school-api

BekLang **v0.3** da yozilgan maktab boshqaruv tizimi backendi.

```
bek install
bek db apply        # database/ dagi jadvallarni bazada yaratadi va hashlarni bek.lock'ga yozadi
bek db seed         # birinchi administrator va o'quv yili (database/main/seed.sql)
bek run --env dev
bek routes
```

## Imkoniyatlar

| Feature | Nima qiladi |
| --- | --- |
| `auth` | Login (JWT), joriy foydalanuvchi, parolni almashtirish |
| `user` | Hisoblar: ADMIN, TEACHER, ACCOUNTANT, STUDENT, PARENT; bloklash |
| `academic-year` | O'quv yillari, choraklar, joriy yil va joriy chorak |
| `subject` | Fanlar katalogi |
| `teacher` | O'qituvchi profillari |
| `classroom` | Sinflar, sig'im, sinf rahbari |
| `student` | O'quvchilarni qabul qilish, boshqa sinfga o'tkazish, holat |
| `guardian` | Ota-ona va vasiylar, o'quvchiga bog'lash |
| `schedule` | Haftalik dars jadvali; o'qituvchi, sinf va xona to'qnashuvini tekshirish |
| `attendance` | Dars bo'yicha davomat, o'quvchi tarixi va foizi |
| `grade` | Baholar, vaznli o'rtacha, chorak tabeli, sinf reytingi |
| `finance` | Hisoblar, qisman to'lov, sinfga ommaviy hisob, muddati o'tganlar (kunlik job) |
| `announcement` | Rol va sinfga qarab e'lonlar lentasi |

Kirish qoidalari 1-yo'l bilan (`@Roles`), `core/annotation/` dagi `@AdminOnly`, `@StaffOnly`,
`@FinanceStaff` to'plamlari orqali. "Aynan shu o'quvchini ko'ra oladimi" degan yozuv darajasidagi
qoida `core/service/AccessService.bek` da: ota-ona faqat o'z farzandini, o'quvchi faqat o'zini,
o'qituvchi faqat o'zi dars beradigan yoki rahbar bo'lgan sinfni ko'radi.

## Tuzilma

```
school-api/
├── Main.bek
├── bek.toml · bek.lock          # bek.lock'da 15 ta jadval hashi
├── env/                         # [database.main], [auth], [school] ...
├── database/main/
│   ├── public/*.bekdb           # 15 ta ro'yxatdan o'tgan jadval
│   └── seed.sql
├── core/                        # Errors.bek, Enums.bek, filter/, principal/, service/, ...
├── feature/<nom>/               # Errors.bek, Enums.bek, apimodel/, controller/, dbmodel/,
│                                # mapper/, repository/, service/, usecase/, job/
└── test/
```

## v0.3 bu loyihada qanday ko'rinadi

- **Controller'lar — yo'llar jadvali.** Har amal bitta qator: `get -> GetStudent;`. Parametrlar usecase'ning `run`
  amalidan olinadi; nomi farq qilgan yagona joy qo'lda yozilgan: `sheet(@Query("day") Date lessonDate) -> GetAttendanceSheet;`.
  Kunlik ish ham shu shaklda: `feature/finance/job/FinanceJobs.bek` — `@Cron("5 0 * * *") markOverdue -> MarkOverdueInvoices;`.
- **Ustun ↔ field faqat qo'lda.** DbModel bazani bilmaydi; har mapper boshida `map public.<jadval> { field = ustun; }`.
  JOIN va agregat natijalari so'rovdan keyingi `} map { classroomName = classroom_name; }` blokida bog'lanadi.
- **Cheklov error'lari jadval faylida:** `email text not null unique -> EmailTaken;`,
  `unique (academic_year_id, number) -> TermExists;`, `primary key (student_id, guardian_id) -> GuardianAlreadyLinked;`.
- **Error'lar** — har feature'da bitta `Errors.bek`, har error bir qator; `@Throws` yo'q — errorlarni kompilyator hisoblaydi.
- **Repository'lar** — deyarli faqat `@Expose(...)`; `get`/`require` `@Crud`'dan, `row`/`summary`/`lock` esa
  `@Optional` bo'lmagan `SELECT`'dan (topilmasa modelning `notFound` error'i).
- **PATCH so'rovlari** `@Partial`: berilmagan field tegilmaydi, `null` yuborilgani tozalanadi.
- **`@Roles(ADMIN, TEACHER)`** — `UserRole` enum qiymatlari, kompilyatsiyada tekshiriladi.
- **Testlar** v0.3 shaklida: `@Test(PayInvoice)`, `@Case`, `given ... returns`, `expect ... throws`, `verify ... never`.

## Spetsifikatsiyadan tashqari qo'shilgan narsalar

Spetsifikatsiya v0.3 ga kirmagan, lekin shu loyihaga kerak bo'lgan qarorlar. (v0.2 davridagi `rule`, ko'p ustunli
unique, `@Job` va test sintaksisi endi spetsifikatsiyaning o'zida.)

1. **`new Model` parametr tipi** qo'lda yozilgan `INSERT` amalida: `void upsert(new Attendance a) sql { ... }`.
2. **`SELECT ... FOR UPDATE`** — replikaga yo'naltirilmaydi, faqat `@Transactional` ichida.
3. **Modullar:** `hash.verify`, `jwt.sign`, `time.today()`, `time.since(...)`, `DateTime.plusMinutes`,
   `Date.weekday()` va tayyor `Weekday` enum'i; filter'da `req.auth()`, `req.method()`, `req.path()`, `res.status()`.
4. **Kolleksiya amallari:** `toSet()`, `contains(x)`, `size()`, `isEmpty()`, `notEmpty()`; literal `[a, b]`.
5. **Controller darajasidagi yo'l parametri:** `@Controller("/students/{studentId}/guardians")` — `{studentId}` ham
   usecase'ning `run` parametriga nomi bo'yicha bog'lanadi.
6. **Testlarda DbModel literal'i:** `Invoice { ... }` (oddiy kodda taqiqlangan).

