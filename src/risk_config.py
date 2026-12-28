"""
PR Risk Analyzer - Configuration loading (.pr-risk.yml).

Every key is optional. Invalid values are ignored with a warning so a
broken config file can never crash (or silently weaken) the analysis.
"""
import copy
import os
import sys

try:
    import yaml
except ImportError:  # PyYAML is a declared dependency; degrade gracefully without it.
    yaml = None

SENSITIVE_FILES = (".env", "docker-compose", "Dockerfile", "package-lock.json", "requirements.txt", ".github/workflows/", "terraform", ".tfvars")


# ---------- Configuration (.pr-risk.yml) ----------

DEFAULT_CONFIG = {
    "thresholds": {
        "medium_pr_lines": 200,
        "large_pr_lines": 500,
        "very_large_pr_lines": 1000,
        "many_files": 20,
    },
    "penalties": {
        "secret": 40,
        "sensitive_file": 15,
        "missing_tests": 20,
        "medium_pr": 10,
        "large_pr": 20,
        "very_large_pr": 30,
        "many_files": 10,
    },
    "checks": {
        "secrets": True,
        "sensitive_files": True,
        "missing_tests": True,
        "large_pr": True,
        "todos": True,
    },
    "sensitive_files": list(SENSITIVE_FILES),
    "ai": {
        "max_files": 20,
        "max_chars_per_file": 1500,
        "max_total_chars": 12000,
    },
    "repository_scan": {
        "max_file_size_bytes": 2097152,
        "exclude_dirs": [],
        "scan_git_history": False,
    },
}


def _merge_config(defaults: dict, user: dict, section: str = "") -> tuple[dict, list[str]]:
    """Deep-merge *user* onto *defaults*, type/range-checking every leaf.

    Invalid values are ignored (with warnings) so a broken config file
    can never break or silently weaken the analysis unexpectedly.
    """
    merged = copy.deepcopy(defaults)
    warnings: list[str] = []
    if not isinstance(user, dict):
        return merged, [f"{section or 'config'}: expected a mapping, ignoring supplied value"]
    for key, value in user.items():
        where = f"{section}.{key}" if section else key
        if key not in defaults:
            warnings.append(f"unknown config key '{where}' ignored")
            continue
        default = defaults[key]
        if isinstance(default, dict):
            sub, sub_warnings = _merge_config(default, value, where)
            merged[key] = sub
            warnings.extend(sub_warnings)
        elif isinstance(default, bool):
            if isinstance(value, bool):
                merged[key] = value
            else:
                warnings.append(f"'{where}' must be true/false, ignoring {value!r}")
        elif isinstance(default, int):
            if isinstance(value, bool) or not isinstance(value, int):
                warnings.append(f"'{where}' must be an integer, ignoring {value!r}")
            elif section == "penalties" and not 0 <= value <= 100:
                warnings.append(f"'{where}' must be between 0 and 100, ignoring {value}")
            elif section != "penalties" and value < 1:
                warnings.append(f"'{where}' must be at least 1, ignoring {value}")
            else:
                merged[key] = value
        elif isinstance(default, list):
            if isinstance(value, list) and all(isinstance(v, str) for v in value):
                merged[key] = list(value)
            else:
                warnings.append(f"'{where}' must be a list of strings, ignoring supplied value")
    return merged, warnings


def resolve_config(user_config: dict | None = None) -> dict:
    """Return a complete, validated config (defaults filled in)."""
    merged, warnings = _merge_config(DEFAULT_CONFIG, user_config or {})
    for warning in warnings:
        print(f"[Config] Warning: {warning}")
    # Keep size thresholds in ascending order regardless of input order.
    thresholds = merged["thresholds"]
    ordered = sorted([
        thresholds["medium_pr_lines"],
        thresholds["large_pr_lines"],
        thresholds["very_large_pr_lines"],
    ])
    thresholds["medium_pr_lines"], thresholds["large_pr_lines"], thresholds["very_large_pr_lines"] = ordered
    return merged


def load_config(path: str | None = None) -> dict:
    """Load .pr-risk.yml (or *path* / $PR_RISK_CONFIG) over the defaults.

    A missing file simply means "use defaults". An unreadable or invalid
    file also falls back to defaults with a warning — the analysis must
    never crash because of a config typo.
    """
    path = path or os.getenv("PR_RISK_CONFIG", "").strip() or ".pr-risk.yml"
    if not path or not os.path.exists(path):
        return resolve_config(None)
    if yaml is None:
        print("[Config] Warning: PyYAML is not installed; using default config.")
        return resolve_config(None)
    try:
        with open(path, encoding="utf-8") as fh:
            data = yaml.safe_load(fh) or {}
    except Exception as exc:  # malformed YAML, permission errors, ...
        print(f"[Config] Warning: could not parse '{path}' ({exc}); using default config.")
        return resolve_config(None)
    if not isinstance(data, dict):
        print(f"[Config] Warning: '{path}' must contain a YAML mapping; using default config.")
        return resolve_config(None)
    print(f"[Config] Loaded '{path}'.")
    return resolve_config(data)


def _config_path_from_args(argv: list[str] | None = None) -> str | None:
    """Extract --config <path> / --config=<path> from CLI arguments."""
    args = list(sys.argv[1:] if argv is None else argv)
    for index, arg in enumerate(args):
        if arg.startswith("--config="):
            return arg.split("=", 1)[1] or None
        if arg == "--config" and index + 1 < len(args):
            return args[index + 1]
    return None
