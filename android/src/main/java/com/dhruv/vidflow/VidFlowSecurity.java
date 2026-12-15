package com.dhruv.vidflow;

import android.app.Activity;
import android.hardware.display.DisplayManager;
import android.os.Build;
import android.view.Display;
import android.view.Window;
import android.view.WindowManager;
import androidx.media3.common.PlaybackException;
import androidx.media3.exoplayer.drm.DrmSessionEventListener;
import androidx.media3.exoplayer.drm.OfflineLicenseHelper;
import com.facebook.react.uimanager.ThemedReactContext;
import java.util.Collections;
import java.util.Set;
import java.util.WeakHashMap;
import org.json.JSONException;
import org.json.JSONObject;

/** Manages window security flags, external display monitoring, screenshot hooks, and offline license checks. */
final class VidFlowSecurity {
    private static final WeakHashMap<Window, WindowGuard> WINDOW_GUARDS = new WeakHashMap<>();

    private static final class WindowGuard {
        final boolean initialFlagSecure;
        final Set<VidFlowSecurity> flagHolders = Collections.newSetFromMap(new WeakHashMap<>());
        final Set<VidFlowSecurity> recentsHolders = Collections.newSetFromMap(new WeakHashMap<>());

        WindowGuard(Window window) {
            this.initialFlagSecure =
                (window.getAttributes().flags & WindowManager.LayoutParams.FLAG_SECURE) != 0;
        }
    }

    private final VidFlowView view;
    private final ThemedReactContext context;
    private boolean preventScreenshots;
    private boolean preventScreenRecording;
    private boolean protectAppSwitcher;
    private boolean allowExternalDisplay = true;
    private String captureAction = "pause";
    private int warningSeconds;

    private boolean attached;
    private boolean disposed;
    private boolean externalDisplayConnected;
    private boolean licenseExpired;
    private boolean drmViolation;

    private Window heldWindow;
    private Activity heldActivity;
    private DisplayManager displayManager;
    private boolean displayRegistered;
    private Object screenCaptureCallback;
    private Activity callbackActivity;

    private String offlineVideoId;
    private byte[] offlineKeySetId;
    private boolean licenseChecking;

    private final DisplayManager.DisplayListener displayListener = new DisplayManager.DisplayListener() {
        @Override public void onDisplayAdded(int displayId) { checkExternalDisplays(); }
        @Override public void onDisplayRemoved(int displayId) { checkExternalDisplays(); }
        @Override public void onDisplayChanged(int displayId) { checkExternalDisplays(); }
    };

    private final Runnable licensePoll = new Runnable() {
        @Override public void run() {
            if (disposed || offlineKeySetId == null) return;
            checkOfflineLicenseOnce();
            view.postDelayed(this, 15000);
        }
    };

    VidFlowSecurity(VidFlowView view, ThemedReactContext context) {
        this.view = view;
        this.context = context;
        this.displayManager = context.getSystemService(DisplayManager.class);
    }

    void configure(String raw) {
        JSONObject config;
        try {
            config = new JSONObject(raw == null || raw.isEmpty() ? "{}" : raw);
        } catch (JSONException e) {
            config = new JSONObject();
        }
        preventScreenshots = config.optBoolean("preventScreenshots", false);
        preventScreenRecording = config.optBoolean("preventScreenRecording", false);
        protectAppSwitcher = config.optBoolean("protectAppSwitcher", false);
        allowExternalDisplay = config.optBoolean("allowExternalDisplay", true);
        captureAction = config.optString("captureAction", "pause");
        warningSeconds = Math.max(0, config.optInt("expirationWarningSeconds", 0));

        updateWindowSecurity();
        updateDisplayMonitor();
        updateScreenCaptureCallback();
        view.updateSurfaceVisibility();
        view.sync();
        if (offlineKeySetId != null && !licenseChecking) {
            checkOfflineLicenseOnce();
        }
    }

    void onAttached() {
        attached = true;
        updateWindowSecurity();
        updateDisplayMonitor();
        updateScreenCaptureCallback();
    }

    void onDetached() {
        attached = false;
        releaseWindowSecurity();
        updateDisplayMonitor();
        unregisterScreenCaptureCallback();
    }

    void onHostResume() {
        updateWindowSecurity();
        updateScreenCaptureCallback();
        if (!allowExternalDisplay) checkExternalDisplays();
    }

    void onHostPause() {
        // Keep FLAG_SECURE / recents protection active across host pause so recent-app snapshots stay protected.
    }

