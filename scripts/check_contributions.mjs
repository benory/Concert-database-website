import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import handler, {fileType} from './contributions/worker.mjs';
globalThis.crypto ||= webcrypto;
const origin='https://concertsdatabase.org';
const env={ALLOWED_ORIGINS:origin,TURNSTILE_SECRET_KEY:'test-secret',CONTRIBUTION_MAILER_SECRET:'mailer-secret',CONTRIBUTION_MAILER_URL:'https://script.google.com/macros/s/TEST/exec'};
const fakeFiles=[['program.pdf',new Blob(['%PDF-1.4\nTest program'],{type:'application/pdf'})]];
function request(overrides={},files=fakeFiles,extra={}) {
 const data={program_name:'Concert program',program_date:'5 December 1925',archival_source:'Test archive, folder 1',source_url:'https://example.org/program',name:'Test Contributor',email:'test@example.org',submission_id:'aabbccdd-1122-4334-8556-aabbccddeeff','cf-turnstile-response':'test-token',...overrides};
 const body=new FormData();
 for (const [key,value] of Object.entries(data)) if(value!==null)body.set(key,value);
 for (const [name,blob] of files)body.append('files',blob,name);
 return new Request('https://worker.example/',{method:'POST',headers:{Origin:origin,...extra},body});
}
let verification={success:true,action:'concert-contribution',hostname:'concertsdatabase.org'};
let mailed=[];
globalThis.fetch=async (url,options)=>{
 if(url.includes('siteverify')) return Response.json(verification);
 const envelope=JSON.parse(options.body);
 const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(env.CONTRIBUTION_MAILER_SECRET),{name:'HMAC',hash:'SHA-256'},false,['verify']);
 const signature=Uint8Array.from(envelope.signature.match(/../g).map(byte=>parseInt(byte,16)));
 assert.ok(await crypto.subtle.verify('HMAC',key,signature,new TextEncoder().encode(envelope.payload)));
 mailed.push(JSON.parse(envelope.payload));
 return Response.json({ok:true});
};
assert.equal((await handler.fetch(request(),env)).status,200);
assert.equal(mailed.length,1);
assert.equal(mailed[0].files[0].type,'application/pdf');
assert.equal(Buffer.from(mailed[0].files[0].data,'base64').toString(),'%PDF-1.4\nTest program');
assert.equal(mailed[0].archival_source,'Test archive, folder 1');
for (const [fields,files] of [[{email:'invalid'},fakeFiles],[{name:' '},fakeFiles],[{source_url:'javascript:alert(1)'},fakeFiles],[{program_name:null},fakeFiles],[{},[]],[{},Array(6).fill(fakeFiles[0])],[{},[['program.jpg',new Blob(['<html>not an image</html>'])]]]]) {
 const response=await handler.fetch(request(fields,files),env);
 assert.equal(response.status,400,await response.text());
}
assert.equal(mailed.length,1,'Invalid submissions must not reach the mailer');
for (const invalid of [{success:false},{success:true,action:'concert-correction',hostname:'concertsdatabase.org'},{success:true,action:'concert-contribution',hostname:'other.example'}]) {
 verification=invalid;
 assert.equal((await handler.fetch(request(),env)).status,400);
}
assert.equal(mailed.length,1,'Failed Turnstile checks must not deliver submissions');
assert.equal((await handler.fetch(request({},fakeFiles,{Origin:'https://other.example'}),env)).status,403);
assert.equal((await handler.fetch(request(),{...env,CONTRIBUTION_MAILER_SECRET:''})).status,503);
assert.equal((await handler.fetch(new Request('https://worker.example/',{method:'OPTIONS',headers:{Origin:origin}}),env)).status,204);
assert.equal(fileType(Uint8Array.from([255,216,255,0])),'image/jpeg');
assert.equal(fileType(Uint8Array.from([137,80,78,71,13,10,26,10])),'image/png');
assert.equal(fileType(new TextEncoder().encode('RIFF0000WEBP')),'image/webp');
assert.equal(fileType(new TextEncoder().encode('<svg></svg>')),null);
console.log('Contributions passed: signed delivery, attachment integrity, required fields, file types/counts, allowed origins, and Turnstile action/hostname validation. No real submissions sent.');
