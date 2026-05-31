╔══════════════════════════════════════════════════════════════╗
║          ⚠️  RULES ARE NON-NEGOTIABLE AND MANDATORY          ║
║  Every agent, developer, and automated process must read     ║
║  and follow every rule in this file before touching any      ║
║  code, config, or infrastructure. No exceptions.             ║
╚══════════════════════════════════════════════════════════════╝

# LedgerArc — Supreme Operating Manual

This document is the single source of truth for how work is done in this repository. It governs every agent, every contributor, and every automated process. Read it in full before touching anything.

---

## Section 1 — Skill Loading (required before every task)

Before starting any task — no matter how small — you MUST identify and load all skills relevant to that task's domain. Loading a skill means reading and internalising its documentation fully before writing any code.

**What counts as a skill:**
- Framework or library setup guides specific to this project
- Design system documentation
- API contract specifications
- Database schema references
- Any SKILL.md, README, or architecture doc that governs how a domain works in this codebase

**Rule:** If a task spans multiple domains, load ALL relevant skills. If you are unsure whether a skill applies, load it. An extra read costs nothing. A wrong assumption costs hours.

**Enforcement:** Every task must begin with a visible checklist of which skills were loaded before implementation started.

---

## Section 2 — Mandatory Review Commands (after every task, no exceptions)

After completing the implementation of every task, run these three review passes in order before marking the task done:

**`/review`**
Full code review covering: logic correctness, edge cases, contract compliance, naming consistency, documentation completeness, and alignment with acceptance criteria.

**`/simplify`**
Complexity audit: eliminate unnecessary abstraction, over-engineering, redundant logic, and bloated dependencies. The simplest correct solution always wins. If a 10-line function can replace a 100-line class, it must.

**`/security-review`**
Security audit covering: input validation, injection vectors, authentication and authorisation gaps, sensitive data exposure, hardcoded secrets, insecure patterns, and OWASP Top 10 compliance. Adapt the scope to the domain — an API review differs from a data pipeline review.

**Rule:** All three reviews must complete with zero critical issues before a task is considered done. A task that skips any review is not done — it is a liability.

---

## Section 3 — Test-Driven Development

All development on this project follows strict TDD. There is no other acceptable workflow.

**The cycle:**
1. **Red** — Write a failing test that defines the expected behaviour precisely.
2. **Green** — Write the minimum code required to make the test pass.
3. **Refactor** — Clean the implementation without breaking the test.

**Coverage requirements:**
- All business logic modules: ≥ 85% line and branch coverage
- Core domain logic (financial calculations, state machines, access control, critical algorithms): 100% branch coverage
- All API endpoints: integration tests required
- Critical user journeys: E2E tests required

**Rule:** No production code without a test written first. No exceptions for "simple" functions, "obvious" utilities, or "just a helper". If it runs in production, it has a test.

---

## Section 4 — Git Commit and Push Protocol

After all reviews pass and all tests are green, commit and push. Every commit follows this exact format:

```
<type>(<scope>): <short imperative summary in present tense>

<body>
- What was built and why
- Key decisions made
- Anything non-obvious about the implementation
- 3 to 8 lines

<footer>
Closes #<issue>
Reviewed-by: Claude Code
BREAKING CHANGE: <description or "none">
```

**Allowed types:**
`feat` `fix` `refactor` `test` `docs` `chore` `perf` `security` `ci`

**Rules:**
- Feature branch per task. Never commit directly to `main` or `develop`.
- Never force-push shared branches.
- Every task ends with a Pull Request. PR description summarises: what was built, what tests exist, what the review commands found.
- Commit messages are permanent project history. Write them for the engineer who reads this in two years.

---

## Section 5 — Universal Engineering Standards

These apply to every file, every function, every decision in this codebase:

**Code quality:**
- Consistency over cleverness. Code is read far more than it is written.
- Every function does one thing. If you need "and" to describe it, split it.
- No magic numbers or magic strings. Named constants only.
- No commented-out code in commits. Delete it or keep it — never comment it out.
- All public functions and modules have documentation comments.

**Architecture:**
- Separate concerns cleanly: intake, business logic, persistence, and presentation are distinct layers.
- Dependencies point inward. Business logic does not depend on framework internals.
- Configuration is external. No environment-specific values hardcoded anywhere.
- Secrets live in environment variables or a secrets manager. Never in source code, ever.

**APIs:**
- All endpoints versioned (`/v1/`, `/v2/`, etc.).
- All endpoints authenticated unless explicitly and intentionally public.
- All responses use consistent envelope structures (data, error, meta).
- All errors return structured, machine-readable responses with a human-readable message.

**Data:**
- Schema changes via migration files only. Never alter a production table directly.
- Sensitive data identified, classified, and handled appropriately at every layer.
- Audit trail on all writes to critical entities.

**Accessibility and UX (for UI work):**
- WCAG 2.1 AA minimum on all interfaces.
- Every interactive element reachable by keyboard.
- Status never communicated by colour alone — always icon + text + colour.
