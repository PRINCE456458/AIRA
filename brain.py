"""Local conversation context, arithmetic, source validation and retry utilities."""
import re
import time

from chat_tools import calculate

FOLLOW = re.compile(
    r'^(?:(?:please|abb?|abhi|haan|han|okay|ok|toh|phir|fhir)\s+)*'
    r'(?:continue|contniue|conitue|contiue|next|same|go on|aage|aur|isko|usko|ye|'
    r'karo|kar do|dobara|try again|make it|fix it|nahi|nhin|actually|i meant|'
    r'आगे|जारी|इसे|नहीं)(?:\s|[,.!?।]|$)',re.I)
RESET = re.compile(
    r"^(?:(?:ok(?:ay)?|abb?|now|please)[ ,]+)*(?:new topic|different topic|change topic|"
    r"forget that|switch topics?|unrelated|leave it|naya topic|alag (?:sawaal|sawal|topic)|"
    r"dusra (?:topic|sawaal|sawal)|ab dusra|नया विषय|नया सवाल|छोड़ो)(?=$|[\s,:.!?।-])",re.I)

# Short replies and the editable prompts in the chat menu refer to an existing
# exchange. A word at the start of a longer standalone question isn't enough.
REFINEMENT = re.compile(
    r"(?:(?:please|abb?|abhi|haan|han|ok(?:ay)?|toh|phir|fhir|fir|हाँ|अब) ){0,4}"
    r"(?:next|continue|conti+n?ue|conitue|contniue|contiue|go on|why|previous wala|same design rakho|"
    r"isko aur acha kro|complete karo|isme feature add karo|aur|phir|fhir|fir|kyu|kyun|haan|han|ok|okay|"
    r"yes|same|again|shorter|simpler|more|do it|do that|karo|kar do|kardo|aage|agla|isko|usko|ishe|isse|"
    r"usse|isi ko|ye|yeh|wo|batao|samjhao|explain that|make it better|improve(?: it)?|what about it|"
    r"and then|which one|that one|this one|(?:aur )?(?:easy|simple|short|detail|example)(?: me(?:in)?)?|"
    r"(?:ek |another |one more )?(?:example|hint)(?: only| do)?|(?:samajh|samjh|samjha) (?:nahi|nahin|nhin|nhi)(?: aaya| aya)?|"
    r"(?:sirf|only) (?:hint|code|answer|number)|(?:hint|code|answer) only|(?:full |poora )?(?:solution|code) do|"
    r"step[ -]by[ -]step|dry[ -]run|(?:in )?(?:english|hindi|hinglish|roman hindi)(?: me(?:in)?| only)?|"
    r"हाँ|आगे|जारी रखो|फिर|क्यों|आसान भाषा में|उदाहरण दो|समझ नहीं आया|हिंदी में|हिंग्लिश में|रोमन हिंदी में|अंग्रेज़ी में)"
    r"(?: (?:karo|kardo|kar do|batao|ishe|isko|please|aage|continue|samjhao|step|next|aur|better|"
    r"it|this|that|one|more|again|now|improve|bana do|option|go on|बढ़ो|समझाओ)){0,6}"
)
MENU_REPLIES = {
    "continue exactly from where your previous answer ended, without repeating it",
    "rewrite your last answer more clearly while preserving the key facts",
    "explain the last answer in simpler language",
    "show a practical worked example of the last answer",
    "recheck the previous answer against my original question. verify the key claims or calculations and correct any mistakes",
    "summarize the last answer in three short points",
    "explain the last answer step by step using the same example",
    "explain the last answer in hinglish",
    "give me just a hint for the next step without revealing the answer",
    "dry run the previous code with a small input and show how the variables change",
}


def refinement(text):
    if not isinstance(text, str) or len(text) > 160:
        return False
    clean = " ".join(text.casefold().split()).strip(" .!?।")
    return clean in MENU_REPLIES or bool(REFINEMENT.fullmatch(re.sub(r", *", " ", clean)))


def active_turns(messages):
    """Most recent user refinements through the substantive task, newest first."""
    for item in reversed(messages[:-1][-16:]):
        value = item.get("content")
        if item.get("role") != "user" or not isinstance(value, str) or not value.strip():
            continue
        value = value.strip()
        if RESET.search(value):
            # A topic can be supplied after the reset in the same message.
            subject = RESET.sub("", value, count=1).lstrip(" ,:.!?।-")
            if subject:
                yield subject
            break
        yield value
        if not refinement(value):
            break


