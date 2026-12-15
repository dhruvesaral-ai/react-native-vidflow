import {useEffect, useState} from 'react';
import {Platform} from 'react-native';
import Native from './NativeVidFlowDownloads';
import {classifyLicenseState, type LicenseStatus} from './security';
import {configuration, checkId, type OnlineSource} from './source';

export type LicenseStatusInfo = {
  videoId: string;
  status: LicenseStatus;
  remainingSeconds: number | null;
};

export type DownloadOptions = {
  videoId: string;
  url: string;
  type?: OnlineSource['type'];
  quality?: number;
  drm?: OnlineSource['drm'];
};
export type DownloadInfo = {
  videoId:string;
  status:'queued'|'downloading'|'paused'|'completed'|'failed'|'removing'|'expired';
  bytes:number;
  totalBytes:number;
  progress:number;
  protected:boolean;
  speed:number;
  estimatedTime:number|null;
};

async function run<T=void>(command:string, payload:object={}):Promise<T> {
  if (!Native) throw Error('VidFlowDownloads requires a rebuilt native application');
  return JSON.parse(await Native.execute(command,JSON.stringify(payload)));
}

function prepare({videoId,url,type,quality,drm}:DownloadOptions) {
  checkId(videoId);
  const format = type ?? (drm ? (drm.type==='widevine'?'dash':'hls') :
    /\.mpd$/i.test(url.split(/[?#]/)[0])?'dash':/\.m3u8$/i.test(url.split(/[?#]/)[0])?'hls':'mp4');
  if (quality !== undefined && (!Number.isSafeInteger(quality) || quality<1 || quality>16384 || format==='mp4'))
    throw Error('Supply a positive height for an adaptive stream');
  return {videoId,quality,...JSON.parse(configuration({uri:url,type:format,drm},Platform.OS))};
}

const action = (command:string) => async (videoId:string) => {
  checkId(videoId);
  return run(command,{videoId});
};
const samples = new Map<string,{time:number;bytes:number;speed:number}>();
let pending:Promise<DownloadInfo[]>|undefined;

async function snapshot() {
  const rows = await run<DownloadInfo[]>('list');
  const now = Date.now();
  const active = new Set(rows.map(r=>r.videoId));
  for (const id of samples.keys()) if (!active.has(id)) samples.delete(id);
  return rows.map(row=>{
    const prev = samples.get(row.videoId);
    const elapsed = prev ? now-prev.time : 0;
    const speed = row.status!=='downloading'|| !prev ? 0 :
      elapsed<500 ? prev.speed : Math.max(0,(row.bytes-prev.bytes)*1000/elapsed);
    if (!prev || elapsed>=500 || row.status!=='downloading')
      samples.set(row.videoId,{bytes:row.bytes,time:now,speed});
    const estimatedTime = speed>0 && row.totalBytes>row.bytes ?
      Math.ceil((row.totalBytes-row.bytes)/speed) : null;
    return {...row,speed,estimatedTime};
  });
}

export const VidFlowDownload = {
  async configure({concurrency=2,wifiOnly=false}:{concurrency?:number;wifiOnly?:boolean}) {
    if (!Number.isInteger(concurrency)||concurrency<1||concurrency>6) throw Error('Expected concurrency 1–6');
    return run('configure',{concurrency,wifiOnly});
  },
  async start(options:DownloadOptions){ return run('start',prepare(options)); },
  async renewLicense(options:DownloadOptions){
    if (!options.drm) throw Error('Renewal needs fresh DRM credentials');
    return run('renew',prepare(options));
  },
  pause:action('pause'), resume:action('resume'), async retry(videoId:string, fresh?:DownloadOptions){
    checkId(videoId);
    if(fresh && fresh.videoId!==videoId) throw Error('Mismatched video ID');
    if(Platform.OS==='ios' && fresh) return run('start',prepare(fresh));
    return run('retry',{videoId});
  },
  cancel:action('cancel'), remove:action('remove'),
  async getAll():Promise<DownloadInfo[]> {
    return pending ??= snapshot().finally(()=>{pending=undefined;});
  },
  async getStorage(){return run<{freeBytes:number;usedBytes:number}>('storage');},
  async licenseRemaining(videoId:string){
    checkId(videoId);
    return run<number|null>('remaining',{videoId});
  },
  async getLicenseStatus(videoId:string, warningSeconds=300):Promise<LicenseStatusInfo> {
    checkId(videoId);
    const rows = await VidFlowDownload.getAll();
    const row = rows.find(item => item.videoId === videoId);
    if (!row) return {videoId, status: 'unknown', remainingSeconds: null};
    if (!row.protected) return {videoId, status: 'clear', remainingSeconds: null};
    if (row.status === 'expired') return {videoId, status: 'expired', remainingSeconds: 0};
    const remainingSeconds = await VidFlowDownload.licenseRemaining(videoId);
    return {videoId, status: classifyLicenseState(remainingSeconds, warningSeconds), remainingSeconds};
  },
  async removeExpired(){
    for (const row of await VidFlowDownload.getAll()) {
      if (row.protected && (row.status==='expired' ||
          (row.status==='completed' && await VidFlowDownload.licenseRemaining(row.videoId)===0)))
        await VidFlowDownload.remove(row.videoId);
    }
  }
};

export function useVidFlowDownload(videoId:string){
  const [item,setItem]=useState<DownloadInfo>();
  const [error,setError]=useState<unknown>();
  useEffect(()=>{
    let active=true;
    const refresh=async()=>{
      try {
        const rows=await VidFlowDownload.getAll();
        if(active){setItem(rows.find(row=>row.videoId===videoId));setError(undefined);}
      } catch(e){if(active)setError(e);}
    };
    void refresh();
    const timer=setInterval(refresh,1000);
    return ()=>{active=false;clearInterval(timer);};
  },[videoId]);
  return {...(item?.videoId===videoId?item:undefined),error,
    pause:()=>VidFlowDownload.pause(videoId),resume:()=>VidFlowDownload.resume(videoId),
    retry:(fresh?:DownloadOptions)=>VidFlowDownload.retry(videoId,fresh),cancel:()=>VidFlowDownload.cancel(videoId),
    remove:()=>VidFlowDownload.remove(videoId)};
}
