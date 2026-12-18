# API Specification — `/api/v1`

Draft contract; all protected endpoints use `Authorization: Bearer <JWT>`. JSON envelope: `{ "success": true, "message": "OK", "data": {}, "meta": {} }`; errors use `success:false`, `data:null`, and optional `meta:{fieldErrors}`. Lists return `data.items` and `meta:{page,pageSize,total}`. Dates ISO-8601; money integer Rupiah. Pagination defaults page=1,pageSize=20 (max 100).

## Status codes
200 success/read/update; 201 created; 204 delete with empty body; 400 validation/business rule; 401 missing/invalid token; 403 forbidden; 404 missing resource; 409 duplicate/conflict; 500 unexpected; 503 dependency unavailable.

## Health and authentication
`GET /health` public: `{"success":true,"message":"Healthy","data":{"service":"spp-api","database":"ok"},"meta":{}}` (503 if DB unavailable).
`POST /auth/login` public `{ "username":"bendahara","password":"<secret>" }` -> 200 `{ "success":true,"message":"Login berhasil","data":{"accessToken":"<jwt>","tokenType":"Bearer","expiresIn":3600,"user":{"id":1,"username":"bendahara","displayName":"Admin Demo"}},"meta":{} }`.
`GET /auth/me` protected returns user; `POST /auth/logout` protected returns success (JWT expiry/client discard; server revocation only if approved).

## Dashboard and master CRUD
`GET /dashboard?month=10&year=2026` returns `{period:{month:10,year:2026},totalStudents:6,collectedAmount:750000,paidInvoices:3,unpaidInvoices:3,arrearsAmount:1000000,monthlyCollections:[{month:9,amount:250000},{month:10,amount:750000}],recentTransactions:[]}`. Arrears includes remaining balances for invoices in the school year(s) associated with the selected month/year.

Classes: `GET/POST /classes`; `GET/PUT/DELETE /classes/:id`. Example create `{name":"X-A","homeroomTeacher":"Ustazah Rahma"}`; response class includes studentCount.
Students: `GET/POST /students?search=Alya&classId=class-x-a&status=Aktif&page=1`; `GET/PUT/DELETE /students/:id`. Create `{nis":"26001","name":"Alya Nurfadila","classId":"class-x-a","parentWhatsapp":"6281200000101","status":"Aktif"}`.
Tariffs: `GET/POST /tariffs`; `GET/PUT/DELETE /tariffs/:id`; body `{schoolYear":"2026/2027","amount":250000,"status":"Aktif"}`. Do not rewrite invoice snapshots.

## Invoices and payments
`GET/POST /invoices?month=10&year=2026&schoolYear=2026%2F2027`; create period `{month":10,"year":2026,"schoolYear":"2026/2027"}`; duplicate student-period conflicts return 409. `GET /invoices/:id`.
`POST /payments` body `{ "invoiceId":"inv-002","amount":250000,"date":"2026-10-20" }`; partial payments are allowed, overpayment is rejected, and the service transaction locks the invoice, validates the remaining balance, inserts the transaction, and updates invoice status atomically. 201 example: `{ "success":true,"message":"Pembayaran berhasil dicatat","data":{"id":"TRX-261007","invoiceId":"inv-002","studentId":"student-002","amount":250000,"date":"2026-10-20","status":"Berhasil","invoiceStatus":"paid"},"meta":{} }`. Existing seed transaction examples: TRX-261001/002/003 (Oct) and TRX-260904 (Sep), each Rp250000.

## History, arrears, reports
`GET /transactions?from=2026-10-01&to=2026-10-31&classId=class-x-a&status=Berhasil`; `GET /transactions/:id` returns receipt detail with student/class/invoice period and invoice balance.
`GET /arrears?classId=class-x-a&month=10&year=2026&schoolYear=2026%2F2027` returns outstanding balances through the selected month/year in that school year, including the remaining balance after partial payments. Example: `{items:[{studentId":"student-002","name":"Faris Ramadhan","className":"X-A","periods":[{"month":10,"year":2026,"balance":250000},{"month":9,"year":2026,"balance":250000}],"overdueMonths":2,"totalBalance":500000}]}`.
`GET /reports/payments?from=2026-10-01&to=2026-10-31&classId=class-x-a&studentId=student-001` summarizes successful transactions matching the filters -> `{summary:{transactionCount:1,totalAmount:250000},items:[{id":"TRX-261001","date":"2026-10-02","studentNis":"26001","studentName":"Alya Nurfadila","className":"X-A","month":10,"year":2026,"amount":250000,"status":"Berhasil"}]}`.

## WhatsApp simulation and settings
`GET/POST /wa-templates`, `PUT/DELETE /wa-templates/:id`; `GET /wa-messages`; `POST /wa-messages/simulate` records a simulation and never calls a provider. `GET /wa-provider/status` checks the configured provider device without returning credentials. User-approved provider endpoint: `POST /wa-messages/send` with `{templateId":"wa-reminder","studentId":"student-002","invoiceId":"inv-002"}` sends the rendered message to that active student's parent number through Fonnte. Fonnte's accepted response means the request is queued, not delivered; log status is `Antrean (Fonnte)`. Fonnte credentials come only from `FONNTE_API_TOKEN` in the server environment.
`GET /settings` omits secrets; `PUT /settings` accepts allowlisted non-secret options only. Example errors always use envelope, e.g. `{"success":false,"message":"Validasi gagal","data":null,"meta":{"fieldErrors":{"amount":"Harus lebih dari 0"}}}`.
