#import <AVFoundation/AVFoundation.h>

@interface VFFrames : NSObject
@property(nonatomic,copy) void (^onEvent)(NSString *event, NSString *value);

- (void)extractFromAsset:(AVAsset *)asset isDrm:(BOOL)isDrm time:(double)seconds;
- (void)cancel;
@end
