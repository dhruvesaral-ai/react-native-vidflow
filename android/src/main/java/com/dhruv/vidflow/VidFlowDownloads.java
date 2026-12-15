package com.dhruv.vidflow;

import android.content.Context;
import androidx.media3.common.*;
import androidx.media3.exoplayer.DefaultRenderersFactory;
import androidx.media3.exoplayer.drm.*;
import androidx.media3.exoplayer.offline.*;
import androidx.media3.exoplayer.trackselection.ExoTrackSelection;
import androidx.media3.datasource.DefaultHttpDataSource;
import com.facebook.react.bridge.*;
import org.json.*;
import java.io.IOException;
import java.util.*;
import java.util.concurrent.*;
import static com.dhruv.vidflow.VidFlowService.*;

public final class VidFlowDownloads extends NativeVidFlowDownloadsSpec {
    static final ExecutorService worker=Executors.newSingleThreadExecutor();
    private static final Set<String> busy=ConcurrentHashMap.newKeySet();
    private final Context app;

    public VidFlowDownloads(ReactApplicationContext context) {
        super(context);
        app=context.getApplicationContext();
    }

    public void execute(String command,String payload,Promise promise) {
        main.post(()->{
            try {
                JSONObject config=new JSONObject(payload);
                instance(app);
                if ("configure".equals(command)) {
                    configure(app,config.getInt("concurrency"),config.getBoolean("wifiOnly"));
                    promise.resolve("null");
                    return;
                }
                worker.execute(()->query(command,config,promise));
            } catch(Exception e) { promise.reject("INIT_FAILED","Cannot initialize download manager"); }
        });
    }

    private void query(String command,JSONObject config,Promise p) {
        String id=config.optString("videoId");
        try {
            if ("storage".equals(command)) {
                p.resolve(new JSONObject().put("freeBytes",app.getNoBackupFilesDir().getUsableSpace())
                    .put("usedBytes",cache.getCacheSpace()).toString());
                return;
            }
            if ("list".equals(command)) {
                JSONArray result=new JSONArray();
                try(DownloadCursor cursor=index.getDownloads()) {
                    while(cursor.moveToNext()) result.put(describe(cursor.getDownload()));
                }
                p.resolve(result.toString());
                return;
            }
            if (!id.matches("[A-Za-z0-9_-]{1,128}")) throw new IllegalArgumentException();
            Download row=index.getDownload(id);
            if ("remaining".equals(command)) {
                if (row==null || row.request.keySetId==null) { p.resolve("null"); return; }
                OfflineLicenseHelper h=license(config);
                try {
                    var remaining=h.getLicenseDurationRemainingSec(row.request.keySetId);
                    long seconds=Math.min(remaining.first,remaining.second);
                    p.resolve(seconds<0 || seconds==Long.MAX_VALUE ? "null" : String.valueOf(seconds));
                } finally { h.release(); }
                return;
            }
            if (busy.contains(id)) { p.reject("BUSY","Preparing download"); return; }
            if ("start".equals(command)) {
                if (row!=null) { p.reject("DUPLICATE","Use retry or remove the existing download"); return; }
                try(DownloadCursor cursor=index.getDownloads()) {
                    while(cursor.moveToNext()) if(cursor.getDownload().request.uri.toString().equals(config.getString("uri"))) {
                        p.reject("DUPLICATE","This URL already has a download"); return;
                    }
                }
                busy.add(id);
                main.post(()->prepare(config,id,p));
                return;
            }
            if (row==null) { p.reject("NOT_FOUND","Unknown download"); return; }
            if ("renew".equals(command)) {
                if (row.state!=Download.STATE_COMPLETED || row.request.keySetId==null) throw new IllegalArgumentException();
                OfflineLicenseHelper h=license(config);
                try {
                    byte[] key=h.renewLicense(row.request.keySetId);
                    DownloadProgress progress=new DownloadProgress();
                    progress.bytesDownloaded=row.getBytesDownloaded();
                    progress.percentDownloaded=row.getPercentDownloaded();
                    index.putDownload(new Download(row.request.copyWithKeySetId(key),row.state,row.startTimeMs,
                        System.currentTimeMillis(),row.contentLength,row.stopReason,row.failureReason,progress));
                } finally { h.release(); }
                p.resolve("null");
                return;
            }
            main.post(()->{
                try {
                    switch(command) {
                        case "remove": case "cancel":
                            DownloadService.sendRemoveDownload(app,VidFlowService.class,id,true);
                            break;
                        case "pause": case "resume":
                            DownloadService.sendSetStopReason(app,VidFlowService.class,id,"pause".equals(command)?1:0,true);
                            break;
                        case "retry":
                            if(row.state!=Download.STATE_FAILED) throw new IllegalArgumentException();
                            DownloadService.sendAddDownload(app,VidFlowService.class,row.request,true);
                            break;
                        default: throw new IllegalArgumentException();
                    }
                    p.resolve("null");
                } catch(Exception e) { p.reject("ACTION_FAILED","Cannot apply download action"); }
            });
        } catch(Exception e) { p.reject("DOWNLOAD_FAILED","Download or license operation failed"); }
    }

