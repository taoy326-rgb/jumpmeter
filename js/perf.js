'use strict';
// The decoder visits samples in file decode order, not presentation order.
// Keep a single contiguous read window. A large individual sample bypasses read-ahead.
function sampleReader(file,bytes=1024*1024){
  let base=0,block=new Uint8Array(0);
  return async ({offset,size})=>{
    const end=offset+size;
    if(!Number.isSafeInteger(offset)||!Number.isSafeInteger(size)||offset<0||size<=0||end>file.size)
      throw Error('视频片段超出文件范围');
    if(offset<base||end>base+block.length){
      base=offset;
      block=new Uint8Array(await file.slice(base,Math.min(file.size,Math.max(end,base+bytes))).arrayBuffer());
    }
    if(end>base+block.length)throw Error('读取视频片段不完整');
    return block.subarray(offset-base,end-base);
  };
}
// Pose arrays are sorted at commit time and can contain gaps between windows.
function firstFrame(data,idx){
  let lo=0,hi=data.length;
  while(lo<hi){
    const mid=(lo+hi)>>>1;
    if(data[mid].idx<idx)lo=mid+1;else hi=mid;
  }
  return lo;
}
function frameAt(data,idx){
  if(!data||idx==null)return null;
  const item=data[firstFrame(data,idx)];
  return item?.idx===idx?item:null;
}
function frameSlice(data,start,end){
  if(!data||end<=start)return [];
  return data.slice(firstFrame(data,start),firstFrame(data,end));
}
if(typeof module!=='undefined')module.exports={sampleReader,frameAt,frameSlice};
