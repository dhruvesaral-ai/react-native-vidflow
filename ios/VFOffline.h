#import <AVFoundation/AVFoundation.h>

@interface VFKeyLoader : NSObject <AVAssetResourceLoaderDelegate, NSURLSessionTaskDelegate>
@property(nonatomic,copy) NSDictionary *config;
@property(nonatomic,copy) void (^onPersistentKey)(NSData *);
@end

@interface VFOffline : NSObject
+ (NSURL *)localURL:(NSString *)videoID;
+ (NSData *)key:(NSString *)videoID;
+ (BOOL)handleSession:(NSString *)identifier completion:(void (^)(void))completion NS_SWIFT_NAME(handleSession(_:completion:));
@end
