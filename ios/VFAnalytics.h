#import <AVFoundation/AVFoundation.h>

@interface VFAnalytics : NSObject
@property(nonatomic,readonly) double startupLatencyMs;
@property(nonatomic,readonly) double averageBitrate;
@property(nonatomic,readonly) double droppedFrames;
@property(nonatomic,readonly) double videoWidth;
@property(nonatomic,readonly) double videoHeight;

- (void)markLoadStart;
- (void)markFirstReady;
- (void)sampleItem:(AVPlayerItem *)item
            isLive:(BOOL *)isLive
     seekableStart:(double *)seekableStart
       seekableEnd:(double *)seekableEnd
     liveLatencyMs:(double *)liveLatencyMs;
@end
