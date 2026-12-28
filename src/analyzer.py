"""
PR Risk Analyzer - Main entrypoint.

The implementation is split into focused modules:

- ``risk_config.py``    - `.pr-risk.yml` loading / validation
- ``rules.py``          - rule-based checks, secret scanning/redaction,
                          and the risk-prioritised AI diff builder
- ``github_client.py``  - GitHub API: fetch PR files, upsert the comment
- ``ai_client.py``      - hybrid AI fallback chain (Groq/Gemini/...)

This module stays the runnable entrypoint (``python src/analyzer.py``,
used by the composite GitHub Action) and re-exports the public names
so existing imports (``from analyzer import check_rules``) keep working.

Local demo (no GitHub event needed):
    python src/analyzer.py --demo
"""
import argparse
import json
import os
import sys

import requests  # noqa: F401  (re-exported: tests patch ``analyzer.requests``)

sys.path.insert(0, os.path.dirname(__file__))
from ai_client import analyze_with_ai  # noqa: E402
from github_client import (  # noqa: E402
    COMMENT_MARKER,
    _fetch_paginated,
    _github_headers,
    build_comment,
    find_existing_risk_comment,
    get_pr_files,
    post_comment,
    upsert_comment,
)
from repository_scanner import format_scan_report, scan_repository  # noqa: E402
from risk_config import (  # noqa: E402
    DEFAULT_CONFIG,
    SENSITIVE_FILES,
    _config_path_from_args,
    _merge_config,
    load_config,
    resolve_config,
)
from rules import (  # noqa: E402
    SECRET_PATTERNS,
    _added_lines,
    _ai_priority,
    _has_real_secret_match,
    _looks_like_synthetic_value,
    build_diff_summary,
    check_rules,
    is_test_file,
    redact_secrets,
    risk_label,
)

__version__ = "1.6.0"

__all__ = [
    "COMMENT_MARKER",
    "DEFAULT_CONFIG",
    "SENSITIVE_FILES",
    "SECRET_PATTERNS",
    "__version__",
    "_added_lines",
    "_ai_priority",
    "_config_path_from_args",
    "_fetch_paginated",
    "_github_headers",
    "_has_real_secret_match",
    "_looks_like_synthetic_value",
    "_merge_config",
    "analyze_with_ai",
    "build_comment",
    "build_diff_summary",
    "check_rules",
    "find_existing_risk_comment",
    "get_pr_files",
    "is_test_file",
    "load_config",
    "parse_fail_threshold",
    "post_comment",
    "redact_secrets",
    "format_scan_report",
    "scan_repository",
    "run_repository_scan",
    "resolve_config",
    "resolve_fail_threshold",
    "risk_label",
    "should_fail",
    "upsert_comment",
    "write_github_output",
]


# ---------- GitHub Action outputs & fail threshold ----------

def write_github_output(score: int, findings: list[str]) -> None:
    """Publish step outputs (``risk-score``/``risk-label``/``findings-count``).

    No-op outside GitHub Actions, where ``$GITHUB_OUTPUT`` is unset.
    Downstream steps can read e.g. ``steps.risk.outputs.risk-score``.
    """
    path = os.getenv("GITHUB_OUTPUT", "").strip()
    if not path:
        return
    label = risk_label(score).split()[-1]  # "High" / "Medium" / "Low"
    lines = [
        f"risk-score={score}",
        f"risk-label={label}",
        f"findings-count={len(findings)}",
    ]
    try:
        with open(path, "a", encoding="utf-8") as fh:
            fh.write("\n".join(lines) + "\n")
    except OSError as exc:
        print(f"[Analyzer] Warning: could not write GitHub output ({exc}).")


def _threshold_from_args(argv: list[str] | None = None) -> str | None:
    """Extract `--fail-threshold <n>` / `--fail-threshold=<n>` from CLI args."""
    args = list(sys.argv[1:] if argv is None else argv)
    for index, arg in enumerate(args):
        if arg.startswith("--fail-threshold="):
            return arg.split("=", 1)[1] or None
        if arg == "--fail-threshold" and index + 1 < len(args):
            return args[index + 1]
    return None


def parse_fail_threshold(raw: object) -> int | None:
    """Parse a fail-threshold value. Empty/invalid/out-of-range means disabled."""
    if raw is None:
        return None
    text = str(raw).strip()
    if not text:
        return None
    try:
        value = int(text)
    except ValueError:
        print(f"[Analyzer] Warning: fail threshold {raw!r} is not an integer; ignoring it.")
        return None
    if not 0 <= value <= 100:
        print(f"[Analyzer] Warning: fail threshold {value} is outside 0-100; ignoring it.")
        return None
    return value


def resolve_fail_threshold(argv: list[str] | None = None) -> int | None:
    """Fail threshold from `--fail-threshold`, else `$PR_RISK_FAIL_THRESHOLD`."""
    raw = _threshold_from_args(argv)
    if raw is None:
        raw = os.getenv("PR_RISK_FAIL_THRESHOLD", "")
    return parse_fail_threshold(raw)


def should_fail(score: int, threshold: int | None) -> bool:
    """True if the step should exit non-zero for this score/threshold pair."""
    return threshold is not None and score >= threshold


def _enforce_threshold(score: int, threshold: int | None) -> None:
    if should_fail(score, threshold):
        print(f"[Analyzer] Risk score {score} meets or exceeds the fail threshold {threshold}; failing the step.")
        sys.exit(1)


