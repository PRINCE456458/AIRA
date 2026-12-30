import unittest
from unittest.mock import patch, Mock
import app as A


class DotVoice(unittest.TestCase):
    def setUp(self):
        self.client = A.app.test_client()

    def speak(self, text="Namaste"):
        return self.client.post("/api/dot/speak", json={"text":text})

    def test_guest(self):
        with patch.object(A,"current_user",return_value=None):
            self.assertEqual(self.speak().status_code,401)

    def test_provider(self):
        with patch.object(A,"current_user",return_value=(1,)), patch.object(A,"too_many",return_value=False) as limit, \
             patch.dict(A.os.environ,{"ELEVENLABS_API_KEY":"mock-secret","ELEVENLABS_VOICE_ID":"Voice123"}), \
             patch.object(A.requests,"post") as send:
            self.assertEqual(self.speak("a"*701).status_code,400)
            send.assert_not_called()
            send.return_value=Mock(status_code=200,headers={"Content-Type":"audio/mpeg"},content=b"audio")
            result=self.speak()
            self.assertEqual(result.data,b"audio")
            self.assertIn("no-store",result.headers["Cache-Control"])
            self.assertEqual(send.call_args.kwargs["headers"]["xi-api-key"],"mock-secret")
            self.assertEqual(send.call_args.kwargs["json"]["text"],"Namaste")
            self.assertNotIn(b"mock-secret",self.client.get("/api/config").data)
            send.return_value=Mock(status_code=403)
            self.assertEqual(self.speak().status_code,502)
            limit.return_value=True
            self.assertEqual(self.speak().status_code,429)

    def test_unconfigured(self):
        with patch.object(A,"current_user",return_value=(1,)),patch.dict(A.os.environ,{"ELEVENLABS_API_KEY":""}):
            self.assertEqual(self.speak().status_code,503)

    def test_existing_vercel_voice(self):
        legacy = "a1"*10
        with patch.dict(A.os.environ, ELEVENLABS_API_KEY="mock-secret",
                        ELEVENLABS_VOICE_ID="", ELEVLABS_VOICE_LABS=legacy):
            self.assertEqual(A.dot_voice_config(), ("mock-secret",legacy))
            A.os.environ["ELEVENLABS_VOICE_ID"]="Voice123"
            self.assertEqual(A.dot_voice_config()[1],"Voice123")
            A.os.environ["ELEVENLABS_VOICE_ID"]=""
            for bad in ("sk_private_key_value","https://bad.test", "a"*64,""):
                A.os.environ["ELEVLABS_VOICE_LABS"]=bad
                self.assertIsNone(A.dot_voice_config())
            A.os.environ["ELEVLABS_VOICE_LABS"]=legacy
            A.os.environ["ELEVENLABS_API_KEY"]=legacy
            self.assertIsNone(A.dot_voice_config())

    def test_listen(self):
        from io import BytesIO
        def turn(payload=b"\x1aE\xdf\xa3webm test", mime="audio/webm"):
            return self.client.post("/api/dot/listen", data={"audio":(BytesIO(payload),"clip.webm",mime)})
        with patch.object(A,"current_user",return_value=None):
            self.assertEqual(turn().status_code,401)
        with patch.object(A,"current_user",return_value=(1,)), patch.object(A,"too_many",return_value=False) as limit, \
             patch.dict(A.os.environ,ELEVENLABS_API_KEY="mock-key"), patch.object(A.requests,"post") as post:
            self.assertEqual(turn(mime="text/plain").status_code,400)
            self.assertEqual(turn(b"").status_code,413)
            post.assert_not_called()
            post.return_value=Mock(status_code=200)
            post.return_value.json.return_value={"text":" Namaste DOT "}
            result=turn()
            self.assertEqual(result.json,{"text":"Namaste DOT"})
            self.assertIn("no-store",result.headers["Cache-Control"])
            self.assertEqual(post.call_args.kwargs["files"]["file"][1],b"\x1aE\xdf\xa3webm test")
            post.return_value.json.return_value={"text":" "}
            self.assertEqual(turn().status_code,422)
            post.return_value=Mock(status_code=403)
            self.assertEqual(turn().status_code,502)
            limit.return_value=True
            self.assertEqual(turn().status_code,429)
