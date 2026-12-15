#import "DhruvVidFlowView.h"
#include <cmath>
#import "VFOffline.h"
#import <AVKit/AVKit.h>
#import <React/UIView+React.h>
#import <react/renderer/components/DhruvVidFlowSpec/ComponentDescriptors.h>
#import <react/renderer/components/DhruvVidFlowSpec/EventEmitters.h>
#import <react/renderer/components/DhruvVidFlowSpec/Props.h>

using namespace facebook::react;

// Each asset owns a separate delegate so credentials cannot cross source changes.
@implementation VFKeyLoader
- (BOOL)resourceLoader:(AVAssetResourceLoader *)loader
 shouldWaitForLoadingOfRequestedResource:(AVAssetResourceLoadingRequest *)request {
    if (![request.request.URL.scheme.lowercaseString isEqual:@"skd"]) return NO;
    NSDictionary *config = self.config;
    void (^fail)(void) = ^{
        if (!request.cancelled && !request.finished)
            [request finishLoadingWithError:[NSError errorWithDomain:@"VidFlow" code:1 userInfo:nil]];
    };
    if ([config[@"type"] isEqual:@"offline"]) {
        NSData *key = [VFOffline key:config[@"videoId"]];
        if (!key.length) { fail(); return YES; }
        request.contentInformationRequest.contentType = AVStreamingKeyDeliveryPersistentContentKeyType;
        [request.dataRequest respondWithData:key];
        [request finishLoading];
        return YES;
    }
    NSURL *certURL = [NSURL URLWithString:config[@"certificate"]];
    NSURL *licenseURL = [NSURL URLWithString:config[@"license"]];
    if (!certURL || !licenseURL) { fail(); return YES; }
    [[NSURLSession.sharedSession dataTaskWithURL:certURL completionHandler:^(NSData *data, NSURLResponse *response, NSError *error) {
        if (request.cancelled) return;
        if (error || !data.length || ((NSHTTPURLResponse *)response).statusCode != 200) { fail(); return; }
        NSData *cert = [[NSData alloc] initWithBase64EncodedData:data options:NSDataBase64DecodingIgnoreUnknownCharacters];
        if (!cert.length || ((const unsigned char *)data.bytes)[0] == 0x30) cert = data;
        NSError *spcError = nil;
        NSData *spc = [request streamingContentKeyRequestDataForApp:cert
             contentIdentifier:[config[@"contentId"] dataUsingEncoding:NSUTF8StringEncoding]
             options:(self.onPersistentKey ? @{AVAssetResourceLoadingRequestStreamingContentKeyRequestRequiresPersistentKey:@YES} : nil) error:&spcError];
        if (!spc.length || spcError || request.cancelled) { fail(); return; }
        NSMutableURLRequest *post = [NSMutableURLRequest requestWithURL:licenseURL];
        post.HTTPMethod = @"POST";
        [post setValue:@"application/x-www-form-urlencoded" forHTTPHeaderField:@"Content-Type"];
        [post setValue:@"text/plain" forHTTPHeaderField:@"Accept"];
        [post setValue:config[@"token"] forHTTPHeaderField:@"pallycon-customdata-v2"];
        NSString *encoded = [[spc base64EncodedStringWithOptions:0]
             stringByAddingPercentEncodingWithAllowedCharacters:NSCharacterSet.alphanumericCharacterSet];
        post.HTTPBody = [[@"spc=" stringByAppendingString:encoded] dataUsingEncoding:NSUTF8StringEncoding];
        NSURLSessionConfiguration *sessionConfig = NSURLSessionConfiguration.ephemeralSessionConfiguration;
        NSURLSession *session = [NSURLSession sessionWithConfiguration:sessionConfig delegate:self delegateQueue:nil];
        [[session dataTaskWithRequest:post completionHandler:^(NSData *result, NSURLResponse *resp, NSError *err) {
            if (request.cancelled || request.finished) return;
            if (err || ((NSHTTPURLResponse *)resp).statusCode != 200 || !result.length) { fail(); return; }
            NSString *body = [[NSString alloc] initWithData:result encoding:NSUTF8StringEncoding];
            body = [[body stringByReplacingOccurrencesOfString:@"<ckc>" withString:@""]
                         stringByReplacingOccurrencesOfString:@"</ckc>" withString:@""];
            NSData *key = body ? [[NSData alloc] initWithBase64EncodedString:
                [body stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceAndNewlineCharacterSet] options:0] : nil;
            if (!key.length) { fail(); return; }
            if (self.onPersistentKey) {
                NSError *keyError = nil;
                key = [request persistentContentKeyFromKeyVendorResponse:key options:nil error:&keyError];
                if (keyError || !key.length) { fail(); return; }
                request.contentInformationRequest.contentType = AVStreamingKeyDeliveryPersistentContentKeyType;
                dispatch_async(dispatch_get_main_queue(), ^{ self.onPersistentKey(key); });
            }
            [request.dataRequest respondWithData:key];
            [request finishLoading];
        }] resume];
        [session finishTasksAndInvalidate];
    }] resume];
    return YES;
}
- (void)URLSession:(NSURLSession *)session task:(NSURLSessionTask *)task
 willPerformHTTPRedirection:(NSHTTPURLResponse *)response newRequest:(NSURLRequest *)request
 completionHandler:(void (^)(NSURLRequest *))completionHandler {
    completionHandler(nil);
}
@end

