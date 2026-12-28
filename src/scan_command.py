"""Handle /scan-all and /scan-changed PR conversation commands.

This script runs from the trusted default-branch checkout. Pull request files
are treated only as data: no code, build scripts, hooks, or workflows from the
PR checkout are executed.
"""
from __future__ import annotations

import os
import subprocess
import sys
from pathlib import Path

import requests

from ai_client import analyze_with_ai
from github_client import (
    _fetch_paginated,
    _github_headers,
    build_comment,
    get_pr_files,
    upsert_comment,
    upsert_marked_comment,
)
from repository_scanner import format_scan_report, scan_repository
from risk_config import load_config
from rules import build_diff_summary, check_rules

SCAN_COMMENT_MARKER = "<!-- pr-risk-analyzer-full-scan -->"
ALLOWED_COMMANDS = {"/scan-all", "/scan-changed"}


def parse_scan_command(body: str) -> str | None:
    """Accept only a standalone supported command."""
    if not isinstance(body, str):
        return None
    command = body.strip()
    return command if command in ALLOWED_COMMANDS else None


def build_scan_comment(result: dict, repository: str, pr_number: int, head_sha: str) -> str:
    """Build a safe full-scan report; matched secret values are never included."""
    lines = [
        SCAN_COMMENT_MARKER,
        "## 🔎 Full Repository Secret Scan",
        "",
        f"**Repository:** `{repository}` · **PR:** #{pr_number} · **Commit:** `{head_sha[:7]}`",
        "",
        f"- Files scanned: **{result['files_scanned']}**",
        f"- Files skipped (binary, unreadable, or over size limit): **{result['files_skipped']}**",
        f"- Potential secret matches: **{result['findings_count']}**",
        "",
    ]

    findings = result["findings"]
    if not findings:
        lines.append("✅ No matching secret patterns were found in the scanned working tree.")
    else:
        lines.append("### Findings")
        for finding in findings[:100]:
            lines.append(
                f"- `{finding['path']}:{finding['line']}` — {finding['type']}"
            )
        if len(findings) > 100:
            lines.append(f"- …and {len(findings) - 100} additional finding(s).")

    lines.extend([
        "",
        "> The scanner reports locations and finding types only; it never prints secret values. "
        "Pattern-based detection can produce false positives and cannot guarantee detection of every secret.",
        "",
        "To switch back to changed-file analysis, reply `/scan-changed`.",
        "",
        "---",
        "*Powered by [PR Risk Analyzer](https://github.com/huseyindeger-dev/pr-risk-analyzer).*",
    ])
    return "\n".join(lines)


def _get_pull_request(repository: str, pr_number: int, token: str) -> dict:
    url = f"https://api.github.com/repos/{repository}/pulls/{pr_number}"
    response = requests.get(url, headers=_github_headers(token), timeout=30)
    response.raise_for_status()
    pull_request = response.json()
    if pull_request.get("state") != "open":
        raise ValueError("This pull request is not open.")
    return pull_request


def _get_git_head(target_path: str) -> str:
    result = subprocess.run(
        ["git", "-C", target_path, "rev-parse", "HEAD"],
        check=True,
        capture_output=True,
        text=True,
        timeout=15,
    )
    return result.stdout.strip()


def _handle_changed_files(
    repository: str,
    pr_number: int,
    owner: str,
    repo_name: str,
    token: str,
    target_path: str,
) -> None:
    config_file = Path(target_path) / ".pr-risk.yml"
    config = load_config(str(config_file) if config_file.is_file() else None)
    files = get_pr_files(owner, repo_name, pr_number, token)
    score, findings = check_rules(files, config)
    diff_summary = build_diff_summary(files, config)
    ai_text = analyze_with_ai(
        diff_summary,
        [item.get("filename", "") for item in files],
        max_diff_chars=config["ai"]["max_total_chars"],
    )
    comment = build_comment(score, findings, ai_text, len(files))
    upsert_comment(owner, repo_name, pr_number, token, comment)
    print(f"[ScanCommand] Changed-file analysis completed for {repository} PR #{pr_number}.")


def _handle_full_repository(
    repository: str,
    pr_number: int,
    owner: str,
    repo_name: str,
    token: str,
    target_path: str,
    expected_head_sha: str,
) -> None:
    actual_head_sha = _get_git_head(target_path)
    if actual_head_sha != expected_head_sha:
        raise RuntimeError(
            "The PR changed while the scan was starting. Please post /scan-all again."
        )

    config_file = Path(target_path) / ".pr-risk.yml"
    config = load_config(str(config_file) if config_file.is_file() else None)
    scan_config = config["repository_scan"]
    result = scan_repository(
        target_path,
        scan_git_history=scan_config["scan_git_history"],
        max_file_size_bytes=scan_config["max_file_size_bytes"],
        exclude_dirs=scan_config["exclude_dirs"],
    )
    comment = build_scan_comment(result, repository, pr_number, actual_head_sha)
    upsert_marked_comment(
        owner, repo_name, pr_number, token, comment, SCAN_COMMENT_MARKER
    )
    print(f"[ScanCommand] Full repository scan completed for {repository} PR #{pr_number}.")


def main() -> int:
    command = parse_scan_command(os.getenv("PR_SCAN_COMMAND", ""))
    if command is None:
        print("[ScanCommand] Unsupported command; ignoring.")
        return 0

    repository = os.getenv("GITHUB_REPOSITORY", "").strip()
    token = os.getenv("GITHUB_TOKEN", "").strip()
    target_path = os.getenv("PR_SCAN_TARGET_PATH", "target").strip() or "target"
    try:
        pr_number = int(os.getenv("PR_SCAN_PR_NUMBER", ""))
    except ValueError:
        print("[ScanCommand] Invalid PR number.", file=sys.stderr)
        return 2

    if not token or "/" not in repository or pr_number < 1:
        print("[ScanCommand] Missing GitHub repository, token, or valid PR number.", file=sys.stderr)
        return 2

    owner, repo_name = repository.split("/", 1)
    try:
        pull_request = _get_pull_request(repository, pr_number, token)
        if command == "/scan-all":
            _handle_full_repository(
                repository,
                pr_number,
                owner,
                repo_name,
                token,
                target_path,
                pull_request["head"]["sha"],
            )
        else:
            _handle_changed_files(
                repository,
                pr_number,
                owner,
                repo_name,
                token,
                target_path,
            )
    except (requests.RequestException, KeyError, OSError, RuntimeError, ValueError) as exc:
        print(f"[ScanCommand] Scan failed: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
