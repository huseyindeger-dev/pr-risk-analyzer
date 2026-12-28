"""Tests for GitHub API pagination and single-comment upsert behaviour."""
import os
import sys
from unittest.mock import patch

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "src"))

import analyzer  # noqa: E402


class FakeResponse:
    def __init__(self, payload):
        self._payload = payload

    def raise_for_status(self):
        pass

    def json(self):
        return self._payload


def test_get_pr_files_paginates():
    requested_pages = []

    def fake_get(url, headers=None, params=None, timeout=None):
        requested_pages.append(params["page"])
        assert params["per_page"] == 100
        if params["page"] == 1:
            return FakeResponse([{"filename": f"src/f{i}.py"} for i in range(100)])
        return FakeResponse([{"filename": "src/last.py"}])

    with patch.object(analyzer.requests, "get", fake_get):
        files = analyzer.get_pr_files("owner", "repo", 7, "tok")

    assert requested_pages == [1, 2]
    assert len(files) == 101
    assert files[-1]["filename"] == "src/last.py"


def test_build_comment_contains_marker():
    comment = analyzer.build_comment(10, [], None, 1)
    assert comment.startswith(analyzer.COMMENT_MARKER)


def test_upsert_updates_existing_comment():
    calls = {}

    def fake_get(url, headers=None, params=None, timeout=None):
        return FakeResponse([{"id": 99, "body": f"{analyzer.COMMENT_MARKER}\nold report"}])

    def fake_patch(url, headers=None, json=None, timeout=None):
        calls["patch_url"] = url
        calls["patch_json"] = json
        return FakeResponse({})

    def fail_post(*args, **kwargs):
        raise AssertionError("post_comment must not be called when a comment already exists")

    with patch.object(analyzer.requests, "get", fake_get), \
            patch.object(analyzer.requests, "patch", fake_patch), \
            patch.object(analyzer.requests, "post", fail_post):
        result = analyzer.upsert_comment("owner", "repo", 7, "tok", "new report")

    assert result == 99
    assert calls["patch_url"].endswith("/repos/owner/repo/issues/comments/99")
    assert calls["patch_json"] == {"body": "new report"}


def test_upsert_creates_comment_when_none_exists():
    calls = {}

    def fake_get(url, headers=None, params=None, timeout=None):
        return FakeResponse([{"id": 1, "body": "an unrelated human comment"}])

    def fake_post(url, headers=None, json=None, timeout=None):
        calls["post_url"] = url
        calls["post_json"] = json
        return FakeResponse({})

    def fail_patch(*args, **kwargs):
        raise AssertionError("patch must not be called when no comment exists yet")

    with patch.object(analyzer.requests, "get", fake_get), \
            patch.object(analyzer.requests, "post", fake_post), \
            patch.object(analyzer.requests, "patch", fail_patch):
        result = analyzer.upsert_comment("owner", "repo", 7, "tok", "first report")

    assert result is None
    assert calls["post_url"].endswith("/repos/owner/repo/issues/7/comments")
    assert calls["post_json"] == {"body": "first report"}


def test_build_comment_shows_scan_commands():
    comment = analyzer.build_comment(0, [], None, 1)
    assert "This report currently analyzes only the files changed" in comment
    assert "`/scan-all`" in comment
    assert "`/scan-changed`" in comment
    assert "Conversation" in comment
    assert "Add a comment" in comment
    assert "Files changed" in comment
