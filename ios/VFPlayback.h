#import <AVKit/AVKit.h>

@interface VFSurface : UIView
@property(nonatomic,readonly) AVPlayerLayer *videoLayer;
@end

@interface VFPlayback : NSObject
@property(nonatomic,copy) void (^event)(NSString *, NSString *);
@property(nonatomic) BOOL paused;
@property(nonatomic) float speed;
@property(nonatomic,readonly) BOOL mayPlay;
+ (UIInterfaceOrientationMask)orientationMask NS_SWIFT_NAME(orientationMask());
- (instancetype)initWithHost:(UIView *)host player:(AVPlayer *)player
                   controller:(AVPlayerViewController *)controller surface:(VFSurface *)surface;
- (void)configure:(NSDictionary *)policy native:(BOOL)native;
- (void)enter;
- (void)background;
- (void)foreground;
- (void)acquireAudio;
- (void)updateNowPlaying;
- (void)reset;
@end
