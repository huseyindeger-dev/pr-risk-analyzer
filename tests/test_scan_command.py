"""Tests for authenticated PR scan slash commands and their handlers."""
import os
import sys

import pytest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "src"))

import analyzer  # noqa: E402
import scan_command  # noqa: E402


class FakeResponse:
    def __init__(self, payload):
        self.payload = payload

    def raise_for_status(self):
        pass

    def json(self):
        return self.payload


def test_parse_scan_commands():
    assert scan_command.parse_scan_command("/scan-all") == "/scan-all"
    assert scan_command.parse_scan_command("  /scan-changed  ") == "/scan-changed"
    assert scan_command.parse_scan_command("/scan-all please") is None
    assert scan_command.parse_scan_command("scan-all") is None
    assert scan_command.parse_scan_command("") is None
    assert scan_command.parse_scan_command(None) is None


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
    report = scan_command.build_scan_comment(result, "owner/repo", 17, "abcdef123456")
    assert scan_command.SCAN_COMMENT_MARKER in report
    assert "config/settings.py:12" in report
    assert "Possible API key in code" in report
    assert "25" in report
    assert "abcdef1" in report
    assert "secret-value" not in report


def test_full_scan_report_handles_no_findings_and_caps_long_reports():
    clean = {
        "files_scanned": 3,
        "files_skipped": 0,
        "findings_count": 0,
        "findings": [],
    }
    clean_report = scan_command.build_scan_comment(clean, "owner/repo", 17, "1234567")
    assert "No matching secret patterns" in clean_report

    large = {
        "files_scanned": 150,
        "files_skipped": 0,
        "findings_count": 101,
        "findings": [
            {"path": f"src/file_{index}.py", "line": 1, "type": "Possible secret"}
            for index in range(101)
        ],
    }
    large_report = scan_command.build_scan_comment(large, "owner/repo", 17, "1234567")
    assert "additional finding(s)" in large_report
    assert "src/file_99.py:1" in large_report
    assert "src/file_100.py:1" not in large_report


def test_get_pull_request_returns_open_pr(monkeypatch):
    captured = {}

    def fake_get(url, headers=None, timeout=None):
        captured["url"] = url
        return FakeResponse({"state": "open", "head": {"sha": "abc123"}})

    monkeypatch.setattr(scan_command.requests, "get", fake_get)
    result = scan_command._get_pull_request("owner/repo", 7, "token")
    assert result["head"]["sha"] == "abc123"
    assert captured["url"].endswith("/repos/owner/repo/pulls/7")


def test_get_pull_request_rejects_closed_pr(monkeypatch):
    monkeypatch.setattr(
        scan_command.requests,
        "get",
        lambda *args, **kwargs: FakeResponse({"state": "closed"}),
    )
    with pytest.raises(ValueError, match="not open"):
        scan_command._get_pull_request("owner/repo", 7, "token")


def test_get_git_head_reads_checked_out_commit(monkeypatch):
    class GitResult:
        stdout = "abc123\\n"

    def fake_run(command, **kwargs):
        assert command == ["git", "-C", "target", "rev-parse", "HEAD"]
        return GitResult()

    monkeypatch.setattr(scan_command.subprocess, "run", fake_run)
    assert scan_command._get_git_head("target") == "abc123"


def test_changed_file_handler_reanalyzes_only_pr_files(monkeypatch, tmp_path):
    calls = {}
    files = [{"filename": "src/feature.py", "additions": 2, "deletions": 0, "patch": "+x = 1"}]
    config = {"ai": {"max_total_chars": 12000}}

    monkeypatch.setattr(scan_command, "load_config", lambda path=None: config)
    monkeypatch.setattr(scan_command, "get_pr_files", lambda *args: files)
    monkeypatch.setattr(scan_command, "check_rules", lambda selected, cfg: (0, []))
    monkeypatch.setattr(scan_command, "build_diff_summary", lambda selected, cfg: "redacted diff")
    monkeypatch.setattr(scan_command, "analyze_with_ai", lambda *args, **kwargs: "AI review")
    monkeypatch.setattr(
        scan_command, "build_comment",
        lambda score, findings, ai_text, count: f"report:{score}:{count}:{ai_text}",
    )
    monkeypatch.setattr(
        scan_command, "upsert_comment",
        lambda *args: calls.setdefault("comment", args[-1]),
    )

    scan_command._handle_changed_files(
        "owner/repo", 7, "owner", "repo", "token", str(tmp_path)
    )
    assert calls["comment"] == "report:0:1:AI review"


