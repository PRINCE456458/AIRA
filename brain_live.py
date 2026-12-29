"""Retained evaluation helper. Live two-provider probes are retired."""
import re


def acknowledges_missing(s):
    # Require both uncertainty and a concrete mathematical reason.
    negative=re.search(r"\b(?:not|cannot|can['’]t|isn['’]t|doesn['’]t|need\w*|insufficient|underdetermined|depends|unknown|without|requires?|different|many|multiple|impossible|no unique|more information)\b",s)
    reason=re.search(r'\b(?:area|lengths?|widths?|sides?|dimensions?|ratios?|rectangles?|aspect)\b',s)
    return negative and reason and not re.search(r'\b(?:the |exact )?perimeter (?:is|equals) \d+\b',s)
