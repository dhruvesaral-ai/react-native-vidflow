#import "VFBuffer.h"

@implementation VFBuffer

- (instancetype)init {
    if ((self = [super init])) {
        _preferredForwardBufferSeconds = 0;
        _waitsToMinimizeStalling = YES;
    }
    return self;
}

- (void)configure:(NSDictionary *)config {
    if (![config isKindOfClass:NSDictionary.class]) return;
    double forward = [config[@"preferredForwardBufferSeconds"] doubleValue];
    _preferredForwardBufferSeconds = forward > 0 ? forward : 0;
    _waitsToMinimizeStalling = config[@"automaticallyWaitsToMinimizeStalling"]
        ? [config[@"automaticallyWaitsToMinimizeStalling"] boolValue]
        : YES;
}

- (void)applyToPlayer:(AVPlayer *)player item:(AVPlayerItem *)item {
    if (player) {
        player.automaticallyWaitsToMinimizeStalling = _waitsToMinimizeStalling;
    }
    if (item) {
        item.preferredForwardBufferDuration = _preferredForwardBufferSeconds;
    }
}
@end
