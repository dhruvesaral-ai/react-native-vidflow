#import "DhruvVidFlowView.h"
#include <cmath>
#import "VFAnalytics.h"
#import "VFBuffer.h"
#import "VFFrames.h"
#import "VFLoop.h"
#import "VFNetwork.h"
#import "VFOffline.h"
#import "VFPlayback.h"
#import "VFSecurity.h"
#import "VFTracks.h"
#import <AVKit/AVKit.h>
#import <React/UIView+React.h>
#import <react/renderer/components/DhruvVidFlowSpec/ComponentDescriptors.h>
#import <react/renderer/components/DhruvVidFlowSpec/EventEmitters.h>
#import <react/renderer/components/DhruvVidFlowSpec/Props.h>

using namespace facebook::react;

// Each asset owns a separate delegate so credentials cannot cross source changes.
@interface VFKeyLoader ()
@property(atomic, assign) NSInteger httpFailure;
@end

static NSInteger VFHTTPStatus(NSURLResponse *response) {
    return [response isKindOfClass:NSHTTPURLResponse.class] ? ((NSHTTPURLResponse *)response).statusCode : 0;
}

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
        if (error || !data.length || VFHTTPStatus(response) != 200) {
            self.httpFailure = VFHTTPStatus(response);
            fail();
            return;
        }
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
            if (err || VFHTTPStatus(resp) != 200 || !result.length) {
                self.httpFailure = VFHTTPStatus(resp);
                fail();
                return;
            }
            self.httpFailure = 0;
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
    AVPlayer *_player;
    NSString *_sourceId, *_pendingSeekId, *_settledSeekId;
    NSUInteger _seekGeneration;
    double _seekTarget;
    BOOL _seekIssued;
    NSTimer *_seekTimeout;
    VFPlayback *_lifecycle;
    VFSecurity *_security;
    VFBuffer *_buffer;
    VFNetwork *_network;
    VFLoop *_loop;
    VFFrames *_frames;
    VFAnalytics *_analytics;
    VFSurface *_surface;
    BOOL _customLayer;
    BOOL _drmConfigured;
    VFKeyLoader *_keys;
    id _tick;
    id _ended;
    BOOL _paused;
    float _speed;
    NSDictionary *_prefs;
    NSString *_trackJSON;
    BOOL _observing;
    double _progressIntervalSec;
    AVURLAsset *_preloadAsset;
}
+ (ComponentDescriptorProvider)componentDescriptorProvider {
    return concreteComponentDescriptorProvider<DhruvVidFlowComponentDescriptor>();
}
- (instancetype)initWithFrame:(CGRect)frame {
    if ((self = [super initWithFrame:frame])) {
        _props = std::make_shared<const DhruvVidFlowProps>();
        _controller = [AVPlayerViewController new];
        _player = [AVPlayer new];
        _controller.player = _player;
        _surface = [VFSurface new];
        _lifecycle = [[VFPlayback alloc] initWithHost:self player:_player controller:_controller surface:_surface];
        _security = [[VFSecurity alloc] initWithHost:self player:_player];
        _buffer = [VFBuffer new];
        _network = [VFNetwork new];
        _loop = [[VFLoop alloc] initWithPlayer:_player];
        _frames = [VFFrames new];
        _analytics = [VFAnalytics new];
        _progressIntervalSec = 1.0;

        __weak DhruvVidFlowView *weakSelf = self;
        _lifecycle.event = ^(NSString *event, NSString *value) {
            DhruvVidFlowView *v = weakSelf;
            if (!v) return;
            if ([event isEqual:@"transport"]) v->_paused = [value isEqual:@"pause"];
            if (v->_eventEmitter) {
                auto emitter = std::static_pointer_cast<const DhruvVidFlowEventEmitter>(v->_eventEmitter);
                emitter->onLifecycle({event.UTF8String, value.UTF8String});
            }
        };
        _security.event = ^(NSString *event, NSString *value) {
            DhruvVidFlowView *v = weakSelf;
            if (!v) return;
            [v sync];
            if (v->_eventEmitter) {
                auto emitter = std::static_pointer_cast<const DhruvVidFlowEventEmitter>(v->_eventEmitter);
                emitter->onSecurity({event.UTF8String, value.UTF8String});
            }
        };
        void (^phase6Emitter)(NSString *, NSString *) = ^(NSString *event, NSString *value) {
            DhruvVidFlowView *v = weakSelf;
            if (v && v->_eventEmitter) {
                auto emitter = std::static_pointer_cast<const DhruvVidFlowEventEmitter>(v->_eventEmitter);
                emitter->onPhase6({event.UTF8String, value.UTF8String});
            }
        };
        _network.onEvent = phase6Emitter;
        _loop.onEvent = phase6Emitter;
        _frames.onEvent = phase6Emitter;
        _loop.onPauseRequested = ^{
            DhruvVidFlowView *v = weakSelf;
            if (!v) return;
            v->_paused = YES;
            if (v->_eventEmitter) {
                auto emitter = std::static_pointer_cast<const DhruvVidFlowEventEmitter>(v->_eventEmitter);
                emitter->onLifecycle({"transport", "pause"});
            }
        };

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
    if (self.window && _customLayer) {
        [_network start];
        [_lifecycle foreground];
        [self sync];
    } else if (self.window && parent && !_controller.parentViewController) {
        [parent addChildViewController:_controller];
        [_controller didMoveToParentViewController:parent];
        [_network start];
        [_lifecycle foreground];
        [self sync];
    } else if (!self.window) {
        [_network stop];
        [_player pause];
        [_controller willMoveToParentViewController:nil];
        [_controller removeFromParentViewController];
    }
}
- (void)background:(NSNotification *)note { [_lifecycle background]; }
- (void)foreground:(NSNotification *)note { [_lifecycle foreground]; [self sync]; }
- (void)sync {
    _lifecycle.paused = _paused;
    _lifecycle.speed = _speed;
    if (_paused || !self.window || !_lifecycle.mayPlay || !_security.mayPlay) [_player pause];
    else {
        [_lifecycle acquireAudio];
        [_player playImmediatelyAtRate:_speed > 0 ? _speed : 1];
    }
    [_lifecycle updateNowPlaying];
}
- (void)applyPreferences {
    _controller.videoGravity = [_prefs[@"fit"] isEqual:@"fill"] ? AVLayerVideoGravityResizeAspectFill : AVLayerVideoGravityResizeAspect;
    NSString *nextTracks = [VFTracks applyPreferences:_prefs player:_player item:_player.currentItem];
    if (nextTracks && ![nextTracks isEqual:_trackJSON]) {
        _trackJSON = nextTracks;
        if (_eventEmitter) {
            auto emitter = std::static_pointer_cast<const DhruvVidFlowEventEmitter>(_eventEmitter);
            emitter->onTracks({nextTracks.UTF8String});
        }
    }
}
static int VFStatus;
- (void)observeValueForKeyPath:(NSString *)path ofObject:(id)object change:(NSDictionary *)change context:(void *)context {
    if (context != &VFStatus) {
        [super observeValueForKeyPath:path ofObject:object change:change context:context];
        return;
    }
    dispatch_async(dispatch_get_main_queue(), ^{
        if (object != self->_player.currentItem) return;
        AVPlayerItem *item = (AVPlayerItem *)object;
        if (item.status == AVPlayerItemStatusReadyToPlay) {
            [self->_analytics markFirstReady];
            [self->_buffer applyToPlayer:self->_player item:item];
            [self applyPreferences];
            [self report:"ready"];
            [self issuePendingSeek];
        } else if (item.status == AVPlayerItemStatusFailed) {
            [self->_security handlePlaybackError:item.error drmConfigured:self->_drmConfigured];
            [self report:"error"];
        }
    });
}
- (void)cancelSeek {
    ++_seekGeneration;
    [_seekTimeout invalidate];
    _seekTimeout = nil;
    _pendingSeekId = nil;
    if (_seekIssued) [_player.currentItem cancelPendingSeeks];
    _seekIssued = NO;
}

- (void)settleSeek:(NSUInteger)generation {
    if (generation != _seekGeneration || !_pendingSeekId) return;
    _settledSeekId = _pendingSeekId;
    [self cancelSeek];
    // Both a completion and a cancellation reconcile to AVPlayer's actual time.
    [self report:_player.currentItem.status == AVPlayerItemStatusFailed ? "error" :
        _player.timeControlStatus == AVPlayerTimeControlStatusPlaying ? "playing" :
        _player.timeControlStatus == AVPlayerTimeControlStatusWaitingToPlayAtSpecifiedRate ? "buffering" : "paused"];
}

- (void)issuePendingSeek {
    AVPlayerItem *item = _player.currentItem;
    if (!_pendingSeekId || _seekIssued || item.status != AVPlayerItemStatusReadyToPlay) return;
    NSUInteger generation = _seekGeneration;
    double target = _seekTarget;
    double duration = CMTimeGetSeconds(item.duration);
    BOOL live = !std::isfinite(duration);
    if (!live) target = MIN(duration, target);
    if (live) {
        NSValue *window = item.seekableTimeRanges.lastObject;
        if (!window) { [self settleSeek:generation]; return; }
        CMTimeRange range = window.CMTimeRangeValue;
        double start = CMTimeGetSeconds(range.start);
        double end = CMTimeGetSeconds(CMTimeRangeGetEnd(range));
        if (!std::isfinite(start) || !std::isfinite(end) || end <= start) {
            [self settleSeek:generation];
            return;
        }
        target = MAX(start, MIN(target, end));
    }
    _seekIssued = YES;
    CMTime tolerance = live ? CMTimeMake(1, 10) : kCMTimeZero;
    __weak DhruvVidFlowView *weakView = self;
    __weak AVPlayerItem *weakItem = item;
    [_player seekToTime:CMTimeMakeWithSeconds(MAX(0., target), 600)
        toleranceBefore:tolerance toleranceAfter:tolerance completionHandler:^(BOOL finished) {
        dispatch_async(dispatch_get_main_queue(), ^{
            DhruvVidFlowView *v = weakView;
            if (!v || generation != v->_seekGeneration || !weakItem || weakItem != v->_player.currentItem) return;
            // finished == NO also releases the UI at the actual position.
            // A cancelled seek must not cancel a new AVPlayer operation.
            v->_seekIssued = NO;
            [v settleSeek:generation];
        });
    }];
}

- (void)requestSeek:(NSString *)request {
    NSArray<NSString *> *parts = [request componentsSeparatedByString:@":"];
    if (parts.count != 3 || ![parts[0] isEqual:_sourceId]) return;
    [self cancelSeek];
    _pendingSeekId = parts[1];
    _seekTarget = parts[2].doubleValue;
    NSUInteger generation = _seekGeneration;
    if (!std::isfinite(_seekTarget) || !_player.currentItem ||
        _player.currentItem.status == AVPlayerItemStatusFailed) {
        [self settleSeek:generation];
        return;
    }
    __weak DhruvVidFlowView *weakView = self;
    _seekTimeout = [NSTimer scheduledTimerWithTimeInterval:12 repeats:NO block:^(NSTimer *timer) {
        [weakView settleSeek:generation];
    }];
    [self issuePendingSeek];
}

- (void)report:(const char *)state {
    if (_pendingSeekId && _player.currentItem.status == AVPlayerItemStatusFailed) {
        _settledSeekId = _pendingSeekId;
        [self cancelSeek];
    }
    [_lifecycle updateNowPlaying];
    if (!_eventEmitter) return;
    AVPlayer *p = _player;
    double time = CMTimeGetSeconds(p.currentTime);
    double duration = CMTimeGetSeconds(p.currentItem.duration);
    double buffered = 0;
    for (NSValue *range in p.currentItem.loadedTimeRanges) {
        if (CMTimeRangeContainsTime(range.CMTimeRangeValue, p.currentTime))
            buffered = CMTimeGetSeconds(CMTimeRangeGetEnd(range.CMTimeRangeValue));
    }
    BOOL isLive = NO;
    double seekStart = 0, seekEnd = 0, liveLatency = -1;
    [_analytics sampleItem:p.currentItem isLive:&isLive seekableStart:&seekStart seekableEnd:&seekEnd liveLatencyMs:&liveLatency];

    NSError *error = p.currentItem.error;
    BOOL network = [error.domain isEqual:NSURLErrorDomain];
    NSInteger status = 0;
    if (p.currentItem.status == AVPlayerItemStatusFailed) {
        NSError *cause = error;
        for (int depth = 0; cause && depth < 12; depth++) {
            if ([cause.domain isEqual:NSURLErrorDomain] && cause.code == NSURLErrorUserAuthenticationRequired) {
                status = 401;
                break;
            }
            cause = cause.userInfo[NSUnderlyingErrorKey];
        }
        NSInteger keyStatus = _keys.httpFailure;
        if (!status && keyStatus >= 400 && keyStatus <= 599) status = keyStatus;
        AVPlayerItemErrorLogEvent *last = p.currentItem.errorLog.events.lastObject;
        if (!status && last.errorStatusCode >= 400 && last.errorStatusCode <= 599)
            status = last.errorStatusCode;
    }
    auto emitter = std::static_pointer_cast<const DhruvVidFlowEventEmitter>(_eventEmitter);
    emitter->onPlayback({
        state,
        std::isfinite(time) ? time : 0,
        std::isfinite(duration) ? duration : 0,
        std::isfinite(buffered) ? buffered : 0,
        "",
        p.currentItem.status == AVPlayerItemStatusFailed ? (network ? "NETWORK" : "PLAYBACK_FAILED") : "",
        static_cast<bool>(isLive),
        seekStart,
        seekEnd,
        liveLatency,
        _analytics.averageBitrate,
        _analytics.droppedFrames,
        _analytics.videoWidth,
        _analytics.videoHeight,
        _analytics.startupLatencyMs,
        static_cast<double>(status),
        std::string(_sourceId.UTF8String ?: ""),
        std::string(_settledSeekId.UTF8String ?: "")
    });
}
- (void)installTimeObserver {
    if (_tick) { [_player removeTimeObserver:_tick]; _tick = nil; }
    __weak DhruvVidFlowView *weakView = self;
    __weak AVPlayerItem *observedItem = _player.currentItem;
    CMTime interval = CMTimeMakeWithSeconds(_progressIntervalSec, 600);
    _tick = [_player addPeriodicTimeObserverForInterval:interval
        queue:dispatch_get_main_queue() usingBlock:^(CMTime time) {
            DhruvVidFlowView *v = weakView;
            if (!v || !observedItem || observedItem != v->_player.currentItem || v->_pendingSeekId) return;
            AVPlayerItem *item = v->_player.currentItem;
            [v report:item.status == AVPlayerItemStatusFailed ? "error" :
                v->_player.timeControlStatus == AVPlayerTimeControlStatusPlaying ? "playing" :
                v->_player.timeControlStatus == AVPlayerTimeControlStatusWaitingToPlayAtSpecifiedRate ? "buffering" : "paused"];
        }];
}
- (void)resetPlayer {
    [self cancelSeek];
    _sourceId = _settledSeekId = nil;
    [_frames cancel];
    [_loop clearObserver];
    if (_observing) [_player.currentItem removeObserver:self forKeyPath:@"status" context:&VFStatus];
    _observing = NO;
    _trackJSON = nil;
    if (_tick) [_player removeTimeObserver:_tick];
    if (_ended) [[NSNotificationCenter defaultCenter] removeObserver:_ended];
    _tick = nil;
    _ended = nil;
    [_player pause];
    [_player replaceCurrentItemWithPlayerItem:nil];
    _keys = nil;
    _drmConfigured = NO;
    [_security clearSessionViolations];
}
- (void)runCommand:(NSString *)raw {
    if (!raw.length) return;
    NSArray<NSString *> *parts = [raw componentsSeparatedByString:@":"];
    if (parts.count < 2) return;
    NSString *cmd = parts[1];
    NSString *arg = parts.count >= 3 ? parts[2] : @"";
    if (_pendingSeekId && ([cmd isEqual:@"seekToLiveEdge"] || [cmd isEqual:@"stop"])) {
        [self settleSeek:_seekGeneration];
    }
    if ([cmd isEqual:@"seekToLiveEdge"]) {
        NSArray<NSValue *> *ranges = _player.currentItem.seekableTimeRanges;
        if (ranges.count) {
            CMTimeRange range = ranges.lastObject.CMTimeRangeValue;
            CMTime edge = CMTimeAdd(range.start, range.duration);
            if (CMTIME_IS_VALID(edge)) [_player seekToTime:edge];
        }
    } else if ([cmd isEqual:@"stop"]) {
        _paused = YES;
        [_player pause];
        [_player replaceCurrentItemWithPlayerItem:nil];
    } else if ([cmd isEqual:@"exitPip"]) {
        if (_eventEmitter) {
            auto emitter = std::static_pointer_cast<const DhruvVidFlowEventEmitter>(_eventEmitter);
            emitter->onPhase6({"unsupported", "exitPip"});
        }
    } else if ([cmd isEqual:@"extractFrame"]) {
        [_frames extractFromAsset:_player.currentItem.asset isDrm:_drmConfigured time:arg.doubleValue];
    } else if ([cmd isEqual:@"openAirPlayPicker"]) {
        AVRoutePickerView *picker = [[AVRoutePickerView alloc] initWithFrame:CGRectMake(0, 0, 1, 1)];
        picker.hidden = YES;
        [self addSubview:picker];
        for (UIView *sub in picker.subviews) {
            if ([sub isKindOfClass:UIButton.class]) {
                [(UIButton *)sub sendActionsForControlEvents:UIControlEventTouchUpInside];
                break;
            }
        }
        dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(0.5 * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
            [picker removeFromSuperview];
        });
    }
}
- (void)updateProps:(Props::Shared const &)props oldProps:(Props::Shared const &)oldProps {
    const auto &next = *std::static_pointer_cast<const DhruvVidFlowProps>(props);
    const auto &prev = *std::static_pointer_cast<const DhruvVidFlowProps>(_props);
    _paused = next.paused;
    _speed = next.speed;
    _controller.showsPlaybackControls = next.controls;
    BOOL lifecycleChanged = next.lifecycle != prev.lifecycle || next.controls != prev.controls;
    if (lifecycleChanged) {
        NSData *json = [NSData dataWithBytes:next.lifecycle.data() length:next.lifecycle.size()];
        NSDictionary *policy = [NSJSONSerialization JSONObjectWithData:json options:0 error:nil];
        BOOL custom = !next.controls && [policy[@"pip"] boolValue];
        if (custom != _customLayer) {
            _customLayer = custom;
            if (custom) {
                [_controller willMoveToParentViewController:nil];
                [_controller removeFromParentViewController];
                _controller.player = nil;
                _surface.videoLayer.player = _player;
                self.contentView = _surface;
            } else {
                _surface.videoLayer.player = nil;
                _controller.player = _player;
                self.contentView = _controller.view;
                UIViewController *parent = self.reactViewController;
                if (parent && self.window && !_controller.parentViewController) {
                    [parent addChildViewController:_controller];
                    [_controller didMoveToParentViewController:parent];
                }
            }
        }
        [_lifecycle configure:policy native:!custom];
        [_security applyShield];
    }
    if (next.security != prev.security) {
        NSData *secJson = [NSData dataWithBytes:next.security.data() length:next.security.size()];
        NSDictionary *secPolicy = [NSJSONSerialization JSONObjectWithData:secJson options:0 error:nil];
        [_security configure:[secPolicy isKindOfClass:NSDictionary.class] ? secPolicy : @{}];
    }
    if (next.bufferConfig != prev.bufferConfig) {
        NSData *bufJson = [NSData dataWithBytes:next.bufferConfig.data() length:next.bufferConfig.size()];
        NSDictionary *bufPolicy = [NSJSONSerialization JSONObjectWithData:bufJson options:0 error:nil];
        [_buffer configure:[bufPolicy isKindOfClass:NSDictionary.class] ? bufPolicy : @{}];
        [_buffer applyToPlayer:_player item:_player.currentItem];
    }
    if (next.preloadConfiguration != prev.preloadConfiguration && !next.preloadConfiguration.empty()) {
        [_preloadAsset cancelLoading];
        NSData *preJson = [NSData dataWithBytes:next.preloadConfiguration.data() length:next.preloadConfiguration.size()];
        NSDictionary *preCfg = [NSJSONSerialization JSONObjectWithData:preJson options:0 error:nil];
        if ([preCfg isKindOfClass:NSDictionary.class] && preCfg[@"uri"] && !preCfg[@"license"]) {
            NSURL *preUrl = [NSURL URLWithString:preCfg[@"uri"]];
            if (preUrl) {
                _preloadAsset = [AVURLAsset URLAssetWithURL:preUrl options:nil];
                [_preloadAsset loadValuesAsynchronouslyForKeys:@[@"playable"] completionHandler:^{}];
            }
        }
    }
    if (next.pipRequest != prev.pipRequest && !next.pipRequest.empty()) [_lifecycle enter];
    if (next.commandRequest != prev.commandRequest && !next.commandRequest.empty()) {
        [self runCommand:[NSString stringWithUTF8String:next.commandRequest.c_str()]];
    }

    AVPlayer *player = _player;
    if (next.configuration != prev.configuration) {
        [self resetPlayer];
        [_analytics markLoadStart];
        NSData *json = [NSData dataWithBytes:next.configuration.data() length:next.configuration.size()];
        NSDictionary *config = [NSJSONSerialization JSONObjectWithData:json options:0 error:nil];
        _sourceId = config[@"sourceId"];
        NSURL *url = config[@"uri"] ? [NSURL URLWithString:config[@"uri"]] : nil;
        BOOL offline = [config[@"type"] isEqual:@"offline"];
        if (offline) url = [VFOffline localURL:config[@"videoId"]];
        if (!url && offline && _eventEmitter) {
            std::static_pointer_cast<const DhruvVidFlowEventEmitter>(_eventEmitter)->onPlayback(
                {"error", 0, 0, 0, "", "OFFLINE_UNAVAILABLE", false, 0, 0, -1, -1, 0, 0, 0, -1, 0, std::string(_sourceId.UTF8String ?: ""), ""});
        }
        if (url) {
            AVURLAsset *asset = [AVURLAsset URLAssetWithURL:url options:nil];
            _drmConfigured = (offline && [VFOffline key:config[@"videoId"]].length > 0) || config[@"license"] != nil;
            if (offline || config[@"license"]) {
                _keys = [VFKeyLoader new];
                _keys.config = config;
                [asset.resourceLoader setDelegate:_keys queue:dispatch_get_main_queue()];
            }
            AVPlayerItem *item = [AVPlayerItem playerItemWithAsset:asset];
            [_buffer applyToPlayer:player item:item];
            [player replaceCurrentItemWithPlayerItem:item];
            _observing = YES;
            [item addObserver:self forKeyPath:@"status" options:NSKeyValueObservingOptionInitial context:&VFStatus];
            [self installTimeObserver];
            __weak DhruvVidFlowView *weakView = self;
            _ended = [[NSNotificationCenter defaultCenter] addObserverForName:AVPlayerItemDidPlayToEndTimeNotification
                object:item queue:NSOperationQueue.mainQueue usingBlock:^(NSNotification *note) {
                    DhruvVidFlowView *v = weakView;
                    if (!v || note.object != v->_player.currentItem || v->_pendingSeekId) return;
                    if (![v->_loop handleDidPlayToEnd]) {
                        [v report:"ended"];
                    }
                }];
        }
    }
    if (next.repeatConfig != prev.repeatConfig || next.configuration != prev.configuration) {
        NSData *repJson = [NSData dataWithBytes:next.repeatConfig.data() length:next.repeatConfig.size()];
        NSDictionary *repCfg = [NSJSONSerialization JSONObjectWithData:repJson options:0 error:nil];
        [_loop configure:_player ? ([repCfg isKindOfClass:NSDictionary.class] ? repCfg : @{}) : @{}];
    }
    if (next.preferences != prev.preferences || next.configuration != prev.configuration) {
        NSData *data = [NSData dataWithBytes:next.preferences.data() length:next.preferences.size()];
        NSDictionary *old = _prefs;
        _prefs = [NSJSONSerialization JSONObjectWithData:data options:0 error:nil];
        double nextInterval = MAX(0.25, MIN(10.0, [_prefs[@"progressIntervalMs"] doubleValue] / 1000.0 ?: 1.0));
        if (std::fabs(nextInterval - _progressIntervalSec) > 0.05) {
            _progressIntervalSec = nextInterval;
            if (_player.currentItem) [self installTimeObserver];
        }
        NSMutableDictionary *before = [old mutableCopy];
        NSMutableDictionary *after = [_prefs mutableCopy];
        [before removeObjectsForKeys:@[@"volume", @"muted"]];
        [after removeObjectsForKeys:@[@"volume", @"muted"]];
        if (old && [before isEqualToDictionary:after]) {
            player.muted = [_prefs[@"muted"] boolValue];
            player.volume = _prefs[@"volume"] ? MAX(0.f, MIN(1.f, [_prefs[@"volume"] floatValue])) : 1.f;
        } else {
            [self applyPreferences];
        }
        if (old && ![old[@"fit"] isEqual:_prefs[@"fit"]]) {
            _controller.videoGravity = [_prefs[@"fit"] isEqual:@"fill"] ? AVLayerVideoGravityResizeAspectFill : AVLayerVideoGravityResizeAspect;
        }
    }
    if (next.seekRequest != prev.seekRequest && !next.seekRequest.empty()) {
        NSString *seek = [NSString stringWithUTF8String:next.seekRequest.c_str()];
        [self requestSeek:seek];
    }
    _surface.videoLayer.videoGravity = _controller.videoGravity;
    if (lifecycleChanged || next.security != prev.security || next.configuration != prev.configuration || prev.paused != next.paused || prev.speed != next.speed) [self sync];
    [super updateProps:props oldProps:oldProps];
}
- (void)layoutSubviews {
    [super layoutSubviews];
    [_security applyShield];
}
- (void)prepareForRecycle { [self resetPlayer]; [_preloadAsset cancelLoading]; _preloadAsset = nil; [_network stop]; [_lifecycle reset]; [_security reset]; [super prepareForRecycle]; }
- (void)dealloc { [self resetPlayer]; [_preloadAsset cancelLoading]; _preloadAsset = nil; [_network stop]; [_lifecycle reset]; [_security dispose]; [[NSNotificationCenter defaultCenter] removeObserver:self]; }
@end
