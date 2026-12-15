import React,{useState} from 'react';
import {Platform,SafeAreaView,ScrollView,Text,TextInput,Pressable,View,StyleSheet} from 'react-native';
import {VidFlowDownload,useVidFlowDownload,VidFlowPlayer,useVidFlowPlayer,validateSource,type Playback,type Source} from '@dhruv_codess/react-native-vidflow';

export default function App(){
  const player=useVidFlowPlayer();
  const videoId='playground';
  const download=useVidFlowDownload(videoId);
  const act=(operation:Promise<void>)=>{
    setMessage('');
    operation.catch(error=>setMessage(String(error)));
  };
  const [uri,setUri]=useState('');
  const [type,setType]=useState<'dash'|'mp4'|'hls'>('hls');
  const [source,setSource]=useState<Source>();
  const [event,report]=useState<Playback>();
  const [message,setMessage]=useState('');
  const button=(title:string,action:()=>void,active=false)=>
    <Pressable key={title} onPress={action} style={[s.button,active&&s.active]}>
      <Text style={s.label}>{title}</Text>
    </Pressable>;
  function load(){
    try{
      const next={uri:uri.trim(),type};
      validateSource(next,Platform.OS);
      setSource(next); report(undefined); setMessage(''); player.play();
    }catch(e){setMessage(String(e));}
  }
  const pos=event?.position||0;
  return <SafeAreaView style={s.page}><ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
    <Text style={s.small}>VIDFLOW   /   PLAYGROUND</Text>
    <Text style={s.title}>Playback</Text>
    <View style={s.screen}>{source ?
      <VidFlowPlayer style={StyleSheet.absoluteFill} source={source} player={player} onPlayback={report}/> :
      <Text style={s.label}>Load an HTTPS stream to begin</Text>}</View>
    <Text style={s.small}>{event?.error||event?.state||'Idle'}    {Math.floor(pos)}s / {Math.floor(event?.duration||0)}s</Text>
    <View style={s.row}>
      {button('−10s',()=>player.seekTo(Math.max(0,pos-10)))}
      {button(player.paused?'Play':'Pause',player.paused?player.play:player.pause,true)}
      {button('+10s',()=>player.seekTo(pos+10))}
    </View>
    <View style={s.row}>{[0.5,1,1.5,2].map(r=>button(r+'×',()=>player.setSpeed(r),player.speed===r))}</View>
    <Text style={s.small}>STREAM SOURCE</Text>
    <TextInput value={uri} onChangeText={setUri} autoCapitalize="none" autoCorrect={false}
      placeholder="https://…" placeholderTextColor="#8292a6" style={s.input}/>
    <View style={s.row}>{(['hls','dash','mp4'] as const).map(t=>button(t.toUpperCase(),()=>setType(t),type===t))}</View>
    {button('Load stream',load,true)}
    <Text style={s.small}>OFFLINE   /   {download.status || 'Empty'}   {Math.round((download.progress||0)*100)}%</Text>
    {!download.status && button('Download',()=>act(VidFlowDownload.start({videoId,url:uri.trim(),type})),true)}
    {download.status==='completed' && button('Play offline',()=>{
      setSource({type:'offline',videoId}); report(undefined); player.play();
    },true)}
    {(download.status==='downloading'||download.status==='queued') && button('Pause download',()=>act(download.pause()))}
    {download.status==='paused' && button('Resume download',()=>act(download.resume()))}
    {download.status==='failed' && button('Retry',()=>act(download.retry({videoId,url:uri.trim(),type})))}
    {download.status && button('Remove download',()=>{
      if(source?.type==='offline'){ player.pause(); setSource(undefined); }
      act(download.remove());
    })}
    <Text style={s.label}>{message || (download.error ? String(download.error) : '')}</Text>
  </ScrollView></SafeAreaView>;
}
const s=StyleSheet.create({
  page:{flex:1,backgroundColor:'#0c1220'},body:{padding:20,gap:16},
  title:{color:'white',fontSize:32,fontWeight:'700'},small:{color:'#81d5cd',letterSpacing:1.2,fontSize:12},
  screen:{aspectRatio:16/9,backgroundColor:'black',alignItems:'center',justifyContent:'center'},
  row:{flexDirection:'row',gap:8},button:{flexGrow:1,padding:13,alignItems:'center',borderRadius:10,backgroundColor:'#233248'},
  active:{backgroundColor:'#146963'},label:{color:'white',fontWeight:'600'},
  input:{color:'white',backgroundColor:'#192438',padding:14,borderRadius:10},
});
