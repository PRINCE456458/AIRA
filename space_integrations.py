"""Optional one-shot Google Drive import and speech transcription."""
import hashlib
import hmac
import json
import os
import re
import secrets
from urllib.parse import urlencode, urlsplit

import requests
from flask import jsonify, redirect, request
import auth_google as google

CALLBACK='/auth/spaces/drive/callback'
COOKIE='aira_space_drive'


def drive_uri():
    uri=os.getenv('SPACE_DRIVE_REDIRECT_URI','').strip()
    parsed=urlsplit(uri)
    if (parsed.path==CALLBACK and parsed.scheme=='https' and parsed.netloc and not parsed.query
            and not parsed.fragment and google.client_id() and os.getenv('GOOGLE_CLIENT_SECRET')
            and len(google.session_secret())>=16):
        return uri
    return ''


def install(S):
    bp=S.bp
    check=S.check

    @bp.post('/api/spaces/<sid>/dictate')
    def dictate(sid):
        user=S.actor()
        with S.A.db() as c:
            space,_=S.load(c,sid,user)
            check(not space['archived'] and not space['trash'])
        key=os.getenv('ELEVENLABS_API_KEY','').strip()
        check(key,'Enable ElevenLabs speech to text or use browser dictation.',503)
        f=request.files.get('audio')
        types={'audio/webm':'webm','audio/ogg':'ogg','audio/mp4':'mp4','audio/wav':'wav'}
        check(f and f.mimetype in types,'Choose a supported audio recording.',400)
        raw=f.read(2000001)
        check(0<len(raw)<=2000000,'Recording must be under 2 MB.',413)
        check(not S.A.too_many('dictate:'+str(user[0]),15,3600),'Dictation limit reached.',429)
        try:
            r=requests.post('https://api.elevenlabs.io/v1/speech-to-text',
                headers={'xi-api-key':key},data={'model_id':'scribe_v2','tag_audio_events':'false'},
                files={'file':('voice.'+types[f.mimetype],raw,f.mimetype)},timeout=(4,25),allow_redirects=False)
            check(r.status_code==200,'Speech service failed. Check speech-to-text permission and credits.',502)
            text=S.text(r.json().get('text'),3000)
            check(text,'No speech detected. Try again.',422)
        except (requests.RequestException,ValueError,AttributeError):
            raise S.Problem('Speech service unavailable.',502)
        return jsonify(text=text)

    @bp.post('/api/spaces/<sid>/drive/connect')
    def connect(sid):
        user=S.actor()
        with S.A.db() as c:
            s,_=S.load(c,sid,user,'Editor')
            check(not s['archived'] and not s['trash'])
        uri=drive_uri()
        check(uri and urlsplit(uri).netloc==request.host,'Configure Google Drive and SPACE_DRIVE_REDIRECT_URI for this host.',503)
        d=S.data()
        m=re.fullmatch(r'https://(?:drive|docs)\.google\.com/(?:file|document|spreadsheets|presentation)/d/([a-zA-Z0-9_-]{5,180})(?:[/?#].*)?',S.text(d.get('url'),1200))
        check(m,'Paste a Google Drive file, Doc, Sheet or Slides link.',400)
        parent=S.text(d.get('parent'),20)
        S.move(s,{'id':''},parent)
        state=secrets.token_urlsafe(32)
        verifier=secrets.token_urlsafe(48)
        query=urlencode(dict(client_id=google.client_id(),redirect_uri=uri,response_type='code',
            scope='https://www.googleapis.com/auth/drive.readonly',access_type='online',
            code_challenge=google.b64e(hashlib.sha256(verifier.encode()).digest()),code_challenge_method='S256',
            state=state,prompt='select_account consent'))
        payload=[user[0],sid,parent,m.group(1),s['rev']]
        response=jsonify(url=google.GOOGLE_AUTH_URL+'?'+query)
        response.set_cookie(COOKIE,google.make_state_cookie(state,payload,verifier),
            max_age=google.STATE_SECONDS,path=CALLBACK,secure=True,httponly=True,samesite='Lax')
        return response

    @bp.get(CALLBACK)
    def callback():
        user=S.actor()
        saved=google.read_state_cookie(request.cookies.get(COOKIE,''))
        uri=drive_uri()
        check(uri and urlsplit(uri).netloc==request.host and saved and
              hmac.compare_digest(saved['s'].encode(),request.args.get('state','').encode()),'Import expired. Open Spaces and try again.',403)
        owner,sid,parent,key,rev=saved['n']
        check(user[0]==owner)
        def finish(status,item=''):
            resp=redirect('/spaces?'+urlencode(dict(space=sid,drive=status,item=item)))
            resp.delete_cookie(COOKIE,path=CALLBACK,secure=True,httponly=True,samesite='Lax')
            resp.headers['Referrer-Policy']='no-referrer'
            return resp
        if not request.args.get('code'):return finish('cancelled')
        try:
            with S.A.db() as c:
                s,_=S.load(c,sid,user,'Editor')
                check(s['rev']==rev and not s['trash'] and not s['archived'])
            token=requests.post(google.GOOGLE_TOKEN_URL,data=dict(client_id=google.client_id(),
                client_secret=os.environ['GOOGLE_CLIENT_SECRET'],redirect_uri=uri,code=request.args['code'],
                code_verifier=saved['v'],grant_type='authorization_code'),timeout=8,allow_redirects=False)
            check(token.status_code==200)
            headers={'Authorization':'Bearer '+token.json()['access_token']}
            url='https://www.googleapis.com/drive/v3/files/'+key
            meta=requests.get(url,params={'fields':'name,mimeType,size,capabilities(canDownload)','supportsAllDrives':'true'},
                headers=headers,timeout=7,allow_redirects=False)
            check(meta.status_code==200)
            info=meta.json()
            check(info['capabilities']['canDownload'] and int(info.get('size',0))<=2500000)
            name=S.text(info['name'],130)
            fmt={'application/vnd.google-apps.document':('text/plain','.txt'),
                 'application/vnd.google-apps.spreadsheet':('text/csv','.csv'),
                 'application/vnd.google-apps.presentation':('application/vnd.openxmlformats-officedocument.presentationml.presentation','.pptx')}.get(info['mimeType'])
            params={'alt':'media','supportsAllDrives':'true'}
            if fmt:
                url+='/export'
                params={'mimeType':fmt[0]}
                name+=fmt[1]
            with requests.get(url,params=params,headers=headers,stream=True,timeout=(4,15),allow_redirects=False) as r:
                check(r.status_code==200)
                raw=bytearray()
                for chunk in r.iter_content(32768):
                    raw.extend(chunk)
                    check(len(raw)<=2500000)
            with S.A.db() as c:
                s,_=S.load(c,sid,user,'Editor')
                check(s['rev']==rev and not s['trash'] and not s['archived'])
                x=S.store_upload(c,s,user,name,parent,bytes(raw))
            return finish('imported',x['id'])
        except (S.Problem,requests.RequestException,KeyError,ValueError,TypeError):
            return finish('failed')
