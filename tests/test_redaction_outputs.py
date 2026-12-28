"""Tests for v1.3.0: secret redaction before AI, Action outputs,
the opt-in fail threshold, and the modular-layout facade."""
import json
import os
import sys

import pytest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "src"))

import analyzer  # noqa: E402
import github_client  # noqa: E402
import risk_config  # noqa: E402
import rules  # noqa: E402
from analyzer import build_diff_summary, check_rules, redact_secrets  # noqa: E402

REAL_SECRET = "1234567890abcdef1234567890"


def make_file(name, additions=10, deletions=5, patch=""):
    return {"filename": name, "additions": additions, "deletions": deletions, "patch": patch}


# ---------- Secret redaction ----------

def test_redact_removes_assignment_secret_but_keeps_context():
    patch = f'+api_key = "{REAL_SECRET}"\n+def handler():\n+    pass'
    redacted = redact_secrets(patch)
    assert REAL_SECRET not in redacted
    assert "[REDACTED: Possible API key in code]" in redacted
    assert "def handler" in redacted  # harmless context survives for the AI


def test_redact_removes_known_token_formats():
    cases = [
        "AKIA1234567890ABCDEF",
        "ghp_" + "A" * 36,
        "AIza" + "B" * 35,
        "eyJ" + "a" * 10 + "." + "b" * 10 + "." + "c" * 10,
    ]
    for token in cases:
        redacted = redact_secrets(f"+value = '{token}'")
        assert token not in redacted, f"token leaked into redacted text: {token}"
        assert "[REDACTED:" in redacted


def test_redact_private_key_block_body_never_leaks():
    body = "MIIEvwIBADANBgSECRETKEYMATERIAL"
    patch = f"+-----BEGIN RSA PRIVATE KEY-----\n+{body}\n+-----END RSA PRIVATE KEY-----"
    redacted = redact_secrets(patch)
    assert body not in redacted
    assert "PRIVATE KEY" not in redacted
    assert "[REDACTED: Private key block]" in redacted


def test_redact_unterminated_private_key_block():
    patch = "+-----BEGIN PRIVATE KEY-----\nLEAKEDKEYMATERIAL rest of file"
    redacted = redact_secrets(patch)
    assert "LEAKEDKEYMATERIAL" not in redacted


def test_build_diff_summary_never_sends_raw_secret_to_ai():
    files = [
        make_file("docs/guide.md", 10, 0, "+lots of documentation text"),
        make_file("src/config.py", 10, 0, f'+api_key = "{REAL_SECRET}"'),
    ]
    cfg = {"ai": {"max_files": 1, "max_chars_per_file": 1500, "max_total_chars": 12000}}
    summary = build_diff_summary(files, cfg)
    assert "src/config.py" in summary  # still prioritised for the AI...
    assert REAL_SECRET not in summary  # ...but the value itself is redacted
    assert "[REDACTED:" in summary


def test_redact_unquoted_env_and_ci_secrets():
    cases = [
        ("api_key=sk_live_1234567890abcdef", "sk_live_1234567890abcdef"),
        ("password=supersecret123", "supersecret123"),
        ("ACCESS_TOKEN: ghp_ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789", "ghp_ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"),
        ("secret: unquoted-secret-value-123", "unquoted-secret-value-123"),
    ]
    for patch, secret in cases:
        redacted = redact_secrets(patch)
        assert secret not in redacted, f"unquoted secret leaked: {patch}"
        assert "[REDACTED:" in redacted


def test_unquoted_secrets_are_flagged_by_rule_checks():
    cases = [
        "api_key=sk_live_1234567890abcdef",
        "password=supersecret123",
        "ACCESS_TOKEN: ghp_ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789",
    ]
    for patch in cases:
        _, findings = check_rules([make_file("src/config.py", 1, 0, "+" + patch)])
        assert any("CRITICAL" in finding for finding in findings), patch


def test_provider_specific_tokens_are_redacted():
    tokens = [
        "glpat-" + "A" * 24,
        "npm_" + "B" * 32,
        "pypi-" + "C" * 55,
        "sk_live_" + "D" * 20,
    ]
    for token in tokens:
        redacted = redact_secrets("+TOKEN=" + token)
        assert token not in redacted
        assert "[REDACTED:" in redacted


def test_generic_and_refresh_tokens_are_detected_and_redacted():
    cases = [
        "token=generic-token-value-123456",
        "GITHUB_TOKEN=ghp_ABCDEFGHIJKLMNOPQRSTUV12345678901234",
        "refresh_token: refresh-token-value-123456",
        '"session_token": "session-token-value-123456"',
        "API_TOKEN=api-token-value-1234567890",
    ]
    for patch in cases:
        _, findings = check_rules([make_file("src/config.py", 1, 0, "+" + patch)])
        assert any("CRITICAL" in finding for finding in findings), patch
        value = patch.split("=", 1)[-1].split(":", 1)[-1].strip().strip('"')
        redacted = redact_secrets(patch)
        assert value not in redacted, f"token leaked: {patch}"


def test_json_quoted_secret_keys_are_detected_and_redacted():
    cases = [
        ('"api_key": "json-api-key-value-123456"', "json-api-key-value-123456"),
        ('"password": "json-password-value-123"', "json-password-value-123"),
        ('"client_secret": "json-client-secret-value-123"', "json-client-secret-value-123"),
    ]
    for patch, secret in cases:
        _, findings = check_rules([make_file("src/config.json", 1, 0, "+" + patch)])
        assert any("CRITICAL" in finding for finding in findings), patch
        redacted = redact_secrets(patch)
        assert secret not in redacted, f"JSON secret leaked: {patch}"

    aws_secret = "A" * 40
    aws_patch = f'"AWS_SECRET_ACCESS_KEY": "{aws_secret}"'
    _, aws_findings = check_rules([make_file("src/config.json", 1, 0, "+" + aws_patch)])
    assert any("CRITICAL" in finding for finding in aws_findings)
    assert aws_secret not in redact_secrets(aws_patch)