@implementation DhruvVidFlowView {
    AVPlayerViewController *_controller;
    VFKeyLoader *_keys;
    id _tick;
    id _ended;
    BOOL _paused;
    float _speed;
}
+ (ComponentDescriptorProvider)componentDescriptorProvider {
    return concreteComponentDescriptorProvider<DhruvVidFlowComponentDescriptor>();
}
- (instancetype)initWithFrame:(CGRect)frame {
    if ((self = [super initWithFrame:frame])) {
        _props = std::make_shared<const DhruvVidFlowProps>();
        _controller = [AVPlayerViewController new];
        _controller.player = [AVPlayer new];
        _controller.showsPlaybackControls = NO;
        _controller.allowsPictureInPicturePlayback = NO;
        self.contentView = _controller.view;
        [[NSNotificationCenter defaultCenter] addObserver:self selector:@selector(background:)
            name:UIApplicationDidEnterBackgroundNotification object:nil];
        [[NSNotificationCenter defaultCenter] addObserver:self selector:@selector(foreground:)
            name:UIApplicationDidBecomeActiveNotification object:nil];
    }
    return self;
}
- (void)didMoveToWindow {
    [super didMoveToWindow];
    UIViewController *parent = self.reactViewController;
    if (self.window && parent && !_controller.parentViewController) {
        [parent addChildViewController:_controller];
        [_controller didMoveToParentViewController:parent];
        [self sync];
    } else if (!self.window && _controller.parentViewController) {
        [_controller.player pause];
        [_controller willMoveToParentViewController:nil];
        [_controller removeFromParentViewController];
    }
}
- (void)background:(NSNotification *)note { [_controller.player pause]; }
- (void)foreground:(NSNotification *)note { [self sync]; }
- (void)sync {
    if (_paused || !self.window || UIApplication.sharedApplication.applicationState != UIApplicationStateActive)
        [_controller.player pause];
    else [_controller.player playImmediatelyAtRate:_speed > 0 ? _speed : 1];
}
- (void)report:(const char *)state {
    if (!_eventEmitter) return;
    AVPlayer *p = _controller.player;
    double time = CMTimeGetSeconds(p.currentTime);
    double duration = CMTimeGetSeconds(p.currentItem.duration);
    auto emitter = std::static_pointer_cast<const DhruvVidFlowEventEmitter>(_eventEmitter);
    emitter->onPlayback({state, std::isfinite(time) ? time : 0, std::isfinite(duration) ? duration : 0,
                         p.currentItem.status == AVPlayerItemStatusFailed ? "PLAYBACK_FAILED" : ""});
}
- (void)resetPlayer {
    if (_tick) [_controller.player removeTimeObserver:_tick];
    if (_ended) [[NSNotificationCenter defaultCenter] removeObserver:_ended];
    _tick = nil;
    _ended = nil;
    [_controller.player pause];
    [_controller.player replaceCurrentItemWithPlayerItem:nil];
    _keys = nil;
}
- (void)updateProps:(Props::Shared const &)props oldProps:(Props::Shared const &)oldProps {
    const auto &next = *std::static_pointer_cast<const DhruvVidFlowProps>(props);
    const auto &prev = *std::static_pointer_cast<const DhruvVidFlowProps>(_props);
    _paused = next.paused;
    _speed = next.speed;
    _controller.showsPlaybackControls = next.controls;
    AVPlayer *player = _controller.player;
    if (next.configuration != prev.configuration) {
        [self resetPlayer];
        NSData *json = [NSData dataWithBytes:next.configuration.data() length:next.configuration.size()];
        NSDictionary *config = [NSJSONSerialization JSONObjectWithData:json options:0 error:nil];
        NSURL *url = config[@"uri"] ? [NSURL URLWithString:config[@"uri"]] : nil;
        BOOL offline = [config[@"type"] isEqual:@"offline"];
        if (offline) url = [VFOffline localURL:config[@"videoId"]];
        if (!url && offline && _eventEmitter) {
            std::static_pointer_cast<const DhruvVidFlowEventEmitter>(_eventEmitter)->onPlayback({"error",0,0,"OFFLINE_UNAVAILABLE"});
        }
        if (url) {
            AVURLAsset *asset = [AVURLAsset URLAssetWithURL:url options:nil];
            if (offline || config[@"license"]) {
                _keys = [VFKeyLoader new];
                _keys.config = config;
                [asset.resourceLoader setDelegate:_keys queue:dispatch_get_main_queue()];
            }
            AVPlayerItem *item = [AVPlayerItem playerItemWithAsset:asset];
            [player replaceCurrentItemWithPlayerItem:item];
            __weak DhruvVidFlowView *weakView = self;
            _tick = [player addPeriodicTimeObserverForInterval:CMTimeMake(1,1)
                queue:dispatch_get_main_queue() usingBlock:^(CMTime time) {
                    [weakView report:item.status == AVPlayerItemStatusFailed ? "error" :
                        player.timeControlStatus == AVPlayerTimeControlStatusPlaying ? "playing" :
                        player.timeControlStatus == AVPlayerTimeControlStatusWaitingToPlayAtSpecifiedRate ? "buffering" : "paused"];
                }];
            _ended = [[NSNotificationCenter defaultCenter] addObserverForName:AVPlayerItemDidPlayToEndTimeNotification
                object:item queue:NSOperationQueue.mainQueue usingBlock:^(NSNotification *note){ [weakView report:"ended"]; }];
        }
    }
    if (next.seekRequest != prev.seekRequest && !next.seekRequest.empty()) {
        NSString *seek = [NSString stringWithUTF8String:next.seekRequest.c_str()];
        [player seekToTime:CMTimeMakeWithSeconds([seek componentsSeparatedByString:@":"].lastObject.doubleValue,600)];
    }
    if (next.configuration != prev.configuration || prev.paused != next.paused || prev.speed != next.speed) [self sync];
    [super updateProps:props oldProps:oldProps];
}
- (void)prepareForRecycle { [self resetPlayer]; [super prepareForRecycle]; }
- (void)dealloc { [self resetPlayer]; [[NSNotificationCenter defaultCenter] removeObserver:self]; }
@end

