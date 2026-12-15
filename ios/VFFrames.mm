#import "VFFrames.h"
#import <UIKit/UIKit.h>

@implementation VFFrames {
    AVAssetImageGenerator *_generator;
    NSUInteger _ticket;
}

- (void)cancel {
    _ticket += 1;
    [_generator cancelAllCGImageGeneration];
    _generator = nil;
}

- (void)extractFromAsset:(AVAsset *)asset isDrm:(BOOL)isDrm time:(double)seconds {
    if (isDrm || !asset || seconds < 0) return;
    [self cancel];
    NSUInteger currentTicket = _ticket;

    AVAssetImageGenerator *gen = [AVAssetImageGenerator assetImageGeneratorWithAsset:asset];
    gen.appliesPreferredTrackTransform = YES;
    gen.maximumSize = CGSizeMake(320, 180);
    _generator = gen;

    CMTime target = CMTimeMakeWithSeconds(seconds, 600);
    __weak VFFrames *weakSelf = self;
    [gen generateCGImagesAsynchronouslyForTimes:@[[NSValue valueWithCMTime:target]]
                              completionHandler:^(CMTime requestedTime, CGImageRef image, CMTime actualTime,
                                                  AVAssetImageGeneratorResult result, NSError *error) {
        if (result != AVAssetImageGeneratorSucceeded || !image) return;
        UIImage *uiImage = [UIImage imageWithCGImage:image];
        NSData *jpeg = UIImageJPEGRepresentation(uiImage, 0.8);
        if (!jpeg.length) return;

        NSString *cacheDir = [NSSearchPathForDirectoriesInDomains(NSCachesDirectory, NSUserDomainMask, YES).firstObject
                              stringByAppendingPathComponent:@"vidflow_frames"];
        [NSFileManager.defaultManager createDirectoryAtPath:cacheDir withIntermediateDirectories:YES attributes:nil error:nil];
        NSString *filePath = [cacheDir stringByAppendingPathComponent:
                              [NSString stringWithFormat:@"frame_%.1f.jpg", seconds]];
        if (![jpeg writeToFile:filePath atomically:YES]) return;

        dispatch_async(dispatch_get_main_queue(), ^{
            VFFrames *strong = weakSelf;
            if (!strong || strong->_ticket != currentTicket || !strong.onEvent) return;
            NSDictionary *payload = @{
                @"time": @(seconds),
                @"uri": [NSURL fileURLWithPath:filePath].absoluteString ?: @"",
            };
            NSData *data = [NSJSONSerialization dataWithJSONObject:payload options:0 error:nil];
            if (data) {
                NSString *json = [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding];
                if (json) strong.onEvent(@"frame_extracted", json);
            }
        });
    }];
}

- (void)dealloc {
    [self cancel];
}
@end
