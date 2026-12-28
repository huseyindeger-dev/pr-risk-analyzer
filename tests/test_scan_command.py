"""Tests for authenticated PR scan slash commands."""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "src"))

import analyzer  # noqa: E402
from scan_command import build_scan_comment, parse_scan_command  # noqa: E402


def test_parse_scan_commands():
    assert parse_scan_command("/scan-all") == "/scan-all"
    assert parse_scan_command("  /scan-changed  ") == "/scan-changed"
    assert parse_scan_command("/scan-all please") is None
    assert parse_scan_command("scan-all") is None
    assert parse_scan_command("") is None
    assert parse_scan_command(None) is None


def test_pr_comment_explains_two_scan_commands():
    comment = analyzer.build_comment(0, [], None, 2)
    assert "`/scan-all`" in comment
    assert "`/scan-changed`" in comment
    assert "repository's current files" in comment
    assert "only files changed" in comment


def test_full_scan_report_shows_locations_but_never_secret_values():
    result = {
        "files_scanned": 25,
        "files_skipped": 2,
        "findings_count": 1,
        "findings": [{
            "path": "config/settings.py",
            "line": 12,
            "type": "Possible API key in code",
            "source": "working-tree",
        }],
    }
    report = build_scan_comment(result, "owner/repo", 17, "abcdef123456")
    assert "config/settings.py:12" in report
    assert "Possible API key in code" in report
    assert "25" in report
    assert "abcdef1" in report
    assert "SCAN" in report
    assert "secret-value" not in report
