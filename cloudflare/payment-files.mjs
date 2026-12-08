import QRCode from "qrcode";
import {PDFDocument,StandardFonts,rgb} from "pdf-lib";
export const methods=Object.freeze({pix:"Pix",credit:"Cartão de crédito",debit:"Cartão de débito"});
const joinBytes=(...parts)=>{const out=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let i=0;for(const p of parts){out.set(p,i);i+=p.length;}return out;};
const word=n=>Uint8Array.of(n>>>24,n>>>16,n>>>8,n);
const crcTable=Uint32Array.from({length:256},(_,v)=>{for(let i=0;i<8;i++)v=(v&1)?(0xedb88320^(v>>>1)):(v>>>1);return v;});
function chunk(name,body){
 const bytes=joinBytes(new TextEncoder().encode(name),body);
 let crc=0xffffffff;for(const x of bytes)crc=(crc>>>8)^crcTable[(crc^x)&255];
 return joinBytes(word(body.length),bytes,word(crc^0xffffffff));
}
export async function pixBytes(ref){
 // qrcode's browser build does not expose toBuffer. Encode its matrix using
 // the standard PNG grayscale format and Workers' compression stream.
 const matrix=QRCode.create("LEARNPLAY-DEMO:"+ref,{errorCorrectionLevel:"M"}).modules;
 const scale=6,margin=4,size=(matrix.size+2*margin)*scale;
 const data=new Uint8Array(size*(size+1));
 for(let y=0;y<size;y++){
  const r=Math.floor(y/scale)-margin,row=y*(size+1);
  for(let x=0;x<size;x++){
   const c=Math.floor(x/scale)-margin;
   data[row+1+x]=r>=0&&c>=0&&r<matrix.size&&c<matrix.size&&matrix.get(r,c)?0:255;
  }
 }
 const bytes=new Blob([data]).stream().pipeThrough(new CompressionStream("deflate"));
 const zip=new Uint8Array(await new Response(bytes).arrayBuffer());
 return joinBytes(Uint8Array.of(137,80,78,71,13,10,26,10),
  chunk("IHDR",joinBytes(word(size),word(size),Uint8Array.of(8,0,0,0,0))),
  chunk("IDAT",zip),chunk("IEND",new Uint8Array()));
}
const safe=x=>String(x??"").replace(/[\x00-\x1f\x7f-\x9f]/g," ").replace(/[^\u0020-\u00ff]/gu,"?").trim();
const brl=x=>new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"}).format(x);
export async function receiptBytes(p,buyer){
 const pdf=await PDFDocument.create();
 const font=await pdf.embedFont(StandardFonts.Helvetica),bold=await pdf.embedFont(StandardFonts.HelveticaBold);
 const page=pdf.addPage([595,842]);pdf.setTitle("Comprovante de pagamento simulado LearnPlay");
 const accent=rgb(.53,.16,.25),ink=rgb(.15,.15,.17);
 const d=(text,x,y,size=12,f=font,color=ink)=>page.drawText(safe(text),{x,y,size,font:f,color});
 function wrap(input,max){
  let row="",out=[];
  for(const word of safe(input).split(/\s+/)){
   if(row&&font.widthOfTextAtSize(row+" "+word,12)>max){out.push(row);row="";}
   let rest=word;while(font.widthOfTextAtSize(rest,12)>max){let n=1;while(font.widthOfTextAtSize(rest.slice(0,n+1),12)<=max)n++;out.push(rest.slice(0,n));rest=rest.slice(n);}
   row+= (row?" ":"")+rest;
  }
  if(row)out.push(row);
  return out;
 }
 d("LearnPlay",45,780,28,bold,accent);d("Comprovante de pagamento simulado",45,735,19,bold);
 d("Demonstração acadêmica. Nenhuma cobrança foi realizada.",45,705,12);
 const date=new Intl.DateTimeFormat("pt-BR",{timeZone:"America/Fortaleza",dateStyle:"short",timeStyle:"short"}).format(new Date(p.approved_at));
 const fields=[["Curso",p.demo_title],["Aluno",buyer],["Valor simulado",brl(p.amount)],["Forma de pagamento",methods[p.method]],["Data da simulação (Brasília)",date],["Referência da simulação",p.reference]];
 let y=655;
 for(const [label,value] of fields){d(label,45,y,11,bold,accent);y-=18;for(const line of wrap(value,505)){d(line,45,y);y-=17;}y-=20;}
 return pdf.save();
}

// Private binding only. The public Worker authorizes and reads D1 first.
// Rendering can exceed the public Worker Free CPU budget on a cold start.
const referencePattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export class PaymentRenderer {
 async fetch(request){
  const kind=new URL(request.url).pathname;
  if(request.method!=="POST"||!["/qr","/receipt"].includes(kind))return new Response(null,{status:404});
  const p=await request.json();
  if(typeof p.reference!=="string"||!referencePattern.test(p.reference))return new Response(null,{status:400});
  if(kind==="/qr")return new Response(await pixBytes(p.reference),{headers:{"Content-Type":"image/png"}});
  if(typeof p.demo_title!=="string"||p.demo_title.length>140||typeof p.buyer!=="string"||p.buyer.length>200||
   !Object.hasOwn(methods,p.method)||!Number.isFinite(p.amount)||p.amount<0||!Number.isFinite(Date.parse(p.approved_at)))
   return new Response(null,{status:400});
  return new Response(await receiptBytes(p,p.buyer),{headers:{"Content-Type":"application/pdf"}});
 }
}
export async function renderPayment(binding,kind,p){
 if(!binding)throw Error("Payment renderer unavailable");
 const target=binding.get(binding.idFromName("v1-"+p.reference[0]));
 const r=await target.fetch("https://payment-render.invalid/"+kind,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(p)});
 if(!r.ok)throw Error("Payment rendering failed");
 return r.body;
}
