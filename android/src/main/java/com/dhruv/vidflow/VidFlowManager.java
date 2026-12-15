package com.dhruv.vidflow;

import com.facebook.react.uimanager.annotations.ReactProp;
import com.facebook.react.uimanager.*;
import com.facebook.react.viewmanagers.*;
import java.util.*;

public final class VidFlowManager extends SimpleViewManager<VidFlowView>
        implements DhruvVidFlowManagerInterface<VidFlowView> {
    private final ViewManagerDelegate<VidFlowView> delegate = new DhruvVidFlowManagerDelegate<>(this);
    protected ViewManagerDelegate<VidFlowView> getDelegate() { return delegate; }
    public String getName() { return "DhruvVidFlow"; }
    protected VidFlowView createViewInstance(ThemedReactContext c) { return new VidFlowView(c); }
    @ReactProp(name="configuration")
    public void setConfiguration(VidFlowView v, String s) { v.load(s); }
    @ReactProp(name="paused", defaultBoolean=true)
    public void setPaused(VidFlowView v, boolean paused) { v.paused = paused; v.sync(); }
    @ReactProp(name="speed", defaultDouble=1.0)
    public void setSpeed(VidFlowView v, double speed) { v.player.setPlaybackSpeed(speed > 0 ? (float)speed : 1f); }
    @ReactProp(name="preferences")
    public void setPreferences(VidFlowView v,String json) { v.configure(json); }
    @ReactProp(name="lifecycle")
    public void setLifecycle(VidFlowView v,String json) { v.lifecycle.configure(json); }
    @ReactProp(name="security")
    public void setSecurity(VidFlowView v,String json) { v.security.configure(json); }
    @ReactProp(name="pipRequest")
    public void setPipRequest(VidFlowView v,String ticket) {
        if (ticket!=null && !ticket.isEmpty()) v.post(v.lifecycle::enter);
    }
    @ReactProp(name="controls")
    public void setControls(VidFlowView v, boolean show) { v.setUseController(show); }
    @ReactProp(name="seekRequest")
    public void setSeekRequest(VidFlowView v, String request) {
        if (request != null && request.contains(":"))
            v.player.seekTo((long)(Double.parseDouble(request.split(":")[1])*1000));
    }
    public Map<String,Object> getExportedCustomDirectEventTypeConstants() {
        Map<String,Object> events=new HashMap<>();
        events.put("topPlayback", Collections.singletonMap("registrationName","onPlayback"));
        events.put("topLifecycle", Collections.singletonMap("registrationName","onLifecycle"));
        events.put("topSecurity", Collections.singletonMap("registrationName","onSecurity"));
        return events;
    }
    public void onDropViewInstance(VidFlowView v) { v.dispose(); super.onDropViewInstance(v); }
}
