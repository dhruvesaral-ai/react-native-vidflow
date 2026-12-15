#import "VFAnalytics.h"
#import <QuartzCore/QuartzCore.h>
#include <cmath>

@implementation VFAnalytics {
    CFTimeInterval _loadStart;
    BOOL _readyRecorded;
}

- (void)markLoadStart {
    _loadStart = CACurrentMediaTime();
    _readyRecorded = NO;
    _startupLatencyMs = -1;
    _averageBitrate = -1;
    _droppedFrames = 0;
    _videoWidth = 0;
    _videoHeight = 0;
}

- (void)markFirstReady {
    if (!_readyRecorded && _loadStart > 0) {
        _readyRecorded = YES;
        _startupLatencyMs = MAX(0, (CACurrentMediaTime() - _loadStart) * 1000.0);
    }
}

- (void)sampleItem:(AVPlayerItem *)item
            isLive:(BOOL *)isLive
     seekableStart:(double *)seekableStart
       seekableEnd:(double *)seekableEnd
     liveLatencyMs:(double *)liveLatencyMs {
    *isLive = NO;
    *seekableStart = 0;
    *seekableEnd = 0;
    *liveLatencyMs = -1;
    if (!item) return;

    CGSize ps = item.presentationSize;
    if (ps.width > 0 && ps.height > 0) {
        _videoWidth = ps.width;
        _videoHeight = ps.height;
    }

    AVPlayerItemAccessLogEvent *lastLog = item.accessLog.events.lastObject;
    if (lastLog) {
        if (lastLog.indicatedBitrate > 0) _averageBitrate = lastLog.indicatedBitrate;
        if (lastLog.numberOfDroppedVideoFrames >= 0) _droppedFrames = lastLog.numberOfDroppedVideoFrames;
    }

    BOOL indefinite = CMTIME_IS_INDEFINITE(item.duration);
    *isLive = indefinite;
    NSArray<NSValue *> *ranges = item.seekableTimeRanges;
    if (ranges.count) {
        CMTimeRange range = ranges.lastObject.CMTimeRangeValue;
        double start = CMTimeGetSeconds(range.start);
        double dur = CMTimeGetSeconds(range.duration);
        if (std::isfinite(start) && std::isfinite(dur) && dur >= 0) {
            *seekableStart = MAX(0, start);
            *seekableEnd = MAX(0, start + dur);
            if (indefinite) {
                double current = CMTimeGetSeconds(item.currentTime);
                if (std::isfinite(current)) {
                    *liveLatencyMs = MAX(0, (*seekableEnd - current) * 1000.0);
                }
            }
        }
    }
}
@end
