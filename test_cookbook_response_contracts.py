"""Pinned Cookbook-inspired response security and objective format/eval tests.

All provider responses are synthetic; Flask uses disposable SQLite only.
"""
import json
import tempfile
import time
import unittest
import uuid
from unittest.mock import MagicMock, patch

from aira_core.chat_v3_policy import check_strict, strict_contract
from aira_core.contracts import AIError, CompletionRefused, ExampleV1
from aira_core.response_format import load_strict_json
from ai_quality_eval import evaluate_answer, evaluate_evidence_traceability
import test_model_hub as fixture


def provider_response(parts, *, model=False):
    result=MagicMock(status_code=200,headers={"Content-Type":"text/event-stream"})
    frames=[]
    for part in parts:
        data={"choices":[part]}
        if model:data["model"]=fixture.FREE.removesuffix(":free")
        frames.append(("data: "+json.dumps(data,ensure_ascii=False)+"\n\n").encode())
    # The wire is chunked independently from individual content deltas.
    body=b"".join(frames)+b"data: [DONE]\n\n"
    result.iter_content.return_value=[body[i:i+19] for i in range(0,len(body),19)]
    return result


class VisibleResponse(unittest.TestCase):
    def test_channel_and_recipient_are_bound_across_deltas(self):
        resp=provider_response([
            {"delta":{"role":"assistant","channel":"analysis","content":"PRIVATE_ALPHA"}},
            {"delta":{"content":"PRIVATE_BETA"}},
            {"delta":{"channel":"commentary","recipient":"functions.example","content":"PRIVATE_TOOL"}},
            {"delta":{"content":"PRIVATE_TOOL_CONTINUED"}},
            {"delta":{"channel":"final","content":[{"type":"reasoning","text":"PRIVATE_GAMMA"},{"type":"thinking","text":"PRIVATE_DELTA"},{"type":"future-private","text":"PRIVATE_UNKNOWN"},{"type":"text","channel":"analysis","text":"PRIVATE_BLOCK"},{"type":"output_text","text":"नमस्ते "}]}},
            {"delta":{"content":"AIRA"},"finish_reason":"stop"},
        ])
        self.assertEqual("".join(e.text for e in ExampleV1().decode(resp)),"नमस्ते AIRA")

    def test_raw_control_rejected_at_every_split_point(self):
        for marker in ("<|start|>","<think>","<analysis>","<thinking>"):
            for split in range(1,len(marker)):
                with self.subTest(marker=marker,split=split):
                    resp=provider_response([{"delta":{"content":marker[:split]}},{"delta":{"content":marker[split:]+"PRIVATE_RAW"},"finish_reason":"stop"}])
                    result=[]
                    with self.assertRaises(AIError):
                        for event in ExampleV1().decode(resp):result.append(event.text)
                    self.assertEqual("".join(result),"")

    def test_public_angle_brackets_and_unicode_are_unchanged(self):
        resp=provider_response([{"delta":{"content":"a <"}},{"delta":{"content":" b — नमस्ते"}},{"delta":{"content":" <"},"finish_reason":"stop"}])
        self.assertEqual("".join(e.text for e in ExampleV1().decode(resp)),"a < b — नमस्ते <")

    def test_refusal_or_tool_call_cannot_be_completed_as_answer(self):
        for part, error in (({"delta":{"content":"PRIVATE_REFUSAL","refusal":"upstream details"},"finish_reason":"stop"},CompletionRefused),
                            ({"delta":{"content":"PRIVATE_TOOL","tool_calls":[{"id":"fixture"}]},"finish_reason":"tool_calls"},AIError)):
            with self.subTest(part=part):
                events=[]
                with self.assertRaises(error):
                    for e in ExampleV1().decode(provider_response([part])):events.append(e.text)
                self.assertFalse(any(events))