# ---------- Demo mode (local, no GitHub needed) ----------

def run_demo(config: dict | None = None):
    print(f"=== PR Risk Analyzer v{__version__} - Demo Mode ===\n")
    resolved = resolve_config(config)
    demo_files = [
        {"filename": "src/app.py", "additions": 600, "deletions": 200,
         "patch": '+api_key = "1234567890abcdef1234567890"\n+def new_feature():\n    pass'},
        {"filename": ".env", "additions": 5, "deletions": 1, "patch": "+DEBUG=True"},
        {"filename": "README.md", "additions": 20, "deletions": 5, "patch": "+## New docs"},
    ]
    score, findings = check_rules(demo_files, resolved)
    diff_summary = build_diff_summary(demo_files, resolved)
    ai_text = analyze_with_ai(
        diff_summary,
        [f["filename"] for f in demo_files],
        max_diff_chars=resolved["ai"]["max_total_chars"],
    )
    print(build_comment(score, findings, ai_text, len(demo_files)))
    write_github_output(score, findings)
    _enforce_threshold(score, resolve_fail_threshold())


def run_repository_scan(argv: list[str] | None = None) -> int:
    """Run a full working-tree scan and optionally inspect reachable Git history."""
    parser = argparse.ArgumentParser(
        description="Scan repository files for potential hardcoded secrets."
    )
    parser.add_argument(
        "--scan-repo", nargs="?", const=".", required=True, metavar="PATH",
        help="scan the whole working tree at PATH (defaults to the current directory)",
    )
    parser.add_argument(
        "--scan-git-history", action="store_true",
        help="also scan file blobs reachable from local Git branches and tags",
    )
    parser.add_argument(
        "--max-file-size", type=int, default=None, metavar="BYTES",
        help="maximum file/blob size to inspect (default: .pr-risk.yml or 2 MiB)",
    )
    parser.add_argument(
        "--fail-on-findings", action="store_true",
        help="exit with status 1 when potential secrets are found (useful in CI)",
    )
    parser.add_argument(
        "--json", action="store_true", dest="json_output",
        help="print a machine-readable JSON report",
    )
    args = parser.parse_args(argv)

    config = load_config(_config_path_from_args(argv))
    scan_config = config["repository_scan"]
    max_file_size = (
        args.max_file_size
        if args.max_file_size is not None
        else scan_config["max_file_size_bytes"]
    )
    try:
        result = scan_repository(
            args.scan_repo,
            scan_git_history=(
                args.scan_git_history or scan_config["scan_git_history"]
            ),
            max_file_size_bytes=max_file_size,
            exclude_dirs=scan_config["exclude_dirs"],
        )
    except ValueError as exc:
        print(f"[Scanner] Error: {exc}", file=sys.stderr)
        return 2

    if args.json_output:
        print(json.dumps(result, indent=2, ensure_ascii=False))
    else:
        print(format_scan_report(result))

    return 1 if args.fail_on_findings and result["findings_count"] else 0


# ---------- Main ----------

def main():
    if "--scan-repo" in sys.argv:
        sys.exit(run_repository_scan(sys.argv[1:]))

    config = load_config(_config_path_from_args())

    if "--demo" in sys.argv:
        run_demo(config)
        return

    token = os.getenv("GITHUB_TOKEN", "").strip()
    event_path = os.getenv("GITHUB_EVENT_PATH", "")

    if not token or not event_path or not os.path.exists(event_path):
        print("GITHUB_TOKEN / GITHUB_EVENT_PATH not set.")
        print("This script runs as a GitHub Action, or use: python src/analyzer.py --demo")
        sys.exit(1)

    with open(event_path) as fh:
        event = json.load(fh)

    pr = event.get("pull_request", {})
    pr_number = pr.get("number")
    repo_full = event.get("repository", {}).get("full_name", "")
    if not pr_number or "/" not in repo_full:
        print("Not a pull_request event, exiting.")
        return

    owner, repo = repo_full.split("/", 1)
    print(f"[Analyzer] Analyzing {owner}/{repo} PR #{pr_number}...")

    files = get_pr_files(owner, repo, pr_number, token)
    score, findings = check_rules(files, config)

    # Risk-prioritised, budget-capped, secret-redacted diff for the AI.
    diff_summary = build_diff_summary(files, config)

    ai_text = analyze_with_ai(
        diff_summary,
        [f["filename"] for f in files],
        max_diff_chars=config["ai"]["max_total_chars"],
    )

    # Publish outputs before posting/failing so downstream steps (and a
    # failed step's logs) always carry the score.
    write_github_output(score, findings)

    comment = build_comment(score, findings, ai_text, len(files))
    try:
        upsert_comment(owner, repo, pr_number, token, comment)
    except requests.HTTPError as e:
        # Fork PRs get a read-only token, so commenting is refused.
        # Don't fail the job for that; print the report to the log instead.
        print(f"[Analyzer] Could not post comment ({e}). Likely a fork PR with a read-only token.")
        print(comment)
    print(f"[Analyzer] Done. Risk score: {score}/100")

    # Opt-in gate: only enforced when a threshold is configured, and
    # only after the comment above has been posted.
    _enforce_threshold(score, resolve_fail_threshold())


if __name__ == "__main__":
    main()
