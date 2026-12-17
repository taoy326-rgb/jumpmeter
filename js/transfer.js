'use strict';
// Reliable ordered RTCDataChannel. Each retry starts a new transfer, never append to a partial file.
const JMTransfer=(()=>{
  const table=Uint32Array.from({length:256},(_,x)=>{
    for(let i=0;i<8;i++)x=x&1?(x>>>1)^0xedb88320:x>>>1;
    return x>>>0;
  });
  function crc32(prev,data){
    let c=~prev;
    const bytes=ArrayBuffer.isView(data)?new Uint8Array(data.buffer,data.byteOffset,data.byteLength):new Uint8Array(data);
    for(let i=0;i<bytes.length;i++)c=table[(c^bytes[i])&255]^(c>>>8);
    return (~c)>>>0;
  }
  function receive(size,timeout,ms=45000){
    if(!Number.isSafeInteger(size)||size<=0)throw Error('size');
    let parts=[],checksum=0,got=0,timer;
    const close=()=>{clearTimeout(timer);parts=null;};
    function touch(){clearTimeout(timer);timer=setTimeout(()=>{close();timeout();},ms);}
    touch();
    return {close,append(data){
      if(!parts||!data?.byteLength||got+data.byteLength>size){close();throw Error('size');}
      checksum=crc32(checksum,data);parts.push(data);got+=data.byteLength;touch();return got;
    },finish(expected){
      const result=parts;close();
      if(!result||got!==size)throw Error('size');
      if(expected!=null&&expected!==checksum)throw Error('checksum');
      return result;
    }};
  }
  function sender(dc,file,progress,ms=45000){
    let checksum=0,timer,complete,ended=false,received=0;
    const controller=new AbortController(),signal=controller.signal;
    const ack=new Promise(res=>{complete=res;});
    function stop(why='cancel'){
      if(signal.aborted||ended)return;
      controller.abort(why);clearTimeout(timer);
    }
    function touch(){clearTimeout(timer);timer=setTimeout(()=>stop('timeout'),ms);}
    const wait=(promise)=>new Promise((resolve,reject)=>{
      if(signal.aborted)return reject(Error(signal.reason));
      const abort=()=>reject(Error(signal.reason));
      signal.addEventListener('abort',abort,{once:true});
      Promise.resolve(promise).then(resolve,reject).finally(()=>signal.removeEventListener('abort',abort));
    });
    function message(m){
      if(!m||ended||signal.aborted)return;
      if(m.t==='progress'&&m.got>received&&m.got<=file.size){
        received=m.got;touch();progress(received);
      }else if(m.t==='done'){
        if(m.size!==file.size)return stop('size');
        if(m.crc32!=null&&m.crc32!==checksum)return stop('checksum');
        complete(m);
      }else if(['error','busy','closed'].includes(m.t))stop(m.msg==='checksum'?'checksum':m.t);
    }
    const closed=()=>stop('closed');
    async function run(){
      const chunk=32768;
      dc.addEventListener('close',closed);
      dc.addEventListener('error',closed);
      touch();
      try{
        if(!file.size)throw Error('empty');
        dc.send(JSON.stringify({t:'meta',verify:'crc32',name:file.name||'video.mp4',size:file.size,type:file.type||''}));
        dc.bufferedAmountLowThreshold=524288;
        for(let off=0;off<file.size;off+=chunk){
          if(dc.bufferedAmount>2097152){
            let wake;
            const low=new Promise(r=>{wake=r;dc.addEventListener('bufferedamountlow',wake);});
            try {if(dc.bufferedAmount>524288)await wait(low);}
            finally{dc.removeEventListener('bufferedamountlow',wake);}
          }
          const buf=await wait(file.slice(off,off+chunk).arrayBuffer());
          if(signal.aborted||dc.readyState!=='open')throw Error(signal.reason||'closed');
          checksum=crc32(checksum,buf);dc.send(buf);
        }
        if(signal.aborted)throw Error(signal.reason);
        dc.send(JSON.stringify({t:'end',crc32:checksum}));
        return await wait(ack);
      }catch(e){
        try{if(dc.readyState==='open')dc.send(JSON.stringify({t:'cancel'}));}catch{}
        throw e;
      }finally{
        ended=true;clearTimeout(timer);
        dc.removeEventListener('close',closed);dc.removeEventListener('error',closed);
      }
    }
    return {run,message,stop};
  }
  return {sender,receive};
})();
if(typeof module!=='undefined')module.exports=JMTransfer;
