"""Private lexical document retrieval; no embeddings, network or global document index."""
import hashlib
import re
import unicodedata

MAX_RESULTS = 12
PASSAGE_CHARS = 1400
MAX_QUERY = 400
MAX_FILES = 10
ID = re.compile(r"[A-Za-z0-9_-]{1,64}\Z")
STOP = set("a an the and or from what when which where please tell compare selected file files document documents using only this that with about explain current latest use answer for is are of in to".split())


def normalized(value):
    return unicodedata.normalize("NFKC", value).casefold()


def query_terms(query):
    # Standard regex \\w drops many combining marks in Indic scripts. Retain marks
    # with letters and numbers, and never use normalized indices to slice originals.
    chars = []
    for char in normalized(query):
        chars.append(char if unicodedata.category(char)[0] in "LMN" else " ")
    return tuple(dict.fromkeys(t for t in "".join(chars).split() if t not in STOP))[:48]


def ranked_ranges(text, question, *, chunk_size=PASSAGE_CHARS):
    """Rank disjoint readable spans of *original* text, preserving Python offsets.

    Adjacent ranges are separated at whitespace where possible. Only matches
    actually inside the returned text are counted.
    """
    terms = query_terms(str(question)[:5000])
    if not text or not terms or chunk_size < 1:
        return []
    ranges = []
    start = 0
    while start < len(text):
        end = min(len(text), start + chunk_size)
        if end < len(text):
            floor = start + max(1, chunk_size * 2 // 3)
            cut = max(text.rfind("\n", floor, end), text.rfind(" ", floor, end))
            if cut >= floor:
                end = cut + 1
        lower = normalized(text[start:end])
        score = sum(4 + min(3, lower.count(t)) for t in terms if t in lower)
        if score:
            ranges.append((start, end, score))
        start = end
    return sorted(ranges, key=lambda row: (-row[2], row[0]))


def passage(text, start, end):
    return {"text": text[start:end], "saved_text_start": start,
            "saved_text_end_exclusive": end,
            "saved_text_line_start": text.count("\n", 0, start) + 1,
            "saved_text_line_end": text.count("\n", 0, max(start, end - 1)) + 1,
            "original_page": None,
            "note": "Offsets are Unicode code points in saved extracted text, not original page coordinates."}


def retrieve(A, uid, query, ids=None):
    with A.db() as db:
        if ids is None:
            rows = db.execute("SELECT id,name,text FROM docs WHERE user_id=? ORDER BY created DESC,id LIMIT ?",
                              (uid, MAX_FILES)).fetchall()
        else:
            rows = []
            for doc_id in ids:
                row = db.execute("SELECT id,name,text FROM docs WHERE user_id=? AND id=?", (uid, doc_id)).fetchone()
                if not row:
                    raise LookupError("Selected document is unavailable.")
                rows.append(row)
    matches = []
    for index, (doc_id, name, text) in enumerate(rows):
        fingerprint = hashlib.sha256(text.encode("utf-8")).hexdigest()
        for start, end, score in ranked_ranges(text, query):
            matches.append((score, index, start, {"document_id": doc_id, "name": name,
                "content_fingerprint": fingerprint, "stored_chars":len(text), **passage(text,start,end)}))
    matches.sort(key=lambda value: (-value[0],value[1],value[2]))
    results = [{"label": f"D{i}", **item[3]} for i,item in enumerate(matches[:MAX_RESULTS],1)]
    return {"results":results,"documents_searched":len(rows),"matching_passages":len(matches),
            "coverage":"Saved extracted text only (newest ten saved files when none are selected); extraction may omit original content. Lexical match, not semantic search.",
            "provider_used":False}


def register(A):
    from flask import jsonify, request

    @A.app.post("/api/docs/retrieve")
    def retrieve_private_documents():
        user, rejection = A.login_needed()
        if rejection:
            return rejection
        expected = request.headers.get("X-Aira-Owner")
        if expected is not None and expected != str(user[0]):
            return jsonify(error="Account changed. Refresh before searching."), 409
        data = request.get_json(silent=True)
        if not isinstance(data, dict) or set(data) - {"query","document_ids","temporary"}:
            return jsonify(error="Invalid document search request."),400
        if "temporary" in data and data["temporary"] is not False:
            return jsonify(error="Private documents require a regular signed-in chat."),400
        query = data.get("query")
        if not isinstance(query,str) or not 1 <= len(query.strip()) <= MAX_QUERY or not query_terms(query):
            return jsonify(error="Enter a meaningful search phrase, up to 400 characters."),400
        ids = data.get("document_ids")
        if "document_ids" in data and (not isinstance(ids,list) or not 1<=len(ids)<=MAX_FILES or
                any(not isinstance(i,str) or not ID.fullmatch(i) for i in ids)):
            return jsonify(error="Choose valid saved documents."),400
        if A.too_many(f"private-retrieval:{user[0]}",60,3600):
            return jsonify(error="Too many document searches. Try again later."),429
        try:
            result = retrieve(A,user[0],query,list(dict.fromkeys(ids)) if ids is not None else None)
        except LookupError:
            return jsonify(error="Selected document is unavailable."),404
        response = jsonify(result)
        response.headers["Cache-Control"] = "no-store"
        return response
