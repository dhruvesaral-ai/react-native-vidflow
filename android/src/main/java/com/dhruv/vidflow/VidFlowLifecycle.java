package com.dhruv.vidflow;

import android.app.Activity;
import android.app.PictureInPictureParams;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageManager;
import android.graphics.Rect;
import android.os.Build;
import android.util.Rational;
import android.view.Window;
import androidx.activity.ComponentActivity;
import androidx.core.app.PictureInPictureModeChangedInfo;
import androidx.core.util.Consumer;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.media3.common.VideoSize;
import com.facebook.react.uimanager.ThemedReactContext;
import org.json.JSONObject;
import org.json.JSONException;

final class VidFlowLifecycle {
    private final VidFlowView view;
    private final ThemedReactContext context;
    private ComponentActivity activity;
    private boolean pip, automatic, background, inPip, leaving, disposed, hidden, pendingEnter;
    private boolean statusVisible, navVisible, optedIn;
    private int previousBehavior;
    private Integer originalOrientation;
    private JSONObject config = new JSONObject();
    private final Consumer<PictureInPictureModeChangedInfo> listener = info -> changed(info.isInPictureInPictureMode());
    private final Runnable leave = this::userLeaving;

    VidFlowLifecycle(VidFlowView v, ThemedReactContext c) { view=v; context=c; }

    void configure(String raw) {
        try { config = new JSONObject(raw == null ? "{}" : raw); }
        catch (JSONException e) { return; }
        pip=config.optBoolean("pip");
        automatic=pip && config.optBoolean("autoPip");
        background=config.optBoolean("background");
        attach();
        updateTitle();
        windowPolicy();
        refresh();
        if (!pip && !background) VidFlowPlaybackService.detach(view);
        if (leaving) view.sync();
    }

    String title() { return config.optString("title",""); }

    private void attach() {
        Activity next = context.getCurrentActivity();
        if (!(next instanceof ComponentActivity) || activity == next) return;
        if (activity != null) unbind();
        activity=(ComponentActivity)next;
        activity.addOnPictureInPictureModeChangedListener(listener);
        activity.addOnUserLeaveHintListener(leave);
    }

