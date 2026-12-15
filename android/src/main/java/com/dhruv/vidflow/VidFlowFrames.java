package com.dhruv.vidflow;

import android.content.Context;
import android.graphics.Bitmap;
import android.media.MediaMetadataRetriever;
import android.net.Uri;
import java.io.File;
import java.io.FileOutputStream;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HashMap;
import java.util.concurrent.atomic.AtomicInteger;
import org.json.JSONObject;

/** Extracts seek preview frames on background thread for clear/local non-DRM videos only. */
final class VidFlowFrames {
    private static final int MAX_FILES = 40;
    private final VidFlowView view;
    private final File cacheDir;
    private final AtomicInteger ticket = new AtomicInteger();

    VidFlowFrames(VidFlowView view, Context context) {
        this.view = view;
        this.cacheDir = new File(context.getCacheDir(), "vidflow_frames");
    }

    void cancel() {
        ticket.incrementAndGet();
    }

    void extract(String mediaUri, boolean isDrm, double timeSeconds) {
        if (isDrm || mediaUri == null || mediaUri.isEmpty() || timeSeconds < 0) return;
        final int runId = ticket.incrementAndGet();
        VidFlowDownloads.worker.execute(() -> {
            if (ticket.get() != runId) return;
            MediaMetadataRetriever retriever = new MediaMetadataRetriever();
            Bitmap frame = null;
            try {
                if (mediaUri.startsWith("http://") || mediaUri.startsWith("https://")) {
                    retriever.setDataSource(mediaUri, new HashMap<>());
                } else {
                    retriever.setDataSource(view.getContext(), Uri.parse(mediaUri));
                }
                if (ticket.get() != runId) return;
                long us = Math.round(timeSeconds * 1_000_000d);
                frame = retriever.getFrameAtTime(us, MediaMetadataRetriever.OPTION_CLOSEST_SYNC);
                if (frame == null || ticket.get() != runId) return;

                if (!cacheDir.exists()) cacheDir.mkdirs();
                trimCache();
                File out = new File(cacheDir, "frame_" + Math.abs(mediaUri.hashCode()) + "_" + Math.round(timeSeconds * 10) + ".jpg");
                try (FileOutputStream fos = new FileOutputStream(out)) {
                    frame.compress(Bitmap.CompressFormat.JPEG, 80, fos);
                }
                if (ticket.get() != runId) return;
                String payload = new JSONObject()
                    .put("time", timeSeconds)
                    .put("uri", Uri.fromFile(out).toString())
                    .toString();
                VidFlowService.main.post(() -> view.phase6Event("frame_extracted", payload));
            } catch (Exception ignored) {
                // Fall back silently to timestamp-only scrubbing in JS.
            } finally {
                if (frame != null) frame.recycle();
                try { retriever.release(); } catch (Exception ignored) {}
            }
        });
    }

    private void trimCache() {
        File[] files = cacheDir.listFiles();
        if (files == null || files.length <= MAX_FILES) return;
        Arrays.sort(files, Comparator.comparingLong(File::lastModified));
        for (int i = 0; i < files.length - MAX_FILES; i++) {
            files[i].delete();
        }
    }
}
