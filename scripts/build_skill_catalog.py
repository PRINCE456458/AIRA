"""Build the browser catalog from the pinned CC0 metadata snapshot; no source code imported."""
import json
import sys
from pathlib import Path
from urllib.parse import urlsplit

PIN = "26603b01221b566c85eb2afeba9c3479567775aa"
SOURCE = "https://github.com/taishi-i/awesome-ChatGPT-repositories"
snapshot = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
rows = []
seen = set()
for category, entries in snapshot["contents"].items():
    for url, data in entries.items():
        p = urlsplit(url)
        if p.scheme != "https" or p.netloc != "github.com" or len(p.path.strip("/").split("/")) != 2 or url in seen:
            raise ValueError("Unexpected source URL")
        seen.add(url)
        rows.append({
            "url": url,
            "name": data.get("repository_name") or p.path.rsplit("/",1)[-1],
            "category": category,
            "description": data.get("description") or "",
            "language": data.get("language") or "",
            "license": data.get("license") or "",
            "stars": data.get("star_count") or 0,
        })
assert len(rows) == 2806 and len(snapshot["contents"]) == 12
result = {"source": SOURCE, "commit": PIN, "license": "CC0-1.0", "categories": list(snapshot["contents"]), "entries": rows}
Path(sys.argv[2]).write_text(json.dumps(result, ensure_ascii=False, separators=(",", ":"))+"\n", encoding="utf-8")
