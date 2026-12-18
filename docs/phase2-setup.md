# Phase 2 Setup Notes

Phase 0 approval recorded on 2026-12-04: backend work is in scope. Dashboard arrears use the school year(s) associated with the selected dashboard month and year. The payment partial-settlement policy remains for Phase 4 review.

## Environment

In addition to the Phase 1 database values, set `JWT_SECRET` to a random value of at least 32 bytes and optionally set `JWT_EXPIRES_IN_SECONDS` (60–86400, default 3600). For example, generate a value locally with:

```sh
node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"
```

Keep the generated value in the local `.env`; do not commit it.

## User password hashes

The demo SQL intentionally creates no login account. Generate a scrypt hash in a hidden interactive prompt with `npm run hash-password`, then provision the account through the approved database administration path. Only hashes are stored in `users.password_hash`; the API never returns them. The login supports the `scrypt$16384$8$1$...` format emitted by that command.

## Dashboard rules

- Missing `month` and `year` default to the current calendar period in `Asia/Jakarta`.
- `collectedAmount` counts successful transactions in the selected month.
- Paid/unpaid invoice counts use invoice status for the selected month and year.
- Arrears sum remaining invoice balances in school year(s) represented by invoices in the selected month and year.
- The chart returns six calendar months ending at the selected period; absent months are zero.
- Database monetary/count values outside JavaScript's safe integer range fail closed instead of being rounded.
