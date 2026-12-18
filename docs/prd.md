# Backend PRD — Sistem Informasi Pembayaran SPP MA Darul Ihya

Status: Backend scope approved by user on 2026-12-04; phase gated. Stack: Express.js, MySQL 8+, mysql2/promise; no ORM. Frontend reference: ../PRD.md and ../UI-GUIDELINE.md. Seed: ../database/demoData.sql.

## Product Vision & Problem
Provide the admin/bendahara with a durable, consistent service for SPP configuration, invoices, payment recording, arrears, histories and reports. The frontend prototype currently centralizes those workflows in dummy state; backend persistence must preserve their business rules.

## Goals / Non-Goals
Goals: REST API consumed by existing React UI; transactional payment processing; traceable invoice/payment history; safe admin authentication; consistent reporting. Non-goals: student/parent portal, online payment, WhatsApp webhooks, deployment, multi-role authorization, frontend redesign, or external integrations without separate approval. The user separately approved outbound Fonnte integration on 2026-12-11; all other provider features remain out of scope.

## Actors
Admin/bendahara (authenticated operator); React frontend (API consumer); future provider integration explicitly out of scope. Seed identities/contact details are fictional.

## Schema Overview
`demoData.sql` defines classes, students, spp_tariffs, invoices, transactions, wa_templates, wa_messages, plus operational users and app_settings. Invoice unique key is student + month + year + school_year. Invoice amount is an immutable historical snapshot; transaction records are append-only. Demo period is October 2026. Dashboard paid/unpaid counts derive from invoices; arrears derive from outstanding invoice balances, never duplicated from transactions. `users.password_hash` stores hashes only. Settings secrets must not be exposed in API responses.

## Functional Requirements
FR-01 health/readiness check reports service and DB availability without secrets.
FR-02 authenticate admin with username/password, issue/verify bearer JWT, logout client-side/token expiry; no demo plaintext credential.
FR-03 dashboard aggregates students, current-period collections, paid/unpaid invoices, arrears, monthly totals and latest transactions from shared SQL definitions.
FR-04 CRUD classes with student counts; prevent unsafe deletion when referenced.
FR-05 CRUD/search/filter students, NIS unique, class relation and active status.
FR-06 manage tariffs by school year; future invoices use current tariff while existing invoices retain amount.
FR-07 generate/list invoice periods with unique student-period constraint and status/balance.
FR-08 record payment with positive amount, eligible invoice, transaction and invoice update atomically; reject overpayment/duplicate settlement according to approved partial-payment policy.
FR-09 list/filter transaction history and fetch receipt details.
FR-10 list/filter arrears by class/period, calculating remaining balances without double count.
FR-11 manage WhatsApp templates and message logs; sending endpoint only records simulation and every status says Simulasi.
FR-12 reports filter by dates/class/student and return summary plus rows suitable for print/export by frontend.
FR-13 read/update non-secret application configuration with validation/audit timestamps.

## Non-Functional Requirements
All SQL uses mysql2 placeholders; never concatenate user input into SQL. Transactions with commit/rollback for payment and other multi-row business operations. Uniform `{success,message,data,meta}` response envelope; centralized validation and error middleware; no stack traces/secrets in production responses. JWT secret and DB credentials from environment. Password hashing, least privilege DB user, input validation, safe pagination/filter allowlists, TLS at deployment boundary, logging without credentials/PII where avoidable. Use BIGINT integer Rupiah, ISO dates in API, utf8mb4, foreign keys/indexes. Explicit timezone policy (Asia/Jakarta for business display; UTC storage decision confirmed in Phase 0). Availability/performance targets set before production.
