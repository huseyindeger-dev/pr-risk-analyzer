"""Tests for whole-repository and Git-history secret scanning."""
import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "src"))

from repository_scanner import format_scan_report, scan_repository  # noqa: E402, I001


FAKE_SECRET = "Xk9Qm2Lp" + "7Rt4Vw8Yz3Bc6Nh5Jd"


def test_scans_current_files_and_ignored_env_files():
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        (root / ".gitignore").write_text(".env\n", encoding="utf-8")
        (root / ".env").write_text(
            "APP_MODE=production\nAPI_KEY=" + FAKE_SECRET + "\n",
            encoding="utf-8",
        )
        result = scan_repository(root)

    assert result["findings_count"] >= 1
    finding = next(item for item in result["findings"] if item["path"] == ".env")
    assert finding["line"] == 2
    assert finding["source"] == "working-tree"
    assert FAKE_SECRET not in json.dumps(result)
    assert FAKE_SECRET not in format_scan_report(result)


def test_skips_binary_oversized_and_excluded_directories():
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        (root / "node_modules").mkdir()
        (root / "node_modules" / "secret.txt").write_text(
            "api_key=" + FAKE_SECRET, encoding="utf-8"
        )
        (root / "binary.dat").write_bytes(b"\x00" + FAKE_SECRET.encode())
        (root / "large.txt").write_text("x" * 100, encoding="utf-8")
        result = scan_repository(root, max_file_size_bytes=50)

    assert result["files_skipped"] == 2
    assert not result["findings"]


def test_finds_secrets_in_all_working_tree_lines():
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        (root / "config.py").write_text(
            "# existing config\napi_key = '" + FAKE_SECRET + "'\n",
            encoding="utf-8",
        )
        result = scan_repository(root)

    assert any(
        item["path"] == "config.py" and item["line"] == 2
        for item in result["findings"]
    )


def test_optional_git_history_finds_removed_secret():
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        subprocess.run(["git", "init", "-q", str(root)], check=True)
        subprocess.run(["git", "-C", str(root), "config", "user.email", "scanner@example.invalid"], check=True)
        subprocess.run(["git", "-C", str(root), "config", "user.name", "Scanner Test"], check=True)

        target = root / "config.py"
        target.write_text("api_key = '" + FAKE_SECRET + "'\n", encoding="utf-8")
        subprocess.run(["git", "-C", str(root), "add", "config.py"], check=True)
        subprocess.run(["git", "-C", str(root), "commit", "-qm", "add test secret"], check=True)

        target.write_text("api_key = ''\n", encoding="utf-8")
        subprocess.run(["git", "-C", str(root), "add", "config.py"], check=True)
        subprocess.run(["git", "-C", str(root), "commit", "-qm", "remove test secret"], check=True)

        result = scan_repository(root, scan_git_history=True)

    assert result["git_history_available"] is True
    assert result["history_blobs_scanned"] >= 1
    assert not any(item["source"] == "working-tree" for item in result["findings"])
    assert any(
        item["source"] == "git-history" and item["path"] == "config.py"
        for item in result["findings"]
    )
    assert FAKE_SECRET not in json.dumps(result)


def test_rejects_invalid_repository_path_and_file_limit():
    with tempfile.TemporaryDirectory() as tmp:
        file_path = Path(tmp) / "not-a-directory"
        file_path.write_text("x", encoding="utf-8")
        try:
            scan_repository(file_path)
            raise AssertionError("Expected a non-directory path to fail")
        except ValueError as exc:
            assert "not a directory" in str(exc)

        try:
            scan_repository(tmp, max_file_size_bytes=0)
            raise AssertionError("Expected a non-positive size limit to fail")
        except ValueError as exc:
            assert "positive integer" in str(exc)


if __name__ == "__main__":
    test_scans_current_files_and_ignored_env_files()
    test_skips_binary_oversized_and_excluded_directories()
    test_finds_secrets_in_all_working_tree_lines()
    test_optional_git_history_finds_removed_secret()
    test_rejects_invalid_repository_path_and_file_limit()
    print("\nAll repository scanner tests passed.")