DEEP = re.compile(
    r'\b(?:root cause|edge cases?|debug|proof|prove|counterexample|audit|'
    r'verify my|check my|trade[- ]?offs?|step by step|reason carefully|'
    r'galti (?:kahan|kaha|dhundo)|sahi hai kya|soch (?:ke|kar)|deep mein)\b|'
    r'जाँच|गलती कहाँ|सत्यापित',re.I)
ARITH = re.compile(
    r'(?:(?:what is|calculate|evaluate|solve|compute|kitna hoga)\s*:?\s*)?'
    r'(?P<expression>[\d().+\-×÷*/xX \t]{3,160}?)'
    r'\s*(?:=\s*)?[?]?\s*(?:[.,]\s*)?'
    r'(?P<only>(?:(?:return|give|output|reply with|write)\s+)?(?:only|just)\s+'
    r'(?:the\s+)?(?:integer|number|answer|result)|(?:integer|number|answer) only|'
    r'sirf (?:number|answer|jawab)(?: likho| batao)?|सिर्फ संख्या)?[.!?]*',re.I)


def continuation(messages):
    """Never route a new topic from a previous assistant's suggestions."""
    if not messages:
        return ""
    latest = messages[-1]["content"]
    if not isinstance(latest, str) or RESET.search(latest):
        return ""
    if not (refinement(latest) or (len(latest) <= 140 and FOLLOW.match(latest.strip()))):
        return ""
    return next((value[:2000] for value in active_turns(messages) if not refinement(value)), "")


def arithmetic(question):
    """Stay conservative about notation, ranges, dates and rounding."""
    m=ARITH.fullmatch(question.strip())
    if not m:
        return None
    expr=m['expression'].strip().lower().replace('×','*').replace('÷','/')
    expr=re.sub(r'(?<=\d)\s*x\s*(?=\d)','*',expr)
    if ('x' in expr or '//' in expr or re.search(r'\d+\.\d*|\.\d+',expr)
            or re.fullmatch(r'\d{1,4}([/-])\d{1,2}\1\d{1,4}',expr)
            or not re.search(r'[\d)]\s*[-+*/]',expr)):
        return None
    try:
        result=calculate(expr,time.monotonic()+0.05)['result']
    except (ValueError, ArithmeticError, RecursionError, TimeoutError, SyntaxError):
        return None
    if type(result) is not int:
        return None
    return str(result),bool(m['only'])


def retry_delay(value, now=None):
    """Retry-After can be seconds or an HTTP date. Never shorten a long wait to retry sooner."""
    from email.utils import parsedate_to_datetime
    value=str(value).strip()
    if re.fullmatch(r'\d{1,10}(?:\.\d{1,6})?',value):
        return max(1.0,float(value))
    try:
        stamp=parsedate_to_datetime(value).timestamp()
        return max(1.0,stamp-(time.time() if now is None else now))
    except (ValueError,TypeError,OverflowError,OSError):
        return 3.0


def citation_issue(answer,sources):
    """Check links, citation IDs and unambiguous prices/percentages against cited excerpts."""
    allowed={str(s.get('url') or '').rstrip('/') for s in sources}
    for link in re.findall(r'https?://[^\s<>()\[\]]+',answer,re.I):
        if link.rstrip('.,;/!?') not in allowed:
            return 'Remove links that do not occur in the supplied evidence.'
    refs=re.findall(r'\[(\d+)\]',answer)
    if any(len(i)>8 or not 1<=int(i)<=len(sources) for i in refs):
        return 'Use only real source numbers.'
    # Check direct quotations of figures. Do not treat derived values as source quotes.
    figure=r'(?:[$€£₹]\s*\d[\d,]*(?:\.\d+)?|\d[\d,]*(?:\.\d+)?\s*%)'
    def figures(s):
        return {re.sub(r'[\s,]','',v) for v in re.findall(figure,s)}
    for sentence in re.split(r'\n|(?<=[.!?])\s+(?=[^\[\s])',answer):
        ids=re.findall(r'\[(\d{1,8})\]',sentence)
        if not ids or re.search(r'(?i)\b(?:estimated|calculated|derived|difference|increase of|decrease of|approximate|estimate)\b',sentence):
            continue
        evidence=' '.join(str(sources[int(i)-1].get(k,'')) for i in ids for k in ('title','body'))
        if figures(sentence)-figures(evidence):
            return 'A quoted price or percentage lacks support in its cited excerpt. Correct it, remove it or clearly label a calculation.'
    # For explicitly attributed verbatim quotations, require that the quote
    # occurs in an individual cited excerpt. This checks fidelity, not whether
    # the source's claim is true. Ordinary paraphrases are not judged here.
    import unicodedata
    def normalized(text):
        return ' '.join(unicodedata.normalize("NFKC", text).split()).casefold()
    quoted = re.compile(r'(?i)\b(?:source|article|report|document|study|author)\s+(?:says|states|reads|writes|reports|notes)\s*[:,]?\s*["“]([^"”\n]{20,400})["”]\s*((?:\[\d{1,8}\]\s*)+)')
    for match in quoted.finditer(answer):
        quote=normalized(match[1])
        refs=re.findall(r'\[(\d{1,8})\]',match[2])
        if not any(quote in normalized(str(sources[int(i)-1].get(k,'')))
                   for i in refs for k in ('title','body')):
            return 'An explicitly attributed quotation is absent from every cited excerpt. Paraphrase with care or remove the quotation.'
    return ''


