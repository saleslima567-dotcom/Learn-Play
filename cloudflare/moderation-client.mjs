import {knownOffensive} from "./account-fields.mjs";

export async function rejectedContent(env,...fields){
 if(fields.some(x=>knownOffensive(x.text,x.credential)))return true;
 if(env.LEARNPLAY_FULL_MODERATION!=="1")return false;
 const service=env.AUTH_CRYPTO;
 if(!service)throw new Error("Moderation unavailable");
 const response=await service.get(service.idFromName("moderation-v1")).fetch("https://password-check.invalid/moderate",{
  method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(fields)
 });
 if(!response.ok)throw new Error("Moderation unavailable");
 const payload=await response.json();
 if(typeof payload.blocked!=="boolean")throw new Error("Invalid moderation result");
 return payload.blocked;
}
