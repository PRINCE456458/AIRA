"""Bounded, strict JSON output parsing with no provider, tools or side effects."""
import json
from decimal import Decimal

MAX_JSON_BYTES = 256_000
MAX_JSON_NODES = 50_000
MAX_JSON_DEPTH = 64


def _pairs(items):
    result = {}
    for key, value in items:
        if key in result:
            raise ValueError("Duplicate JSON object key")
        result[key] = value
    return result


def _constant(_):
    raise ValueError("Non-finite JSON number")


def load_strict_json(text):
    """Return a parsed JSON value without accepting duplicate keys, NaN or invalid Unicode.

    This is an application-level parser, not provider-side constrained decoding.
    Bound bytes, nesting and nodes before handing the result to any caller.
    Decimal preserves exact arithmetic checks; no arbitrary code is evaluated.
    """
    if not isinstance(text, str) or len(text.encode("utf-8", errors="surrogatepass")) > MAX_JSON_BYTES:
        raise ValueError("JSON output exceeds validation limit")
    try:
        value = json.loads(text, object_pairs_hook=_pairs, parse_float=Decimal,
                           parse_constant=_constant)
        pending = [(value, 0)]
        seen = 0
        while pending:
            item, depth = pending.pop()
            seen += 1
            if seen > MAX_JSON_NODES or depth > MAX_JSON_DEPTH:
                raise ValueError("JSON output exceeds structure limits")
            if isinstance(item, str):
                item.encode("utf-8", errors="strict")
            elif isinstance(item, dict):
                pending.extend((key, depth + 1) for key in item)
                pending.extend((child, depth + 1) for child in item.values())
            elif isinstance(item, list):
                pending.extend((child, depth + 1) for child in item)
            elif isinstance(item, Decimal) and not item.is_finite():
                raise ValueError("Non-finite JSON number")
        return value
    except (RecursionError, UnicodeError, ArithmeticError, OverflowError) as error:
        raise ValueError("Invalid JSON structure") from None
