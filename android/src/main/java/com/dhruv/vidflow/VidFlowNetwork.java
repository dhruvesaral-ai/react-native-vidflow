package com.dhruv.vidflow;

import android.content.Context;
import android.media.AudioDeviceCallback;
import android.media.AudioDeviceInfo;
import android.media.AudioManager;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import org.json.JSONException;
import org.json.JSONObject;

/** Monitors active network transport, metered state, and audio output route on Android. */
final class VidFlowNetwork {
    private final VidFlowView view;
    private final ConnectivityManager connectivity;
    private final AudioManager audioManager;
    private boolean registeredNet;
    private boolean registeredAudio;
    private String lastNetworkKey = "";
    private String lastRouteKey = "";

    private final ConnectivityManager.NetworkCallback networkCallback = new ConnectivityManager.NetworkCallback() {
        @Override public void onAvailable(Network network) { postNetwork(); }
        @Override public void onLost(Network network) { postNetwork(); }
        @Override public void onCapabilitiesChanged(Network network, NetworkCapabilities caps) { postNetwork(); }
    };

    private final AudioDeviceCallback audioCallback = new AudioDeviceCallback() {
        @Override public void onAudioDevicesAdded(AudioDeviceInfo[] added) { emitRoute(); }
        @Override public void onAudioDevicesRemoved(AudioDeviceInfo[] removed) { emitRoute(); }
    };

    VidFlowNetwork(VidFlowView view, Context context) {
        this.view = view;
        this.connectivity = context.getSystemService(ConnectivityManager.class);
        this.audioManager = context.getSystemService(AudioManager.class);
    }

    void start() {
        if (connectivity != null && !registeredNet) {
            try {
                connectivity.registerDefaultNetworkCallback(networkCallback);
                registeredNet = true;
            } catch (RuntimeException ignored) {}
        }
        if (audioManager != null && !registeredAudio) {
            try {
                audioManager.registerAudioDeviceCallback(audioCallback, VidFlowService.main);
                registeredAudio = true;
            } catch (RuntimeException ignored) {}
        }
        emitNetwork();
        emitRoute();
    }

    void stop() {
        if (connectivity != null && registeredNet) {
            try { connectivity.unregisterNetworkCallback(networkCallback); } catch (RuntimeException ignored) {}
            registeredNet = false;
        }
        if (audioManager != null && registeredAudio) {
            try { audioManager.unregisterAudioDeviceCallback(audioCallback); } catch (RuntimeException ignored) {}
            registeredAudio = false;
        }
    }

    private void postNetwork() {
        VidFlowService.main.post(this::emitNetwork);
    }

    void emitNetwork() {
        if (connectivity == null) return;
        boolean connected = false;
        String type = "none";
        boolean metered = false;
        try {
            Network active = connectivity.getActiveNetwork();
            NetworkCapabilities caps = active != null ? connectivity.getNetworkCapabilities(active) : null;
            if (caps != null && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)) {
                connected = true;
                metered = !caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED);
                if (caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) type = "wifi";
                else if (caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)) type = "cellular";
                else if (caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)) type = "ethernet";
                else type = "unknown";
            }
        } catch (RuntimeException ignored) {}

        String key = connected + ":" + type + ":" + metered;
        if (key.equals(lastNetworkKey)) return;
        lastNetworkKey = key;
        try {
            view.phase6Event("network", new JSONObject()
                .put("connected", connected)
                .put("type", type)
                .put("metered", metered)
                .toString());
        } catch (JSONException ignored) {}
    }

    void emitRoute() {
        if (audioManager == null) return;
        String routeType = "speaker";
        String name = "";
        try {
            AudioDeviceInfo[] outputs = audioManager.getDevices(AudioManager.GET_DEVICES_OUTPUTS);
            for (AudioDeviceInfo dev : outputs) {
                int t = dev.getType();
                if (t == AudioDeviceInfo.TYPE_BLUETOOTH_A2DP || t == AudioDeviceInfo.TYPE_BLUETOOTH_SCO
                        || t == AudioDeviceInfo.TYPE_BLE_HEADSET || t == AudioDeviceInfo.TYPE_BLE_SPEAKER) {
                    routeType = "bluetooth";
                    name = dev.getProductName() != null ? dev.getProductName().toString() : "";
                    break;
                }
                if (t == AudioDeviceInfo.TYPE_WIRED_HEADSET || t == AudioDeviceInfo.TYPE_WIRED_HEADPHONES
                        || t == AudioDeviceInfo.TYPE_USB_HEADSET) {
                    routeType = "wired";
                    name = dev.getProductName() != null ? dev.getProductName().toString() : "";
                    break;
                }
            }
        } catch (RuntimeException ignored) {}

        String key = routeType + ":" + name;
        if (key.equals(lastRouteKey)) return;
        lastRouteKey = key;
        try {
            view.phase6Event("audio_route", new JSONObject()
                .put("type", routeType)
                .put("name", name)
                .toString());
        } catch (JSONException ignored) {}
    }
}
