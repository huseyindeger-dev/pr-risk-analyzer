"""Tests for v1.4.0: fixture-noise suppression, tolerant-but-strict AI
validation, release-workflow defaults and pip packaging metadata.

Credential-shaped values are built from fragments at runtime so this
file itself contains no complete literal that secret scanners (ours
included) would flag.
"""
import os
import re
import sys

import yaml

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "src"))

import analyzer  # noqa: E402
import rules  # noqa: E402
from ai_client import validate_ai_output  # noqa: E402
from rules import check_rules  # noqa: E402

REPO_ROOT = os.path.join(os.path.dirname(__file__), "..")

# Runtime values only; never written out in full in this source file.
SEQ_KEY = "1234567890" + "abcdef" + "1234567890"          # sequential fixture
SEQ_GH = "ghp_" + "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"  # sequential fixture
REP_GH = "ghp_" + "A" * 36                                # repeated-char fixture
RANDOM_KEY = "Xk9Qm2Lp" + "7Rt4Vw8Yz3Bc6Nh5Jd"             # random-looking fake


def make_file(name, additions=10, deletions=5, patch=""):
    return {"filename": name, "additions": additions, "deletions": deletions, "patch": patch}


# ---------- Fixture-noise suppression (secret findings) ----------

def test_synthetic_sequence_value_is_fixture():
    assert rules._looks_like_synthetic_value(SEQ_KEY)
    assert rules._looks_like_synthetic_value(SEQ_GH)
    assert rules._looks_like_synthetic_value(REP_GH)
    assert rules._looks_like_synthetic_value("abcabcabcabcab")


def test_random_looking_value_is_not_synthetic():
    assert not rules._looks_like_synthetic_value(RANDOM_KEY)
    assert not rules._looks_like_synthetic_value("Xk9Qm2Lp7Rt4Vw8Yz3Bc6Nh5Jd-extra")


def test_synthetic_secret_in_test_file_is_not_critical():
    patch = f'+api_key = "{SEQ_KEY}"'
    score, findings = check_rules([make_file("tests/test_x.py", 2, 0, patch)])
    assert not any("CRITICAL" in f for f in findings)
    assert score == 0


def test_synthetic_token_in_test_file_is_not_critical():
    patch = f"+token = '{SEQ_GH}'"
    _, findings = check_rules([make_file("tests/test_x.py", 2, 0, patch)])
    assert not any("CRITICAL" in f for f in findings)


def test_synthetic_secret_in_source_file_is_still_critical():
    # No fixture leeway outside test files: the same value in shipped
    # code is still a finding.
    patch = f'+api_key = "{SEQ_KEY}"'
    _, findings = check_rules([make_file("src/config.py", 2, 0, patch)])
    assert any("CRITICAL" in f for f in findings)


def test_random_secret_in_test_file_is_still_critical():
    # Real leaks happen in tests too: random-looking values are flagged
    # everywhere, test files included.
    patch = f'+api_key = "{RANDOM_KEY}"'
    _, findings = check_rules([make_file("tests/test_x.py", 2, 0, patch)])
    assert any("CRITICAL" in f for f in findings)


# ---------- AI validator: tolerant formatting, strict structure ----------

GOOD = """Risk Score: 42
Summary: The PR adds a new endpoint without tests.
Main Risks:
- No tests for the new endpoint
- Large change in auth module
Recommendation: Needs careful review"""


def test_fenced_reply_is_accepted_and_unwrapped():
    fenced = "```text\n" + GOOD + "\n```"
    assert validate_ai_output(fenced) == GOOD


def test_wrapped_summary_is_accepted():
    wrapped = GOOD.replace(
        "Summary: The PR adds a new endpoint without tests.",
        "Summary: The PR adds a new endpoint\nwithout tests in the diff.",
    )
    result = validate_ai_output(wrapped)
    assert result is not None
    assert "without tests in the diff." in result


def test_wrapped_risk_bullet_is_accepted():
    wrapped = GOOD.replace(
        "- No tests for the new endpoint",
        "- No tests for the new endpoint\n  covering the auth changes",
    )
    assert validate_ai_output(wrapped) is not None


def test_inline_first_risk_bullet_is_accepted():
    inline = GOOD.replace("Main Risks:\n- No tests", "Main Risks: - No tests")
    assert validate_ai_output(inline) is not None


def test_lowercase_labels_are_accepted():
    lowered = (
        GOOD.replace("Risk Score:", "risk score:")
        .replace("Summary:", "summary:")
        .replace("Main Risks:", "main risks:")
        .replace("Recommendation:", "recommendation:")
    )
    assert validate_ai_output(lowered) is not None


def test_duplicate_summary_is_rejected():
    bad = GOOD.replace("Main Risks:", "Summary: another summary\nMain Risks:")
    assert validate_ai_output(bad) is None


def test_out_of_order_sections_are_rejected():
    lines = GOOD.splitlines()
    lines[0], lines[1] = lines[1], lines[0]
    assert validate_ai_output("\n".join(lines)) is None


def test_empty_summary_is_rejected():
    bad = GOOD.replace("Summary: The PR adds a new endpoint without tests.", "Summary:")
    assert validate_ai_output(bad) is None


def test_blank_lines_between_sections_are_accepted():
    spaced = GOOD.replace("Main Risks:", "\nMain Risks:")
    assert validate_ai_output(spaced) is not None


# ---------- Packaging metadata stays in sync ----------

def _read(relpath):
    with open(os.path.join(REPO_ROOT, relpath), encoding="utf-8") as fh:
        return fh.read()


def test_pyproject_version_matches_package_version():
    text = _read("pyproject.toml")
    match = re.search(r'(?m)^version = "([^"]+)"', text)
    assert match is not None
    assert match.group(1) == analyzer.__version__ == "1.6.0"


def test_pyproject_dependencies_match_requirements():
    text = _read("pyproject.toml")
    block = re.search(r"dependencies = \[(.*?)\]", text, re.DOTALL)
    assert block is not None
    declared = set(re.findall(r'"([^"]+)"', block.group(1)))
    required = {line.strip() for line in _read("requirements.txt").splitlines() if line.strip()}
    assert declared == required


def test_release_workflow_has_no_hardcoded_default_version():
    data = yaml.safe_load(_read(".github/workflows/release.yml"))
    # PyYAML parses the bare `on:` key as boolean True (YAML 1.1).
    triggers = data.get(True) or data.get("on")
    version_input = triggers["workflow_dispatch"]["inputs"]["version"]
    assert version_input.get("default", "") in ("", None)
    assert version_input.get("required") is False
