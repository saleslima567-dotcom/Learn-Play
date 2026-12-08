// Targeted local guard for regression cases and configured phrases. The
// multilingual Python dictionary must be evaluated before public cutover.
const entries=[
 "meu pau","senta no pau","filho da puta","puta","caralho","buceta","foda-se","vai se foder",
 "motherfucker","fuck","puta madre","hijo de puta","شرموطة","قحبة","كس امك",
 "他妈的","傻逼","婊子","操你妈","चूतिया","मादरचोद","बहनचोद","מניאק","בן זונה",
 "địt mẹ","đụ má","con đĩ","putang ina","tangina"
];
const fold=x=>x.normalize("NFKD").toLowerCase().replace(/[\p{M}\p{Cf}\u0640]/gu,"");
const words=x=>fold(x).replace(/[^\p{L}\p{N}]+/gu," ").trim().replace(/\s+/g," ");
const terms=entries.map(words);
const separated=x=>" "+x+" ";
export function knownOffensive(value,credential=false){
 const s=words(value);
 const variants=[s];
 if(credential){
  const spaced=s.replace(/(\p{L})(\p{N})/gu,"$1 $2").replace(/(\p{N})(\p{L})/gu,"$1 $2");
  variants.push(spaced);
  if(/(?:^|\s)(?:meupau|sentanopau)(?:$|\s)/u.test(spaced))return true;
 }
 return variants.some(v=>terms.some(t=>separated(v).includes(separated(t))));
}
export function cleanEmail(s){
 if(typeof s!=="string")return null;
 const email=s.trim().toLowerCase(), parts=email.split("@");
 if(parts.length!==2||email.length>254||parts[0].length>64)return null;
 const atom="[a-z0-9!#$%&'*+/=?^_\x60{|}~-]+";
 const local=new RegExp("^"+atom+"(?:\\."+atom+")*$");
 const label="[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?";
 const domain=new RegExp("^"+label+"(?:\\."+label+")+$");
 return local.test(parts[0])&&domain.test(parts[1])?email:null;
}
export function validName(s){
 return typeof s==="string"&&[...s].length>=2&&[...s].length<=100&&!/[\p{Cs}\p{Cc}]/u.test(s);
}
export function validPassword(s){
 return typeof s==="string"&&[...s].length>=10&&[...s].length<=128&&!/\p{Cs}/u.test(s);
}
