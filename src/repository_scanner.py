"""Full working-tree and optional Git-history secret scanning.

This scanner reports locations and secret types only. It never prints matched
credential values. Git history scanning walks blobs reachable from local refs;
it does not contact any remote service.
"""
from __future__ import annotations

import os
import subprocess
from pathlib import Path

from rules import SECRET_PATTERNS, _has_real_secret_match, is_test_file

DEFAULT_MAX_FILE_SIZE_BYTES = 2 * 1024 * 1024
DEFAULT_EXCLUDE_DIRS = (
    ".git",
    ".venv",
    "venv",
    "node_modules",
    "__pycache__",
    ".pytest_cache",
    ".mypy_cache",
    ".ruff_cache",
    "dist",
    "build",
    "site-packages",
)


def _is_excluded(relative_path: str, excluded_dirs: set[str]) -> bool:
    parts = relative_path.replace("\\", "/").split("/")
    return any(part in excluded_dirs for part in parts[:-1])


def _scan_text(text: str, relative_path: str, source: str) -> list[dict]:
    findings = []
    fixture_context = is_test_file(relative_path)
    for line_number, line in enumerate(text.splitlines(), start=1):
        if not line:
            continue
        patch_line = "+ " + line
        for pattern, label in SECRET_PATTERNS:
            if _has_real_secret_match(
                pattern, patch_line, fixture_context=fixture_context
            ):
                findings.append({
                    "path": relative_path,
                    "line": line_number,
                    "type": label,
                    "source": source,
                })
    return findings


def _scan_bytes(data: bytes, relative_path: str, source: str) -> list[dict] | None:
    if b"\x00" in data:
        return None
    try:
        text = data.decode("utf-8")
    except UnicodeDecodeError:
        text = data.decode("utf-8", errors="replace")
    return _scan_text(text, relative_path, source)


def _working_tree_files(root: Path, excluded_dirs: set[str]):
    for current, directories, filenames in os.walk(root, followlinks=False):
        current_path = Path(current)
        directories[:] = sorted(
            name for name in directories
            if name not in excluded_dirs
            and not (current_path / name).is_symlink()
        )
        for filename in sorted(filenames):
            path = current_path / filename
            if path.is_symlink() or not path.is_file():
                continue
            relative = path.relative_to(root).as_posix()
            if _is_excluded(relative, excluded_dirs):
                continue
            yield path, relative


def _scan_git_history(
    root: Path,
    max_file_size_bytes: int,
    excluded_dirs: set[str],
) -> tuple[list[dict], int, int, bool]:
    """Scan unique blobs reachable from local Git refs, without printing data."""
    try:
        listing = subprocess.run(
            ["git", "-C", str(root), "rev-list", "--objects", "--all"],
            check=True,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=120,
        )
    except (OSError, subprocess.SubprocessError):
        return [], 0, 0, False

    object_paths: dict[str, set[str]] = {}
    for entry in listing.stdout.splitlines():
        object_id, separator, path = entry.partition(" ")
        if not separator or len(object_id) not in (40, 64):
            continue
        if not all(char in "0123456789abcdef" for char in object_id.lower()):
            continue
        if path and not _is_excluded(path, excluded_dirs):
            object_paths.setdefault(object_id, set()).add(path)

    object_ids = list(object_paths)
    if not object_ids:
        return [], 0, 0, True

    try:
        checked = subprocess.run(
            [
                "git", "-C", str(root), "cat-file",
                "--batch-check=%(objectname) %(objecttype) %(objectsize)",
            ],
            input="".join(object_id + "\n" for object_id in object_ids),
            check=True,
            capture_output=True,
            text=True,
            encoding="ascii",
            errors="replace",
            timeout=120,
        )
    except (OSError, subprocess.SubprocessError):
        return [], 0, 0, False

    blobs: list[tuple[str, int]] = []
    oversized = 0
    for line in checked.stdout.splitlines():
        fields = line.split()
        if len(fields) != 3 or fields[1] != "blob":
            continue
        try:
            size = int(fields[2])
        except ValueError:
            continue
        object_id = fields[0]
        if size > max_file_size_bytes:
            oversized += 1
        else:
            blobs.append((object_id, size))

    findings: list[dict] = []
    scanned = 0
    # Small batches bound memory even when a repository contains many large blobs.
    for offset in range(0, len(blobs), 10):
        batch = blobs[offset:offset + 10]
        try:
            result = subprocess.run(
                ["git", "-C", str(root), "cat-file", "--batch"],
                input="".join(object_id + "\n" for object_id, _ in batch).encode("ascii"),
                check=True,
                capture_output=True,
                timeout=120,
            )
        except (OSError, subprocess.SubprocessError):
            continue

        output = result.stdout
        cursor = 0
        for object_id, expected_size in batch:
            header_end = output.find(b"\n", cursor)
            if header_end < 0:
                break
            header = output[cursor:header_end].split()
            cursor = header_end + 1
            if len(header) < 3 or header[1] != b"blob":
                continue
            try:
                payload_size = int(header[2])
            except ValueError:
                break
            payload = output[cursor:cursor + payload_size]
            cursor += payload_size
            if cursor < len(output) and output[cursor:cursor + 1] == b"\n":
                cursor += 1
            if payload_size != expected_size:
                continue
            scanned += 1
            for relative_path in sorted(object_paths.get(object_id, ())):
                matches = _scan_bytes(payload, relative_path, "git-history")
                if matches:
                    findings.extend(matches)

    return findings, scanned, oversized, True


