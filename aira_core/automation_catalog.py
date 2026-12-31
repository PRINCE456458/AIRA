"""Optional, read-only managed app discovery. A listing is not a usable connection."""
import os
import re
from . import automation_google as transport

BASE="https://backend.composio.dev/api/v3.1"
def enabled():
    if os.getenv("VERCEL_ENV")=="production" and os.getenv("AIRA_AUTOMATION_PRODUCTION_ENABLED")!="1":return False
    return os.getenv("AIRA_AUTOMATION_CATALOG_ENABLED")=="1" and bool(os.getenv("AIRA_AUTOMATION_CATALOG_KEY","").strip())

def list_apps(search="", cursor=""):
    if not enabled():
        raise transport.GoogleError("Expanded app catalog needs owner configuration and quota approval.")
    if not isinstance(search,str) or len(search)>100 or not isinstance(cursor,str) or len(cursor)>512:
        raise transport.GoogleError("Invalid catalog search.")
    params={"limit":50,"type":"native","include_deprecated":"false","sort_by":"alphabetically"}
    if search.strip():params["search"]=search.strip()
    if cursor:params["cursor"]=cursor
    try:
        data=transport.json_request("GET",BASE+"/toolkits",headers={"x-api-key":os.environ["AIRA_AUTOMATION_CATALOG_KEY"]},params=params)
    except transport.GoogleError:
        raise transport.GoogleError("App catalog could not be verified. Check setup or quota.") from None
    items=[]
    for x in data.get("items",[])[:50]:
        if not isinstance(x,dict) or not isinstance(x.get("slug"),str) or not re.fullmatch(r"[a-z0-9_-]{1,80}",x["slug"]):continue
        meta=x.get("meta") if isinstance(x.get("meta"),dict) else {}
        items.append({"slug":x["slug"],"name":transport.clipped(x.get("name"),90),"description":transport.clipped(meta.get("description"),240),
                      "state":"discovered_only"})
    next_cursor=data.get("next_cursor")
    total=data.get("total_items")
    return {"items":items,"next_cursor":next_cursor if isinstance(next_cursor,str) and len(next_cursor)<=512 else "",
            "total":total if type(total) is int and total>=0 else None,
            "notice":"Provider catalog only. Accounts and actions require separate reviewed adapters."}
