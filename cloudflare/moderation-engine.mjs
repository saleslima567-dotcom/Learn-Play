import {initSync,ProfanityFilter} from "badwords-wasm";
import languages from "@badwords/languages";
import {knownOffensive} from "./account-fields.mjs";

const common=new Set(["pinto","dick","dyke","pau"]);
const opts={splitOnPunctuation:true,collapseRepeats:true,leetspeak:true};
let filter;
export function getModeration(module){
 if(!filter){
  initSync({module});
  const p=new ProfanityFilter();
  const words=new Set(Object.values(languages).flat());
  p.addWordsFromText(Array.from(words).join("\n"));
  p.setOptions(opts);
  filter=p;
 }
 return function moderate(text,credential=false){
  if(knownOffensive(text,credential))return true;
  const clean=text.replace(/[\p{Cf}\u0640\u064b-\u065f\u0670]/gu,"");
  const words=clean.normalize("NFC").replace(/[^\p{L}\p{N}\p{M}]+/gu," ");
  const parts=words.replace(/(\p{L})(\p{N})/gu,"$1 $2").replace(/(\p{N})(\p{L})/gu,"$1 $2");
  return (credential?[words,parts]:[clean]).some(v=>{
   const candidates=v.trim().split(/\s+/u).filter(x=>!credential||/^\p{L}+$/u.test(x));
   return filter.find(v).some(match=>candidates.length<2||!common.has(match.word.toLowerCase()));
  });
 };
}