    private JSONObject describe(Download row) throws JSONException {
        String status;
        switch(row.state) {
            case Download.STATE_COMPLETED: status="completed"; break;
            case Download.STATE_FAILED: status="failed"; break;
            case Download.STATE_STOPPED: status="paused"; break;
            case Download.STATE_REMOVING: status="removing"; break;
            case Download.STATE_DOWNLOADING: status="downloading"; break;
            default: status="queued";
        }
        return new JSONObject().put("videoId",row.request.id).put("status",status)
            .put("bytes",row.getBytesDownloaded()).put("totalBytes",Math.max(0,row.contentLength))
            .put("progress",row.state==Download.STATE_COMPLETED?1:Math.max(0,row.getPercentDownloaded()/100f))
            .put("protected",row.request.keySetId!=null);
    }

    private OfflineLicenseHelper license(JSONObject c) {
        Map<String,String> headers=c.has("token") ?
            Collections.singletonMap("pallycon-customdata-v2",c.optString("token")) : Collections.emptyMap();
        return OfflineLicenseHelper.newWidevineInstance(c.optString("license",""),true,new DefaultHttpDataSource.Factory(),headers,
            new DrmSessionEventListener.EventDispatcher());
    }

    private void fail(String id,Promise p,String stage,Exception e) {
        busy.remove(id);
        String detail = e == null ? "unknown" : e.getClass().getSimpleName();
        p.reject("PREPARE_FAILED","Download " + stage + " failed (" + detail + "). Check network, storage, stream and offline license entitlement");
    }

    private void prepare(JSONObject c,String id,Promise p) {
        try {
            if(app.getSharedPreferences("dhruv_vidflow",0).getBoolean("wifi",false) && !wifi(app)) {
                busy.remove(id); p.reject("WIFI_REQUIRED","Connect to Wi-Fi before preparing"); return;
            }
            String type=c.getString("type");
            MediaItem media=new MediaItem.Builder().setUri(c.getString("uri")).setMediaId(id)
                .setMimeType("dash".equals(type)?MimeTypes.APPLICATION_MPD:"hls".equals(type)?
                    MimeTypes.APPLICATION_M3U8:MimeTypes.VIDEO_MP4).build();
            DownloadHelper helper=DownloadHelper.forMediaItem(app,media,new DefaultRenderersFactory(app),http);
            helper.prepare(new DownloadHelper.Callback() {
                public void onPrepareError(DownloadHelper h,IOException e) { h.release(); fail(id,p,"prepare",e); }
                public void onPrepared(DownloadHelper h,boolean tracksAvailable) {
                    try {
                        Format protectedFormat=null;
                        for(int i=0;i<h.getPeriodCount();i++) {
                            int height=c.optInt("quality",Integer.MAX_VALUE);
                            h.replaceTrackSelections(i,new TrackSelectionParameters.Builder(app)
                                .setMaxVideoSize(Integer.MAX_VALUE,height).setForceHighestSupportedBitrate(true).build());
                            int renderers = h.getMappedTrackInfo(i).getRendererCount();
                            for (int r = 0; r < renderers; r++) {
                                for (ExoTrackSelection selection : h.getTrackSelections(i, r)) {
                                    for (int t = 0; t < selection.length(); t++) {
                                        Format f = selection.getFormat(t);
                                        if (f.drmInitData == null) continue;
                                        boolean supported = false;
                                        for (int s = 0; s < f.drmInitData.schemeDataCount; s++) {
                                            if (f.drmInitData.get(s).matches(C.WIDEVINE_UUID)) supported = true;
                                        }
                                        if (!supported) throw new IllegalArgumentException("Unsupported offline DRM");
                                        if (protectedFormat == null) protectedFormat = f;
                                    }
                                }
                            }
                        }
                        DownloadRequest request=h.getDownloadRequest(id,null);
                        Format format=protectedFormat;
                        worker.execute(()->acquire(c,request,format,p));
                    } catch(Exception e) { fail(id,p,"track_selection",e); }
                    finally { h.release(); }
                }
            });
        } catch(Exception e) { fail(id,p,"prepare_init",e); }
    }

    private void acquire(JSONObject c,DownloadRequest request,Format format,Promise p) {
        try {
            byte[] key=null;
            if(c.has("license")) {
                if(format==null) throw new IllegalArgumentException("Missing drmInitData in manifest tracks");
                OfflineLicenseHelper h=license(c);
                try { key=h.downloadLicense(format); } finally { h.release(); }
            } else if(format!=null) throw new IllegalArgumentException("Protected stream requires license URL");
            DownloadRequest ready=request.copyWithKeySetId(key);
            main.post(()->{
                try {
                    DownloadService.sendAddDownload(app,VidFlowService.class,ready,true);
                    p.resolve("null");
                } catch(Exception e) { fail(request.id,p,"enqueue",e); }
                finally { busy.remove(request.id); }
            });
        } catch(Exception e) { fail(request.id,p,"offline_license",e); }
    }
}
