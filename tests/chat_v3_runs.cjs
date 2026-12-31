const assert=require('node:assert/strict');
global.window={};
require('../public/static/chat-v3-runs.js');
const id='4c38ca4a-675a-a77b-1ac7-00caada153ba';
function frame(seq,text,kind='delta'){
 const p=kind==='done'?{status:text}:{text};
 return 'id: '+seq+'\nevent: '+kind+'\ndata: '+JSON.stringify({...p,run_id:id,seq})+'\n\n';
}
(async()=>{
 const chunks=[],p=new window.AiraChatV3Events(text=>chunks.push(text),id);
 for(let i=1;i<=17;i++)for(const c of frame(i,String(i)))p.push(c);
 p.push(frame(18,'incomplete').slice(0,30)); // socket interrupted mid-frame
 assert.throws(()=>p.finish(),/completion/);
 let calls=[];
 const fetchImpl=async(path,opts)=>{
  calls.push([path,opts]);
  // Replay the last acknowledged frame, then only missing events, split through
  // the encoded Gujarati and emoji code points on their UTF-8 boundaries.
  const bytes=new TextEncoder().encode(frame(17,'17')+frame(18,'ગુજરાતી 👋')+frame(19,'completed','done'));
  const stream=new ReadableStream({start(ctrl){for(const b of bytes)ctrl.enqueue(Uint8Array.of(b));ctrl.close();}});
  return new Response(stream,{headers:{'content-type':'text/event-stream'}});
 };
 assert.equal((await p.recover(1,{fetchImpl})).status,'completed');
 assert.equal(calls.length,1);assert(calls[0][0].endsWith('after=17'));
 assert.equal(calls[0][1].method,'GET');
 assert.equal(chunks.length,18);assert.equal(chunks[16],'17');
 assert.equal(chunks[17],'ગુજરાતી 👋');assert.equal(p.lastSeq,19);
 p.push(frame(19,'completed','done'));assert.equal(p.lastSeq,19);
 assert.throws(()=>p.push(frame(20,'late')),/terminal/);
 const gap=new window.AiraChatV3Events(()=>{},id);assert.throws(()=>gap.push(frame(2,'gap')),/missing/);
 const partial=[],q=new window.AiraChatV3Events(t=>partial.push(t),id);
 q.push(frame(1,'partial'));
 const gone=async()=>new Response('expired',{status:410});
 await assert.rejects(()=>q.recover(1,{fetchImpl:gone}),/no longer recoverable/);
 assert.equal(partial.join(''),'partial');
 await assert.rejects(()=>q.recover(1,{fetchImpl:gone}),/no longer recoverable/);
 let stopPath,stopMethod;
 const stopped=await window.AiraChatV3Runs.stop(id,1,async(path,opts)=>{
  stopPath=path;stopMethod=opts.method;return Response.json({ok:true,status:'cancelled'});
 });
 assert(stopPath.endsWith('/stop'));assert.equal(stopMethod,'POST');assert.equal(stopped.status,'cancelled');
 console.log('Chat V3 browser parser fixtures PASS: split UTF-8, replay 17→18 exactly once, gap/late events refused, recovery expired preserves partial, explicit stop.');
})().catch(e=>{console.error(e);process.exitCode=1;});