def scan_repository(
    root: str | os.PathLike = ".",
    *,
    scan_git_history: bool = False,
    max_file_size_bytes: int = DEFAULT_MAX_FILE_SIZE_BYTES,
    exclude_dirs: list[str] | tuple[str, ...] | None = None,
) -> dict:
    """Scan repository files and optionally all blobs reachable from Git refs.

    Results contain only file paths, line numbers and finding labels; secret
    values are never included. Ignored files such as .env are still scanned.
    """
    repository = Path(root).expanduser().resolve()
    if not repository.is_dir():
        raise ValueError(f"Repository path is not a directory: {repository}")
    if isinstance(max_file_size_bytes, bool) or max_file_size_bytes < 1:
        raise ValueError("max_file_size_bytes must be a positive integer")

    excluded = set(DEFAULT_EXCLUDE_DIRS)
    if exclude_dirs is not None:
        excluded.update(name for name in exclude_dirs if isinstance(name, str) and name)

    findings: list[dict] = []
    files_scanned = 0
    files_skipped = 0
    for path, relative in _working_tree_files(repository, excluded):
        try:
            size = path.stat().st_size
            if size > max_file_size_bytes:
                files_skipped += 1
                continue
            data = path.read_bytes()
        except OSError:
            files_skipped += 1
            continue
        matches = _scan_bytes(data, relative, "working-tree")
        if matches is None:
            files_skipped += 1
            continue
        files_scanned += 1
        findings.extend(matches)

    history_scanned = 0
    history_skipped = 0
    history_available = None
    if scan_git_history:
        history_findings, history_scanned, history_skipped, history_available = (
            _scan_git_history(repository, max_file_size_bytes, excluded)
        )
        findings.extend(history_findings)

    # De-duplicate repeated matches without losing working-tree/history context.
    unique = {}
    for finding in findings:
        key = (
            finding["source"], finding["path"], finding["line"], finding["type"]
        )
        unique[key] = finding

    ordered_findings = sorted(
        unique.values(),
        key=lambda item: (
            item["source"], item["path"], item["line"], item["type"]
        ),
    )
    return {
        "root": str(repository),
        "files_scanned": files_scanned,
        "files_skipped": files_skipped,
        "git_history_requested": scan_git_history,
        "git_history_available": history_available,
        "history_blobs_scanned": history_scanned,
        "history_blobs_skipped": history_skipped,
        "findings": ordered_findings,
        "findings_count": len(ordered_findings),
    }


def format_scan_report(result: dict) -> str:
    lines = [
        "PR Risk Analyzer — Full Repository Scan",
        f"Files scanned: {result['files_scanned']}",
        f"Files skipped (binary, unreadable or over size limit): {result['files_skipped']}",
    ]
    if result["git_history_requested"]:
        if result["git_history_available"]:
            lines.append(
                "Git history blobs scanned: "
                f"{result['history_blobs_scanned']} "
                f"(oversized blobs skipped: {result['history_blobs_skipped']})"
            )
        else:
            lines.append("Git history scan unavailable (no readable local Git history).")

    lines.append(f"Potential secrets found: {result['findings_count']}")
    if not result["findings"]:
        lines.append("No matching secret patterns found.")
    else:
        for finding in result["findings"]:
            source = "Git history" if finding["source"] == "git-history" else "Working tree"
            lines.append(
                f"- [{source}] {finding['path']}:{finding['line']} — {finding['type']}"
            )
    lines.append("")
    lines.append("Note: pattern-based scanning can produce false positives and cannot guarantee detection of every secret.")
    return "\n".join(lines)
