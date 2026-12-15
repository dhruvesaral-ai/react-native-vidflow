package com.dhruv.vidflow;

import com.facebook.react.BaseReactPackage;
import com.facebook.react.bridge.NativeModule;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.module.model.ReactModuleInfo;
import com.facebook.react.module.model.ReactModuleInfoProvider;
import com.facebook.react.uimanager.ViewManager;
import java.util.Collections;
import java.util.List;

public class VidFlowPackage extends BaseReactPackage {
    @Override public NativeModule getModule(String name, ReactApplicationContext context) {
        return VidFlowDownloads.NAME.equals(name) ? new VidFlowDownloads(context) : null;
    }

    @Override public ReactModuleInfoProvider getReactModuleInfoProvider() {
        return () -> Collections.singletonMap(VidFlowDownloads.NAME,
            new ReactModuleInfo(VidFlowDownloads.NAME, VidFlowDownloads.class.getName(),
                false, false, false, true));
    }

    @Override public List<ViewManager> createViewManagers(ReactApplicationContext context) {
        return Collections.singletonList(new VidFlowManager());
    }
}
