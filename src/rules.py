"""
PR Risk Analyzer - Rule-based checks (free, no API key, works everywhere).

Secret detection, PR size / missing-tests / sensitive-file checks,
and the risk-prioritised, secret-redacted diff built for the AI review.
"""
import re

from risk_config import resolve_config

SECRET_PATTERNS = [
    (r"(?i)\b(api[_-]?key|apikey)\b[\'\"]?\s*[:=]\s*[\'\"][A-Za-z0-9_\-]{16,}[\'\"]", "Possible API key in code"),
    (r"(?i)\b(password|passwd|pwd)\b[\'\"]?\s*[:=]\s*[\'\"][^\'\"]{6,}[\'\"]", "Possible hardcoded password"),
    (r"(?i)\b(secret|client[_-]?secret|access[_-]?token|auth[_-]?token|private[_-]?key)\b[\'\"]?\s*[:=]\s*[\'\"][^\'\"]{8,}[\'\"]", "Possible hardcoded secret"),
    # Unquoted assignments are common in .env files, shell scripts and CI YAML.
    (r"(?i)\b(api[_-]?key|apikey)\b[\'\"]?\s*[:=]\s*(?![\'\"])([A-Za-z0-9_./+=-]{16,})", "Possible unquoted API key"),
    (r"(?i)\b(password|passwd|pwd)\b[\'\"]?\s*[:=]\s*(?![\'\"])([^\s#;,]{6,})", "Possible unquoted password"),
    (r"(?i)\b(secret|client[_-]?secret|access[_-]?token|auth[_-]?token|private[_-]?key)\b[\'\"]?\s*[:=]\s*(?![\'\"])([^\s#;,]{8,})", "Possible unquoted secret"),
    (r"(?i)\b[A-Za-z0-9_-]*token\b[\'\"]?\s*[:=]\s*['\"][^'\"]{20,}['\"]", "Possible hardcoded token"),
    # Generic token names need a higher minimum length to limit false positives.
    (r"(?i)\b[A-Za-z0-9_-]*token\b[\'\"]?\s*[:=]\s*(?![\'\"])([A-Za-z0-9_./+=-]{20,})", "Possible unquoted token"),
    (r"AKIA[0-9A-Z]{16}", "Possible AWS access key"),
    (r"ASIA[0-9A-Z]{16}", "Possible AWS temporary access key"),
    (r"(?i)aws_secret_access_key[\'\"]?\s*[:=]\s*[\'\"]?[A-Za-z0-9/+=]{40}[\'\"]?", "Possible AWS secret access key"),
    (r"ghp_[A-Za-z0-9]{36,}", "Possible GitHub personal token"),
    (r"github_pat_[A-Za-z0-9_]{20,}", "Possible GitHub fine-grained token"),
    (r"gh[pousr]_[A-Za-z0-9]{36,}", "Possible GitHub token"),
    (r"glpat-[A-Za-z0-9_-]{20,}", "Possible GitLab personal access token"),
    (r"npm_[A-Za-z0-9]{30,}", "Possible npm access token"),
    (r"pypi-[A-Za-z0-9_-]{50,}", "Possible PyPI upload token"),
    (r"(?i)sk_live_[A-Za-z0-9]{16,}", "Possible Stripe live secret key"),
    (r"AIza[0-9A-Za-z\-_]{35}", "Possible Google API key"),
    (r"sk-[A-Za-z0-9\-_]{20,}", "Possible OpenAI-style secret key"),
    (r"xox[baprs]-[A-Za-z0-9-]{10,}", "Possible Slack token"),
    (r"https://hooks\.slack\.com/services/T[A-Za-z0-9]{8,}/B[A-Za-z0-9]{8,}/[A-Za-z0-9]{20,}", "Possible Slack webhook URL"),
    (r"eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}", "Possible JWT"),
    (r"(?i)bearer\s+[A-Za-z0-9._\-]{20,}", "Possible bearer token"),
    (r"(?i)(postgres(ql)?|mysql|mongodb(\+srv)?)://[^\s/:@'\"]+:[^\s/@'\"]{3,}@", "Possible credential in connection URL"),
    (r"(?i)-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----", "Private key block"),
]

# Matches containing these markers are placeholders/documentation values,
# not real secrets, and are ignored by the generic assignment patterns.
_SECRET_PLACEHOLDERS = (
    "example", "placeholder", "change-me", "changeme", "your-", "your_",
    "yourkey", "your-key", "xxxx", "dummy", "sample", "redacted", "<", "todo",
)

SENSITIVE_FILES = (".env", "docker-compose", "Dockerfile", "package-lock.json", "requirements.txt", ".github/workflows/", "terraform", ".tfvars")


_CODE_EXTENSIONS = (".py", ".js", ".ts", ".tsx", ".jsx", ".go", ".java", ".rb", ".php", ".rs", ".c", ".cpp", ".cs")


