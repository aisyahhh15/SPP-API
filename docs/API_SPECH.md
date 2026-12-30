# API Specification — `/api/v1`

Draft contract; all protected endpoints use `Authorization: Bearer <JWT>`. JSON envelope: `{ "success": true, "message": "OK", "data": {}, "meta": {} }`; errors use `success:false`, `data:null`, and optional `meta:{fieldErrors}`. Lists return `data.items` and `meta:{page,pageSize,total}`. Dates ISO-8601; money integer Rupiah. Pagination defaults page=1,pageSize=20 (max 100).

## Status codes
200 success/read/update; 201 created; 204 delete with empty body; 400 validation/business rule; 401 missing/invalid token; 403 forbidden; 404 missing resource; 409 duplicate/conflict; 500 unexpected; 503 dependency unavailable.

## Health and authentication
`GET /health` public: `{"success":true,"message":"Healthy","data":{"service":"spp-api","database":"ok"},"meta":{}}` (503 if DB unavailable).
`POST /auth/login` public `{ "username":"bendahara","password":"<secret>" }` -> 200 with `data.user.role` (`admin` or `tu`).
`GET /auth/me` protected returns user; `POST /auth/logout` protected returns success (JWT expiry/client discard; server revocation only if approved).

## Dashboard and master CRUD
`GET /dashboard?month=10&year=2026` returns `{period:{month:10,year:2026},totalStudents:6,collectedAmount:750000,paidInvoices:3,unpaidInvoices:3,arrearsAmount:1000000,monthlyCollections:[{month:9,amount:250000},{month:10,amount:750000}],recentTransactions:[]}`. Arrears includes remaining balances for invoices in the school year(s) associated with the selected month/year.

Classes: `GET/POST /classes`; `GET/PUT/DELETE /classes/:id`. Example create `{name":"X-A","homeroomTeacher":"Ustazah Rahma"}`; response class includes studentCount.
Students: `GET/POST /students?search=Alya&classId=class-x-a&status=Aktif&page=1`; `GET/PUT/DELETE /students/:id`. Create fields include `paymentScheme` (`Reguler`, `Bantuan Yatim`, `Beasiswa PIP`); omitted values default to `Reguler`.
Tariffs: `GET/POST /tariffs`; `GET/PUT/DELETE /tariffs/:id`; body includes `{schoolYear":"2026/2027","scheme":"Reguler","amount":250000,"status":"Aktif"}`. Unique tariff identity is `(school_year, scheme)`. Do not rewrite invoice snapshots.

## Invoices and payments
`GET/POST /invoices?month=10&year=2026&schoolYear=2026%2F2027`; create period `{month":10,"year":2026,"schoolYear":"2026/2027"}`; duplicate student-period conflicts return 409. `GET /invoices/:id`.
`POST /payments` body `{ "invoiceId":"inv-002","amount":250000,"date":"2026-10-20","method":"Tunai" }`; partial payments are allowed, overpayment is rejected, and the service transaction locks the invoice, validates remaining balance, inserts the transaction, and updates invoice status atomically.
`POST /payments/batch` body `{ "payments":[{"invoiceId":"inv-002","amount":100000},{"invoiceId":"inv-003","amount":100000}],"date":"2026-10-20","method":"Transfer Bank" }` processes one student's selected invoices atomically. If any item fails validation, all items roll back.
`POST /invoices/rapel` body `{ "studentId":"student-002","periods":[{"month":9,"year":2026},{"month":10,"year":2026}] }` creates only missing periods for that student, using the active tariff matching the student's scheme.

## History, arrears, reports
`GET /transactions?from=2026-10-01&to=2026-10-31&classId=class-x-a&status=Berhasil`; `GET /transactions/:id` returns receipt detail with student/class/invoice period and invoice balance.
`GET /arrears?classId=class-x-a&month=10&year=2026&schoolYear=2026%2F2027` returns outstanding balances through the selected month/year in that school year, including the remaining balance after partial payments. Example: `{items:[{studentId":"student-002","name":"Faris Ramadhan","className":"X-A","periods":[{"month":10,"year":2026,"balance":250000},{"month":9,"year":2026,"balance":250000}],"overdueMonths":2,"totalBalance":500000}]}`.
`GET /reports/payments?from=2026-10-01&to=2026-10-31&classId=class-x-a&studentId=student-001` summarizes successful transactions matching the filters -> `{summary:{transactionCount:1,totalAmount:250000},items:[{id":"TRX-261001","date":"2026-10-02","studentNis":"26001","studentName":"Alya Nurfadila","className":"X-A","month":10,"year":2026,"amount":250000,"status":"Berhasil"}]}`.

## WhatsApp simulation and settings
`GET/POST /wa-templates`, `PUT/DELETE /wa-templates/:id`; `GET /wa-messages`; `POST /wa-messages/simulate` records a simulation and never calls a provider. `GET /wa-provider/status` checks the configured provider device without returning credentials. User-approved provider endpoint: `POST /wa-messages/send` with `{templateId":"wa-reminder","studentId":"student-002","invoiceId":"inv-002"}` sends the rendered message to that active student's parent number through Fonnte. Fonnte's accepted response means the request is queued, not delivered; log status is `Antrean (Fonnte)`. Fonnte credentials come only from `FONNTE_API_TOKEN` in the server environment.
`GET /settings` omits secrets; `PUT /settings` accepts allowlisted non-secret options only. Example errors always use envelope, e.g. `{"success":false,"message":"Validasi gagal","data":null,"meta":{"fieldErrors":{"amount":"Harus lebih dari 0"}}}`.

## Roles, users, and application settings
Role values are `admin` (Bendahara) and `tu` (Tata Usaha). Student, billing, history, reports, and dashboard operations require authentication. Class/tariff administration, WhatsApp administration, settings, and user management require `admin`.
`GET/PUT /settings` reads and updates allowlisted application profile values (`name`, `email`, `defaultPaymentMethod`) in `app_settings`.
`GET/POST /users`, `PUT/DELETE /users/:id` are admin-only. Create body `{ "username":"petugas-tu","password":"<8+ characters>","displayName":"Petugas TU","role":"tu" }`. Passwords are stored as scrypt hashes. The API never returns password hashes. The active final admin and the currently authenticated account cannot be deleted/demoted.

## Password reset

`POST /auth/forgot-password` public `{ "email" }` -> 200 with the same message whether or not the email is registered. Only active `admin` (Bendahara) accounts receive a link. 503 when email is not configured; 429 after 10 requests per client per 15 minutes. Per account: one email per minute, three per 15 minutes.

`POST /auth/reset-password` public `{ "token", "password" (8-1024) }` -> 200; 400 when the token is invalid, used or older than 15 minutes.

`POST/PUT /users` accept an optional `email` (unique, `null` or `""` clears it). Apply migration 009 (`node scripts/apply-migration-009.js`) before running this code.
