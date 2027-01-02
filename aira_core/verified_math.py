"""Exact, bounded arithmetic evidence for explicit text-only calculator requests.

No model, network, eval, or rounding through binary floats. Ambiguous requests,
non-arithmetic text, and unbounded expressions are deliberately left to chat.
"""
import ast
import re
import operator
from fractions import Fraction

# A natural-language prefix is mandatory for otherwise ambiguous date-like
# divisions. The suffix must be an explicit output contract to bypass the model.
_PATTERN = re.compile(
    r"(?:(?P<prefix>calculate|compute|evaluate|what is|solve|गणना करें|कितना होगा)\s*:?\s*)?"
    r"(?P<expr>[0-9().+\-−×÷*/xX \t]{3,160}?)"
    r"\s*(?:=\s*)?\??\s*[.,]?\s*"
    r"(?P<only>(?:(?:return|give|output|reply with|write)\s+)?(?:only|just)\s+(?:the\s+)?"
    r"(?:integer|number|answer|result|exact fraction|fraction)|(?:integer|number|answer|fraction) only|"
    r"sirf (?:number|answer|jawab)(?: likho| batao)?|सिर्फ संख्या)?[.!?।]*",
    re.I,
)
_OPERATORS = {ast.Add:operator.add,ast.Sub:operator.sub,ast.Mult:operator.mul,ast.Div:operator.truediv}

def _value(expression):
    tree=ast.parse(expression,mode="eval")
    def bounded(number):
        if max(number.numerator.bit_length(),number.denominator.bit_length())>128:
            raise ValueError("arithmetic bound")
        return number
    def visit(node, depth=0):
        if depth>24:raise ValueError("expression depth")
        if isinstance(node,ast.Constant) and type(node.value) in (int,float):
            token=ast.get_source_segment(expression,node)
            if not token or not re.fullmatch(r"(?:[0-9]{1,30}(?:\.[0-9]{1,24})?|\.[0-9]{1,24})",token):
                raise ValueError("invalid literal")
            return bounded(Fraction(token))
        if isinstance(node,ast.UnaryOp) and isinstance(node.op,(ast.UAdd,ast.USub)):
            return bounded(visit(node.operand,depth+1)*(-1 if isinstance(node.op,ast.USub) else 1))
        if isinstance(node,ast.BinOp):
            left,right=visit(node.left,depth+1),visit(node.right,depth+1)
            if type(node.op) in _OPERATORS:return bounded(_OPERATORS[type(node.op)](left,right))
            if isinstance(node.op,ast.Pow) and right.denominator==1 and 0<=right<=20:
                return bounded(left**right.numerator)
        raise ValueError("unsupported arithmetic")
    return visit(tree.body)

def _decimal(value):
    denominator=value.denominator
    twos=fives=0
    while denominator%2==0:denominator//=2;twos+=1
    while denominator%5==0:denominator//=5;fives+=1
    if denominator!=1:return None
    places=max(twos,fives)
    if places>30:return None
    scaled=abs(value.numerator)*2**(places-twos)*5**(places-fives)
    digits=str(scaled).zfill(places+1)
    out=digits[:-places]+"."+digits[-places:] if places else digits
    return ("-" if value<0 else "")+out

def exact_arithmetic(question):
    if not isinstance(question,str) or len(question)>300:return None
    match=_PATTERN.fullmatch(question.strip())
    if not match:return None
    expression=match["expr"].strip().replace("−","-").replace("×","*").replace("÷","/")
    expression=re.sub(r"(?<=\d)\s*[xX]\s*(?=\d)","*",expression)
    if not re.search(r"[\d)]\s*[-+*/]",expression) or "//" in expression:return None
    if re.fullmatch(r"\d{1,4}([/-])\d{1,2}\1\d{1,4}",expression):return None
    # A bare simple slash or minus expression without explicit request may be a date/range.
    if not match["prefix"] and not match["only"] and re.fullmatch(r"\d+\s*[-/]\s*\d+",expression):return None
    try:value=_value(expression)
    except (ArithmeticError,SyntaxError,ValueError,RecursionError):return None
    only=(match["only"] or "").casefold()
    if "integer" in only and value.denominator!=1:return None
    if "fraction" in only:return str(value),True
    decimal=_decimal(value)
    if decimal is not None:return decimal,bool(only)
    # Nonterminating decimal: pass the exact fraction as evidence, not a
    # fabricated rounded decimal or a silently changed number-only format.
    return str(value),False
