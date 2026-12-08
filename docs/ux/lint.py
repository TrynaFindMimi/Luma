#!/usr/bin/env python3
"""Small repository-local integrity check for the UX contract artifacts."""

from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[2]
UX = ROOT / "docs" / "ux"
errors: list[str] = []


def ids(pattern: str, text: str) -> set[str]:
    return set(re.findall(pattern, text, re.MULTILINE))


scenarios = (UX / "scenarios.md").read_text()
foundation = (UX / "foundation.md").read_text()
flows = (UX / "flows.md").read_text()
screens = (UX / "screens.md").read_text()

scenario_ids = ids(r"^### (SCN-\d{3}):", scenarios)
flow_ids = ids(r"^## (FLW-\d{2}):", flows)
screen_ids = ids(r"^### (SCR-\d{2}):", screens)
story_ids = ids(r"^### (ST-\d{3}):", foundation)

scenario_index = {
    cells[1].strip(): cells[6].strip()
    for line in scenarios.splitlines()
    if line.startswith("| SCN-")
    for cells in [[part.strip() for part in line.split("|")]]
    if len(cells) > 7
}
screen_index = {
    cells[1].strip(): cells[5].strip()
    for line in screens.splitlines()
    if line.startswith("| SCR-")
    for cells in [[part.strip() for part in line.split("|")]]
    if len(cells) > 6
}

for label, actual, indexed in (
    ("scenario", scenario_ids, set(scenario_index)),
    ("screen", screen_ids, set(screen_index)),
):
    if actual != indexed:
        errors.append(f"{label} index mismatch: missing={sorted(actual-indexed)}, stale={sorted(indexed-actual)}")

for entry in re.split(r"(?=^### SCN-\d{3}:)", scenarios, flags=re.MULTILINE)[1:]:
    header = entry.splitlines()[0]
    scenario_id = re.match(r"### (SCN-\d{3}):", header).group(1)
    for field in ("Persona", "Feature", "Entry point", "Preconditions", "Steps", "Expected result",
                  "UI elements", "States covered", "Errors & recovery", "Status", "Coverage", "Product"):
        if f"- **{field}:**" not in entry:
            errors.append(f"{scenario_id}: missing {field}")
    status_match = re.search(r"^- \*\*Status:\*\* (.+)$", entry, re.MULTILINE)
    if status_match and status_match.group(1).strip() not in {"draft", "validated", "implemented", "retired"}:
        errors.append(f"{scenario_id}: invalid status {status_match.group(1)}")
    if status_match and status_match.group(1).strip() not in {"draft", "retired"} and "- **Expected result:**" not in entry:
        errors.append(f"{scenario_id}: expected result required after draft")
    coverage = re.search(r"^- \*\*Coverage:\*\* (.+)$", entry, re.MULTILINE)
    if coverage and coverage.group(1).strip() != "none yet":
        for path, line in re.findall(r"`([^`]+):(\d+)`", coverage.group(1)):
            file_path = ROOT / path
            if not file_path.is_file():
                errors.append(f"{scenario_id}: coverage file not found: {path}")
            elif int(line) > len(file_path.read_text(errors="ignore").splitlines()):
                errors.append(f"{scenario_id}: coverage line out of range: {path}:{line}")
    for story_id in re.findall(r"\bST-\d{3}\b", entry):
        if story_id not in story_ids:
            errors.append(f"{scenario_id}: unknown story {story_id}")
    for flow_id in re.findall(r"\bFLW-\d{2}\b", entry):
        if flow_id not in flow_ids:
            errors.append(f"{scenario_id}: unknown flow {flow_id}")

for screen_id, status in screen_index.items():
    if status not in {"designed", "blocked", "built", "drifted", "retired"}:
        errors.append(f"{screen_id}: invalid screen status {status}")
for screen_id in ids(r"\bSCR-\d{2}\b", flows):
    if screen_id not in screen_ids:
        errors.append(f"flow references unknown screen {screen_id}")

scenario_text = scenarios
for story in re.split(r"(?=^### ST-\d{3}:)", foundation, flags=re.MULTILINE)[1:]:
    header = story.splitlines()[0]
    story_id = re.match(r"### (ST-\d{3}):", header).group(1)
    priority = re.search(r"^- \*\*Priority:\*\* (must|should|could)$", story, re.MULTILINE)
    if priority and priority.group(1) in {"must", "should"} and story_id not in scenario_text:
        errors.append(f"{story_id}: must/should story has no scenario")

if errors:
    print("\n".join(f"ERROR: {message}" for message in errors))
    sys.exit(1)
print(f"UX docs OK: {len(scenario_ids)} scenarios, {len(flow_ids)} flows, {len(screen_ids)} screens.")
