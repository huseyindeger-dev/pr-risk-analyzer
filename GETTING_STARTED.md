# Getting Started — PR Risk Analyzer

PR Risk Analyzer can post a rule-based risk report without any AI provider key. Add AI review only after the basic workflow is working.

## 1. Install the GitHub Action (no API key)

Create `.github/workflows/pr-risk.yml` in your repository:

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

Open a pull request or push another commit to an existing pull request. The Action should post or update its risk comment. The workflow needs `pull-requests: write` permission to comment.

## 2. What works without AI?

- Rule-based risk score (0–100)
- Suspected secret detection on added diff lines
- Large pull request and many-files warnings
- Sensitive-file checks
- Missing-test warning
- TODO/FIXME/HACK detection
- One comment that is updated on subsequent runs

Rule-based checks run in the GitHub Actions runner. They are pattern-based safeguards, not a guarantee that every secret or risky change will be found.

## 3. Optional: enable AI review

AI review uses your own provider key. OpenCode Console is attempted first, followed by Groq, Gemini, OpenRouter and Cloudflare. You only need one provider; the others are optional fallbacks. OpenCode Console's free-tier chat models are not available to external clients; use a model available to your API key and check current Console pricing.

| Order | Provider | API key secret |
|-------|----------|----------------|
| Primary | OpenCode Console | `OPENCODE_API_KEY` |
| Fallback 1 | Groq | `GROQ_API_KEY` |
| Fallback 2 | Gemini | `GEMINI_API_KEY` |
| Fallback 3 | OpenRouter | `OPENROUTER_API_KEY` |
| Fallback 4 | Cloudflare Workers AI | `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` |

Add the key under **Repository → Settings → Secrets and variables → Actions**. Then add the relevant input to the Action step, for example:

```yaml
      - uses: huseyindeger-dev/pr-risk-analyzer@v1
        with:
          opencode-api-key: ${{ secrets.OPENCODE_API_KEY }}
          # Optional fallback:
          # groq-api-key: ${{ secrets.GROQ_API_KEY }}
```

If every provider is unavailable or returns an invalid response, the Action falls back to rule-based analysis.

## 4. Optional: configure the checks

Copy [`.pr-risk.yml`](.pr-risk.yml) into the root of your repository and adjust thresholds, penalties, enabled checks, sensitive-file patterns, and AI diff limits. Missing or invalid configuration values fall back to defaults with a warning.

## 5. Run the local demo

```bash
git clone https://github.com/huseyindeger-dev/pr-risk-analyzer.git
cd pr-risk-analyzer
pip install -r requirements.txt
python src/analyzer.py --demo
python -m pytest -q tests/
```

## 6. Report your experience

Found a bug or have a suggestion? Open an [issue](https://github.com/huseyindeger-dev/pr-risk-analyzer/issues). If you tried the Action in a public repository and are comfortable sharing the workflow run, include its URL in your feedback. Never include API keys, tokens, private diffs, or other secrets.

