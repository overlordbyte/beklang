-- Boshlang'ich ma'lumot: birinchi administrator va joriy o'quv yili.
-- :admin_password_hash — o'zing yaratgan bcrypt xeshi (hash.password bilan bir xil algoritm), masalan:
--   htpasswd -bnBC 12 "" 'kuchli-parol' | tr -d ':\n'
--   bek db seed  (yoki: psql -v admin_password_hash=... -f database/main/seed.sql)
-- Birinchi kirishdan keyin parolni almashtiring: PUT /api/v1/auth/password
INSERT INTO users (full_name, email, password, role)
VALUES ('Administrator', 'admin@school.uz', :admin_password_hash, 'ADMIN');

INSERT INTO academic_years (name, starts_on, ends_on, is_current)
VALUES ('2026-2027', '2026-09-02', '2027-05-25', true);

INSERT INTO terms (academic_year_id, number, name, starts_on, ends_on)
SELECT id, n, n || '-chorak', s, e
FROM academic_years,
     (VALUES (1, DATE '2026-09-02', DATE '2026-10-31'),
             (2, DATE '2026-11-09', DATE '2026-12-28'),
             (3, DATE '2027-01-11', DATE '2027-03-19'),
             (4, DATE '2027-03-30', DATE '2027-05-25')) AS t (n, s, e)
WHERE name = '2026-2027';

INSERT INTO subjects (code, name) VALUES
    ('MATH',    'Matematika'),
    ('UZB',     'Ona tili va adabiyot'),
    ('ENG',     'Ingliz tili'),
    ('RUS',     'Rus tili'),
    ('PHYS',    'Fizika'),
    ('CHEM',    'Kimyo'),
    ('BIO',     'Biologiya'),
    ('HIST',    'Tarix'),
    ('GEO',     'Geografiya'),
    ('IT',      'Informatika'),
    ('PE',      'Jismoniy tarbiya');