def test_full_repository_handler_posts_marked_report(monkeypatch, tmp_path):
    calls = {}
    config = {
        "repository_scan": {
            "scan_git_history": False,
            "max_file_size_bytes": 2048,
            "exclude_dirs": ["cache"],
        }
    }
    result = {
        "files_scanned": 4,
        "files_skipped": 1,
        "findings_count": 0,
        "findings": [],
    }
    monkeypatch.setattr(scan_command, "_get_git_head", lambda path: "abc123")
    monkeypatch.setattr(scan_command, "load_config", lambda path=None: config)
    monkeypatch.setattr(scan_command, "scan_repository", lambda *args, **kwargs: result)
    monkeypatch.setattr(
        scan_command,
        "upsert_marked_comment",
        lambda *args: calls.setdefault("args", args),
    )

    scan_command._handle_full_repository(
        "owner/repo", 7, "owner", "repo", "token", str(tmp_path), "abc123"
    )
    args = calls["args"]
    assert args[:4] == ("owner", "repo", 7, "token")
    assert args[5] == scan_command.SCAN_COMMENT_MARKER


def test_full_repository_handler_rejects_stale_pr_checkout(monkeypatch, tmp_path):
    monkeypatch.setattr(scan_command, "_get_git_head", lambda path: "old-sha")
    with pytest.raises(RuntimeError, match="PR changed"):
        scan_command._handle_full_repository(
            "owner/repo", 7, "owner", "repo", "token", str(tmp_path), "new-sha"
        )


def _set_valid_command_environment(monkeypatch, command):
    monkeypatch.setenv("PR_SCAN_COMMAND", command)
    monkeypatch.setenv("GITHUB_REPOSITORY", "owner/repo")
    monkeypatch.setenv("GITHUB_TOKEN", "test-token")
    monkeypatch.setenv("PR_SCAN_PR_NUMBER", "7")
    monkeypatch.setenv("PR_SCAN_TARGET_PATH", "target")


def test_main_ignores_unsupported_command(monkeypatch):
    monkeypatch.setenv("PR_SCAN_COMMAND", "/other")
    assert scan_command.main() == 0


def test_main_rejects_invalid_pr_number(monkeypatch):
    monkeypatch.setenv("PR_SCAN_COMMAND", "/scan-all")
    monkeypatch.setenv("GITHUB_REPOSITORY", "owner/repo")
    monkeypatch.setenv("GITHUB_TOKEN", "test-token")
    monkeypatch.setenv("PR_SCAN_PR_NUMBER", "not-a-number")
    assert scan_command.main() == 2


def test_main_requires_repository_and_token(monkeypatch):
    monkeypatch.setenv("PR_SCAN_COMMAND", "/scan-all")
    monkeypatch.setenv("GITHUB_REPOSITORY", "owner/repo")
    monkeypatch.delenv("GITHUB_TOKEN", raising=False)
    monkeypatch.setenv("PR_SCAN_PR_NUMBER", "7")
    assert scan_command.main() == 2


def test_main_dispatches_scan_all(monkeypatch):
    _set_valid_command_environment(monkeypatch, "/scan-all")
    monkeypatch.setattr(
        scan_command, "_get_pull_request",
        lambda *args: {"head": {"sha": "abc123"}, "state": "open"},
    )
    calls = []
    monkeypatch.setattr(
        scan_command, "_handle_full_repository",
        lambda *args: calls.append(args),
    )
    assert scan_command.main() == 0
    assert len(calls) == 1
    assert calls[0][-1] == "abc123"


def test_main_dispatches_scan_changed(monkeypatch):
    _set_valid_command_environment(monkeypatch, "/scan-changed")
    monkeypatch.setattr(
        scan_command, "_get_pull_request",
        lambda *args: {"head": {"sha": "abc123"}, "state": "open"},
    )
    calls = []
    monkeypatch.setattr(
        scan_command, "_handle_changed_files",
        lambda *args: calls.append(args),
    )
    assert scan_command.main() == 0
    assert len(calls) == 1


def test_main_reports_closed_pr_error(monkeypatch):
    _set_valid_command_environment(monkeypatch, "/scan-changed")

    def closed_pr(*args):
        raise ValueError("This pull request is not open.")

    monkeypatch.setattr(scan_command, "_get_pull_request", closed_pr)
    assert scan_command.main() == 1


if __name__ == "__main__":
    pytest.main([__file__])
