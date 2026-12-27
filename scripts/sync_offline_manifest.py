"""Keep the offline shell manifest aligned with the current workspace HTML."""
import json
import re
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class AssetParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.urls = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        url = attrs.get("src") if tag == "script" else attrs.get("href") if tag == "link" else None
        if url and url.startswith("/static/"):
            self.urls.append(url)

    handle_startendtag = handle_starttag


def workspace_assets():
    parser = AssetParser()
    parser.feed((ROOT / "pages" / "index.html").read_text(encoding="utf-8"))
    return list(dict.fromkeys(parser.urls))


def main():
    worker_path = ROOT / "public" / "service-worker.js"
    worker = worker_path.read_text(encoding="utf-8")
    match = re.search(r"const CORE_URLS = \[(.*?)\];", worker, re.S)
    if not match:
        raise ValueError("CORE_URLS manifest not found")
    previous = re.findall(r'["\']([^"\'\n]+)["\']', match[1])
    assets = workspace_assets()
    missing = [url for url in assets if not (ROOT / "public" / url.split("?")[0].lstrip("/")).is_file()]
    if missing:
        raise ValueError("Missing workspace assets: " + ", ".join(missing))
    # Preserve supplemental landing/offline assets. Replace stale query versions
    # for paths already referenced by the current workspace.
    current_paths = {url.split("?")[0] for url in assets}
    result = list(dict.fromkeys([u for u in previous if u.split("?")[0] not in current_paths] + assets))
    manifest = "const CORE_URLS = [\n" + "".join("  " + json.dumps(u) + ",\n" for u in result) + "];"
    worker = worker[:match.start()] + manifest + worker[match.end():]
    worker_path.write_text(worker, encoding="utf-8")
    ui_path = ROOT / "public" / "static" / "offline-workspace.js"
    source = ui_path.read_text(encoding="utf-8")
    source, count = re.subn(r"const EXPECTED_ASSETS = \d+;", f"const EXPECTED_ASSETS = {len(result)};", source)
    if count != 1:
        raise ValueError("EXPECTED_ASSETS constant not found")
    ui_path.write_text(source, encoding="utf-8")
    print(f"Synced {len(assets)} workspace assets; {len(result)} precache entries")


if __name__ == "__main__":
    main()
