#import <AVFoundation/AVFoundation.h>

@interface VFLoop : NSObject
@property(nonatomic,copy) void (^onEvent)(NSString *event, NSString *value);
@property(nonatomic,copy) void (^onPauseRequested)(void);

- (instancetype)initWithPlayer:(AVPlayer *)player;
- (void)configure:(NSDictionary *)config;
- (BOOL)handleDidPlayToEnd;
- (void)clearObserver;
@end
