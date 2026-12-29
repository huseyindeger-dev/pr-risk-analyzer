# 🛡️ PR Risk Analyzer

![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)
![Python 3.10+](https://img.shields.io/badge/Python-3.10%2B-blue.svg)
![GitHub Action](https://img.shields.io/badge/GitHub-Action-black.svg)
![CI](https://github.com/huseyindeger-dev/pr-risk-analyzer/actions/workflows/ci.yml/badge.svg)
![Cost: $0](https://img.shields.io/badge/Cost-%240-brightgreen.svg)

Automatically analyzes every Pull Request for risk and posts a clear review comment — so maintainers can spot dangerous changes in seconds instead of reading thousands of lines.

**Hybrid by design:** free rule-based checks always run. AI review uses a fallback chain of free tiers. If every AI provider is rate-limited, it gracefully falls back to rules only.

> Built for open-source maintainers. $0 to run, no credit card required.

---

## ✨ Features

| Check | What it catches |
|-------|-----------------|
| 🔴 Risk score | 0-100 score for every PR |
| 🔑 Secret detection | API keys, passwords, AWS/GitHub/GitLab/npm/PyPI/Stripe/Google/Slack tokens, JWTs in added lines — placeholders ignored, synthetic fixtures in test files ignored |
| 🗂️ Full repository scan | Scans the current working tree, including ignored files such as .env, not just PR changes |
| 🕰️ Git history scan | Optional scan of blobs reachable from local branches and tags to find secrets removed in later commits |
| 📏 Large PR | Flags PRs over 200 / 500 / 1000 lines |
| 🧪 Missing tests | Code changed but no tests touched |
| ⚙️ Sensitive files | `.env`, Docker, CI workflows, lockfiles |
| 🤖 Hybrid AI | Groq → Gemini → OpenRouter → Cloudflare, then rule-only fallback |
| 🛟 Graceful degradation | AI down? Rules still protect you |
| 💬 Single comment | New pushes update the same comment instead of spamming the PR |
| ⚙️ Configurable | Optional `.pr-risk.yml` tunes thresholds, penalties, checks and the AI diff budget |
| 🕶️ Secret redaction | Suspected secrets are replaced with `[REDACTED: ...]` before any diff reaches an AI provider |
| 🚪 Optional gate | `fail-threshold` input + `risk-score`/`risk-label`/`findings-count` outputs turn the comment into a merge gate |

## 🖼️ How it works

![Architecture](docs/architecture.svg)

### Example PR comment

![PR risk comment](docs/pr-comment.png)

Each PR comment now explains that the default review covers changed PR files and asks whether maintainers want a full repository scan. Enable `scan-repository: true` in the Action to run the broader scan; optionally add `scan-git-history: true` for available local history.

## 🔗 Hybrid fallback chain

```
PR opened
  │
  ├─ Rule checks (always, free, no key, offline)
  │
  └─ Optional AI review (your own free-tier API keys)
       ├─ 1. Groq
       ├─ 2. Gemini
       ├─ 3. OpenRouter
       └─ 4. Cloudflare Workers AI

  5. Rule-only fallback (not an AI provider)
       └─ All AI providers failed or returned invalid output? → Post rule-only comment ✅
```

The four AI providers are tried in order; the first valid response wins. If all four providers fail, are rate-limited, or return an invalid response, the Action still completes with its always-available rule-based analysis. The rule-only fallback is a safety net, not a fifth AI provider.

## 🚀 Quick start — no AI key required

Start with the rule-based checks. You do **not** need an AI provider account, API key, or billing setup to try the Action.

**1. Add this workflow to your repository**

Create `.github/workflows/pr-risk.yml`:

```yaml
name: PR Risk Analyzer
on: [pull_request]

permissions:
  contents: read
  pull-requests: write

jobs:
  analyze:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
      - uses: huseyindeger-dev/pr-risk-analyzer@v1
```

**2. Open or update a pull request**

The Action posts a risk comment using rule-based checks. It can flag suspected secrets in added lines, large PRs, changed sensitive files, missing test changes, and added TODO/FIXME markers. Make sure the workflow has `pull-requests: write` permission so it can comment.

**3. Enable AI review later (optional)**

To add AI feedback, create a provider API key and save it as a GitHub Actions repository secret. For example, add `GROQ_API_KEY` under **Settings → Secrets and variables → Actions**, then extend the Action step:

```yaml
      - uses: huseyindeger-dev/pr-risk-analyzer@v1
        with:
          groq-api-key: ${{ secrets.GROQ_API_KEY }}
          # Optional fallbacks:
          # gemini-api-key: ${{ secrets.GEMINI_API_KEY }}
          # openrouter-api-key: ${{ secrets.OPENROUTER_API_KEY }}
```

AI review is optional. Without a configured provider, the rule-based report still runs. When AI is enabled, the Action sends a budget-limited diff to your chosen provider after pattern-based secret redaction.

See [Getting Started](GETTING_STARTED.md) for setup details and [action.yml](action.yml) for all available inputs.

## 📝 Example output

> ## 🛡️ PR Risk Analysis
>
> **Risk Score: 65/100 (🔴 High)** · 4 file(s) changed
>
> ### Rule-based findings
> - Very large PR: 1240 lines changed. Hard to review safely.
> - No test files changed. Consider adding/updating tests.
> - CRITICAL: Possible API key in `config.py`
>
> ### AI Review
> Risk Score: 70
> Summary: This PR touches configuration without tests...
> Recommendation: Needs careful review

See [examples/example-comment.md](examples/example-comment.md) for full example.

## ⚙️ Configuration

| Input | Required | Description |
|-------|----------|-------------|
| `groq-api-key` | No | Groq key (free). Primary AI. |
| `gemini-api-key` | No | Gemini key (free). Fallback 1. |
| `openrouter-api-key` | No | OpenRouter key. Fallback 2. |
| `cloudflare-api-token` + `cloudflare-account-id` | No | Cloudflare. Fallback 3. |
| `github-token` | No | Defaults to `github.token`. |
| `config-path` | No | Path to `.pr-risk.yml` in your repo. Missing file = built-in defaults. |
| `fail-threshold` | No | Risk score (0–100) at or above which the step **fails** (after posting the comment). Empty = never fail. |

Without any key, only free rule checks run.

## 🔎 Full repository secret scanning

PR checks inspect added diff lines. The separate repository scanner inspects the checked-out working tree, including ignored files such as `.env`, so it can find credentials in files that were not changed in the current PR.

Run it locally:

```bash
python src/analyzer.py --scan-repo .
```

Include Git history (local branches and tags) to look for credentials that were committed and later removed:

```bash
python src/analyzer.py --scan-repo . --scan-git-history
```

Use `--fail-on-findings` to return exit code 1 when potential secrets are found, or `--json` for machine-readable output. The scanner reports file paths, line numbers and finding types only; it never prints matched secret values.

You can also enable it when using this GitHub Action:

```yaml
- uses: huseyindeger-dev/pr-risk-analyzer@v1
  with:
    scan-repository: true
    scan-git-history: true
    scan-fail-on-findings: true
```

### Choose scan scope with a PR comment

To let maintainers choose the scope from the PR conversation, copy [`.github/workflows/scan-command.yml`](.github/workflows/scan-command.yml) into the same path in your own repository. It listens for these standalone replies to the PR Risk Analyzer comment:

- `/scan-all` — scan the PR's complete checked-out working tree, including ignored files such as `.env`.
- `/scan-changed` — rerun the analysis using only files changed in that pull request.

**Where to type the command:** Open the pull request, select **Conversation**, scroll to the very bottom of the discussion, and enter the command in the **Add a comment** box as a new, standalone comment. Do not put it in a commit message, the PR description, or an inline comment under **Files changed**. Type only one command per comment.

Only repository owners, members, and collaborators can trigger these commands. The workflow needs the permissions declared in the file (`contents: read`, `pull-requests: write`, and `issues: write`) so it can read PR files and post scan results. It checks out PR content as data for scanning and **does not execute scripts or workflows from the PR**. The all-files scan uses the repository's `.pr-risk.yml` scanner settings; binary files, common dependency/build directories, and files over the configured size are still skipped.

For a complete history scan, make sure your checkout step fetches the full history (`fetch-depth: 0`). Otherwise only the commits available in the runner's local clone can be inspected. History scanning is opt-in because it can take longer on large repositories.

The scanner skips Git metadata, common dependency/build directories, binary files and files larger than 2 MiB by default. Set `repository_scan.max_file_size_bytes` or add directory names under `repository_scan.exclude_dirs` in `.pr-risk.yml` to tune it. Pattern-based detection can produce false positives and cannot guarantee discovery of every secret; rotate any credential that may have been exposed.

The Action also exposes step outputs — `risk-score`, `risk-label` (`Low`/`Medium`/`High`) and `findings-count` — so downstream steps can branch on the result:

```yaml
- uses: huseyindeger-dev/pr-risk-analyzer@v1
  id: risk
# ...
- if: steps.risk.outputs.risk-score >= 60
  run: echo "Needs a second reviewer"
```

### Optional config file (`.pr-risk.yml`)

Copy [`.pr-risk.yml`](.pr-risk.yml) into your repo root and adjust thresholds, penalties, which checks run, sensitive-file patterns, and the AI diff budget (`ai.max_files`, `ai.max_chars_per_file`, `ai.max_total_chars`). Every key is optional; invalid values are ignored with a warning in the Action log — a config typo never breaks the analysis.

```yaml
thresholds:
  very_large_pr_lines: 1000
penalties:
  secret: 40
checks:
  todos: false
```

## 🔒 Privacy & security

- Rule checks run **entirely inside GitHub Actions** — code never leaves the runner.
- Full repository and Git-history scanning is local to the runner; no repository contents are uploaded by the scanner.
- AI mode sends only a **truncated diff** to the provider you choose, using **your own key** — and suspected secrets in that diff are replaced with `[REDACTED: ...]` markers first. Detection is pattern-based, so treat it as defense-in-depth and never commit real credentials.
- We never log secrets. Patterns are regex-based (added lines only, placeholders ignored), no external calls for rules. See [SECURITY.md](SECURITY.md) to report a vulnerability privately.

## 🧪 Development

```bash
git clone https://github.com/huseyindeger-dev/pr-risk-analyzer.git
cd pr-risk-analyzer
pip install -r requirements.txt   # or: pip install .
python src/analyzer.py --demo   # smoke test, no keys needed
python -m pytest -q tests/      # full test suite
```

See [CONTRIBUTING.md](CONTRIBUTING.md) for details. New users: start with the [Getting Started guide](GETTING_STARTED.md).

## 🚢 Publishing a release

After merging a version bump into `main`, the release publishes automatically once CI passes on `main`. You can also open **Actions → Publish Release → Run workflow** manually and enter the version without a leading `v`, or leave it empty to use `__version__` from `src/analyzer.py`. The workflow validates the version against `src/analyzer.py`, `pyproject.toml` and `CHANGELOG.md`, creates an immutable version tag, updates the moving major tag (for example, `v1`), and publishes a GitHub Release with generated notes. It requires the repository's default `GITHUB_TOKEN` to have the workflow's declared `contents: write` permission.

## 🗺️ Roadmap

- [x] v1.0 — Hybrid AI + rules, GitHub Action
- [x] v1.1 — English documentation, single-comment updates, GitHub API pagination
- [x] v1.2 — Config file (`.pr-risk.yml`) to tune thresholds, expanded secret scanning
- [x] v1.3 — Secret redaction before AI, Action outputs + opt-in `fail-threshold` gate, modular codebase
- [x] v1.3.1 — Hardened secret scanning (unquoted/JSON/generic tokens), strict AI validation, pinned dependencies, automatic releases
- [x] v1.4 — Pip packaging, synthetic-fixture noise suppression, formatting-tolerant AI validation, release-workflow fixes
- [x] v1.5 — Full repository secret scanning, optional Git-history scanning, CLI + GitHub Action integration
- [x] v1.6 — PR comment commands for full-repository or changed-file scans
- [ ] GitLab / Bitbucket support
- [ ] Local CLI mode (`pr-risk analyze ./diff`)

## 🤝 Contributing

Issues and PRs welcome! See [CONTRIBUTING.md](CONTRIBUTING.md).

## 📄 License

[MIT](LICENSE) © 2026 Hüseyin Değer
api= test2121busacıqq21
sha256= 2BbssahB2342vkAnbcks
Token = skoqndökhjdvckuhve234t298b
