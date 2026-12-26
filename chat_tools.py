"""Read-only tools. Only numbers and arithmetic expressions cross this boundary."""
import ast
import json
import math
import operator
import re
import statistics
import time

OPS = {ast.Add:operator.add, ast.Sub:operator.sub, ast.Mult:operator.mul,
       ast.Div:operator.truediv, ast.Mod:operator.mod, ast.Pow:operator.pow}


def number(x):
    if type(x) not in (float,int) or abs(x)>1e30 or not math.isfinite(x):
        raise ValueError("Out of range")
    return x


def calculate(expression,deadline):
    if not isinstance(expression,str) or not re.fullmatch(r'[0-9 +*/.()%-]{1,160}',expression):
        raise ValueError("Invalid expression")
    def visit(n):
        if time.monotonic()>deadline:
            raise TimeoutError()
        if isinstance(n,ast.Constant):
            return number(n.value)
        if isinstance(n,ast.UnaryOp) and isinstance(n.op,(ast.USub,ast.UAdd)):
            return (-1 if isinstance(n.op,ast.USub) else 1)*visit(n.operand)
        if isinstance(n,ast.BinOp) and type(n.op) in OPS:
            left,right = visit(n.left),visit(n.right)
            if isinstance(n.op,ast.Pow) and (abs(right)>20 or int(right)!=right):
                raise ValueError("Exponent out of range")
            return number(OPS[type(n.op)](left,right))
        raise ValueError("Unsupported arithmetic")
    return {'result':visit(ast.parse(expression.strip(),mode='eval').body)}


def summarize(values,deadline):
    if not isinstance(values,list) or not 1<=len(values)<=100:
        raise ValueError("Expected up to 100 values")
    values = [number(v) for v in values]
    if time.monotonic()>deadline:
        raise TimeoutError()
    return dict(count=len(values),minimum=min(values),maximum=max(values),
                mean=statistics.mean(values),median=statistics.median(values),total=sum(values))


REGISTRY = {
    'calculator':dict(description='Basic arithmetic using + - / * % ** and parentheses',
                      input={'type':'string','maxLength':160},output=['result'],
                      permission='read-only',timeout_ms=100,run=calculate),
    'statistics':dict(description='Summary statistics for a small list of numbers',
                      input={'type':'array','items':{'type':'number'},'maxItems':100},
                      output=['count','minimum','maximum','mean','median','total'],
                      permission='read-only',timeout_ms=100,run=summarize)
}
PLANNER = ('Select tools for the user question. Return only a JSON array of up to 3 calls, '
           'each with keys "name" and "input". Example [{"name":"calculator","input":"18*7"}]. '
           'Use [] if no tools apply. Do not invent missing data. Available tools: '+
           json.dumps({k:{f:v for f,v in info.items() if f!='run'} for k,info in REGISTRY.items()}))


def execute(raw,log):
    if len(raw)>4096:
        raise ValueError("Plan too long")
    calls=json.loads(raw.strip().removeprefix('```json').removesuffix('```').strip())
    if not isinstance(calls,list) or len(calls)>3:
        raise ValueError("Invalid tool plan")
    results=[]
    for call in calls:
        name=call.get('name') if isinstance(call,dict) else None
        if not isinstance(name,str) or name not in REGISTRY:
            raise ValueError("Unknown tool")
        spec=REGISTRY[name]
        started=time.monotonic()
        deadline=started+spec['timeout_ms']/1000
        ok=False
        try:
            arg=call.get('input')
            out=spec['run'](arg,deadline)
            if time.monotonic()>deadline or set(out)!=set(spec['output']):
                raise ValueError("Invalid result")
            for value in out.values():
                number(value)
            results.append(dict(tool=name,input=arg,output=out))
            ok=True
        finally:
            log('info','chat_tool',tool=name,success=ok,elapsed_ms=round(1000*(time.monotonic()-started)))
    return results