    private boolean supported() {
        return Build.VERSION.SDK_INT >= 26 && activity != null && !activity.isFinishing()
            && activity.getPackageManager().hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE);
    }

    private PictureInPictureParams params(boolean auto) {
        VideoSize video=view.player.getVideoSize();
        int width=video.width>0?video.width:16, height=video.height>0?video.height:9;
        int ratio=Math.round(1000*Math.max(0.42f, Math.min(2.38f,(float)width/height)));
        PictureInPictureParams.Builder b=new PictureInPictureParams.Builder().setAspectRatio(new Rational(ratio,1000));
        Rect rect=new Rect();
        if (view.getGlobalVisibleRect(rect) && !rect.isEmpty()) b.setSourceRectHint(rect);
        if (Build.VERSION.SDK_INT >= 31) b.setAutoEnterEnabled(auto);
        return b.build();
    }

    void refresh() {
        if (disposed) return;
        if ((pip || background) && (view.player.isPlaying() || VidFlowPlaybackService.owns(view))) {
            VidFlowPlaybackService.activate(view,background);
        }
        if (Build.VERSION.SDK_INT>=31 && supported() && (optedIn || (automatic && view.player.isPlaying()))) {
            boolean enable=automatic && view.player.isPlaying() && view.isShown();
            try { activity.setPictureInPictureParams(params(enable)); optedIn=enable; }
            catch (RuntimeException e) {
                optedIn=false;
                view.lifecycleEvent("error","PIP_UNAVAILABLE");
            }
        }
    }

    private void userLeaving() {
        if (automatic && view.player.isPlaying() && !inPip && view.isShown()) {
            if (Build.VERSION.SDK_INT<31 && supported()) enter();
            else pendingEnter=optedIn;
        }
    }

    void enter() {
        if (disposed || !pip || inPip) return;
        attach();
        if (supported() && view.player.getCurrentMediaItem()!=null) {
            try {
                VidFlowPlaybackService.activate(view,background);
                pendingEnter=true;
                if (activity.enterPictureInPictureMode(params(automatic && view.player.isPlaying()))) return;
            } catch (RuntimeException ignored) {}
        }
        pendingEnter=false;
        view.lifecycleEvent("error","PIP_UNAVAILABLE");
    }

    private void changed(boolean active) {
        if (disposed || active==inPip || (active && (!pip || !VidFlowPlaybackService.owns(view)))) return;
        inPip=active;
        pendingEnter=false;
        view.lifecycleEvent("pip",Boolean.toString(active));
        windowPolicy();
        view.sync();
    }

    void updateTitle() {
        if (view.player.getCurrentMediaItem()==null) return;
        view.player.setPlaylistMetadata(new androidx.media3.common.MediaMetadata.Builder()
            .setTitle(title()).build());
    }

    boolean shouldPlay() {
        return !leaving || inPip || pendingEnter || (background && VidFlowPlaybackService.owns(view));
    }

    private final Runnable verify = this::verifyEntry;
    private void verifyEntry() {
        if (disposed || !leaving) return;
        pendingEnter=false;
        if (supported()) changed(activity.isInPictureInPictureMode());
        view.sync();
    }

    void pause() {
        leaving=true;
        if (automatic && optedIn) pendingEnter=true;
        if (pendingEnter) view.postDelayed(verify,850);
        view.sync();
    }
    void resume() {
        leaving=false;
        pendingEnter=false;
        view.removeCallbacks(verify);
        attach();
        if (supported()) changed(activity.isInPictureInPictureMode());
        windowPolicy();
        view.sync();
        refresh();
    }

    private void windowPolicy() {
        if (activity==null) return;
        String orientation=(disposed||inPip) ? "auto" : config.optString("orientation","auto");
        try {
            if (!"auto".equals(orientation)) {
                if (originalOrientation==null) originalOrientation=activity.getRequestedOrientation();
                activity.setRequestedOrientation("portrait".equals(orientation) ?
                    ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT : ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
            } else if (originalOrientation!=null) {
                activity.setRequestedOrientation(originalOrientation);
                originalOrientation=null;
            }
        } catch (IllegalStateException e) { view.lifecycleEvent("error","ORIENTATION_UNAVAILABLE"); }
        boolean immersive=!disposed && !inPip && config.optBoolean("immersive");
        if (!immersive && !hidden) return;
        Window window=activity.getWindow();
        WindowInsetsControllerCompat bars=WindowCompat.getInsetsController(window,window.getDecorView());
        if (immersive) {
            if (!hidden) {
                WindowInsetsCompat snapshot=androidx.core.view.ViewCompat.getRootWindowInsets(window.getDecorView());
                statusVisible=snapshot==null || snapshot.isVisible(WindowInsetsCompat.Type.statusBars());
                navVisible=snapshot==null || snapshot.isVisible(WindowInsetsCompat.Type.navigationBars());
                previousBehavior=bars.getSystemBarsBehavior();
            }
            bars.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            bars.hide(WindowInsetsCompat.Type.systemBars());
        } else {
            bars.setSystemBarsBehavior(previousBehavior);
            if (statusVisible) bars.show(WindowInsetsCompat.Type.statusBars());
            if (navVisible) bars.show(WindowInsetsCompat.Type.navigationBars());
        }
        hidden=immersive;
    }

    private void unbind() {
        activity.removeOnPictureInPictureModeChangedListener(listener);
        activity.removeOnUserLeaveHintListener(leave);
        if (optedIn && supported() && Build.VERSION.SDK_INT>=31) {
            try { activity.setPictureInPictureParams(params(false)); } catch (RuntimeException ignored) {}
        }
        optedIn=false;
    }

    void dispose() {
        disposed=true;
        view.removeCallbacks(verify);
        windowPolicy();
        if (activity!=null) unbind();
        activity=null;
        VidFlowPlaybackService.detach(view);
    }
}