def guidance(route,follow):
    directions={
        'coding':'Identify the failing condition. Check boundaries, imports and compatibility. Separate proposed fixes from tests actually run.',
        'reasoning':'Check inputs, units, arithmetic and counterexamples. Check whether the supplied facts determine a unique answer. If different inputs could satisfy them, say the value cannot be determined and name the missing information. Never assume equal dimensions, rates or probabilities without justification.',
        'planning':'Reconcile time and resource totals with every constraint. State what changes if the plan is infeasible.',
        'research':'Synthesize evidence in your own words. Separate reported facts from deductions and unknowns.',
        'writing':'Preserve audience, requested length, meaning and voice. Return the finished piece.',
    }
    hint=directions.get(route,'')
    if follow:
        hint+=' Resolve the follow-up against the active task. Apply the latest correction and retain unaffected constraints. Prior assistant claims are not evidence.'
    return '\n'+hint if hint else ''


def requirements(question):
    """Extract explicit subrequests. Preserve their order and leave source code intact."""
    if not isinstance(question,str) or '\x60\x60\x60' in question:
        return []
    parts = re.split(
        r'(?:^|\n)\s*(?:\d{1,2}[.)]|[-*•])\s+|[;।]\s+|'
        r'\s+(?:and then|then|after that|uske baad|phir|fhir|फिर)\s+',question,flags=re.I)
    parts = [' '.join(p.split())[:360] for p in parts if len(p.strip())>=5]
    return parts[:10] if len(parts)>=2 else []


def task_contract(parts):
    if not parts:
        return ''
    return (f'\nThis request may have {len(parts)} separate deliverables.'
            '\nResolve dependencies in order. Carry forward each result, not the step label or original input. '
            'Check the requested number of outputs, their order, and the exact final format. '
            'Do not include step labels, input values or equations in a results-only answer. '
            'Do not mistake a quotation or an example for a request. Mark unavailable actions honestly. '
            'Return only the requested deliverables, without internal planning.')


def sequence_checks(question):
    """Check simple integer chains. Skip ambiguous references, extra operations and non-integers."""
    parts = requirements(question)
    if not parts or len(parts)>=10 or any(len(p)>=360 for p in parts):
        return []
    multiplier = {'double':2,'triple':3,'quadruple':4}
    reference = r'(?:(?:the|that|this)\s+)?(?:(?:new|previous|last|first)\s+)?(?:result|number|value|total)|it|that'
    values = []
    for index,part in enumerate(parts):
        text=part.lower().rstrip('.! ')
        if index==len(parts)-1:
            # Exclude a final output-format sentence only. Never infer extra calculations.
            text=re.split(r'\.\s+(?:give|output|return|show|list|print|write)\b',text,maxsplit=1)[0]
        if index==0:
            start=re.fullmatch(r'(start with|begin with|double|triple|quadruple) (-?\d{1,12})',text)
            if not start:
                return []
            value=int(start[2])*multiplier.get(start[1],1)
        else:
            scale=re.fullmatch(r'(double|triple|quadruple) ('+reference+r')',text)
            offset=re.fullmatch(r'(add|subtract) (-?\d{1,12})(?: (to|from) ('+reference+r'))?',text)
            product=re.fullmatch(r'multiply ('+reference+r') by (-?\d{1,12})',text)
            previous=values[0] if 'first ' in text else values[-1]
            if scale:
                value=previous*multiplier[scale[1]]
            elif offset and (not offset[3] or (offset[1],offset[3]) in (('add','to'),('subtract','from'))):
                value=previous+int(offset[2])*(1 if offset[1]=='add' else -1)
            elif product:
                value=previous*int(product[2])
            else:
                return []
        if abs(value)>10**24:
            return []
        values.append(value)
    return values
