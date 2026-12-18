# Phase 3 Master Data

## Implemented rules

- Class names are trimmed and normalized to uppercase; the database enforces uniqueness.
- Students require an existing class, unique NIS, an international-format parent WhatsApp number, and `Aktif` or `Nonaktif` status.
- Classes with students and students referenced by invoices or WhatsApp message logs cannot be deleted. Move students or retain the records first.
- Tariffs are unique per school year. New tariffs default to `Aktif`; updates preserve status if it is omitted.
- Tariff updates/deletes do not update or delete invoice rows. Invoice amounts remain historical snapshots.
- List endpoints use `page` and `pageSize` (defaults 1 and 20; maximum page size 100); student filters are parameterized.

## Existing database migration

Fresh installs receive the unique `school_year` key from `database/demoData.sql`. Existing databases created before Phase 3 must first be checked for duplicate tariff school years, then apply `database/migrations/003_unique_tariff_school_year.sql` exactly once. The migration deliberately does not choose or delete duplicate tariff records automatically.
