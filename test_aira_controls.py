"""Offline tests for the local AIRA integration. No device calls or network."""
import unittest
from types import SimpleNamespace
from unittest.mock import patch
import aira_controls as controls
import aira_local as local


class ControlTests(unittest.TestCase):
    def test_every_phone_action_is_fixed(self):
        for action in controls.GROUPS["Phone"]:
            args = controls.phone_args(action)
            self.assertIn(args[0], ("am", "input"))
            self.assertTrue(all(isinstance(x, str) for x in args))

    def test_unknown_commands_are_rejected(self):
        for target, action in (("Laptop","cmd"),("Phone","home; reboot"),("Remote","back")):
            with self.assertRaises(ValueError):
                controls.perform(target,action)

    @patch.object(controls,"os",SimpleNamespace(name="nt"))
    @patch.object(controls,"adb_path",return_value="adb.exe")
    @patch.object(controls,"approve",return_value=False)
    @patch.object(controls.subprocess,"run")
    @patch.object(controls.subprocess,"Popen")
    def test_cancel_does_nothing(self,popen,run,approve,path):
        for target, action in (("Phone","home"), ("Laptop","notepad")):
            self.assertIn("Cancelled",controls.perform(target,action))
        popen.assert_not_called()
        run.assert_not_called()

    @patch.object(controls,"os",SimpleNamespace(name="nt"))
    @patch.object(controls,"adb_path",return_value="adb.exe")
    @patch.object(controls,"approve",return_value=True)
    @patch.object(controls.subprocess,"run")
    def test_usb_only(self,run,approve,path):
        run.return_value=SimpleNamespace(returncode=0,stdout=b"",stderr=b"")
        controls.perform("Phone","home")
        self.assertEqual(run.call_args.args[0],["adb.exe","-d","shell","input","keyevent","KEYCODE_HOME"])
        self.assertFalse(run.call_args.kwargs["shell"])
        run.return_value.returncode=1
        with self.assertRaises(ValueError):
            controls.perform("Phone","volume up")
        self.assertFalse(controls.LOCK.locked())

    def test_reject_untrusted_origin(self):
        r=SimpleNamespace(remote_addr="127.0.0.1",host=local.HOST,is_json=True,headers={"Origin":local.ORIGIN})
        self.assertTrue(local.trusted(r))
        for name,value in (("remote_addr","192.168.1.1"),("host","example.com"),("headers",{}),
                           ("headers",{"Origin":"https://example.com"}),("is_json",False)):
            self.assertFalse(local.trusted(SimpleNamespace(**{**vars(r),name:value})))

    @patch.object(local,"local_request")
    def test_fixed_report_endpoints(self,send):
        send.return_value={"nested":[{"api_key":"DO NOT SHOW","total_tokens":123}]}
        for name,path in local.REPORTS.items():
            self.assertEqual(local.extension({"op":name}),{"nested":[{"total_tokens":123}]})
            send.assert_called_with(path)
        send.reset_mock()
        for op in ("/custom","shell","http://example.com"):
            with self.assertRaises(ValueError):
                local.extension({"op":op,"text":"q"})
        send.assert_not_called()

    @patch.object(local,"local_request")
    def test_schedule(self,send):
        for bad in ("26:00","08:65","* * * * *",None):
            with self.assertRaises(ValueError):
                local.extension({"op":"schedule","enabled":True,"time":bad})
        send.assert_not_called()
        local.extension({"op":"schedule","enabled":True,"time":"08:15"})
        send.assert_called_once_with("/api/digest/schedule",{"enabled":True,"cron":"15 8 * * *"})

    @patch.object(local,"local_request")
    def test_recall(self,send):
        send.return_value={"results":[{"content":"example","metadata":{"secret":"hidden"}}]}
        self.assertEqual(local.extension({"op":"recall","text":"query"}),["example"])
        send.assert_called_once_with("/v1/memory/search",{"query":"query","top_k":5})


    @patch.object(local, "HTTPConnection")
    def test_streamed_research(self,connect):
        response=connect.return_value.getresponse.return_value
        response.status=200
        response.read.return_value=b'data: {"type":"synthesis","text":"Result"}\n\ndata: {"type":"done","sources":["example"]}\n\n'
        self.assertEqual(local.extension({"op":"research","text":"test"}),{"answer":"Result","sources":["example"]})
        response.read.return_value=b'data: {"type":"synthesis","text":"partial"}\n\n'
        with self.assertRaises(ValueError):
            local.extension({"op":"research","text":"test"})

    @patch.object(local, "HTTPConnection")
    def test_speech_upload(self,connect):
        response=connect.return_value.getresponse.return_value
        response.status=200
        response.read.return_value=b'{"text":"hello"}'
        clip=b"RIFF....WAVEdata"
        payload={"op":"transcribe","wav":local.base64.b64encode(clip).decode()}
        self.assertEqual(local.extension(payload),"hello")
        method,path,body,headers=connect.return_value.request.call_args.args
        self.assertEqual(path,"/v1/speech/transcribe")
        self.assertIn(b'filename="clip.wav"\r\n',body)
        self.assertIn(clip,body)
        self.assertIn('multipart/form-data',headers["Content-Type"])
        with self.assertRaises(ValueError):
            local.extension({"op":"transcribe","wav":"bad"})


if __name__=="__main__":
    unittest.main()