class StrictOutput(unittest.TestCase):
    def test_exact_multiple_key_names_and_root(self):
        prompt='Return JSON object only with exactly three keys: "summary", `count`, and enabled.'
        contract=strict_contract(prompt)
        self.assertEqual(contract["keys"],["summary","count","enabled"])
        good='{"summary":"नमस्ते","count":3,"enabled":true}'
        self.assertEqual(check_strict(good,contract),good)
        for value in ('{"summary":"ok","wrong":3,"enabled":true}', '["summary","count","enabled"]', '{"summary":"ok","count":3,"count":4,"enabled":true}'):
            with self.subTest(value=value),self.assertRaises(AIError):check_strict(value,contract)
        array=strict_contract('Return only a valid JSON array.')
        self.assertEqual(array["root"],"array")
        self.assertEqual(check_strict('[1,2,3]',array),'[1,2,3]')
        with self.assertRaises(AIError):check_strict('{}',array)

    def test_no_implicit_output_contract_from_examples(self):
        self.assertIsNone(strict_contract('Explain why returning only JSON is useful.'))
        self.assertIsNone(strict_contract('Explain this example:\n```python\n# Output only JSON\nprint(1)\n```'))
        self.assertIsNotNone(strict_contract('  Only JSON, please.'))

    def test_strict_parser_rejects_malformed_or_unbounded_values(self):
        for invalid in ('{"a":NaN}','{"a":Infinity}','{"a":1,"a":2}','{"a":"\\ud800"}','['*65+'0'+']'*65,'['+'0,'*50000+'0]'):
            with self.subTest(invalid=invalid[:25]),self.assertRaises(ValueError):load_strict_json(invalid)
        self.assertEqual(load_strict_json('{"a":"\\ud83d\\ude00"}'),{"a":"😀"})

    def test_evaluator_requires_actual_contract_and_complete_fences(self):
        prompt="Return JSON only with exactly three keys: a, b, and c."
        good=evaluate_answer(prompt,'{"a":1,"b":2,"c":3}')
        wrong=evaluate_answer(prompt,'{"a":1,"b":2,"d":3}')
        self.assertTrue(good["passed"]);self.assertFalse(wrong["passed"]);self.assertEqual(wrong["score"],0)
        for value in ('```json\n{"ok":true}', '{"ok":false,"ok":true}', '{"ok":NaN}'):
            self.assertFalse(evaluate_answer("Return JSON",value,expected_format="json")["checks"]["format"])
        self.assertFalse(evaluate_answer("Return code","```python\nprint(1)",expected_format="code")["checks"]["format"])
        self.assertTrue(evaluate_answer("Return code","```python\nprint(1)\n```",expected_format="code")["checks"]["format"])
        self.assertFalse(evaluate_answer("Return table","| A | B |\n|---|---|\n|only one|",expected_format="table")["checks"]["format"])
        self.assertTrue(evaluate_answer("Return table","| A | B |\n|---|---|\n|one|two|",expected_format="table")["checks"]["format"])
        result=evaluate_answer("Mention a for loop","Before loop",required_points=("for loop",),passing_score=0)
        self.assertFalse(result["passed"]);self.assertEqual(result["checks"]["required_points_covered"],0)

    def test_exact_quote_needs_cited_supplied_excerpt(self):
        sources=[{"id":"x","url":"https://example.invalid","excerpt":"The temperature remained stable."},{"id":"y","url":"https://example.invalid/other","excerpt":"The temperature changed."}]
        claim={"id":"1","text":"The report says the temperature remained stable.","quote":"The temperature remained stable."}
        self.assertTrue(evaluate_evidence_traceability([{**claim,"source_ids":["x"]}],sources)["passed"])
        wrong=evaluate_evidence_traceability([{**claim,"source_ids":["y"]}],sources)
        self.assertFalse(wrong["passed"])
        self.assertEqual(wrong["coverage_score"],0.0)
        self.assertIn("quote_not_in_cited_excerpt",[item["code"] for item in wrong["issues"]])


class RealChatBoundary(unittest.TestCase):
    def setUp(self):
        import app as a
        self.a=a
        directory=tempfile.TemporaryDirectory();self.addCleanup(directory.cleanup)
        hub=fixture.model_hub.ModelHub("fixture-key",get=MagicMock(return_value=fixture.cat_response([fixture.row(fixture.FREE)])))
        setup=patch.multiple(a.CFG,db_path=directory.name+"/test.db",turso_url="",turso_token="",preview_db_error=None,model_hub=hub)
        setup.start();self.addCleanup(setup.stop)
        a.init_db()
        with a.db() as db:
            db.execute("INSERT INTO users(id,email) VALUES(?,?)",(1,"cookbookfixture@example.invalid"))
            db.execute("INSERT INTO sessions VALUES(?,?,?)",(a.token_hash("fixture-token"),1,time.time()+600))
        self.client=a.app.test_client()
        self.headers={"Authorization":"Bearer fixture-token","X-Aira-Owner":"1","Accept":"text/event-stream"}

    def send(self, prompt, parts):
        from test_chat_v3_integration import frames
        data={"hub_model":fixture.FREE,"temporary":True,"messages":[{"role":"user","content":prompt}],"request_id":str(uuid.uuid4()),"search":False}
        resp=provider_response(parts,model=True)
        with patch.object(self.a.requests,"post",return_value=resp) as post:
            result=self.client.post("/api/chat",headers=self.headers,json=data)
            events=frames(result)
            self.assertEqual(result.status_code,200,events)
            post.assert_called_once()
            return result.get_data(as_text=True),events

    def test_real_route_discards_private_channels_and_checks_json_before_delivery(self):
        prompt="Return JSON only with exactly three keys: a, b, and c."
        raw,events=self.send(prompt,[{"delta":{"channel":"analysis","content":"PRIVATE_FIRST"}},{"delta":{"content":"PRIVATE_SECOND"}},{"delta":{"channel":"final","content":[{"type":"reasoning","text":"PRIVATE_BLOCK"},{"type":"output_text","text":'{"a":1,"b":2,"c":3}'}]},"finish_reason":"stop"}])
        self.assertNotIn("PRIVATE_",raw)
        self.assertEqual("".join(event[1]["text"] for event in events if event[0]=="delta"),'{"a":1,"b":2,"c":3}')
        self.assertEqual(events[-1][1]["status"],"completed")
        wrong,events=self.send(prompt,[{"delta":{"content":'{"a":1,"b":2,"wrong":3}'},"finish_reason":"stop"}])
        self.assertNotIn('"wrong"',wrong)
        self.assertFalse(any(e[0]=="delta" for e in events))
        self.assertEqual(events[-1][1]["status"],"failed")

    def test_real_route_raw_marker_failure_does_not_stream_private_text(self):
        raw,events=self.send("Answer briefly",[{"delta":{"content":"<"}},{"delta":{"content":"|start|>assistant PRIVATE_RAW"},"finish_reason":"stop"}])
        self.assertNotIn("PRIVATE_RAW",raw)
        self.assertFalse(any(e[0]=="delta" for e in events))
        self.assertEqual(events[-1][1]["status"],"failed")