def _added_lines(patch: str) -> str:
    """Return only the *added* lines of a unified diff patch.

    Secrets that appear solely on removed/context lines are not reported
    as new risks in this PR.
    """
    return "\n".join(
        line[1:] for line in patch.splitlines()
        if line.startswith("+") and not line.startswith("+++")
    )


def _has_real_secret_match(pattern: str, patch: str) -> bool:
    """True if *pattern* matches an added line with a non-placeholder value."""
    added = _added_lines(patch)
    if not added:
        return False
    for match in re.finditer(pattern, added):
        lowered = match.group(0).lower()
        if not any(token in lowered for token in _SECRET_PLACEHOLDERS):
            return True
    return False


def redact_secrets(text: str) -> str:
    """Replace suspected secrets in *text* with ``[REDACTED: <label>]`` markers.

    Applied to every diff sent to an AI provider: the risk analysis may
    flag a secret, but the secret itself must never leave the runner.
    Unlike :func:`_has_real_secret_match` this is deliberately blunt —
    placeholder-looking values are redacted too, because privacy beats
    signal here. Priority ranking for the AI diff still inspects the
    original patch internally; only redacted text is ever sent out.
    """
    if not text:
        return text
    redacted = re.sub(
        r"(?is)-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----.*?-----END (?:RSA |EC |OPENSSH )?PRIVATE KEY-----",
        "[REDACTED: Private key block]",
        text,
    )
    # Unterminated block (truncated paste): drop everything from BEGIN on.
    redacted = re.sub(
        r"(?is)-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----.*",
        "[REDACTED: Private key block]",
        redacted,
    )
    for pattern, label in SECRET_PATTERNS:
        redacted = re.sub(pattern, f"[REDACTED: {label}]", redacted)
    return redacted

_TEST_DIRS = {"test", "tests", "__tests__", "spec", "specs"}


def is_test_file(filename: str) -> bool:
    """Return True if *filename* looks like a test file.

    Deliberately stricter than a substring check: ``latest.py`` or
    ``contest.py`` merely *contain* the letters "test" and must not count
    as tests. Recognised shapes include ``tests/`` directories,
    ``test_*.py``, ``*_test.go``, ``*.test.ts``, ``*.spec.rb`` and
    CamelCase suffixes such as ``FooTest.java``.
    """
    path = filename.replace("\\", "/")
    parts = path.split("/")

    if any(part.lower() in _TEST_DIRS for part in parts[:-1]):
        return True

    basename = parts[-1]
    lower = basename.lower()
    if ".test." in lower or ".spec." in lower:
        return True

    stem = lower.rsplit(".", 1)[0] if "." in lower else lower
    if stem in {"test", "tests", "conftest"}:
        return True
    if stem.startswith(("test_", "test-")):
        return True
    if stem.endswith(("_test", "-test", "_tests", "_spec", "-spec", "_specs")):
        return True

    # CamelCase suffixes (Java/C# style): require a capital 'T' so that
    # e.g. "Latest" / "Contest" (lowercase 't') do not match.
    original_stem = basename.rsplit(".", 1)[0] if "." in basename else basename
    return bool(re.search(r"(?<=[a-z0-9])(Test|Tests|TestCase)$", original_stem))


def check_rules(files: list[dict], config: dict | None = None) -> tuple[int, list[str]]:
    """Returns (risk_score 0-100, findings list).

    *config* may be a full config from :func:`load_config`, a partial
    user dict, or None (defaults). Thresholds, penalties and which
    checks run are all configurable via `.pr-risk.yml`.
    """
    cfg = resolve_config(config)
    thresholds = cfg["thresholds"]
    penalties = cfg["penalties"]
    checks = cfg["checks"]

    findings = []
    score = 0

    total_additions = sum(f.get("additions", 0) for f in files)
    total_deletions = sum(f.get("deletions", 0) for f in files)
    total_lines = total_additions + total_deletions
    filenames = [f["filename"] for f in files]

    # Large PR
    if checks["large_pr"]:
        if total_lines > thresholds["very_large_pr_lines"]:
            score += penalties["very_large_pr"]
            findings.append(f"Very large PR: {total_lines} lines changed. Hard to review safely.")
        elif total_lines > thresholds["large_pr_lines"]:
            score += penalties["large_pr"]
            findings.append(f"Large PR: {total_lines} lines changed.")
        elif total_lines > thresholds["medium_pr_lines"]:
            score += penalties["medium_pr"]
            findings.append(f"Medium PR: {total_lines} lines changed.")

        # Many files
        if len(files) > thresholds["many_files"]:
            score += penalties["many_files"]
            findings.append(f"Many files changed: {len(files)} files.")

    # No tests
    if checks["missing_tests"]:
        has_test = any(is_test_file(name) for name in filenames)
        has_code = any(f.endswith(_CODE_EXTENSIONS) for f in filenames)
        if has_code and not has_test:
            score += penalties["missing_tests"]
            findings.append("No test files changed. Consider adding/updating tests.")

    # Sensitive files
    if checks["sensitive_files"]:
        sensitive = cfg["sensitive_files"]
        for name in filenames:
            if any(s in name for s in sensitive):
                score += penalties["sensitive_file"]
                findings.append(f"Sensitive file changed: `{name}`")

    # Secrets in added lines only: every distinct label is reported, but
    # the secret penalty is applied at most once per file. A single file
    # matching several patterns is already critical; stacking the
    # penalty per pattern would inflate the score without new information.
    if checks["secrets"]:
        for f in files:
            patch = f.get("patch", "") or ""
            matched_labels = []
            for pattern, label in SECRET_PATTERNS:
                if label not in matched_labels and _has_real_secret_match(pattern, patch):
                    matched_labels.append(label)
            if matched_labels:
                score += penalties["secret"]
                for label in matched_labels:
                    findings.append(f"CRITICAL: {label} in `{f['filename']}`")

    # TODO/FIXME added
    if checks["todos"]:
        for f in files:
            patch = f.get("patch", "") or ""
            if re.search(r"^\+\s*(#|//).*(TODO|FIXME|HACK)", patch, re.MULTILINE):
                findings.append(f"TODO/FIXME added in `{f['filename']}`")

    return min(score, 100), findings


