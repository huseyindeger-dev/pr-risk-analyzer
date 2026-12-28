# Changelog

## [Unreleased]

## [v1.6.1] - 2026-12-29
### Changed
- Keep the existing PR risk assessment layout (risk score, rule checks, AI review, and analysis scope) and make the scan choice instructions explicit.
- Tell users exactly where to post commands: the PR **Conversation** tab's bottom **Add a comment** box, as a new standalone comment.
- Clarify that commands should not be entered in commit messages, the PR description, or inline **Files changed** comments.

### Tests
- Add regression assertions for the explicit command-entry location.


## [v1.6.0] - 2026-12-29
### Added
- PR conversation slash commands: reply `/scan-all` to scan the checked-out repository working tree, or `/scan-changed` to rerun analysis for only files changed in the PR.
- An `issue_comment` workflow that accepts commands only from repository owners, members, and collaborators, checks out PR content as data, and never executes code from the PR.
- A separate upserted full-scan report comment and unit tests for command parsing and report output.

### Security
- The command workflow uses read-only repository/PR access plus issue-comment write permission. It does not expose write credentials to PR code or run PR scripts.
- The full scan validates that the checked-out commit still matches the open PR head before reporting results.


## [v1.5.1] - 2026-12-29
### Changed
- PR risk comments now state that the current report covers changed PR files and explicitly ask whether maintainers want a full repository scan or only the changed files.
- Explain the `scan-repository: true` and optional `scan-git-history: true` Action inputs in the report.

### Tests
- Add regression coverage for the analysis-scope question and its setup guidance.


## [v1.5.0] - 2026-12-29
### Added
- Full repository secret scanning via `python src/analyzer.py --scan-repo .`: scans the working tree, including Git-ignored files such as `.env`, while skipping Git metadata, common dependency/build directories, binary files and oversized files.
- Optional local Git-history scanning with `--scan-git-history`, which inspects blobs reachable from local branches and tags to find credentials that were removed in later commits.
- GitHub Action inputs `scan-repository`, `scan-git-history` and `scan-fail-on-findings`; JSON output and an opt-in non-zero exit for CI enforcement.
- Repository-scan configuration for file-size limits and additional excluded directories, plus dedicated unit tests.

### Security
- Repository scans report only paths, line numbers and finding labels; matched credential values are never printed or uploaded by the scanner.
- Git-history scanning is opt-in and limited to refs present in the local checkout. A shallow checkout cannot reveal history that was not fetched.


## [v1.4.0] - 2026-12-27
### Added
- Pip packaging: `pyproject.toml` now carries full PEP 621 project metadata, so `pip install .` (and wheel builds) work. Dependencies stay in sync with `requirements.txt`, the package version is kept in sync with `analyzer.__version__` (both enforced by tests and by the release workflow), and CI verifies a real package build on Python 3.10/3.12.

### Fixed
- Fixture noise: obviously synthetic credential values (sequential sequences like `1234567890abcdef...`, single-character runs, short repeated units) inside **test files** no longer produce CRITICAL findings — test suites legitimately contain fake credentials, and flagging every fixture teaches maintainers to ignore real findings. The same values in source files are still flagged, random-looking values in test files are still flagged, and redaction before AI review remains blunt (everything matching is redacted regardless of context).
- AI validation is tolerant of formatting without weakening structure: surrounding markdown fences, blank lines, label casing, multi-line summaries, risk bullets wrapped onto continuation lines, and a first bullet on the `Main Risks:` line are now accepted. The four sections must still appear exactly once and in order, with nothing before the score and nothing after the recommendation; duplicate, out-of-order, empty and trailing-text replies are still rejected.
- Release workflow: removed the hardcoded default version input (leave it empty to release `__version__` from `src/analyzer.py`), releases now tag the exact commit CI validated (`workflow_run` head SHA) instead of whatever `main` points to at release time, and the `pyproject.toml` version is validated alongside the others.

### Compatibility
- No action inputs or outputs changed.

### Tests
- 18 new tests (fixture suppression in test vs source files, validator formatting tolerance + rejection cases, packaging/version/dependency sync, release-workflow defaults); suite coverage 87.6%.

