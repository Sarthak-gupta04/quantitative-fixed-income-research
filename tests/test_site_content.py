"""Website copy (content/site.ts) must be fully data-driven and every claim must hold.

Renders the copy with lib/content.ts under Node against the published data.
Requires Node.js >= 22.6 (TypeScript type stripping); skipped otherwise.
"""

import json
import re
import subprocess

import pytest

from analytics.config import PROJECT_ROOT
from tests.test_engine_parity import node_supports_types

pytestmark = pytest.mark.skipif(not node_supports_types(), reason="Node.js >= 22.6 required")
SITE_TS = (PROJECT_ROOT / "content" / "site.ts").read_text(encoding="utf-8")
PATH = re.compile(r"[A-Za-z_][\w.\-]*")


@pytest.fixture(scope="module")
def rendered(tmp_path_factory):
    out = tmp_path_factory.mktemp("content") / "content.json"
    subprocess.run(["node", "--experimental-strip-types", "--no-warnings", str(PROJECT_ROOT / "scripts" / "content-check.mjs"), str(out)], check=True)
    return json.loads(out.read_text())


def strings(node):
    if isinstance(node, str):
        yield node
    elif isinstance(node, list):
        for item in node:
            yield from strings(item)
    elif isinstance(node, dict):
        for item in node.values():
            yield from strings(item)


def lookup(context, path):
    value = context
    for key in path.split("."):
        if isinstance(value, list):
            value = len(value) if key == "length" else value[int(key)]
        else:
            value = value[key]
    return value


def evaluate(check, context):
    def substitute(match):
        token = match.group(0)
        return token if token in {"and", "or", "not"} else repr(lookup(context, token))
    return eval(PATH.sub(substitute, check), {"__builtins__": {}})  # expressions come from this repository only


def test_every_placeholder_resolves(rendered):
    for text in strings(rendered["rendered"]):
        assert "{{" not in text and "}}" not in text, text
        for bad in ("NaN", "undefined", "Infinity", "null"):
            assert bad not in text, text


def test_no_hand_typed_statistics():
    without_placeholders = re.sub(r"\{\{[^}]+\}\}", "", SITE_TS)
    assert not re.findall(r"\d[\d.,]*\s*%", without_placeholders)
    assert not re.findall(r"\$\s?\d", without_placeholders)


def test_every_claim_holds(rendered):
    claims = re.findall(r'\{ id: "([^"]+)", text: "[^"]*", check: "([^"]+)" \}', SITE_TS)
    assert len(claims) >= 15
    for claim_id, check in claims:
        assert evaluate(check, rendered["context"]) is True, f"Claim no longer true: {claim_id} ({check})"


def test_episode_copy_matches_published_episodes(rendered):
    copy_ids = [e["id"] for e in rendered["rendered"]["chapters"]["crises"]["episodes"]]
    crises = json.loads((PROJECT_ROOT / "public" / "data" / "site" / "crises.json").read_text())
    assert copy_ids == [e["id"] for e in crises["episodes"]]


def test_simple_and_expert_versions_exist(rendered):
    def walk(node):
        if isinstance(node, dict):
            if "simple" in node or "expert" in node:
                assert node.get("simple") and node.get("expert"), node
            for value in node.values():
                walk(value)
        elif isinstance(node, list):
            for value in node:
                walk(value)
    walk(rendered["rendered"])
