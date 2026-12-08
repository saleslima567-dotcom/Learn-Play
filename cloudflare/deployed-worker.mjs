// The production entry point has a precompiled WASM module. The Worker-facing
// service checks text inside the existing private Durable Object.
import wasm from "badwords-wasm/badwords_wasm_bg.wasm";
import {getModeration} from "./moderation-engine.mjs";
import {PasswordVerifier as BaseVerifier} from "./auth.mjs";
export {default,PaymentRenderer} from "./worker.mjs";
export class PasswordVerifier extends BaseVerifier {
 async fetch(request){
  if(new URL(request.url).pathname!=="/moderate")return super.fetch(request);
  if(request.method!=="POST")return new Response(null,{status:405});
  const input=await request.json();
  if(!Array.isArray(input)||input.length<1||input.length>2||
   input.some(x=>!x||typeof x.text!=="string"||[...x.text].length>128||typeof x.credential!=="boolean"))
   return new Response(null,{status:400});
  const check=getModeration(wasm);
  return Response.json({blocked:input.some(x=>check(x.text,x.credential))},{headers:{"cache-control":"no-store"}});
 }
}
