---
name: llm-verifier
description: Fine-grained LLM verification, Best-of-N candidate selection, Read-Only Deep Design, Planner-Worker-Verifier step contracts (StepReport & Fail-Twice Escalation), and automated validation for code and architecture in ACTRA.
---

# LLM-as-a-Verifier & Orchestration Skill for ACTRA

This skill embodies the **LLM-as-a-Verifier** and **Planner → Scoped Worker → Verifier** methodology tailored for development in the ACTRA project.

## When to Apply

Apply automatically on:
- Multi-file or multi-layer tasks (3+ files or 2+ stack layers: Flask/PostgreSQL, frontend, i18n, tests).
- Designing new modules, endpoints, migrations, or database structures (Read-Only Deep Design + Best-of-N selection).
- Delegating scoped implementation steps to subagents (`invoke_subagent`, `run_workflow`).
- Pre-submission verification (Verification Gate) before concluding any task.

---

## 1. Decomposed Verification Rubric

Every candidate solution / diff is evaluated against 6 fine-grained criteria:

| Dimension | Verification Questions & Checks |
|---|---|
| **1. Functional Correctness** | Does the code fully meet the task objectives? Are edge cases (empty lists, None values, boundaries) handled? **Round-Trip + Negative:** for persistence, parsing, or import/export, did data pass a closed loop (`write → real stack → reload → export/re-import`) plus at least one negative/malformed input (corrupt payload, conflict, quota exceeded, empty state)? **Boundary Sweep:** for shared chrome (header, navigation, onboarding, tokens), were transition edges (`breakpoint ± 10px`), all entry modes (direct URL, query deep-links, empty workspace), and all locales verified? Are heavy stress payloads tested ($\ge 1500$–$2500$ chars, wall of text, worst-case geometry at bottom of page)? |
| **2. Architectural Fit & Regressions** | Does it strictly honor the ACTRA stack (PostgreSQL on port 5433, Flask backend, MinIO S3, vanilla frontend)? Are adjacent files/endpoints intact? **Contract-First:** was every boundary (route payload, enum, callback, CSS hook) verified against actual source rather than guessed by analogy, with no silent editable controls lacking a write path? **Canonical Order / Stable ID:** do two-phase workflows (`preview/validate → confirm/execute`) bind items by stable ID or identical canonical sorting on both phases? **Path Parity:** are cross-cutting invariants (quotas, permissions, normalization, conflict codes, i18n errors) enforced uniformly across all parallel entry points to the same domain entity? |
| **3. Security & Resilience** | Is there proper error isolation (`try/except`, status codes, transactional rollbacks)? Are inputs sanitized? |
| **4. Performance & Resource Usage** | Are queries optimized (no N+1)? Are async/sync boundaries respected? Is memory clean? |
| **5. Code Craft & UI/UX** | Is the code idiomatic, maintainable, and aligned with ACTRA design tokens without cliché tropes? Are stacking contexts clean (no occlusion of overlays), dismiss controls reachable in-view, and height capped adaptively? |
| **6. Product Teleology & First-Principles JTBD** | Does screen space allocation match user's primary Job-To-Be-Done? Does every static block justify its existence (Action vs Reference duality, progressive disclosure for cheatsheets/docs)? Does it pass the 10th-Session Test (no once-in-a-while monoliths stealing screen from daily work)? Is user clipboard data protected from destructive copy overwrites? |

---

## 2. Best-of-N & Read-Only Deep Design Strategy

When multiple valid architectural paths exist or the step is marked `deep` (migrations, new editors, contract changes):
1. **Read-Only Mode (`Do not edit files`):** Do not modify repository files until dependencies are mapped and the plan is approved.
2. **Candidate Generation (N=2..3):** Draft distinct alternative approaches, map dependencies, and rate each candidate across the rubric dimensions.
3. **Plan-Breaking Assumptions:** Explicitly list every assumption (e.g., legacy DB payloads, `.zip` export compatibility, editor state invariants) that, if false, would change the plan — and verify high-risk assumptions before implementation.
4. **Staged Selection:** Choose the winning approach and break it into stages, each with an explicit acceptance check.

---

## 3. Planner → Scoped Worker → Verifier Protocol

### 3.1. Step-Contract Plan (3–6 Steps) & Developer Model Hint
- Track plan and step transitions through state tools (`update_steps`, `update_focus`), never loose prose notes.
- Define 3–6 numbered steps. Every step specifies:
  - `owner`: `worker` (scoped coding, tests, i18n) or `deep` (architecture, migration design, deep root-cause debugging);
  - `allowed_files`: exact file paths or globs the step may touch (for parallel workers in a shared workspace, `allowed_files` **must be strictly disjoint**);
  - `done_check`: exact command or check proving completion (e.g., `pytest ...`, `python scripts/audit_i18n_leaks.py --ci`, Playwright check).
- **Developer Model Hint:** During planning, include a concise 1-line recommendation to the developer on which model in Antigravity fits the upcoming work best (*Neon* for planning, coordination, and review; *Hydrogen* for fast execution of a well-scoped plan; *Carbon* for deep architectural design, complex migrations, or subtle bugs) whenever switching offers a clear speed or quality gain.

### 3.2. Scoped Worker Brief & `Fail-Twice Escalation`
When delegating a step via `invoke_subagent` / `run_workflow`, brief the worker with strict boundaries:

```text
Do step <N> of the plan and nothing else: <step goal>.
Allowed files to edit: <explicit file paths or globs>. Do not edit any other files.
Done check to run: <exact command>.
Circuit breaker: If a tool call, command, or test fails twice for the same reason, STOP immediately and report what failed instead of guessing workarounds.
Return a structured StepReport with:
- step
- files_changed
- commands_run
- result (pass | fail)
- notes (errors, blockers, or out-of-scope dependencies discovered)
```

### 3.3. Binary Verification Gate
Before delivering code or accepting a worker's `StepReport`:
- [ ] Inspect full diff against `allowed_files` and the 6 rubric dimensions.
- [ ] Verify `done_check` / relevant unit & integration tests actually ran and passed.
- [ ] Ensure no temporary debug artifacts, broken imports, or i18n parity leaks remain.
- [ ] Return a binary verdict per step (`PASS` or `REVISE` with the exact fix required) and conclude final delivery with `Verification Verdict: PASS` (or explicit blockers).

---

## 4. UI/UX Verification & Critic Arbitration

For UI changes, audits, or editor reviews:
1. Read [`DESIGN.md`](file:///d:/Ai%20Ai/radioproject_git/DESIGN.md) and [`actra-visual-audit`](file:///d:/Ai%20Ai/radioproject_git/.agents/skills/actra-visual-audit/SKILL.md).
2. Run objective Playwright physics checks at `1280×800` and `1280×720` (clipping, overlap, viewport overflow, opaque overlays, untruncated `title` tooltips, console errors).
3. When blind multi-role critics are run (strictly without rails and without forced finding quotas), perform a mandatory **Critic Arbitration & Synthesis** pass before editing code: evaluate every critic finding critically, explicitly resolve contradictions between roles, reject weak/out-of-context suggestions with rationale, and produce one coherent fix plan.
4. Always conclude visual audits with `## Не покрыто гейтом` (P5).