def risk_label(score: int) -> str:
    if score >= 60:
        return "🔴 High"
    if score >= 30:
        return "🟡 Medium"
    return "🟢 Low"


def _ai_priority(file: dict, sensitive_files: list[str]) -> int:
    """Rank a file for inclusion in the (size-limited) AI diff.

    In a huge PR we cannot send everything, so the files most likely to
    matter for a risk review go first: suspected secrets, sensitive
    files, CI/config and source code — ahead of lockfiles and docs.
    """
    filename = file.get("filename", "")
    lower = filename.lower()
    patch = file.get("patch", "") or ""
    priority = 0

    if any(s in filename for s in sensitive_files):
        priority += 50
    if ".github/workflows/" in filename:
        priority += 40
    if patch and any(_has_real_secret_match(pattern, patch) for pattern, _ in SECRET_PATTERNS):
        priority += 80

    changed = min(file.get("additions", 0) + file.get("deletions", 0), 1000)
    priority += changed // 100

    if is_test_file(filename):
        priority += 5
    elif lower.endswith(_CODE_EXTENSIONS):
        priority += 20

    basename = lower.rsplit("/", 1)[-1]
    if lower.endswith((".yml", ".yaml", ".toml", ".ini", ".cfg", ".env")) or basename in {"dockerfile", "docker-compose.yml", "docker-compose.yaml"}:
        priority += 25

    if basename in {"package-lock.json", "yarn.lock", "poetry.lock", "cargo.lock", "pnpm-lock.yaml"}:
        priority -= 40  # huge, low-signal diffs for an AI risk review
    elif lower.endswith((".md", ".rst", ".txt")):
        priority += 1

    if not patch:
        priority -= 50  # binary / rename without a textual diff

    return priority


def build_diff_summary(files: list[dict], config: dict | None = None) -> str:
    """Build the diff text sent to the AI, within a character budget.

    Files are ranked by :func:`_ai_priority` (not merely truncated in
    API order), at most ``ai.max_files`` are included, each patch is
    capped at ``ai.max_chars_per_file``, and the total stays within
    ``ai.max_total_chars``. A footer notes when anything was omitted.
    Suspected secrets are replaced with ``[REDACTED: ...]`` markers via
    :func:`redact_secrets` *before* truncation, so no secret value ever
    leaves the runner in the text handed to an AI provider.
    """
    if not files:
        return ""
    cfg = resolve_config(config)
    ai = cfg["ai"]

    ranked = sorted(
        range(len(files)),
        key=lambda i: (-_ai_priority(files[i], cfg["sensitive_files"]), i),
    )
    selected = ranked[: ai["max_files"]]
    was_truncated = len(selected) < len(files)

    # Reserve room for the truncation footer so the total stays in budget.
    reserve = 180 if len(files) > 1 else 0
    budget = ai["max_total_chars"] - reserve
    if budget <= 0:
        budget = ai["max_total_chars"]

    parts: list[str] = []
    used = 0
    for index in selected:
        file = files[index]
        header = f"--- {file.get('filename', '')} ---"
        separator_len = 2 if parts else 0  # the blank line between sections
        remaining = budget - used - separator_len
        if remaining <= len(header) + 1:
            was_truncated = True
            break
        # Redact first, then truncate: a secret straddling the budget
        # boundary must not leak as a partial value either.
        patch = redact_secrets(file.get("patch", "") or "")
        patch_budget = min(ai["max_chars_per_file"], remaining - len(header) - 1)
        segment = patch[:patch_budget]
        if len(segment) < len(patch):
            was_truncated = True
        section = f"{header}\n{segment}" if segment else header
        parts.append(section)
        used += separator_len + len(section)

    summary = "\n\n".join(parts)
    if was_truncated:
        summary += (
            f"\n\n[... diff truncated for AI review: "
            f"showing {len(parts)} of {len(files)} file(s) ...]"
        )
    return summary
