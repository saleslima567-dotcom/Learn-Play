import {timingSafeEqual} from "node:crypto";
const hex=/^[a-f0-9]{64}$/;
const publicConfirmAsset=/^\/assets\/[A-Za-z0-9._-]+\.(?:js|css|woff2|svg|png|webp)$/;
export function isPreviewConfirmationRoute(request,env){
 if(env.LEARNPLAY_STAGING_ONLY!=="1"||env.LEARNPLAY_STAGING_PUBLIC_CONFIRM!=="1")return false;
 const path=new URL(request.url).pathname;
 if(request.method==="GET"||request.method==="HEAD"){
  return path==="/confirmar-email"||path==="/api/v1/auth/csrf"||publicConfirmAsset.test(path);
 }
 return request.method==="POST"&&path==="/api/v1/auth/register";
}
export function stagingDenied(request,env){
 if(env.LEARNPLAY_STAGING_ONLY!=="1"||isPreviewConfirmationRoute(request,env))return null;
 const key=env.LEARNPLAY_STAGING_KEY,present=request.headers.get("X-LearnPlay-Staging-Key");
 if(typeof key==="string"&&typeof present==="string"&&hex.test(key)&&hex.test(present)&&
    timingSafeEqual(Buffer.from(key,"hex"),Buffer.from(present,"hex")))return null;
 return new Response("Not found",{status:404,headers:{"Cache-Control":"no-store","X-Robots-Tag":"noindex, nofollow","Content-Type":"text/plain; charset=utf-8"}});
}
