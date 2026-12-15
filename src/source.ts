export type Source = OnlineSource | {type:"offline";videoId:string};

export function checkId(id:string) {
  if (typeof id!=="string" || !/^[A-Za-z0-9_-]{1,128}$/.test(id)) throw Error("Invalid video ID");
}

export type OnlineSource = {
  uri: string;
  type: 'hls' | 'dash' | 'mp4';
  drm?: {type:'widevine' | 'fairplay'; licenseUrl:string; token:string; certificateUrl?:string; contentId?:string};
};

function https(url?:string) {
  return !!url && /^https:\/\/[^\s/?#@]+(?:[/?#][^\s]*)?$/i.test(url);
}

export function configuration(source:Source, platform:string) {
  if (source.type==="offline") {
    checkId(source.videoId);
    return JSON.stringify({type:"offline",videoId:source.videoId});
  }
  const {uri,type,drm} = source;
  if (!https(uri)) throw Error('Expected an HTTPS media URL');
  if (!['hls','dash','mp4'].includes(type)) throw Error('Unsupported format');
  if (platform === 'ios' && type === 'dash') throw Error('Use HLS on iOS');
  if (!drm) return JSON.stringify({uri,type});
  if (!https(drm.licenseUrl) || !drm.token.trim() || /[\r\n]/.test(drm.token))
    throw Error('Invalid DRM credentials');
  if (platform === 'android' && drm.type === 'widevine' && type === 'dash')
    return JSON.stringify({uri,type,license:drm.licenseUrl,token:drm.token});
  if (platform === 'ios' && drm.type === 'fairplay' && type === 'hls' && https(drm.certificateUrl) && drm.contentId)
    return JSON.stringify({uri,type,license:drm.licenseUrl,token:drm.token,certificate:drm.certificateUrl,contentId:drm.contentId});
  throw Error('Expected DASH/Widevine on Android or HLS/FairPlay with certificate and content ID on iOS');
}


