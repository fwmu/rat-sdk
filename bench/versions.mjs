// How many of the programs in use on Solana have moved to sBPF v3.
// It reads blocks from a public node, lists every program that a successful transaction called (votes left out),
// and reads the version from the header of each program's file.
// node bench/versions.mjs [blocks] [slots between them] [slots to skip] [file to write the list to]
const U="https://solana-rpc.publicnode.com";
const rpc=async(m,p)=>{for(let i=0;i<4;i++){try{const r=await fetch(U,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({jsonrpc:"2.0",id:1,method:m,params:p}),signal:AbortSignal.timeout(20000)});const j=await r.json();if(j.result!==undefined)return j.result;if(j.error&&[-32007,-32009,-32004].includes(j.error.code))return null;}catch{}await new Promise(r=>setTimeout(r,900))}return null};
const tip=await rpc("getSlot",[{commitment:"finalized"}]);const slots=[...Array(+process.argv[2]||24)].map((_,i)=>tip-50-(+process.argv[4]||0)-i*(+process.argv[3]||300));
const calls={},txs={};let blocks=0,total=0,used=[];
for(let i=0;i<slots.length;i+=3)await Promise.all(slots.slice(i,i+3).map(async s=>{const b=await rpc("getBlock",[s,{encoding:"json",maxSupportedTransactionVersion:1,rewards:false,transactionDetails:"full"}]);if(!b?.transactions)return;blocks++;used.push(s);
for(const t of b.transactions){if(t.meta?.err)continue;const m=t.transaction.message,k=[...m.accountKeys,...(t.meta.loadedAddresses?.writable??[]),...(t.meta.loadedAddresses?.readonly??[])];
const ix=[...m.instructions,...(t.meta.innerInstructions??[]).flatMap(x=>x.instructions)].map(x=>k[x.programIdIndex]);if(ix.every(p=>p.startsWith("Vote111")))continue;total++;
for(const p of ix)calls[p]=(calls[p]??0)+1;for(const p of new Set(ix))txs[p]=(txs[p]??0)+1;}}));
const ps=Object.keys(calls);const ver={};
const get=async(keys,slice)=>{const out=[];for(let i=0;i<keys.length;i+=40){const g=[];for(let j=i;j<Math.min(i+40,keys.length);j+=10)g.push(rpc("getMultipleAccounts",[keys.slice(j,j+10),{encoding:"base64",dataSlice:slice}]));for(const r of await Promise.all(g))out.push(...(r?.value??Array(10).fill(undefined)));}return out};
const {base58}=(()=>{const A="123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";return{base58:b=>{let n=BigInt("0x"+(Buffer.from(b).toString("hex")||"0")),s="";while(n){s=A[Number(n%58n)]+s;n/=58n}for(const x of b){if(x)break;s="1"+s}return s}}})();
const a=await get(ps,{offset:0,length:64});const up=[];
ps.forEach((p,i)=>{const x=a[i];if(!x){ver[p]="?";return}const d=Buffer.from(x.data[0],"base64");if(x.owner.startsWith("BPFLoaderUpgradeab1e"))up.push([p,base58(d.subarray(4,36))]);else if(d.subarray(0,4).toString("latin1")==="\x7fELF")ver[p]=d.readUInt32LE(48);else ver[p]=x.owner.startsWith("LoaderV4")?"v4":"native"});
const h=await get(up.map(x=>x[1]),{offset:45,length:64});up.forEach(([p],i)=>{const x=h[i];ver[p]=x?Buffer.from(x.data[0],"base64").readUInt32LE(48):"?"});
const sum={};for(const p of ps){const s=sum[ver[p]]??={programs:0,calls:0};s.programs++;s.calls+=calls[p]}
console.log({blocks,transactions:total,first:Math.min(...used),last:Math.max(...used)});console.table(sum);
for(const v of [3,2,1])console.log(v,ps.filter(p=>ver[p]===v).sort((a,b)=>calls[b]-calls[a]).slice(0,22).map(p=>p.slice(0,8)+":"+calls[p]).join(" "));
console.log(0,ps.filter(p=>ver[p]===0).sort((a,b)=>calls[b]-calls[a]).slice(0,12).map(p=>p.slice(0,8)+":"+calls[p]).join(" "));
/** Where a dot for each program goes if its area is the number of calls: the busiest one in the middle and the rest around it, as close as they fit. */
function packed(list){const calls=list.reduce((s,p)=>s+p[2],0),k=Math.sqrt(310*310*.6/calls),put=[];
for(const [i,p] of [...list.entries()].sort((a,b)=>b[1][2]-a[1][2])){const r=Math.max(1.6,k*Math.sqrt(p[2]));let at=put.length?null:[0,0];
for(let far=put.length?put[0].r+r:0;!at;far+=Math.max(1,r*.4)){const steps=Math.max(12,Math.ceil(far*6.283/Math.max(2,r*.7)));
for(let s=0;s<steps&&!at;s++){const t=(s/steps+put.length*.382)*6.2832,x=Math.cos(t)*far,y=Math.sin(t)*far;if(put.every(q=>(q.x-x)**2+(q.y-y)**2>=(q.r+r+1)**2))at=[x,y];}}
put.push({i,x:at[0],y:at[1],r});}
const left=Math.min(...put.map(p=>p.x-p.r)),top=Math.min(...put.map(p=>p.y-p.r)),one=x=>Math.round(x*10)/10,at=[];
for(const p of put)at[p.i]=[one(p.x-left),one(p.y-top),one(p.r)];
return{size:[Math.ceil(Math.max(...put.map(p=>p.x+p.r))-left),Math.ceil(Math.max(...put.map(p=>p.y+p.r))-top)],at};}
if(process.argv[5]){const{writeFileSync}=await import("node:fs");const list=ps.filter(p=>Number.isInteger(ver[p])).sort((a,b)=>ver[b]-ver[a]||calls[b]-calls[a]).map(p=>[p,ver[p],calls[p]]);
writeFileSync(process.argv[5],JSON.stringify({read:new Date().toISOString().slice(0,10),blocks,transactions:total,first:Math.min(...used),last:Math.max(...used),skipped:ps.filter(p=>ver[p]==="?").length,list,packed:packed(list)}))}
