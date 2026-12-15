#import <AVKit/AVKit.h>

@interface VFSecurity : NSObject
@property(nonatomic,copy) void (^event)(NSString *, NSString *);
@property(nonatomic,readonly) BOOL mayPlay;
@property(nonatomic,readonly) BOOL shouldObscure;

- (instancetype)initWithHost:(UIView *)host player:(AVPlayer *)player;
- (void)configure:(NSDictionary *)policy;
- (void)applyShield;
- (void)clearSessionViolations;
- (void)handlePlaybackError:(NSError *)error drmConfigured:(BOOL)drmConfigured;
- (void)reset;
- (void)dispose;
@end