    boolean shouldPlay() {
        if (licenseExpired || drmViolation) return false;
        if (!allowExternalDisplay && externalDisplayConnected && !"none".equals(captureAction)) {
            return false;
        }
        return true;
    }

    boolean shouldObscure() {
        if (licenseExpired || drmViolation) return true;
        return !allowExternalDisplay && externalDisplayConnected && !"none".equals(captureAction);
    }

    void clearSessionViolations() {
        licenseExpired = false;
        drmViolation = false;
        stopLicenseMonitor();
        view.updateSurfaceVisibility();
    }

    void startOfflineLicenseMonitor(String videoId, byte[] keySetId) {
        stopLicenseMonitor();
        if (disposed || keySetId == null || keySetId.length == 0) return;
        offlineVideoId = videoId;
        offlineKeySetId = keySetId;
        checkOfflineLicenseOnce();
        view.postDelayed(licensePoll, 15000);
    }

    void stopLicenseMonitor() {
        view.removeCallbacks(licensePoll);
        offlineVideoId = null;
        offlineKeySetId = null;
    }

    private void checkOfflineLicenseOnce() {
        final String videoId = offlineVideoId;
        final byte[] keySetId = offlineKeySetId;
        if (disposed || keySetId == null || licenseChecking) return;
        licenseChecking = true;
        VidFlowDownloads.worker.execute(() -> {
            long remaining = -1;
            OfflineLicenseHelper helper = null;
            try {
                helper = OfflineLicenseHelper.newWidevineInstance(
                    "",
                    false,
                    VidFlowService.http,
                    Collections.emptyMap(),
                    new DrmSessionEventListener.EventDispatcher()
                );
                var pair = helper.getLicenseDurationRemainingSec(keySetId);
                long minSec = Math.min(pair.first, pair.second);
                if (minSec >= 0 && minSec < Long.MAX_VALUE) {
                    remaining = minSec;
                }
            } catch (Exception ignored) {
                // Unknown or transient license inspection error; playback handles hard errors.
            } finally {
                if (helper != null) helper.release();
            }
            final long effective = remaining;
            VidFlowService.main.post(() -> {
                licenseChecking = false;
                if (disposed || offlineKeySetId != keySetId) return;
                if (effective == 0) {
                    licenseExpired = true;
                    view.updateSurfaceVisibility();
                    view.sync();
                    emitJson("license_expired", videoId, 0);
                } else if (effective > 0 && warningSeconds > 0 && effective <= warningSeconds) {
                    emitJson("license_expiring", videoId, effective);
                }
            });
        });
    }

    void handlePlaybackError(PlaybackException error) {
        if (disposed || error == null) return;
        int code = error.errorCode;
        if (code == PlaybackException.ERROR_CODE_DRM_LICENSE_EXPIRED) {
            licenseExpired = true;
            view.updateSurfaceVisibility();
            view.sync();
            emitJson("license_expired", offlineVideoId, 0);
        } else if (code == PlaybackException.ERROR_CODE_DRM_DISALLOWED_OPERATION
                || code == PlaybackException.ERROR_CODE_DRM_DEVICE_REVOKED) {
            drmViolation = true;
            view.updateSurfaceVisibility();
            view.sync();
            view.securityEvent("drm_output_protection", "true");
        }
    }

    private void emitJson(String event, String videoId, long remainingSeconds) {
        try {
            JSONObject obj = new JSONObject();
            if (videoId != null) obj.put("videoId", videoId);
            obj.put("remainingSeconds", remainingSeconds);
            view.securityEvent(event, obj.toString());
        } catch (JSONException ignored) {}
    }

    private void updateWindowSecurity() {
        if (disposed || !attached) {
            releaseWindowSecurity();
            return;
        }
        Activity activity = context.getCurrentActivity();
        Window window = activity != null ? activity.getWindow() : null;
        if (window == null) {
            releaseWindowSecurity();
            return;
        }
        if (heldWindow != null && heldWindow != window) {
            releaseWindowSecurity();
        }
        boolean needFlagSecure = preventScreenshots
            || preventScreenRecording
            || (protectAppSwitcher && Build.VERSION.SDK_INT < 33);
        boolean needRecents = protectAppSwitcher && Build.VERSION.SDK_INT >= 33;

        if (!needFlagSecure && !needRecents) {
            releaseWindowSecurity();
            return;
        }

        WindowGuard guard = WINDOW_GUARDS.get(window);
        if (guard == null) {
            guard = new WindowGuard(window);
            WINDOW_GUARDS.put(window, guard);
        }

        if (needFlagSecure) guard.flagHolders.add(this);
        else guard.flagHolders.remove(this);

        if (needRecents) guard.recentsHolders.add(this);
        else guard.recentsHolders.remove(this);

        heldWindow = window;
        heldActivity = activity;
        syncWindowFlags(window, activity, guard);
    }

