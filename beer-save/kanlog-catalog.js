/* Loads the product catalog (beer-catalog.json), which is published separately from the app.
   A catalog-only update changes no app version, so it never raises the "new version" notice.
   Order: network -> the copy saved on this device -> (iOS app only) the copy bundled in the app. */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.KanCatalog=factory();})(typeof window!=='undefined'?window:this,function(){
  'use strict';
  const G=typeof window!=='undefined'?window:globalThis;
  const FILE='beer-catalog.json';
  // The iOS app serves its files from app://; it reads the published copy from the web version.
  const PUBLISHED='https://hijikilabo.github.io/sake-log/beer-save/'+FILE;
  const DB='kanlog-catalog',STORE='catalog',KEY='current',TIMEOUT=10000;
  function valid(c){
    return !!c&&typeof c==='object'&&!Array.isArray(c)&&typeof c.version==='string'&&Array.isArray(c.products)&&c.products.length>0
      &&c.products.every(p=>p&&typeof p==='object'&&typeof p.janCode==='string'&&typeof p.productName==='string');
  }
  // The day the catalog was last checked against official sites (YYYY-MM-DD), for choosing the newer copy.
  function checkedOn(c){const d=c?.autoUpdate?.checkedOn||c?.verifiedOn;return typeof d==='string'?d:'';}
  function newer(a,b){if(!valid(a))return valid(b)?b:null;if(!valid(b))return a;return checkedOn(b)>checkedOn(a)?b:a;}
  function sources(location){
    const local=new URL(FILE,location.href).href;
    return /^https?:$/.test(location.protocol)?{remote:local,bundled:null}:{remote:PUBLISHED,bundled:local};
  }
  async function download(url,fetchImpl){
    const ctrl=typeof AbortController==='function'?new AbortController():null;
    const timer=ctrl?setTimeout(()=>ctrl.abort(),TIMEOUT):null;
    try{
      // no-cache: revalidate with the server so a new catalog is used as soon as it is published.
      const response=await fetchImpl(url,{cache:'no-cache',signal:ctrl?.signal});
      if(!response.ok)throw Error('HTTP '+response.status);
      const value=await response.json();if(!valid(value))throw Error('invalid catalog');
      return value;
    }finally{if(timer)clearTimeout(timer);}
  }
  function idb(indexedDB){
    if(!indexedDB)return null;
    const open=()=>new Promise((resolve,reject)=>{const r=indexedDB.open(DB,1);r.onupgradeneeded=()=>r.result.createObjectStore(STORE);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
    const run=(mode,fn)=>open().then(db=>new Promise((resolve,reject)=>{
      const tx=db.transaction(STORE,mode),req=fn(tx.objectStore(STORE));
      tx.oncomplete=()=>{db.close();resolve(req.result);};tx.onerror=tx.onabort=()=>{db.close();reject(tx.error);};
    }));
    return {get:()=>run('readonly',s=>s.get(KEY)),put:value=>run('readwrite',s=>s.put(value,KEY))};
  }
  // Never throws: without any catalog the app still works, with manual registration only.
  async function load({location=G.location,fetchImpl=G.fetch?.bind(G),indexedDB=G.indexedDB}={}){
    const {remote,bundled}=sources(location),store=idb(indexedDB);
    let saved=null;
    try{const value=await download(remote,fetchImpl);try{await store?.put(value);}catch(_){}return {catalog:value,from:'network'};}catch(_){}
    try{saved=await store?.get();}catch(_){}
    let local=null;
    if(bundled){try{local=await download(bundled,fetchImpl);}catch(_){}}
    const best=newer(valid(saved)?saved:null,local);
    return {catalog:best,from:best?(best===local?'bundled':'saved'):'none'};
  }
  return Object.freeze({FILE,PUBLISHED,valid,checkedOn,newer,sources,load});
});
