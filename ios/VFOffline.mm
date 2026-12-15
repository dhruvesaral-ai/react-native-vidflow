#import "VFOffline.h"
#include <cmath>
#import <Security/Security.h>
#import <DhruvVidFlowSpec/DhruvVidFlowSpec.h>

static NSString *const VFIndex = @"com.dhruv.vidflow.index.v1";
static NSString *const VFPolicy = @"com.dhruv.vidflow.policy";
static NSString *const VFSession = @"com.dhruv.vidflow.downloads.";

static NSURL *VFURL(NSString *path) {
    if (!path.length || path.isAbsolutePath || [path.pathComponents containsObject:@".."]) return nil;
    return [NSURL fileURLWithPath:[NSHomeDirectory() stringByAppendingPathComponent:path]];
}

static NSDictionary *VFQuery(NSString *vid) {
    return @{(__bridge id)kSecClass:(__bridge id)kSecClassGenericPassword,
        (__bridge id)kSecAttrService:VFIndex,(__bridge id)kSecAttrAccount:vid};
}

@interface VFOffline () <AVAssetDownloadDelegate, NSURLSessionDownloadDelegate>
@end

@implementation VFOffline {
    NSMutableDictionary<NSString *, NSMutableDictionary *> *_rows;
    NSMutableDictionary<NSString *, NSURLSessionTask *> *_tasks;
    NSMutableDictionary<NSString *, id> *_preparing;
    NSMutableDictionary<NSString *, id> *_handlers;
    NSMutableDictionary<NSString *, NSURLSession *> *_sessions;
    NSMutableDictionary *_retry;
    NSMutableArray *_waiting;
    NSInteger _restoring;
    NSInteger _limit;
    BOOL _wifi;
}
+ (instancetype)shared {
    static VFOffline *manager;
    static dispatch_once_t once;
    dispatch_once(&once, ^{ manager = [VFOffline new]; });
    return manager;
}
+ (NSData *)key:(NSString *)vid {
    NSMutableDictionary *query = [VFQuery(vid) mutableCopy];
    query[(__bridge id)kSecReturnData] = @YES;
    CFTypeRef result = NULL;
    if (SecItemCopyMatching((__bridge CFDictionaryRef)query,&result) != errSecSuccess) return nil;
    return CFBridgingRelease(result);
}
+ (NSURL *)localURL:(NSString *)vid {
    NSDictionary *r = [NSUserDefaults.standardUserDefaults dictionaryForKey:VFIndex][vid];
    if (![r[@"status"] isEqual:@"completed"]) return nil;
    NSURL *url = VFURL(r[@"file"]);
    if (!url || ![NSFileManager.defaultManager fileExistsAtPath:url.path]) return nil;
    if ([r[@"protected"] boolValue] && ![self key:vid]) return nil;
    return url;
}
+ (BOOL)handleSession:(NSString *)identifier completion:(void (^)(void))completion {
    if (![identifier hasPrefix:VFSession]) return NO;
    VFOffline *m = [self shared];
    m->_handlers[identifier] = [completion copy];
    return YES;
}
- (void)URLSessionDidFinishEventsForBackgroundURLSession:(NSURLSession *)session {
    NSString *name = session.configuration.identifier;
    void (^done)(void) = _handlers[name];
    [_handlers removeObjectForKey:name];
    if (done) done();
}
- (instancetype)init {
    if ((self = [super init])) {
        _rows = [NSMutableDictionary new];
        _tasks = [NSMutableDictionary new];
        _preparing = [NSMutableDictionary new];
        _handlers = [NSMutableDictionary new];
        _sessions = [NSMutableDictionary new];
        _retry = [NSMutableDictionary new];
        _waiting = [NSMutableArray new];
        NSUserDefaults *defaults = NSUserDefaults.standardUserDefaults;
        NSDictionary *policy = [defaults dictionaryForKey:VFPolicy];
        _limit = MAX(1,[policy[@"concurrency"] integerValue] ?: 2);
        _wifi = [policy[@"wifiOnly"] boolValue];
        NSDictionary *saved = [defaults dictionaryForKey:VFIndex];
        for (NSString *vid in saved) _rows[vid] = [saved[vid] mutableCopy];
        _restoring = 4;
        for (NSString *suffix in @[@"hls",@"mp4",@"hls.wifi",@"mp4.wifi"]) {
            NSString *identifier = [VFSession stringByAppendingString:suffix];
            NSURLSessionConfiguration *c = [NSURLSessionConfiguration backgroundSessionConfigurationWithIdentifier:identifier];
            c.allowsCellularAccess = ![suffix hasSuffix:@".wifi"];
            c.sessionSendsLaunchEvents = YES;
            NSURLSession *session;
            if ([suffix hasPrefix:@"hls"]) {
                session = [AVAssetDownloadURLSession sessionWithConfiguration:c assetDownloadDelegate:self delegateQueue:NSOperationQueue.mainQueue];
            } else {
                session = [NSURLSession sessionWithConfiguration:c delegate:self delegateQueue:NSOperationQueue.mainQueue];
            }
            _sessions[suffix] = session;
            [session getAllTasksWithCompletionHandler:^(NSArray<__kindof NSURLSessionTask *> *tasks) {
                dispatch_async(dispatch_get_main_queue(), ^{
                    for (NSURLSessionTask *task in tasks) {
                        NSString *vid = task.taskDescription;
                        if (!vid || !self->_rows[vid]) { [task cancel]; continue; }
                        self->_tasks[vid] = task;
                    }
                    if (--self->_restoring == 0) {
                        for (NSString *vid in self->_rows) {
                            NSMutableDictionary *r = self->_rows[vid];
                            if ([r[@"status"] isEqual:@"completed"] || [r[@"status"] isEqual:@"failed"]) continue;
                            if (!self->_tasks[vid]) r[@"status"] = @"failed";
                            else if (![r[@"status"] isEqual:@"paused"]) r[@"status"] = @"queued";
                        }
                        [self pump];
                        for (id op in self->_waiting) ((void (^)(void))op)();
                        [self->_waiting removeAllObjects];
                    }
                });
            }];
        }
    }
    return self;
}
- (void)save { [NSUserDefaults.standardUserDefaults setObject:_rows forKey:VFIndex]; }
- (void)pump {
    if (_restoring) return;
    NSInteger count=0;
    for (NSDictionary *r in _rows.allValues) if ([r[@"status"] isEqual:@"downloading"]) count++;
    NSArray *ordered = [_rows.allValues sortedArrayUsingDescriptors:@[[NSSortDescriptor sortDescriptorWithKey:@"created" ascending:YES]]];
    for (NSMutableDictionary *r in ordered) {
        if (count>=_limit) break;
        NSURLSessionTask *task = _tasks[r[@"videoId"]];
        if (task && [r[@"status"] isEqual:@"queued"]) {
            r[@"status"]=@"downloading";
            [task resume];
            count++;
        }
    }
    [self save];
}
- (void)license:(NSDictionary *)config completion:(void (^)(BOOL))completion {
    NSString *vid=config[@"videoId"];
    AVURLAsset *asset=[AVURLAsset URLAssetWithURL:[NSURL URLWithString:config[@"uri"]] options:nil];
    VFKeyLoader *loader=[VFKeyLoader new];
    loader.config=config;
    [asset.resourceLoader setDelegate:loader queue:dispatch_get_main_queue()];
    AVPlayerItem *item=[AVPlayerItem playerItemWithAsset:asset];
    AVPlayer *probe=[AVPlayer playerWithPlayerItem:item];
    probe.muted=YES;
    NSObject *ticket=[NSObject new];
    _preparing[vid]=@[ticket,loader,probe];
    void (^finish)(NSData *)=^(NSData *key){
        if ([self->_preparing[vid] firstObject]!=ticket) return;
        AVPlayer *active=[self->_preparing[vid] lastObject];
        [active replaceCurrentItemWithPlayerItem:nil];
        [self->_preparing removeObjectForKey:vid];
        if (!key.length) { completion(NO); return; }
        NSMutableDictionary *query=[VFQuery(vid) mutableCopy];
        NSDictionary *values=@{(__bridge id)kSecValueData:key,
            (__bridge id)kSecAttrAccessible:(__bridge id)kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly};
        OSStatus result=SecItemUpdate((__bridge CFDictionaryRef)query,(__bridge CFDictionaryRef)values);
        if (result==errSecItemNotFound) {
            [query addEntriesFromDictionary:values];
            result=SecItemAdd((__bridge CFDictionaryRef)query,NULL);
        }
        completion(result==errSecSuccess);
    };
    loader.onPersistentKey=finish;
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW,45*NSEC_PER_SEC),dispatch_get_main_queue(),^{ finish(nil); });
}
- (BOOL)enqueue:(NSDictionary *)config {
    NSString *vid=config[@"videoId"];
    NSString *type=config[@"type"];
    NSURL *url=[NSURL URLWithString:config[@"uri"]];
    NSString *suffix=_wifi ? [type stringByAppendingString:@".wifi"] : type;
    NSURLSession *session=_sessions[suffix];
    if (!session || !url) return NO;
    NSURLSessionTask *task;
    if ([type isEqual:@"mp4"]) task=[session downloadTaskWithURL:url];
    else {
        AVURLAsset *asset=[AVURLAsset URLAssetWithURL:url options:nil];
        NSNumber *height=config[@"quality"];
        NSDictionary *options = height ? @{AVAssetDownloadTaskMinimumRequiredPresentationSizeKey:
            [NSValue valueWithCGSize:CGSizeMake(1,height.doubleValue)]} : nil;
        task=[(AVAssetDownloadURLSession *)session assetDownloadTaskWithURLAsset:asset
            assetTitle:vid assetArtworkData:nil options:options];
    }
    if (!task) return NO;
    task.taskDescription=vid;
    if (!config[@"license"]) _retry[vid]=config;
    _tasks[vid]=task;
    _rows[vid]=[@{@"videoId":vid,@"status":@"queued",@"created":@(NSDate.date.timeIntervalSince1970),
        @"bytes":@0,@"totalBytes":@0,@"progress":@0,@"protected":@(config[@"license"]!=nil)} mutableCopy];
    [self pump];
    return YES;
}
- (void)URLSession:(NSURLSession *)session downloadTask:(NSURLSessionDownloadTask *)task
 didWriteData:(int64_t)delta totalBytesWritten:(int64_t)bytes totalBytesExpectedToWrite:(int64_t)size {
    if (!task.taskDescription || _tasks[task.taskDescription]!=task) return;
    NSMutableDictionary *r=_rows[task.taskDescription];
    r[@"bytes"]=@(bytes);
    r[@"totalBytes"]=@(MAX(0,size));
    r[@"progress"]=@(size>0 ? MIN(1.,(double)bytes/size) : 0);
}
- (void)URLSession:(NSURLSession *)session assetDownloadTask:(AVAssetDownloadTask *)task
 didLoadTimeRange:(CMTimeRange)range totalTimeRangesLoaded:(NSArray<NSValue *> *)ranges
 timeRangeExpectedToLoad:(CMTimeRange)expected {
    if (!task.taskDescription || _tasks[task.taskDescription]!=task) return;
    double loaded=0, duration=CMTimeGetSeconds(expected.duration);
    for (NSValue *v in ranges) loaded+=CMTimeGetSeconds(v.CMTimeRangeValue.duration);
    NSMutableDictionary *r=_rows[task.taskDescription];
    if (std::isfinite(loaded) && duration>0) r[@"progress"]=@(MIN(1.,loaded/duration));
    r[@"bytes"]=@(MAX(0,task.countOfBytesReceived));
}
- (void)URLSession:(NSURLSession *)session downloadTask:(NSURLSessionDownloadTask *)task
 didFinishDownloadingToURL:(NSURL *)location {
    NSString *vid=task.taskDescription;
    NSInteger status=((NSHTTPURLResponse *)task.response).statusCode;
    if (!vid || !_rows[vid] || (_tasks[vid] && _tasks[vid]!=task) || status<200 || status>=300) return;
    NSString *root=@"Library/Application Support/DhruvVidFlow";
    NSURL *dir=VFURL(root);
    [NSFileManager.defaultManager createDirectoryAtURL:dir withIntermediateDirectories:YES attributes:nil error:nil];
    [dir setResourceValue:@YES forKey:NSURLIsExcludedFromBackupKey error:nil];
    NSString *target=[root stringByAppendingPathComponent:[NSUUID.UUID.UUIDString stringByAppendingString:@".mp4"]];
    if ([NSFileManager.defaultManager moveItemAtURL:location toURL:VFURL(target) error:nil]) {
        _rows[vid][@"file"]=target;
        [self save];
    }
}
- (void)URLSession:(NSURLSession *)session assetDownloadTask:(AVAssetDownloadTask *)task
 didFinishDownloadingToURL:(NSURL *)location {
    NSString *vid=task.taskDescription;
    if (!vid || !_rows[vid] || (_tasks[vid] && _tasks[vid]!=task)) return;
    NSString *home=[NSHomeDirectory().stringByResolvingSymlinksInPath stringByAppendingString:@"/"];
    NSString *path=location.path.stringByResolvingSymlinksInPath;
    if ([path hasPrefix:home]) {
        _rows[vid][@"file"]=[path substringFromIndex:home.length];
        [self save];
    }
}
- (void)URLSession:(NSURLSession *)session task:(NSURLSessionTask *)task didCompleteWithError:(NSError *)error {
    NSString *vid=task.taskDescription;
    if (!vid || !_rows[vid] || (_tasks[vid] && _tasks[vid]!=task)) return;
    NSMutableDictionary *r=_rows[vid];
    [_tasks removeObjectForKey:vid];
    if (error || !r[@"file"]) {
        NSURL *partial=VFURL(r[@"file"]);
        if (partial) [NSFileManager.defaultManager removeItemAtURL:partial error:nil];
        [r removeObjectForKey:@"file"];
        r[@"status"]=@"failed";
    }
    else {
        [_retry removeObjectForKey:vid];
        r[@"status"]=@"completed";
        r[@"progress"]=@1;
        r[@"bytes"]=@(MAX([r[@"bytes"] longLongValue],task.countOfBytesReceived));
        r[@"totalBytes"]=r[@"bytes"];
    }
    [self pump];
}
- (void)perform:(NSString *)cmd data:(NSDictionary *)c resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject {
    if (_restoring) {
        [_waiting addObject:[^{ [self perform:cmd data:c resolve:resolve reject:reject]; } copy]];
        return;
    }
    void (^reply)(id)=^(id value){
        NSData *d=[NSJSONSerialization dataWithJSONObject:value ?: NSNull.null options:NSJSONWritingFragmentsAllowed error:nil];
        resolve([[NSString alloc] initWithData:d encoding:NSUTF8StringEncoding]);
    };
    if ([cmd isEqual:@"list"]) {
        NSMutableArray *list=[NSMutableArray new];
        for (NSDictionary *r in _rows.allValues) {
            NSMutableDictionary *row=[r mutableCopy];
            [row removeObjectsForKeys:@[@"file",@"created"]];
            [list addObject:row];
        }
        reply(list); return;
    }
    if ([cmd isEqual:@"storage"]) {
        NSDictionary *disk=[NSFileManager.defaultManager attributesOfFileSystemForPath:NSHomeDirectory() error:nil];
        long long used=0;
        for (NSDictionary *r in _rows.allValues) used+=[r[@"bytes"] longLongValue];
        reply(@{@"freeBytes":disk[NSFileSystemFreeSize] ?: @0,@"usedBytes":@(used)}); return;
    }
    if ([cmd isEqual:@"configure"]) {
        if (_tasks.count && _wifi!=[c[@"wifiOnly"] boolValue]) {
            reject(@"BUSY",@"Change cellular policy before starting transfers",nil); return;
        }
        _limit=MAX(1,MIN(6,[c[@"concurrency"] integerValue]));
        _wifi=[c[@"wifiOnly"] boolValue];
        [NSUserDefaults.standardUserDefaults setObject:c forKey:VFPolicy];
        [self pump]; reply(nil); return;
    }
    NSString *vid=c[@"videoId"];
    if (![vid isKindOfClass:NSString.class] || !vid.length) { reject(@"INVALID_ID",@"Missing video ID",nil); return; }
    if (_preparing[vid]) { reject(@"BUSY",@"License request in progress",nil); return; }
    NSMutableDictionary *r=_rows[vid];
    NSURLSessionTask *task=_tasks[vid];
    if ([cmd isEqual:@"start"] || [cmd isEqual:@"renew"]) {
        BOOL renew=[cmd isEqual:@"renew"];
        if (renew && (![r[@"protected"] boolValue] || ![r[@"status"] isEqual:@"completed"])) {
            reject(@"NOT_FOUND",@"Expected a protected completed download",nil); return;
        }
        if (!renew && r && [r[@"protected"] boolValue] != (c[@"license"]!=nil)) {
            reject(@"DUPLICATE",@"Remove the old item before changing DRM mode",nil); return;
        }
        if (!renew && r && ![r[@"status"] isEqual:@"failed"]) {
            reject(@"DUPLICATE",@"Video already exists",nil); return;
        }
        void (^ready)(BOOL)=^(BOOL ok){
            if (!ok) { reject(@"LICENSE_FAILED",@"Persistent license unavailable",nil); return; }
            if (!renew && ![self enqueue:c]) { reject(@"START_FAILED",@"Could not schedule download",nil); return; }
            reply(nil);
        };
        if (c[@"license"]) [self license:c completion:ready]; else ready(YES);
        return;
    }
    if (!r) { reject(@"NOT_FOUND",@"Unknown download",nil); return; }
    if ([cmd isEqual:@"retry"] && [r[@"status"] isEqual:@"failed"] && _retry[vid]) {
        if ([self enqueue:_retry[vid]]) reply(nil);
        else reject(@"START_FAILED",@"Supply a fresh source to retry",nil);
        return;
    }
    if ([cmd isEqual:@"remaining"]) { reply(nil); return; }
    if ([cmd isEqual:@"remove"] || [cmd isEqual:@"cancel"]) {
        NSURL *file=VFURL(r[@"file"]);
        if (file && [NSFileManager.defaultManager fileExistsAtPath:file.path] &&
            ![NSFileManager.defaultManager removeItemAtURL:file error:nil]) {
            reject(@"REMOVE_FAILED",@"Failed to remove file",nil); return;
        }
        [task cancel];
        [_tasks removeObjectForKey:vid];
        [_rows removeObjectForKey:vid];
        [_retry removeObjectForKey:vid];
        SecItemDelete((__bridge CFDictionaryRef)VFQuery(vid));
    } else if ([cmd isEqual:@"pause"] && task) {
        if (task.state==NSURLSessionTaskStateRunning) [task suspend];
        r[@"status"]=@"paused";
    } else if ([cmd isEqual:@"resume"] && task) {
        if ([r[@"status"] isEqual:@"paused"]) r[@"status"]=@"queued";
    } else { reject(@"INVALID_ACTION",@"Use start with a fresh source to retry",nil); return; }
    [self pump]; reply(nil);
}
@end

@interface VidFlowDownloads : NSObject <NativeVidFlowDownloadsSpec>
@end
@implementation VidFlowDownloads
RCT_EXPORT_MODULE(VidFlowDownloads)
+ (BOOL)requiresMainQueueSetup { return NO; }
- (void)execute:(NSString *)command payload:(NSString *)payload
 resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject {
    dispatch_async(dispatch_get_main_queue(),^{
        NSDictionary *config=[NSJSONSerialization JSONObjectWithData:[payload dataUsingEncoding:NSUTF8StringEncoding]
            options:0 error:nil];
        if (![config isKindOfClass:NSDictionary.class]) { reject(@"INVALID_INPUT",@"Expected configuration",nil); return; }
        [[VFOffline shared] perform:command data:config resolve:resolve reject:reject];
    });
}
- (std::shared_ptr<facebook::react::TurboModule>)getTurboModule:
    (const facebook::react::ObjCTurboModule::InitParams &)params {
    return std::make_shared<facebook::react::NativeVidFlowDownloadsSpecJSI>(params);
}
@end