    private void releaseWindowSecurity() {
        if (heldWindow == null) return;
        Window window = heldWindow;
        Activity activity = heldActivity;
        heldWindow = null;
        heldActivity = null;
        WindowGuard guard = WINDOW_GUARDS.get(window);
        if (guard == null) return;
        guard.flagHolders.remove(this);
        guard.recentsHolders.remove(this);
        syncWindowFlags(window, activity, guard);
        if (guard.flagHolders.isEmpty() && guard.recentsHolders.isEmpty()) {
            WINDOW_GUARDS.remove(window);
        }
    }

    private static void syncWindowFlags(Window window, Activity activity, WindowGuard guard) {
        if (!guard.flagHolders.isEmpty()) {
            window.addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        } else if (!guard.initialFlagSecure) {
            window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
        }
        if (Build.VERSION.SDK_INT >= 33 && activity != null && !activity.isDestroyed()) {
            try {
                boolean disableRecents = !guard.recentsHolders.isEmpty() || !guard.flagHolders.isEmpty();
                activity.setRecentsScreenshotEnabled(!disableRecents);
            } catch (RuntimeException ignored) {}
        }
    }

    private void updateDisplayMonitor() {
        if (displayManager == null) return;
        boolean needMonitor = !disposed && attached;
        if (needMonitor && !displayRegistered) {
            displayManager.registerDisplayListener(displayListener, VidFlowService.main);
            displayRegistered = true;
            checkExternalDisplays();
        } else if (!needMonitor && displayRegistered) {
            displayManager.unregisterDisplayListener(displayListener);
            displayRegistered = false;
            if (externalDisplayConnected) {
                externalDisplayConnected = false;
                view.updateSurfaceVisibility();
                view.sync();
            }
        }
    }

    private void checkExternalDisplays() {
        if (disposed || displayManager == null) return;
        boolean found = false;
        Display[] displays = displayManager.getDisplays(DisplayManager.DISPLAY_CATEGORY_PRESENTATION);
        if (displays != null) {
            for (Display d : displays) {
                if (d.getDisplayId() != Display.DEFAULT_DISPLAY && d.getState() != Display.STATE_OFF) {
                    found = true;
                    break;
                }
            }
        }
        if (found != externalDisplayConnected) {
            externalDisplayConnected = found;
            view.updateSurfaceVisibility();
            view.sync();
            try {
                JSONObject payload = new JSONObject()
                    .put("connected", found)
                    .put("type", "external");
                view.securityEvent("external_display", payload.toString());
            } catch (JSONException ignored) {}
        }
    }

    private void updateScreenCaptureCallback() {
        if (Build.VERSION.SDK_INT < 34) return;
        Activity activity = context.getCurrentActivity();
        boolean need = !disposed && attached && activity != null && !activity.isFinishing() && !preventScreenshots;
        if (!need) {
            unregisterScreenCaptureCallback();
            return;
        }
        if (callbackActivity == activity && screenCaptureCallback != null) return;
        unregisterScreenCaptureCallback();
        try {
            Activity.ScreenCaptureCallback cb = () -> {
                if (!disposed) view.securityEvent("screenshot", "detected");
            };
            activity.registerScreenCaptureCallback(context.getMainExecutor(), cb);
            screenCaptureCallback = cb;
            callbackActivity = activity;
        } catch (RuntimeException ignored) {}
    }

    private void unregisterScreenCaptureCallback() {
        if (Build.VERSION.SDK_INT < 34 || screenCaptureCallback == null || callbackActivity == null) return;
        try {
            callbackActivity.unregisterScreenCaptureCallback((Activity.ScreenCaptureCallback) screenCaptureCallback);
        } catch (RuntimeException ignored) {}
        screenCaptureCallback = null;
        callbackActivity = null;
    }

    void dispose() {
        disposed = true;
        attached = false;
        stopLicenseMonitor();
        releaseWindowSecurity();
        if (displayManager != null && displayRegistered) {
            displayManager.unregisterDisplayListener(displayListener);
            displayRegistered = false;
        }
        unregisterScreenCaptureCallback();
    }
}
