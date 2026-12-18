# Phase 5 History, Arrears, and Reports

## Rules implemented

- Transaction history filters by inclusive `from`/`to` dates, class, and status; every list is paginated.
- Transaction detail returns receipt fields with the related student, class, invoice period, total paid, and remaining invoice balance.
- Arrears require a selected month, year, and school year. The response includes outstanding invoices in that school year through the selected period, with balances calculated from successful transactions. Partial payments reduce the period balance; paid periods are omitted.
- `overdueMonths` counts periods with a positive balance. `totalBalance` equals the sum of the returned period balances.
- Payment reports filter by inclusive date range, class, and student. Summary and rows include successful transactions only.
- List totals/rows and arrears summaries/periods are read in a repeatable-read transaction so they share one database snapshot while payments are being recorded.

All request values are bound as SQL parameters. Filter SQL fragments come from fixed, server-defined conditions.
