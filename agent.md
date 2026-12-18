# Backend Agent Contract

## Project Identity
Sistem Informasi Pembayaran SPP MA Darul Ihya backend. Express.js, MySQL 8+, mysql2/promise, plain SQL only.

## Source of Truth priority
1. `docs/prd.md` for scope and business rules.
2. `docs/API_SPECH.md` for HTTP contract.
3. `database/demoData.sql` for seed/schema names and sample data.
4. `docs/implementation_plan.md` for phase order and gates.
5. `agent.md` for execution behavior; active phase prompt for phase task.
If conflict affects scope, stop and ask for decision.

## Mandatory rules
- Never begin coding until Phase 0 SOT approval; implement one approved phase only.
- Stop at each phase gate and wait for explicit user approval.
- Use mysql2/promise; ORM/query builders prohibited.
- Parameterize every SQL value. SQL string concatenation/interpolation for user input is prohibited. Dynamic identifiers must come from fixed allowlists.
- Keep repository (SQL/data access), service (business rules/transactions), controller (HTTP mapping), and routes separate.
- Use shared calculations and DB state for dashboard, invoices, payments, history, arrears and reports.
- Preserve amounts on issued invoices. Payment changes must be atomic.
- Every WhatsApp status/message must clearly say Simulasi until approved provider integration exists.
- Keep fictional demo data; do not add real personal details or secrets.
- Never expose password hashes, JWT secrets, DB credentials, or stack traces.
- Do not add provider integrations, deployment, payment gateway, or unrelated dependencies/features without approval.
- Report actual checks and stop after one phase.
