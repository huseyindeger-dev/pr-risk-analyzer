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
| 🔑 Secret detection | API keys, passwords, AWS/GitHub tokens in diffs |
| 📏 Large PR | Flags PRs over 200 / 500 / 1000 lines |
| 🧪 Missing tests | Code changed but no tests touched |
| ⚙️ Sensitive files | `.env`, Docker, CI workflows, lockfiles |
| 🤖 Hybrid AI | Groq → Gemini → OpenRouter → Cloudflare |
| 🛟 Graceful degradation | AI down? Rules still protect you |
| 💬 Single comment | New pushes update the same comment instead of spamming the PR |

## 🖼️ How it works

![Architecture](docs/architecture.svg)

### Example PR comment

![PR risk comment](docs/pr-comment.png)

## 🔗 Hybrid fallback chain

```
PR opened
  │
  ├─ Rule checks (always, free, no key, offline)
  │
  └─ AI review (optional, your free key)
       ├─ 1. Groq (free, fastest)
       ├─ 2. Gemini (free)
       ├─ 3. OpenRouter free models
       ├─ 4. Cloudflare Workers AI (free)
       └─ All failed? → Post rule-only comment ✅
```

Each provider is tried in order. First success wins. No single point of failure.

## 🚀 Quick start

**1. Get free API keys (no card, 5 minutes)**

| Provider | Where | Priority |
|----------|-------|----------|
| Groq | [console.groq.com](https://console.groq.com) → API Keys | Primary |
| Gemini | [aistudio.google.com](https://aistudio.google.com) → Get API key | Fallback 1 |
| OpenRouter | [openrouter.ai](https://openrouter.ai) → Keys | Fallback 2 |
| Cloudflare | [dash.cloudflare.com](https://dash.cloudflare.com) → Workers AI | Fallback 3 (optional) |

You only need **one** key. Others are backups.

**2. Add the workflow to your repo**

Create `.github/workflows/pr-risk.yml`:

```yaml
name: PR Risk Analyzer
on: [pull_request]

jobs:
  analyze:
    runs-on: ubuntu-latest
    permissions:
      pull-requests: write
    steps:
      - uses: huseyindeger-dev/pr-risk-analyzer@v1
        with:
          groq-api-key: ${{ secrets.GROQ_API_KEY }}
          gemini-api-key: ${{ secrets.GEMINI_API_KEY }}
          # openrouter-api-key: ${{ secrets.OPENROUTER_API_KEY }}
```

**3. Add secrets**

Repo → Settings → Secrets and variables → Actions → New repository secret
- `GROQ_API_KEY`
- `GEMINI_API_KEY`

Done. Open a PR and watch the bot comment. 🎉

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

Without any key, only free rule checks run.

## 🔒 Privacy & security

- Rule checks run **entirely inside GitHub Actions** — code never leaves the runner.
- AI mode sends only a **truncated diff** to the provider you choose, using **your own key**.
- We never log secrets. Patterns are regex-based, no external calls for rules.

## 🧪 Development

```bash
git clone https://github.com/huseyindeger-dev/pr-risk-analyzer.git
cd pr-risk-analyzer
pip install -r requirements.txt
python tests/test_rules.py
```

See [CONTRIBUTING.md](CONTRIBUTING.md) for details. New users: start with the [Getting Started guide](GETTING_STARTED.md).

## 🗺️ Roadmap

- [x] v1.0 — Hybrid AI + rules, GitHub Action
- [ ] v1.1 — Config file (`.pr-risk.yml`) to tune thresholds
- [ ] v1.2 — GitLab / Bitbucket support
- [ ] v2.0 — Local CLI mode (`pr-risk analyze ./diff`)

## 🤝 Contributing
ZAPi

Issues and PRs welcome! See [CONTRIBUTING.md](CONTRIBUTING.md).

## 📄 License

[MIT](LICENSE) © 2026 Hüseyin Değer