## [v1.3.1] - 2026-12-27
### Security
- Detect and redact unquoted API keys, passwords, and secret/token assignments commonly found in environment files, shell scripts, and CI YAML. Also cover JSON-style quoted key names and generic token environment variables.
- Add redaction coverage for GitLab, npm, PyPI, Stripe, generic, refresh, ID, and session token formats.
- Add regression tests for unquoted secret detection and redaction before AI review.
- Require the AI response to follow one exact, ordered structure with a valid score, risk bullets, and a final allow-listed recommendation.
- Pin runtime dependencies to versions exercised by CI.

### Compatibility
- No action inputs or outputs changed.

## [v1.3.0] - 2026-12-27
### Added
- Secret redaction before AI: suspected secrets in the diff are replaced with `[REDACTED: <label>]` markers (including whole/unterminated private-key blocks) before truncation, so secret values never leave the runner — files are still risk-prioritised using the original patch internally
- Action outputs: `risk-score`, `risk-label` and `findings-count` are published via `$GITHUB_OUTPUT` for downstream steps
- Opt-in merge gate: new `fail-threshold` action input (also `--fail-threshold` / `$PR_RISK_FAIL_THRESHOLD`) fails the step with exit 1 when the score meets/exceeds it — only after the comment has been posted; empty/invalid values disable the gate with a warning
- `SECURITY.md` (private vulnerability reporting) and Dependabot (pip + GitHub Actions, weekly)

### Changed
- Codebase split into focused modules — `src/risk_config.py` (config), `src/rules.py` (checks/redaction/AI diff), `src/github_client.py` (GitHub API + comment) — with `src/analyzer.py` as a thin entrypoint that re-exports the previous public API, so existing imports keep working
- Package version is now exposed as `analyzer.__version__` and shown in demo mode

### Fixed
- Missing-tests check now covers `.tsx`/`.jsx` (and C/C++/C#) via the shared code-extension list instead of a narrower ad-hoc list

### Tests
- 15 new tests (redaction leakage, threshold/output semantics, `main()` gating, facade compatibility); suite coverage rose from 78% to 86%

## [v1.2.0] - 2026-12-27
### Added
- Config file: optional `.pr-risk.yml` (new `config-path` action input) tunes size thresholds, penalties, which checks run, sensitive-file patterns, and the AI diff budget — invalid values fall back to defaults with a warning
- Expanded secret scanning: GitHub fine-grained/OAuth tokens, AWS temporary keys, Google API keys, Slack tokens/webhooks, JWTs, bearer tokens, and credentials in connection URLs
- Risk-prioritised AI diff: files most likely to matter (suspected secrets, sensitive files, CI/config, source) are sent to the AI first within a configurable budget, instead of simply truncating the first files
- CI quality gates: Ruff lint (`pyproject.toml`) and coverage reporting with a 70% minimum

### Changed
- Secret checks now scan only *added* diff lines, and placeholder values (`your-api-key-here`, `example`, ...) are ignored to reduce false positives
- Default AI diff budget raised from 6,000 to 12,000 characters (configurable, hard-capped in the AI client)

## [v1.1.0] - 2026-12-27
### Added
- Documentation and log messages are now fully in English; the Turkish getting-started guide was replaced by `GETTING_STARTED.md`
- Single-comment upsert: re-runs on new PR pushes update the existing risk comment (found via a hidden `<!-- pr-risk-analyzer -->` marker) instead of posting a new one each time
- GitHub API pagination for PR files and issue comments, so PRs with more than 30 changed files are fully analysed
- AI reply validation: malformed or invented answers are rejected and the next provider is tried
- Stricter AI prompt: only facts from the diff, diff treated as untrusted (prompt-injection guard)
- Fork-PR safe: if the token can't comment, the report is printed to the job log instead of failing
- CI workflow: tests on Python 3.10 and 3.12, plus a demo smoke test
- Architecture diagram and how-it-works section in README

### Changed
- AI temperature lowered from 0.2 to 0.1 for more consistent answers

### Fixed
- Missing-tests check no longer treats files like `latest.py`/`contest.py` (which merely contain the substring "test") as test files
- Secret findings: the +40 risk penalty is now applied at most once per file, while every distinct secret type in that file is still reported
- AI provider calls now have an explicit 30s timeout and disabled SDK retries, so a hung provider cannot stall the fallback chain

## [v1.0.0] - 2026-12-27
### Added
- Hybrid AI fallback chain: Groq -> Gemini -> OpenRouter -> Cloudflare
- Rule-based risk checks: large PR, missing tests, secrets, sensitive files
- GitHub Action (composite) with Python 3.12
- Graceful degradation: AI down -> rule-only comment still posted
- Tests, docs, issue templates, MIT license
