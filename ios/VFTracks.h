#import <AVFoundation/AVFoundation.h>

@interface VFTracks : NSObject
+ (NSString *)applyPreferences:(NSDictionary *)prefs
                      player:(AVPlayer *)player
                        item:(AVPlayerItem *)item;
@end
