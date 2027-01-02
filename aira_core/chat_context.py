"""Conservative selected-model context planning, independent of stored history."""
from .contracts import AIError

def positive_int(value):
    return value if type(value) is int and 0 < value <= 10_000_000 else None

def estimate_tokens(text):
    # Conservative byte ceiling plus explicit framing allowance. This is NOT
    # an exact tokenizer count; the provider's own context validation is final.
    return len(text.encode("utf-8")) + 32

def plan(system, messages, requested_output, model, keep_last=1):
    context = positive_int(model.get("context_length"))
    output = min(8192, requested_output, positive_int(model.get("max_completion_tokens")) or requested_output)
    copy = list(messages)
    if not context:
        return copy, output, 0
    # Reserve instructions, exact latest message and at least a useful answer.
    overhead = estimate_tokens(system) + 128
    costs = [estimate_tokens(item["content"]) for item in copy]
    required = sum(costs[-keep_last:])
    if not costs or overhead + required + min(output, 256) > context:
        raise AIError("This model's estimated context cannot fit the exact prompt and required prior text. Choose a larger-context model or explicitly split the request. Your original text was not shortened.")
    # Preserve the requested output allowance where context permits. Drop whole
    # oldest turns only, not chunks of the current user message.
    output = min(output, context - overhead - required)
    total = sum(costs) + overhead + output
    omitted = 0
    while len(copy) > keep_last and total > context:
        total -= costs.pop(0);copy.pop(0);omitted += 1
        while len(copy) > keep_last and copy[0]["role"] == "assistant":
            total -= costs.pop(0);copy.pop(0);omitted += 1
    return copy, output, omitted


def fitting_free_models(system, messages, requested_output, catalog, *, selected=None, keep_last=1):
    """Suggest explicitly verified free alternatives, never invoke or switch one.

    Model metadata is a cached catalog snapshot. Unknown context sizes or
    insufficient output capacity do not qualify. Only a conservative estimated
    fit is reported, not actual token counts or quality rankings.
    """
    candidates=[]
    for model_id,meta in catalog.items():
        if (model_id==selected or not isinstance(meta,dict) or
                not meta.get("enabled") or not meta.get("free") or
                not positive_int(meta.get("context_length"))):
            continue
        try:
            _,output,omitted=plan(system,messages,requested_output,meta,keep_last=keep_last)
        except AIError:
            continue
        # Do not show an alternative that preserves less than a useful answer.
        if output<min(requested_output,256):continue
        candidates.append((omitted,-output,model_id))
    return [{"id":mid,"estimated_omitted":omitted,"output_tokens":-neg_output}
            for omitted,neg_output,mid in sorted(candidates)[:3]]
