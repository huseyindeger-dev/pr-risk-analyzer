"""
PR Risk Analyzer - GitHub API client.

Fetches PR files (with pagination) and posts/updates the single risk
comment on the PR (found via a hidden marker, so re-runs update the
existing comment instead of spamming the PR).
"""
import requests

from rules import risk_label

# Hidden marker embedded in every comment we post. On later events
# (e.g. a new push to the PR) we search for it and *update* our previous
# comment instead of spamming the PR with a fresh one each time.
COMMENT_MARKER = "<!-- pr-risk-analyzer -->"


def _github_headers(token: str) -> dict:
    return {
        "Authorization": f"Bearer {token}",
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
    }


def _fetch_paginated(url: str, token: str, per_page: int = 100) -> list:
    """GET *url* page by page until a short page signals the end.

    GitHub defaults to 30 items per page, so a single request silently
    truncates PRs with many changed files (or issues with many comments).
    """
    items: list = []
    page = 1
    while True:
        resp = requests.get(
            url,
            headers=_github_headers(token),
            params={"per_page": per_page, "page": page},
            timeout=30,
        )
        resp.raise_for_status()
        batch = resp.json()
        if not isinstance(batch, list):
            raise ValueError(f"Unexpected GitHub API response for {url}: {batch!r}")
        items.extend(batch)
        if len(batch) < per_page:
            return items
        page += 1


def get_pr_files(owner: str, repo: str, pr_number: int, token: str) -> list[dict]:
    url = f"https://api.github.com/repos/{owner}/{repo}/pulls/{pr_number}/files"
    return _fetch_paginated(url, token)


def post_comment(owner: str, repo: str, pr_number: int, token: str, body: str):
    url = f"https://api.github.com/repos/{owner}/{repo}/issues/{pr_number}/comments"
    resp = requests.post(url, headers=_github_headers(token), json={"body": body}, timeout=30)
    resp.raise_for_status()
    print(f"[GitHub] Comment posted on PR #{pr_number}")


def find_existing_risk_comment(owner: str, repo: str, pr_number: int, token: str) -> dict | None:
    """Return our previously posted risk comment, or None if there is none."""
    url = f"https://api.github.com/repos/{owner}/{repo}/issues/{pr_number}/comments"
    for comment in _fetch_paginated(url, token):
        if COMMENT_MARKER in (comment.get("body") or ""):
            return comment
    return None


def upsert_comment(owner: str, repo: str, pr_number: int, token: str, body: str) -> int | None:
    """Update our previous comment if one exists, otherwise post a new one.

    Returns the id of the updated comment, or None when a new comment
    was created.
    """
    existing = find_existing_risk_comment(owner, repo, pr_number, token)
    if existing is None:
        post_comment(owner, repo, pr_number, token, body)
        return None

    url = f"https://api.github.com/repos/{owner}/{repo}/issues/comments/{existing['id']}"
    resp = requests.patch(url, headers=_github_headers(token), json={"body": body}, timeout=30)
    resp.raise_for_status()
    print(f"[GitHub] Updated existing risk comment on PR #{pr_number}")
    return existing["id"]


def upsert_marked_comment(
    owner: str,
    repo: str,
    pr_number: int,
    token: str,
    body: str,
    marker: str,
) -> int | None:
    """Update a comment containing *marker*, or create one if none exists."""
    if marker not in body:
        raise ValueError("The comment body must contain its marker.")
    url = f"https://api.github.com/repos/{owner}/{repo}/issues/{pr_number}/comments"
    existing = next(
        (
            comment for comment in _fetch_paginated(url, token)
            if marker in (comment.get("body") or "")
        ),
        None,
    )
    if existing is None:
        post_comment(owner, repo, pr_number, token, body)
        return None

    update_url = f"https://api.github.com/repos/{owner}/{repo}/issues/comments/{existing['id']}"
    resp = requests.patch(
        update_url,
        headers=_github_headers(token),
        json={"body": body},
        timeout=30,
    )
    resp.raise_for_status()
    print(f"[GitHub] Updated marked scan report on PR #{pr_number}")
    return existing["id"]


def build_comment(score: int, findings: list[str], ai_text: str | None, files_count: int) -> str:
    lines = [
        COMMENT_MARKER,
        "## 🛡️ PR Risk Analysis",
        "",
        f"**Risk Score: {score}/100 ({risk_label(score)})** · {files_count} file(s) changed",
        "",
    ]
    if findings:
        lines.append("### Rule-based findings")
        for f in findings:
            lines.append(f"- {f}")
        lines.append("")
    else:
        lines.append("✅ No rule-based risks found.")
        lines.append("")

    if ai_text:
        lines.append("### AI Review")
        lines.append(ai_text)
        lines.append("")
    else:
        lines.append("> *AI review unavailable (no key or all providers rate-limited). Rule-based analysis above still applies.*")
        lines.append("")

    lines.extend([
        "### Analysis scope",
        "This report currently analyzes only the files changed in this pull request. The AI review uses a prioritized, size-limited diff.",
        "",
        "**Where to enter your choice:** Open this pull request's **Conversation** tab, scroll to the bottom of the discussion, and use the **Add a comment** box. Post exactly one command as a new comment there.",
        "",
        "**Choose what to scan:**",
        "- `/scan-all` — scan the repository's current files, including ignored files such as `.env`.",
        "- `/scan-changed` — analyze only files changed in this pull request.",
        "",
        "Do not enter the command in the **Files changed** tab, a commit message, or this bot report's text. The command is handled by GitHub Actions. Only repository owners, members, and collaborators can run it.",
        "",
    ])

    lines.append("---")
    lines.append("*Powered by [PR Risk Analyzer](https://github.com/huseyindeger-dev/pr-risk-analyzer) · Rule checks are free, AI part uses your own free key (Groq/Gemini).*")
    return "\n".join(lines)
