#import <AVFoundation/AVFoundation.h>

@interface VFBuffer : NSObject
@property(nonatomic,readonly) double preferredForwardBufferSeconds;
@property(nonatomic,readonly) BOOL waitsToMinimizeStalling;

- (void)configure:(NSDictionary *)config;
- (void)applyToPlayer:(AVPlayer *)player item:(AVPlayerItem *)item;
@end
