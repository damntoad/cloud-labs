ЛР1. Безсерверний HTTP API з керованою базою даних

Варіант: В05, Паркінг

Платформа: Cloudflare Workers і Cloudflare D1

Мова: JavaScript (бібліотеки Hono і zod)

Адреса API: ttps://lr1-parking.lab-cloud.workers.dev

Параметри варіанта: на сторінці 8 записів, Cache-Control max-age=120, у початкових даних 12 паркомісць.


ДАНІ

Основна сутність spots (паркомісце): code, level (ціле, від -3 до 6), kind, price_hour (від 0 до 500 грн), covered, occupied.

Дочірня сутність sessions (паркування), зв'язок spot_id -> spots.id: plate, entered_at (дата й час, UTC), minutes, paid (грн).

Значення kind записуються латиницею (так задано в CHECK у schema.sql):

- regular: звичайне
- disabled: для людей з інвалідністю
- charging: з зарядкою


МАРШРУТИ

- GET /api/spots?kind=&level=&limit=&offset= : запит 1, коди 200, 400
- GET /api/spots/stats?day= : запит 2, коди 200, 400
- GET /api/spots/:id : одне місце, коди 200, 404
- GET /api/spots/:id/sessions?min_minutes= : запит 3, коди 200, 404
- POST /api/spots : створити місце, коди 201, 400, 401
- POST /api/spots/:id/sessions : створити паркування, коди 201, 400, 401, 404
- PUT, PATCH, DELETE /api/* : не підтримуються, код 405

Читати може будь-хто. Запис лише із заголовком Authorization: Bearer <ADMIN_TOKEN>, інакше 401. Усі відповіді GET з кодом 200 мають Cache-Control: max-age=120.


ЗАПИТ 1. Вільні місця заданого типу на заданому рівні

Місця, які не зайняті, заданого типу на заданому рівні, за price_hour за зростанням (при однаковій ціні за id).

Параметри:

- kind: обов'язковий, regular, disabled або charging
- level: обов'язковий, ціле число (можна від'ємне)
- limit: необов'язковий, від 1 до 100, за замовчуванням 8
- offset: необов'язковий, від 0, за замовчуванням 0

Без kind або level відповідь 400.

Приклад запиту:

GET /api/spots?kind=regular&level=-1

Приклад відповіді:

{"items":[{"id":6,"code":"P06","level":-1,"kind":"regular","price_hour":50,"covered":0,"occupied":0},{"id":12,"code":"P12","level":-1,"kind":"regular","price_hour":90,"covered":1,"occupied":0}],"next_offset":null}

next_offset дорівнює offset + limit, якщо сторінка повна, і null, якщо записів більше немає. Кількість прочитаних рядків бази даних повертається в заголовку x-read-count.


ЗАПИТ 2. Виручка паркінгу за заданий день

Параметр day (обов'язковий): дата у форматі РРРР-ММ-ДД. У відповіді sessions це кількість паркувань за день, revenue це сума paid за ці паркування. Для дня без паркувань обидва значення 0. Без параметра або з неправильним форматом відповідь 400.

Приклад запиту:

GET /api/spots/stats?day=2026-03-15

Приклад відповіді:

{"sessions":3,"revenue":665.28}

Приклад для дня без паркувань (GET /api/spots/stats?day=2026-12-31):

{"sessions":0,"revenue":0}


ЗАПИТ 3. Паркування на місці довші за задану тривалість

Параметр min_minutes (необов'язковий, за замовчуванням 0): повертаються паркування, у яких minutes строго більше цього числа, від найновішого за entered_at. Без параметра повертаються всі паркування місця. Якщо місця з таким id немає, відповідь 404.

Приклад запиту:

GET /api/spots/2/sessions?min_minutes=100

Приклад відповіді:

{"items":[{"spot_id":2,"plate":"AA1008BB","entered_at":"2026-05-15T10:00:00Z","minutes":371,"paid":519.4},{"spot_id":2,"plate":"AA1007BB","entered_at":"2026-04-15T10:00:00Z","minutes":240,"paid":336},{"spot_id":2,"plate":"AA1006BB","entered_at":"2026-03-15T10:00:00Z","minutes":109,"paid":152.6}]}


ТЛУМАЧЕННЯ ДВОЗНАЧНИХ СЛІВ

- "вільні місця": місця, у яких occupied = 0. Це стала умова, окремого параметра немає.
- "заданий день": день за UTC від початку доби включно до початку наступної невключно. Паркування належить дню за полем entered_at (час в'їзду), навіть якщо воно закінчилося наступного дня.
- "виручка": сума поля paid усіх паркувань дня на всій парковці, а не лише на одному місці.
- "довші за задану тривалість": строго більше (minutes > min_minutes), тобто паркування рівно min_minutes хвилин не повертається.
- "за зростанням ціни": порядок за price_hour, при рівних цінах за id, щоб сторінки не мінялися місцями.
- "рівень": ціле число, від'ємні значення означають підземні рівні.
- Логічні поля covered і occupied у відповідях мають вигляд 1 і 0, а в тілі POST передаються як true і false.


ЗАПУСК І ПЕРЕВІРКА

npx wrangler d1 execute lr1-db --local --file=schema.sql

npx wrangler dev

node --env-file=.dev.vars seed.mjs http://localhost:8787 12

node req.mjs GET "http://localhost:8787/api/spots?kind=regular&level=-1"

Секрети (.dev.vars) у репозиторій не потрапляють, див. .gitignore.
