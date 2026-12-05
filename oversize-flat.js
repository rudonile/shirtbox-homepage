window.OversizeFlat = (()=>{
 const keys=['front','back','sleeveL','sleeveR','bg'];
 async function generate(api,wish,photo,old){
  const parts={};
  for(const k of keys){const fd=new FormData();fd.set('mode','oversize-flat');fd.set('side',k);fd.set('prompt',wish||'Plain white');const ref=old?.[k]|| (k==='front'?photo:parts.front);if(ref)fd.set('image',ref,'reference.png');const r=await fetch(api+'/generate',{method:'POST',body:fd,signal:AbortSignal.timeout(195000)});const j=await r.json();if(!r.ok||!j.data?.[0]?.b64_json)throw Error(j.error||'Oversize Motiv fehlt');const b=Uint8Array.from(atob(j.data[0].b64_json),v=>v.charCodeAt(0));parts[k]=new Blob([b],{type:'image/png'});}
  const c=document.createElement('canvas');c.width=1536;c.height=1024;const x=c.getContext('2d');x.fillStyle='#6b6b6b';x.fillRect(0,0,c.width,c.height);
  const imgs={};for(const k of keys)imgs[k]=await createImageBitmap(parts[k]);
  function panel(k,pts){x.save();x.beginPath();pts.forEach(([a,b],i)=>i?x.lineTo(a,b):x.moveTo(a,b));x.closePath();x.clip();const l=Math.min(...pts.map(p=>p[0])),t=Math.min(...pts.map(p=>p[1])),w=Math.max(...pts.map(p=>p[0]))-l,h=Math.max(...pts.map(p=>p[1]))-t;const im=imgs[k],s=Math.max(w/im.width,h/im.height);x.drawImage(im,l+(w-im.width*s)/2,t+(h-im.height*s)/2,im.width*s,im.height*s);x.restore();x.strokeStyle='#0004';x.lineWidth=2;x.stroke();}
  for(const [i,k] of ['front','back'].entries()){x.save();x.translate(768*i,0);panel(i?'sleeveL':'sleeveR',[[185,180],[70,250],[35,435],[180,490],[205,380]]);panel(i?'sleeveR':'sleeveL',[[583,180],[698,250],[733,435],[588,490],[563,380]]);panel(k,[[185,180],[310,145],[330,i?165:205],[438,i?165:205],[458,145],[583,180],[588,900],[180,900]]);panel('bg',[[310,145],[330,i?165:205],[438,i?165:205],[458,145],[446,140],[430,i?153:190],[338,i?153:190],[322,140]]);x.restore();}
  Object.values(imgs).forEach(im=>im.close());const preview=await new Promise((res,rej)=>c.toBlob(b=>b?res(b):rej(Error('Vorschau fehlt')),'image/png'));return {parts,preview};
 }
 return {generate};
})();
