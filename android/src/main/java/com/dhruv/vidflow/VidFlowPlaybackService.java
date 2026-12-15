package com.dhruv.vidflow;

import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import androidx.media3.session.MediaSession;
import androidx.media3.session.MediaSessionService;

/** One system transport session for the most recently playing mounted view. */
public final class VidFlowPlaybackService extends MediaSessionService {
    private static VidFlowView owner;
    private static MediaSession media;
    private static VidFlowPlaybackService service;
    private static boolean foregroundRequested;

    static boolean owns(VidFlowView view) { return owner == view; }

    static void activate(VidFlowView view, boolean background) {
        Context app = view.getContext().getApplicationContext();
        if (owner != null && owner != view) {
            VidFlowView previous = owner;
            detach(previous);
            previous.player.pause();
        }
        if (owner == view && background == foregroundRequested) return;
        if (owner == view) detach(view);
        try {
            MediaSession.Builder builder = new MediaSession.Builder(app, view.player).setId("VidFlow");
            Intent launch = app.getPackageManager().getLaunchIntentForPackage(app.getPackageName());
            if (launch != null) {
                builder.setSessionActivity(PendingIntent.getActivity(app, 49013, launch,
                    PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT));
            }
            media = builder.build();
            owner = view;
            if (background) {
                foregroundRequested = true;
                app.startService(new Intent(app,VidFlowPlaybackService.class));
            }
        } catch (RuntimeException error) {
            detach(view);
            view.lifecycleEvent("error","MEDIA_SESSION_UNAVAILABLE");
        }
    }

    static void detach(VidFlowView view) {
        if (owner != view) return;
        owner = null;
        foregroundRequested = false;
        if (media != null) {
            if (service != null) service.removeSession(media);
            media.release();
            media = null;
        }
        if (service != null) {
            service.stopForeground(STOP_FOREGROUND_REMOVE);
            service.stopSelf();
        }
    }

    @Override public void onCreate() {
        super.onCreate();
        service = this;
    }

    @Override public int onStartCommand(Intent intent,int flags,int startId) {
        if (!foregroundRequested || media == null) {
            stopSelf(startId);
            return START_NOT_STICKY;
        }
        if (!getSessions().contains(media)) addSession(media);
        return super.onStartCommand(intent,flags,startId);
    }

    @Override public MediaSession onGetSession(MediaSession.ControllerInfo controller) {
        return foregroundRequested ? media : null;
    }

    @Override public void onTaskRemoved(Intent root) {
        if (owner != null) {
            owner.player.pause();
            detach(owner);
        }
        stopSelf();
    }

    @Override public void onDestroy() {
        if (service == this) {
            service = null;
            foregroundRequested = false;
        }
        super.onDestroy();
    }
}
