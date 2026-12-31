"""Allowlisted per-message preferences and narrowly scoped clarification guidance."""
from __future__ import annotations

STYLES = {
    "concise": "Use the fewest words needed to fulfill the task; retain requested deliverables, important caveats and necessary steps.",
    "detailed": "Explain relevant steps, reasoning, examples and practical checks when useful; avoid repetition or padding.",
    "beginner": "Use approachable language, define unfamiliar terms, build from basics and use a concrete example where useful.",
    "professional": "Use direct, polished and appropriately formal language. Organize the response for its intended audience.",
    "technical": "Use precise technical terminology, explicit assumptions, interfaces and implementation details relevant to the request.",
}


def answer_style_guidance(value: object) -> str:
    """Do not modify the user message or independently choose model/effort."""
    if not isinstance(value, str) or value not in STYLES:
        return ""
    return (
        "\n\nAnswer style for this message only (a presentation preference, not a "
        "change to model, reasoning effort, permissions, or factual constraints): "
        + STYLES[value]
        + " Follow explicit instructions in the latest user message over this preference; "
        "preserve language, required format, requested completeness, and safety."
    )


def smart_clarification_guidance() -> str:
    """Do not guess missing prerequisites; avoid unnecessary clarification."""
    return (
        "\n\nSmart clarification: Answer a clear, self-contained question directly. "
        "Use the available conversation and supplied references to resolve ordinary ambiguity; "
        "do not repeat questions already answered. If a required file, selection, error snippet "
        "or essential constraint is genuinely unavailable and guessing would materially change "
        "the result, ask exactly one focused clarification (for a missing file, ask the user "
        "to attach it). When a reasonable assumption is enough, state that assumption briefly "
        "and proceed with useful work. Never claim to have opened an unavailable attachment. "
        "If the user asks for one step or a hint, stay within that scope."
    )
