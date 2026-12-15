package com.dhruv.vidflow;

import android.app.Notification;
import android.content.Context;
import android.net.ConnectivityManager;
import android.net.NetworkCapabilities;
import android.net.Network;
import android.os.Handler;
import android.os.Looper;
import androidx.media3.common.*;
import androidx.media3.database.StandaloneDatabaseProvider;
import androidx.media3.datasource.DefaultHttpDataSource;
import androidx.media3.datasource.cache.*;
import androidx.media3.exoplayer.offline.*;
import androidx.media3.exoplayer.scheduler.*;
import androidx.media3.exoplayer.source.*;
import java.io.File;
import java.util.List;
import java.util.concurrent.Executors;

public final class VidFlowService extends DownloadService {
    private static final String CHANNEL = "dhruv_vidflow";
    private static DownloadManager manager;
    static DefaultDownloadIndex index;
    static SimpleCache cache;
    static final DefaultHttpDataSource.Factory http = new DefaultHttpDataSource.Factory();
    static final Handler main = new Handler(Looper.getMainLooper());

    public VidFlowService() {
        super(49217, 1000, CHANNEL, R.string.dhruv_vidflow_downloads, 0);
    }

    static DownloadManager instance(Context context) {
        if (manager != null) return manager;
        Context app = context.getApplicationContext();
        StandaloneDatabaseProvider db = new StandaloneDatabaseProvider(app);
        cache = new SimpleCache(new File(app.getNoBackupFilesDir(),"dhruv_vidflow_v1"),new NoOpCacheEvictor(),db);
        index = new DefaultDownloadIndex(db,"DhruvVidFlow");
        CacheDataSource.Factory source = new CacheDataSource.Factory().setCache(cache).setUpstreamDataSourceFactory(http);
        manager = new DownloadManager(app,index,new DefaultDownloaderFactory(source,Executors.newFixedThreadPool(6)));
        manager.setMinRetryCount(3);
        ConnectivityManager network = app.getSystemService(ConnectivityManager.class);
        network.registerDefaultNetworkCallback(new ConnectivityManager.NetworkCallback() {
            private void update() { main.post(() -> applyPolicy(app)); }
            public void onAvailable(Network n) { update(); }
            public void onLost(Network n) { update(); }
            public void onCapabilitiesChanged(Network n,NetworkCapabilities c) { update(); }
        });
        applyPolicy(app);
        return manager;
    }

    static boolean wifi(Context app) {
        ConnectivityManager net = app.getSystemService(ConnectivityManager.class);
        NetworkCapabilities c = net.getNetworkCapabilities(net.getActiveNetwork());
        return c != null && c.hasTransport(NetworkCapabilities.TRANSPORT_WIFI);
    }

    static void applyPolicy(Context app) {
        var settings = app.getSharedPreferences(CHANNEL,0);
        manager.setMaxParallelDownloads(settings.getInt("limit",2));
        if (settings.getBoolean("wifi",false) && !wifi(app)) manager.pauseDownloads();
        else manager.resumeDownloads();
    }

    static void configure(Context app,int limit,boolean wifi) {
        app.getSharedPreferences(CHANNEL,0).edit().putBoolean("wifi",wifi).putInt("limit",limit).apply();
        applyPolicy(app);
    }

    @Override public void onCreate() {
        super.onCreate();
        applyPolicy(getApplicationContext());
    }

    @Override public void onTimeout(int startId,int foregroundServiceType) {
        instance(this).pauseDownloads();
        stopSelf();
    }

    protected DownloadManager getDownloadManager() { return instance(this); }
    protected Scheduler getScheduler() { return null; }
    protected Notification getForegroundNotification(List<Download> rows,int unmet) {
        return new DownloadNotificationHelper(this,CHANNEL).buildProgressNotification(
            this,android.R.drawable.stat_sys_download,null,null,rows,unmet);
    }

    static MediaSource offline(Download row,String title) {
        if (row==null || row.state!=Download.STATE_COMPLETED) throw new IllegalArgumentException();
        DownloadRequest req=row.request;
        MediaItem.Builder item=req.toMediaItem().buildUpon().setMediaMetadata(new MediaMetadata.Builder().setTitle(title).build());
        if (req.keySetId!=null) {
            item.setDrmConfiguration(new MediaItem.DrmConfiguration.Builder(C.WIDEVINE_UUID)
                .setKeySetId(req.keySetId).build());
        }
        // No network fallback. Missing segments must surface as errors.
        CacheDataSource.Factory local = new CacheDataSource.Factory().setCache(cache)
            .setCacheWriteDataSinkFactory(null).setUpstreamDataSourceFactory(null);
        return new DefaultMediaSourceFactory(local).createMediaSource(item.build());
    }
}
