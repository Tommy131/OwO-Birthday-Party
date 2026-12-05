#!/usr/bin/env python3
"""Mechanical UI rules of OwO-Birthday-Party.

Errors (whole tree): colour literals outside tokens.css, var() names nobody defines,
emoji used in components that do not carry emoji as content.
Warnings (only lines added since --base): raw spacing / radius / font sizes,
inline styles and !important.

Usage:
  python .claude/skills/party-ui/scripts/check_ui_rules.py [--base REF] [--strict]

Exit codes: 0 ok, 1 violations (warnings count only with --strict), 2 usage error.
"""

from __future__ import annotations

import argparse
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]
TOKENS = "src/core/theme/tokens.css"

# Files whose emoji are content (reactions, RSVP choices, roles, effects), not control icons.
EMOJI_CONTENT = {
    "src/modules/invitations/InvitationPage.tsx",
    "src/modules/invitations/PartyCountdownCard.tsx",
    "src/modules/photo-wall/PolaroidCard.tsx",
    "src/modules/party-games/components/AwardsCeremony.tsx",
    "src/modules/party-games/components/CoDrawBoard.tsx",
    "src/modules/party-games/components/GameEffectLayer.tsx",
    "src/modules/party-games/components/GameTable.tsx",
    "src/modules/party-games/components/keepsakePoster.ts",
    "src/modules/party-games/tutorial/tutorialScripts.ts",
    "src/modules/party-games/tutorial/TutorialScene.tsx",
}

COMMENT = re.compile(r"/\*.*?\*/", re.S)
COLOUR = re.compile(r"#[0-9a-fA-F]{3,8}\b(?![-\w])|\b(?:rgba?|hsla?)\(")
EMOJI = re.compile("[\U0001F300-\U0001FAFF]")
SPACING = re.compile(r"^\s*(?:padding|margin|gap|row-gap|column-gap)[\w-]*\s*:(.*)")
RADIUS = re.compile(r"^\s*border[\w-]*radius\s*:(.*)")
FONT_SIZE = re.compile(r"^\s*font-size\s*:\s*[\d.]+(?:px|rem)\b")
LENGTH = re.compile(r"(?<![\w.-])([\d.]+)(px|rem|em)\b")


def read(path: Path) -> str:
    return path.read_text(encoding="utf-8")


def blank_comments(text: str) -> str:
    """Removes comments but keeps line numbers."""
    return COMMENT.sub(lambda m: "\n" * m.group(0).count("\n"), text)


def tree_errors() -> list[str]:
    errors: list[str] = []
    css = sorted((ROOT / "src").rglob("*.css"))
    code = sorted((ROOT / "src").rglob("*.ts")) + sorted((ROOT / "src").rglob("*.tsx"))

    defined: set[str] = set()
    for path in css:
        defined.update(re.findall(r"(--[\w-]+)\s*:", read(path)))
    for path in code:
        defined.update(re.findall(r"""["'](--[\w-]+)["']""", read(path)))

    for path in css:
        name = path.relative_to(ROOT).as_posix()
        for number, line in enumerate(blank_comments(read(path)).splitlines(), 1):
            if name != TOKENS and COLOUR.search(line):
                errors.append(f"{name}:{number}: colour literal, use a token: {line.strip()}")
            # var(--x, fallback) states its own default, so only bare uses must be defined.
            for used in re.findall(r"var\(\s*(--[\w-]+)\s*\)", line):
                if used not in defined:
                    errors.append(f"{name}:{number}: {used} is never defined")

    for path in code:
        name = path.relative_to(ROOT).as_posix()
        if name in EMOJI_CONTENT:
            continue
        for number, line in enumerate(read(path).splitlines(), 1):
            if line.strip().startswith(("//", "*", "/*")):
                continue
            if EMOJI.search(line):
                errors.append(f"{name}:{number}: emoji as icon, use PartyIcon: {line.strip()}")
    return errors


def git(*args: str) -> str:
    done = subprocess.run(
        ["git", *args], cwd=ROOT, capture_output=True, encoding="utf-8", errors="replace"
    )
    if done.returncode != 0:
        raise SystemExit(f"error: git {' '.join(args)}: {done.stderr.strip()}")
    return done.stdout


def added_lines(base: str) -> list[tuple[str, int, str]]:
    found: list[tuple[str, int, str]] = []
    name, number = "", 0
    for line in git("diff", "-U0", "--no-color", base, "--", "src").splitlines():
        if line.startswith("+++ "):
            name = line[6:] if line.startswith("+++ b/") else ""
        elif line.startswith("@@"):
            number = int(re.search(r"\+(\d+)", line).group(1))
        elif line.startswith("+") and name:
            found.append((name, number, line[1:]))
            number += 1
    for name in git("ls-files", "--others", "--exclude-standard", "--", "src").splitlines():
        for number, line in enumerate(read(ROOT / name).splitlines(), 1):
            found.append((name, number, line))
    return found


def raw_length(value: str) -> bool:
    """A hard-coded length that a token covers; hairlines of 1-2px are fine."""
    return any(float(n) > (2 if unit == "px" else 0) for n, unit in LENGTH.findall(value))


def diff_warnings(base: str) -> list[str]:
    warnings: list[str] = []
    for name, number, line in added_lines(base):
        where = f"{name}:{number}"
        text = line.strip()
        if name.endswith(".css") and name != TOKENS:
            spacing, radius = SPACING.match(line), RADIUS.match(line)
            if spacing and raw_length(spacing.group(1)):
                warnings.append(f"{where}: raw spacing, use --space-*: {text}")
            if radius and raw_length(radius.group(1)):
                warnings.append(f"{where}: raw radius, use --radius-*: {text}")
            if FONT_SIZE.match(line):
                warnings.append(f"{where}: raw font size, use --font-size-*: {text}")
            if "!important" in line:
                warnings.append(f"{where}: !important: {text}")
        if name.endswith(".tsx") and "style={{" in line:
            warnings.append(f"{where}: inline style, fine only for computed values: {text}")
    return warnings


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base", default="HEAD", help="diff base for the warnings (default HEAD)")
    parser.add_argument("--strict", action="store_true", help="fail on warnings too")
    args = parser.parse_args()
    # Windows consoles default to a legacy code page that cannot print emoji.
    sys.stdout.reconfigure(encoding="utf-8")

    errors = tree_errors()
    warnings = diff_warnings(args.base)
    for label, items in (("ERROR", errors), ("WARN", warnings)):
        for item in items:
            print(f"{label} {item}")
    print(f"UI rules: {len(errors)} error(s), {len(warnings)} warning(s) since {args.base}")
    return 1 if errors or (args.strict and warnings) else 0


if __name__ == "__main__":
    raise SystemExit(main())
