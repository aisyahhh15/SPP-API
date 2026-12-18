# Backend Implementation Plan

Status: Phase 0 SOT approved on 2026-12-04; phase gated. Stack: Express.js + MySQL + mysql2/promise, no ORM.

## Architecture
```text
sot_backend/src/
  app.js server.js
  config/ (env, db pool)
  middleware/ (auth, validation, not-found, error-handler)
  repositories/ (parameterized SQL only)
  services/ (business rules and transactions)
  controllers/ (HTTP mapping)
  routes/ (versioned route registration)
  utils/ (responses, errors, pagination, date/money)
```

## Phases and gates
0. SOT approval: backend work approved by user on 2026-12-04. Dashboard arrears use the school year(s) represented by the selected dashboard month/year. Partial payments are allowed per the approved frontend business rules; overpayment is rejected. Gate satisfied for backend phases authorized to date.
1. Foundation & DB Pool: package/scripts, env validation, mysql2/promise pool, middleware, health endpoint, DB connectivity. Gate: verify and request Phase 2 approval.
2. Auth & Dashboard: users/hash/JWT middleware and aggregate dashboard. Gate: review security and totals.
3. Master Data: classes, students, tariffs CRUD/search/validation. Gate: review CRUD and constraints.
4. Invoice & Core Payment: invoice generation, immutable tariff snapshot, transactional payment, receipt. Gate: review atomicity and edge cases.
5. History, Arrears & Reports: filters, balances, report aggregates. Gate: reconcile figures with seed.
6. WhatsApp Simulation & Settings: templates, simulation logs, settings allowlist. User separately approved Fonnte provider integration on 2026-12-11; sends require an explicit authenticated API request and are never triggered automatically. Gate: verify labels and data exposure.
7. Final Verification: API checks, SQL integrity, security review, docs and handoff. Gate: report results and request completion approval.

Implementation is limited to one approved phase at a time. At each gate stop and wait for explicit approval.
