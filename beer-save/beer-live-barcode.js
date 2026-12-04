(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory(root);else root.BeerLiveBarcode=factory(root);})(typeof window!=='undefined'?window:globalThis,function(root){
  'use strict';
  // UPC-E is left out: the bundled decoder (0.2.1) does not read it.
  const FORMATS=['EAN_13','EAN_8','UPC_A'];
  // @zxing/browser does not export DecodeHintType; these are its numeric keys.
  const HINT_POSSIBLE_FORMATS=2,HINT_TRY_HARDER=3;
  const CONFIRM_WINDOW=3000,TICK=200;
  let libraryTask=null;
  function loadLibrary(){
    if(root.ZXingBrowser)return Promise.resolve(root.ZXingBrowser);
    if(!libraryTask)libraryTask=new Promise((resolve,reject)=>{
      const script=root.document.createElement('script');let timer;
      const done=error=>{clearTimeout(timer);script.onload=null;script.onerror=null;if(error){script.remove();libraryTask=null;reject(error);}else resolve(root.ZXingBrowser);};
      script.src=new URL('./vendor/zxing-browser-0.2.1.min.js',root.document.baseURI).href;
      script.onload=()=>done();script.onerror=()=>done(Error('読み取り機能を準備できませんでした。写真やJAN入力も利用できます。'));
      timer=setTimeout(()=>done(Error('読み取り機能の準備が時間切れになりました。')),20000);root.document.head.append(script);
    });
    return libraryTask;
  }
  // fast: scans 15 rows around the middle of the image it is given.
  // thorough: scans every row. (Its built-in 90-degree retry fails in 0.2.1, so
  // rotated passes below draw the turned image themselves.)
  function makeReaders(z){
    const formats=FORMATS.map(name=>z.BarcodeFormat[name]);
    return {
      fast:new z.BrowserMultiFormatOneDReader(new Map([[HINT_POSSIBLE_FORMATS,formats]])),
      thorough:new z.BrowserMultiFormatOneDReader(new Map([[HINT_POSSIBLE_FORMATS,formats],[HINT_TRY_HARDER,true]]))
    };
  }
  function readersFromPage(){return loadLibrary().then(makeReaders);}
  function readers(value){
    // Tests may inject a single reader object; use it for every pass.
    return typeof value?.decodeFromCanvas==='function'?{fast:value,thorough:value}:value;
  }
  function defaultNormalize(text){return root.BeerRecognition.jan(text);}
  function decodeCanvas(reader,canvas,normalize){
    let result;
    try{result=reader.decodeFromCanvas(canvas);}catch(_){return '';}
    return normalize(result.getText())||'';
  }
  // Draws a region of the source into the canvas, scaled so its longer side is at most
  // max and turned by angle degrees, so that tilted barcodes and barcodes printed
  // along the can (bars horizontal) are read along rows.
  function draw(canvas,source,region,max,angle){
    const [sx,sy,sw,sh]=region,scale=Math.min(1,max/Math.max(sw,sh));
    const w=Math.max(1,Math.round(sw*scale)),h=Math.max(1,Math.round(sh*scale));
    const r=angle*Math.PI/180,cos=Math.abs(Math.cos(r)),sin=Math.abs(Math.sin(r));
    canvas.width=Math.max(1,Math.round(w*cos+h*sin));canvas.height=Math.max(1,Math.round(w*sin+h*cos));
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    if(!ctx)throw Error('カメラ映像を読み取れません。写真を選んでお試しください。');
    if(angle){
      ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.translate(canvas.width/2,canvas.height/2);ctx.rotate(r);
      ctx.drawImage(source,sx,sy,sw,sh,-w/2,-h/2,w,h);ctx.setTransform(1,0,0,1,0,0);
    }else ctx.drawImage(source,sx,sy,sw,sh,0,0,w,h);
  }
  function regionOf(name,width,height){
    // band matches the on-screen guide (28%-72% of the height, 6%-94% of the width).
    if(name==='band')return [Math.round(width*.04),Math.round(height*.26),Math.round(width*.92),Math.round(height*.48)];
    if(name==='column')return [Math.round(width*.26),0,Math.round(width*.48),height];
    if(name==='center')return [Math.round(width*.15),Math.round(height*.15),Math.round(width*.7),Math.round(height*.7)];
    return [0,0,width,height];
  }
  // Each tick of the live camera runs one pass, so the preview stays smooth.
  const PASSES=[
    {region:'band',angle:0,reader:'fast',max:1600},
    {region:'column',angle:90,reader:'fast',max:1600},
    {region:'full',angle:0,reader:'thorough',max:1280},
    {region:'center',angle:12,reader:'thorough',max:1280},
    {region:'center',angle:30,reader:'fast',max:1280},
    {region:'band',angle:0,reader:'fast',max:1600},
    {region:'full',angle:90,reader:'thorough',max:1280},
    // Shrinking averages out sensor noise in dim light.
    {region:'full',angle:0,reader:'thorough',max:640},
    {region:'center',angle:-12,reader:'thorough',max:1280},
    {region:'center',angle:-30,reader:'fast',max:1280}
  ];
  function cameraError(error){
    if(error?.name==='NotAllowedError'||error?.name==='SecurityError')return 'カメラを利用できません。カメラの許可を確認するか、写真を選んで読み取ってください。';
    if(error?.name==='NotFoundError')return '利用できるカメラが見つかりません。写真を選んで読み取ることもできます。';
    if(error?.name==='NotReadableError')return 'カメラを開始できません。他のカメラアプリを閉じて再度お試しください。';
    return error?.message||'カメラを開始できませんでした。写真を選んで読み取ってください。';
  }
  function focus(track){
    // Continuous autofocus is off by default on some Android cameras.
    try{
      const modes=track?.getCapabilities?.().focusMode||[];
      if(modes.includes('continuous'))track.applyConstraints({advanced:[{focusMode:'continuous'}]}).catch(()=>{});
    }catch(_){}
  }
  function create(options){
    const video=options.video,preview=options.preview;
    const media=options.media||root.navigator?.mediaDevices;
    const getReaders=options.readerFactory||readersFromPage;
    const normalize=options.normalize||defaultNormalize;
    const timer=options.setTimer||setTimeout,clear=options.clearTimer||clearTimeout;
    const now=options.now||Date.now,canvas=options.canvas||root.document.createElement('canvas');
    const emit=options.onState||(()=>{}),detected=options.onDetected||(()=>{});
    let stream=null,set=null,frameTimer=null,limitTimer=null,serial=0,running=false,last='',lastAt=0,started=0,pass=0;
    function stop(){
      serial++;running=false;clear(frameTimer);clear(limitTimer);frameTimer=null;limitTimer=null;
      const old=stream;stream=null;
      if(old)for(const track of old.getTracks())try{track.stop();}catch(_){}
      try{video.pause();}catch(_){}video.srcObject=null;set=null;last='';lastAt=0;
      canvas.width=1;canvas.height=1;
    }
    function error(message){stop();emit('error',message);}
    function freeze(){
      if(!preview||!video.videoWidth||!video.videoHeight)return;
      const scale=Math.min(1,960/Math.max(video.videoWidth,video.videoHeight));
      preview.width=Math.max(1,Math.round(video.videoWidth*scale));preview.height=Math.max(1,Math.round(video.videoHeight*scale));
      try{preview.getContext('2d').drawImage(video,0,0,preview.width,preview.height);}catch(_){}
    }
    function readFrame(p){
      const width=video.videoWidth,height=video.videoHeight;
      if(!width||!height||video.readyState<2)return '';
      if(typeof set?.fast?.decodeFromCanvas!=='function')throw Error('読み取り機能を準備できませんでした。');
      draw(canvas,video,regionOf(p.region,width,height),p.max,p.angle);
      return decodeCanvas(set[p.reader],canvas,normalize);
    }
    function tick(token){
      if(!running||token!==serial)return;
      try{
        const code=readFrame(PASSES[pass%PASSES.length]),at=now();
        if(code){
          // Accept a code once two reads agree within a short window. Passes that miss in
          // between do not reset the count, and the pass that found it runs again next.
          if(code===last&&at-lastAt<=CONFIRM_WINDOW){freeze();stop();emit('detected','バーコードを読み取りました');detected(code);return;}
          last=code;lastAt=at;emit('confirming','バーコードを検出しました。確認しています…');
        }else{
          pass++;
          if(!last||at-lastAt>CONFIRM_WINDOW){last='';emit('searching',at-started>10000?'読み取り中です。反射を避け、少し離してバーコード全体を写してください。':'読み取り中… バーコード全体を枠に入れてください（縦向き・斜めも読めます）');}
        }
      }catch(e){error(cameraError(e));return;}
      if(running&&token===serial)frameTimer=timer(()=>tick(token),TICK);
    }
    async function start(){
      stop();const token=serial;running=true;started=now();pass=0;
      emit('starting','カメラを準備しています。初回はカメラの利用を許可してください。');
      if(root.isSecureContext===false||!media?.getUserMedia){error('この画面ではカメラを利用できません。写真を選ぶ方法をお使いください。');return;}
      limitTimer=timer(()=>{if(running&&token===serial)error('読み取りを停止しました。カメラを向け直して再度お試しください。');},60000);
      try{
        const next=await media.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:1920},height:{ideal:1080}}});
        if(!running||token!==serial){for(const t of next.getTracks())t.stop();return;}
        stream=next;focus(next.getVideoTracks?.()[0]);
        video.muted=true;video.setAttribute('playsinline','');video.srcObject=stream;
        await video.play();
        if(!running||token!==serial)return;
        const nextReaders=readers(await getReaders());
        if(!running||token!==serial)return;
        set=nextReaders;
        emit('searching','読み取り中… バーコード全体を枠に入れてください（縦向き・斜めも読めます）');tick(token);
      }catch(e){if(running&&token===serial)error(cameraError(e));}
    }
    return {start,stop,isRunning:()=>running};
  }
  // Still photos: try several sizes and angles. Phone photos (12MP) are larger than the
  // decoder handles well, and small barcodes vanish when shrunk too far.
  async function decodeImage(source,options={}){
    const set=readers(options.readers||await readersFromPage());
    const normalize=options.normalize||defaultNormalize;
    const width=source.naturalWidth||source.videoWidth||source.width,height=source.naturalHeight||source.videoHeight||source.height;
    if(!width||!height)return '';
    const canvas=options.canvas||root.document.createElement('canvas'),long=Math.max(width,height);
    const full=[0,0,width,height],sizes=[...new Set([1600,1000,2400,640].map(m=>Math.min(m,long)))];
    const tries=[];
    for(const max of sizes)for(const angle of [0,90])tries.push([full,max,angle,'thorough']);
    for(const angle of [12,-12,30,-30])tries.push([full,Math.min(1600,long),angle,'thorough']);
    // Centre crops help when the barcode is a small part of a large photo.
    for(const f of [.6,.4]){
      const crop=[Math.round(width*(1-f)/2),Math.round(height*(1-f)/2),Math.round(width*f),Math.round(height*f)];
      for(const angle of [0,90])tries.push([crop,1600,angle,'thorough']);
    }
    try{
      for(const [region,max,angle,reader] of tries){
        draw(canvas,source,region,max,angle);
        const code=decodeCanvas(set[reader],canvas,normalize);
        if(code)return code;
      }
      return '';
    }finally{canvas.width=1;canvas.height=1;}
  }
  return {create,decodeImage,loadLibrary};
});