def test_redact_empty_and_clean_text():
    assert redact_secrets("") == ""
    clean = "+print('hello')"
    assert redact_secrets(clean) == clean


# ---------- Fail threshold ----------

def test_parse_fail_threshold_values():
    assert analyzer.parse_fail_threshold(None) is None
    assert analyzer.parse_fail_threshold("") is None
    assert analyzer.parse_fail_threshold("   ") is None
    assert analyzer.parse_fail_threshold("60") == 60
    assert analyzer.parse_fail_threshold(" 0 ") == 0
    assert analyzer.parse_fail_threshold("100") == 100
    assert analyzer.parse_fail_threshold("abc") is None
    assert analyzer.parse_fail_threshold("60.5") is None
    assert analyzer.parse_fail_threshold("-1") is None
    assert analyzer.parse_fail_threshold("101") is None


def test_should_fail_semantics():
    assert analyzer.should_fail(60, 60) is True   # at threshold -> fail
    assert analyzer.should_fail(59, 60) is False  # below threshold -> pass
    assert analyzer.should_fail(100, None) is False  # disabled -> never fail


def test_resolve_fail_threshold_arg_beats_env(monkeypatch):
    monkeypatch.setenv("PR_RISK_FAIL_THRESHOLD", "80")
    assert analyzer.resolve_fail_threshold(["prog"]) == 80
    assert analyzer.resolve_fail_threshold(["prog", "--fail-threshold", "50"]) == 50
    assert analyzer.resolve_fail_threshold(["prog", "--fail-threshold=30"]) == 30


# ---------- GitHub output ----------

def test_write_github_output(tmp_path, monkeypatch):
    out = tmp_path / "github_output.txt"
    monkeypatch.setenv("GITHUB_OUTPUT", str(out))
    analyzer.write_github_output(65, ["finding one", "finding two"])
    content = out.read_text(encoding="utf-8")
    assert "risk-score=65" in content
    assert "risk-label=High" in content
    assert "findings-count=2" in content


def test_write_github_output_noop_outside_actions(monkeypatch):
    monkeypatch.delenv("GITHUB_OUTPUT", raising=False)
    analyzer.write_github_output(10, [])  # must not raise


# ---------- main(): threshold gates only AFTER the comment ----------

def _run_main(monkeypatch, tmp_path, threshold_env):
    event_path = tmp_path / "event.json"
    event_path.write_text(json.dumps({
        "pull_request": {"number": 7},
        "repository": {"full_name": "owner/repo"},
    }), encoding="utf-8")
    output_path = tmp_path / "out.txt"

    files = [make_file("src/app.tsx", 5, 1, f'+api_key = "{REAL_SECRET}"')]
    # secret (+40) + missing tests (+20) = 60
    posted = []

    monkeypatch.setenv("GITHUB_TOKEN", "tok")
    monkeypatch.setenv("GITHUB_EVENT_PATH", str(event_path))
    monkeypatch.setenv("GITHUB_OUTPUT", str(output_path))
    monkeypatch.setenv("PR_RISK_FAIL_THRESHOLD", threshold_env)
    monkeypatch.setattr(sys, "argv", ["analyzer.py"])
    monkeypatch.setattr(analyzer, "load_config", lambda path=None: analyzer.resolve_config(None))
    monkeypatch.setattr(analyzer, "get_pr_files", lambda *args: files)
    monkeypatch.setattr(analyzer, "analyze_with_ai", lambda *args, **kwargs: None)
    monkeypatch.setattr(analyzer, "upsert_comment", lambda *args: posted.append(args[-1]) or 123)

    return output_path, posted


def test_main_fails_at_threshold_after_posting_comment(monkeypatch, tmp_path):
    output_path, posted = _run_main(monkeypatch, tmp_path, "60")
    with pytest.raises(SystemExit) as excinfo:
        analyzer.main()
    assert excinfo.value.code == 1
    assert posted, "comment must be posted before the threshold failure"
    assert "risk-score=60" in output_path.read_text(encoding="utf-8")


def test_main_passes_below_threshold(monkeypatch, tmp_path):
    output_path, posted = _run_main(monkeypatch, tmp_path, "61")
    analyzer.main()  # no SystemExit
    assert posted
    assert "risk-score=60" in output_path.read_text(encoding="utf-8")


# ---------- Regression: .tsx counts as code for missing-tests ----------

def test_tsx_change_without_tests_is_flagged():
    _, findings = check_rules([make_file("src/app.tsx", 50, 10)])
    assert any("No test files changed" in f for f in findings)


# ---------- Modular layout keeps the old public API ----------

def test_analyzer_facade_reexports_module_api():
    assert analyzer.check_rules is rules.check_rules
    assert analyzer.redact_secrets is rules.redact_secrets
    assert analyzer.build_diff_summary is rules.build_diff_summary
    assert analyzer.load_config is risk_config.load_config
    assert analyzer.resolve_config is risk_config.resolve_config
    assert analyzer.get_pr_files is github_client.get_pr_files
    assert analyzer.build_comment is github_client.build_comment
    assert analyzer.__version__ == "1.6.1"
