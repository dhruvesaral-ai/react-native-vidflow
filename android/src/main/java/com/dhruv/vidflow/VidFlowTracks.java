package com.dhruv.vidflow;

import androidx.media3.common.C;
import androidx.media3.common.Format;
import androidx.media3.common.TrackSelectionOverride;
import androidx.media3.common.TrackSelectionParameters;
import androidx.media3.common.Tracks;
import androidx.media3.exoplayer.ExoPlayer;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Handles rich track enumeration and adaptive/manual selection on Media3 ExoPlayer. */
final class VidFlowTracks {
    static String serialize(Tracks groups) {
        JSONArray heights = new JSONArray();
        JSONArray audio = new JSONArray();
        JSONArray subs = new JSONArray();
        int groupIndex = 0;
        try {
            for (Tracks.Group g : groups.getGroups()) {
                for (int i = 0; i < g.length; i++) {
                    if (!g.isTrackSupported(i)) continue;
                    Format f = g.getTrackFormat(i);
                    if (g.getType() == C.TRACK_TYPE_VIDEO && f.height > 0) {
                        heights.put(f.height);
                    }
                    if (g.getType() != C.TRACK_TYPE_AUDIO && g.getType() != C.TRACK_TYPE_TEXT) continue;
                    JSONArray list = g.getType() == C.TRACK_TYPE_AUDIO ? audio : subs;
                    String label = f.label;
                    if ((label == null || label.isEmpty()) && f.language != null) {
                        label = Locale.forLanguageTag(f.language).getDisplayLanguage();
                    }
                    JSONObject item = new JSONObject()
                        .put("id", groupIndex + ":" + i)
                        .put("label", label == null || label.isEmpty() ? "Track " + (list.length() + 1) : label)
                        .put("selected", g.isTrackSelected(i))
                        .put("isDefault", (f.selectionFlags & C.SELECTION_FLAG_DEFAULT) != 0);
                    if (f.language != null && !f.language.isEmpty()) item.put("language", f.language);
                    if (f.codecs != null && !f.codecs.isEmpty()) item.put("codec", f.codecs);
                    if (f.bitrate != Format.NO_VALUE && f.bitrate > 0) item.put("bitrate", f.bitrate);
                    if (f.channelCount != Format.NO_VALUE && f.channelCount > 0) item.put("channelCount", f.channelCount);
                    if (f.sampleRate != Format.NO_VALUE && f.sampleRate > 0) item.put("sampleRate", f.sampleRate);
                    if ((f.roleFlags & C.ROLE_FLAG_DESCRIBES_VIDEO) != 0) item.put("role", "description");
                    else if ((f.roleFlags & C.ROLE_FLAG_ALTERNATE) != 0) item.put("role", "alternate");
                    else item.put("role", "main");
                    list.put(item);
                }
                groupIndex++;
            }
            return new JSONObject()
                .put("heights", heights)
                .put("audio", audio)
                .put("subtitles", subs)
                .toString();
        } catch (JSONException ignored) {
            return "";
        }
    }

    static void applyVolume(ExoPlayer player, JSONObject prefs) {
        if (player == null || prefs == null) return;
        boolean muted = prefs.optBoolean("muted", false);
        float volume = (float) Math.max(0d, Math.min(1d, prefs.optDouble("volume", 1d)));
        player.setVolume(muted ? 0f : volume);

    }

    static void apply(ExoPlayer player, JSONObject prefs) {
        if (player == null || prefs == null) return;
        applyVolume(player, prefs);
        int maxHeight = prefs.optInt("quality", 0);
        int minHeight = prefs.optInt("minHeight", 0);
        int maxBitrate = prefs.optInt("maxBitrate", 0);
        String audio = prefs.optString("audio", "auto");
        String sub = prefs.optString("subtitles", "off");
        String preferredLang = prefs.optString("preferredAudioLanguage", "");

        TrackSelectionParameters.Builder b = player.getTrackSelectionParameters().buildUpon()
            .clearOverrides()
            .setTrackTypeDisabled(C.TRACK_TYPE_TEXT, "off".equals(sub))
            .setMaxVideoSize(Integer.MAX_VALUE, maxHeight > 0 ? maxHeight : Integer.MAX_VALUE)
            .setMinVideoSize(0, minHeight > 0 ? minHeight : 0)
            .setMaxVideoBitrate(maxBitrate > 0 ? maxBitrate : Integer.MAX_VALUE);

        if ("auto".equals(audio) && !preferredLang.isEmpty()) {
            b.setPreferredAudioLanguage(preferredLang);
        } else {
            b.setPreferredAudioLanguage(null);
        }

        int groupIndex = 0;
        for (Tracks.Group g : player.getCurrentTracks().getGroups()) {
            for (int i = 0; i < g.length; i++) {
                String id = groupIndex + ":" + i;
                if (g.isTrackSupported(i)
                    && ((g.getType() == C.TRACK_TYPE_AUDIO && audio.equals(id))
                        || (g.getType() == C.TRACK_TYPE_TEXT && sub.equals(id)))) {
                    b.setOverrideForType(new TrackSelectionOverride(g.getMediaTrackGroup(), i));
                }
            }
            groupIndex++;
        }
        player.setTrackSelectionParameters(b.build());
    }
}
