#import "VFLoop.h"
#import <QuartzCore/QuartzCore.h>

@implementation VFLoop {
    __weak AVPlayer *_player;
    id _boundaryObserver;
    NSString *_mode;
    double _start;
    double _end;
    NSInteger _maxCount;
    NSInteger _iteration;
    BOOL _pauseOnComplete;
    CFTimeInterval _lastTrigger;
}

- (instancetype)initWithPlayer:(AVPlayer *)player {
    if ((self = [super init])) {
        _player = player;
        _mode = @"off";
    }
    return self;
}

- (void)configure:(NSDictionary *)config {
    [self clearObserver];
    _iteration = 0;
    _mode = [config[@"mode"] isKindOfClass:NSString.class] ? config[@"mode"] : @"off";
    _start = config[@"start"] ? [config[@"start"] doubleValue] : -1;
    _end = config[@"end"] ? [config[@"end"] doubleValue] : -1;
    _maxCount = MAX(0, [config[@"count"] integerValue]);
    _pauseOnComplete = [config[@"pauseOnComplete"] boolValue];

    if ([_mode isEqual:@"range"] && _start >= 0 && _end > _start && _player) {
        CMTime boundary = CMTimeMakeWithSeconds(_end, 600);
        __weak VFLoop *weakSelf = self;
        _boundaryObserver = [_player addBoundaryTimeObserverForTimes:@[[NSValue valueWithCMTime:boundary]]
                                                               queue:dispatch_get_main_queue()
                                                          usingBlock:^{
            [weakSelf boundaryHit];
        }];
    }
}

- (void)boundaryHit {
    if (![_mode isEqual:@"range"] || !_player) return;
    CFTimeInterval now = CACurrentMediaTime();
    if (now - _lastTrigger < 0.25) return;
    _lastTrigger = now;

    _iteration += 1;
    if (_maxCount > 0 && _iteration >= _maxCount) {
        _mode = @"off";
        [self clearObserver];
        if (_pauseOnComplete) {
            [_player pause];
            if (self.onPauseRequested) self.onPauseRequested();
        }
        [self emit:@"loop_complete" count:_iteration];
        return;
    }
    [_player seekToTime:CMTimeMakeWithSeconds(_start, 600) toleranceBefore:kCMTimeZero toleranceAfter:kCMTimeZero];
    [self emit:@"loop_start" count:_iteration];
}

- (BOOL)handleDidPlayToEnd {
    if (![_mode isEqual:@"one"] || !_player) return NO;
    _iteration += 1;
    if (_maxCount > 0 && _iteration >= _maxCount) {
        _mode = @"off";
        if (_pauseOnComplete) {
            [_player pause];
            if (self.onPauseRequested) self.onPauseRequested();
        }
        [self emit:@"loop_complete" count:_iteration];
        return NO;
    }
    [_player seekToTime:kCMTimeZero];
    [_player play];
    [self emit:@"loop_start" count:_iteration];
    return YES;
}

- (void)emit:(NSString *)kind count:(NSInteger)count {
    if (!self.onEvent) return;
    NSDictionary *payload = @{
        @"mode": _mode ?: @"off",
        @"iteration": @(count),
        @"start": @(_start),
        @"end": @(_end),
    };
    NSData *data = [NSJSONSerialization dataWithJSONObject:payload options:0 error:nil];
    if (data) {
        NSString *json = [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding];
        if (json) self.onEvent(kind, json);
    }
}

- (void)clearObserver {
    if (_boundaryObserver && _player) {
        [_player removeTimeObserver:_boundaryObserver];
        _boundaryObserver = nil;
    }
}

- (void)dealloc {
    [self clearObserver];
}
@end
