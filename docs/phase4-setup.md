# Phase 4 Invoices and Payments

## Rules implemented

- Generate invoices for active students from the active tariff for the requested school year. Each invoice gets a snapshot of the tariff amount.
- Invoice generation is all-or-nothing. An existing student/month/year/school-year invoice causes a conflict and rolls back the entire batch.
- Partial payments are allowed, matching the approved frontend business rules. Overpayments and additional payments to fully paid invoices are rejected.
- Payment recording locks the invoice, totals successful payments, checks the remaining balance, inserts the successful transaction, and updates invoice status in one database transaction.
- Invoice status remains `unpaid` while a balance remains and changes to `paid` when the balance reaches zero. Historical invoice amounts are not modified.
- Payment dates must be valid `YYYY-MM-DD` values; amounts must be positive safe integers.

The payment response returns a transaction ID for the later transaction-history/receipt detail endpoint. Phase 4 does not add history routes.
