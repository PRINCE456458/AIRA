"""Private lexical + sparse-vector retrieval; no embeddings/network/global index."""
from collections import Counter
import hashlib
import math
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


def _tokens(value):
    # Standard regex \\w drops many combining marks in Indic scripts. Retain
    # marks with letters/numbers; normalized positions never slice the original.
    return "".join(char if unicodedata.category(char)[0] in "LMN" else " "
                   for char in normalized(value)).split()


def query_terms(query):
    return tuple(dict.fromkeys(t for t in _tokens(query) if t not in STOP))[:48]


def _ranges(text, chunk_size):
    start = 0
    while start < len(text):
        end = min(len(text), start + chunk_size)
        if end < len(text):
            floor = start + max(1, chunk_size * 2 // 3)
            cut = max(text.rfind("\n", floor, end), text.rfind(" ", floor, end))
            if cut >= floor:
                end = cut + 1
        yield start, end
        start = end


def rank_corpus(texts, question, *, chunk_size=PASSAGE_CHARS):
    """Request-local sparse TF-IDF cosine + exact-token/phrase ranking.

    Each tuple is (document enumeration index, original start, original end,
    ranking score). Only a lexical candidate can rank; substring matching remains
    as a low-weight fallback (e.g. a word stem or product ID). This is actual
    sparse-vector similarity, NOT learned semantic embeddings or a vector DB.
    The corpus must already be owner-scoped; it is not cached or stored anywhere.
    """
    question = str(question)[:5000]
    terms = query_terms(question)
    if not terms or chunk_size < 1:
        return []
    # A corpus is bounded by the existing saved-file and extracted-text limits.
    # DF is shared across its passages so cross-document scores remain comparable.
    passages, df, total = [], Counter(), 0
    phrase_tokens = _tokens(question)
    phrase = " " + " ".join(phrase_tokens) + " " if 1 < len(phrase_tokens) <= 48 else ""
    for index, text in enumerate(texts):
        for start, end in _ranges(text, chunk_size):
            total += 1
            lower = normalized(text[start:end])
            tokens = _tokens(lower)
            counts = Counter(t for t in tokens if t not in STOP)
            df.update(counts.keys())
            # Preserve old substring-only retrieval as a lower-weight signal.
            partial = tuple(term for term in terms if term not in counts and term in lower)
            exact = tuple(term for term in terms if term in counts)
            if exact or partial:
                phrase_hit = bool(phrase and phrase in (" " + " ".join(tokens) + " "))
                passages.append((index, start, end, counts, exact, partial, phrase_hit))
    if not passages:
        return []
    weights = {term: 1.0 + math.log((total + 1) / (count + 1))
               for term, count in df.items()}
    query = {term: weights.get(term, 1.0 + math.log(total + 1)) for term in terms}
    query_norm = math.sqrt(sum(v * v for v in query.values()))
    total_weight = sum(query.values())
    ranked = []
    for index, start, end, counts, exact, partial, phrase_hit in passages:
        # Log term frequency keeps a single repeated keyword from flooding results.
        vector = {t: (1.0 + math.log(min(c, 8))) * weights[t] for t, c in counts.items()}
        norm = math.sqrt(sum(v * v for v in vector.values()))
        cosine = sum(query[t] * vector[t] for t in exact) / (query_norm * norm) if norm else 0.0
        exact_coverage = sum(query[t] for t in exact) / total_weight
        partial_coverage = sum(query[t] for t in partial) / total_weight
        score = 6 * exact_coverage + 4 * cosine + 3 * phrase_hit + partial_coverage
        ranked.append((index, start, end, score))
    return sorted(ranked, key=lambda row: (-row[3], row[0], row[1]))


def ranked_ranges(text, question, *, chunk_size=PASSAGE_CHARS):
    """Same ranking for selected-file chat, preserving the original tuple API."""
    return [(start, end, score) for _, start, end, score in
            rank_corpus([text], question, chunk_size=chunk_size)]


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
    corpus = [row[2] for row in rows]
    ranked = rank_corpus(corpus, query)
    fingerprints = [hashlib.sha256(text.encode("utf-8")).hexdigest() for text in corpus]
    results = []
    for label, (index, start, end, _score) in enumerate(ranked[:MAX_RESULTS], 1):
        doc_id, name, text = rows[index]
        results.append({"label": f"D{label}", "document_id": doc_id, "name": name,
                        "content_fingerprint": fingerprints[index], "stored_chars": len(text),
                        **passage(text, start, end)})
    return {"results": results, "documents_searched": len(rows), "matching_passages": len(ranked),
            "coverage": "Saved extracted text only (newest ten saved files when none are selected); extraction may omit original content. Ranked by lexical matches and local sparse term-vector cosine similarity; not semantic embeddings.",
            "ranking": "local_sparse_tfidf_hybrid", "vector_database_connected": False,
            "provider_used": False}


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
