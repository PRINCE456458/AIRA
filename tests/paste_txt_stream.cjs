const assert=require("node:assert/strict");
global.window={};global.document={getElementById:()=>null};
require("../public/static/aira-large-context.js");
(async()=>{
 const {scanLargeFile,STREAM_MAX}=window.AiraLargeContext;
 const unit=new Uint8Array(1000000).fill(120),marker=new TextEncoder().encode("FINAL-90-CRORE");
 const tail=new Uint8Array(unit);tail.set(marker,tail.length-marker.length);
 let i=0;
 const file={name:"synthetic-90-crore.txt",size:STREAM_MAX,stream:()=>new ReadableStream({pull(controller){if(i>=900)return controller.close();controller.enqueue(++i===900?tail:unit)}})};
 const started=Date.now();const result=await scanLargeFile(file,"FINAL-90-CRORE");
 assert.equal(result.total,STREAM_MAX);assert.equal(result.matches,1);assert.equal(result.hits[0].position,STREAM_MAX-marker.length+1);assert(result.first.length<=50000);
 const excess={name:"synthetic-limit.txt",size:3600000001,stream:()=>{throw Error("must not read oversize file")}};
 await assert.rejects(()=>scanLargeFile(excess),/3.6 GB/);
 const first="x".repeat(49995)+"BOUNDARY";
 const cross=new File([first+"-CROSS-😀नमस्ते"],"unicode.txt");const got=await scanLargeFile(cross,"BOUNDARY-CROSS");
 assert.equal(got.matches,1);assert.equal(got.total,Array.from(first+"-CROSS-😀नमस्ते").length);assert.equal(got.hits[0].position,49996);
 console.log("90 crore synthetic stream and Unicode boundary passed",result.total,"characters;",Date.now()-started,"ms");
})().catch(e=>{console.error(e);process.exitCode=1});
