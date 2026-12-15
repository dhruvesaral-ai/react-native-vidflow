#import <Foundation/Foundation.h>

@interface VFNetwork : NSObject
@property(nonatomic,copy) void (^onEvent)(NSString *event, NSString *value);

- (void)start;
- (void)stop;
@end
