#import "VFPlayback.h"
#import <MediaPlayer/MediaPlayer.h>
#include <cmath>

@implementation VFSurface
+ (Class)layerClass { return AVPlayerLayer.class; }
- (AVPlayerLayer *)videoLayer { return (AVPlayerLayer *)self.layer; }
@end

static __weak VFPlayback *audioOwner;
static __weak VFPlayback *orientationOwner;
static UIInterfaceOrientationMask requestedMask;

@interface VFPlayback () <AVPictureInPictureControllerDelegate,AVPlayerViewControllerDelegate>
@end

@implementation VFPlayback {
    AVPlayer *_player;
    __weak AVPlayerViewController *_controller;
    __weak VFSurface *_surface;
    __weak UIView *_host;
    NSDictionary *_policy;
    AVPictureInPictureController *_pip;
    NSMutableArray *_targets;
    BOOL _active;
    BOOL _interrupted;
    BOOL _resumable;
    BOOL _native;
    BOOL _background;
    BOOL _transition;
    BOOL _audioEnabled;
    NSString *_previousCategory;
    NSString *_previousMode;
    AVAudioSessionCategoryOptions _previousOptions;
}
+ (UIInterfaceOrientationMask)orientationMask {
    return orientationOwner ? requestedMask : UIInterfaceOrientationMaskAllButUpsideDown;
}
- (instancetype)initWithHost:(UIView *)host player:(AVPlayer *)player
                   controller:(AVPlayerViewController *)controller surface:(VFSurface *)surface {
    if ((self=[super init])) {
        _host=host;
        _player=player;
        _surface=surface;
        _controller=controller;
        _controller.delegate=self;
        _targets=[NSMutableArray new];
        _background=UIApplication.sharedApplication.applicationState==UIApplicationStateBackground;
        NSNotificationCenter *nc=NSNotificationCenter.defaultCenter;
        [nc addObserver:self selector:@selector(interruption:) name:AVAudioSessionInterruptionNotification object:nil];
        [nc addObserver:self selector:@selector(route:) name:AVAudioSessionRouteChangeNotification object:nil];
    }
    return self;
}
- (void)emit:(NSString *)kind value:(NSString *)value {
    if (self.event) self.event(kind,value);
}
- (void)configure:(NSDictionary *)policy native:(BOOL)native {
    _policy=policy;
    _native=native;
    BOOL pip=[policy[@"pip"] boolValue] && [AVPictureInPictureController isPictureInPictureSupported];
    BOOL autoEnter=pip && [policy[@"autoPip"] boolValue];
    _controller.allowsPictureInPicturePlayback=native && pip;
    _controller.canStartPictureInPictureAutomaticallyFromInline=native && autoEnter;
    _controller.updatesNowPlayingInfoCenter=NO;
    if (pip && !native) {
        if (!_pip) {
            _pip=[[AVPictureInPictureController alloc] initWithPlayerLayer:_surface.videoLayer];
            _pip.delegate=self;
        }
        _pip.canStartPictureInPictureAutomaticallyFromInline=autoEnter;
    } else {
        [_pip stopPictureInPicture];
        if (_pip && _active) [self setActive:NO];
        _pip.delegate=nil;
        _pip=nil;
    }
    _audioEnabled=pip || [policy[@"background"] boolValue];
    if ([policy[@"pip"] boolValue] && !pip) [self emit:@"error" value:@"PIP_UNAVAILABLE"];
    if (!_audioEnabled) {
        [self releaseAudio];
        if (_active) [self setActive:NO];
    }
    if (audioOwner==self && ![policy[@"notification"] boolValue]) [self clearRemote];
    [self applyOrientation];
}
- (void)applyOrientation {
    if (!_host.window) return;
    NSString *orientation=_policy[@"orientation"];
    UIInterfaceOrientationMask mask=UIInterfaceOrientationMaskAllButUpsideDown;
    if ([orientation isEqual:@"portrait"]) mask=UIInterfaceOrientationMaskPortrait;
    if ([orientation isEqual:@"landscape"]) mask=UIInterfaceOrientationMaskLandscape;
    if (mask==UIInterfaceOrientationMaskAllButUpsideDown) {
        if (orientationOwner!=self) return;
        orientationOwner=nil;
    } else {
        if (orientationOwner==self && requestedMask==mask) return;
        requestedMask=mask;
        orientationOwner=self;
    }
    if (@available(iOS 16.0,*)) {
        [_host.window.rootViewController setNeedsUpdateOfSupportedInterfaceOrientations];
        UIWindowSceneGeometryPreferencesIOS *prefs=[[UIWindowSceneGeometryPreferencesIOS alloc] initWithInterfaceOrientations:mask];
        [_host.window.windowScene requestGeometryUpdateWithPreferences:prefs errorHandler:^(NSError *err){
            [self emit:@"error" value:@"ORIENTATION_UNAVAILABLE"];
        }];
    } else {
        [UIViewController attemptRotationToDeviceOrientation];
    }
}
- (void)enter {
    if (!_pip.pictureInPicturePossible) {
        [self emit:@"error" value:@"PIP_UNAVAILABLE"];
        return;
    }
    [self acquireAudio];
    [_pip startPictureInPicture];
}
- (void)setActive:(BOOL)active {
    _transition=NO;
    if (_active==active) return;
    _active=active;
    [self emit:@"pip" value:active?@"true":@"false"];
    if (!active && _background) [self applyBackgroundPolicy];
}
- (void)pictureInPictureControllerWillStartPictureInPicture:(AVPictureInPictureController *)c { _transition=YES; }
- (void)pictureInPictureControllerDidStartPictureInPicture:(AVPictureInPictureController *)c { [self setActive:YES]; }
- (void)pictureInPictureControllerDidStopPictureInPicture:(AVPictureInPictureController *)c { [self setActive:NO]; }
- (void)pictureInPictureController:(AVPictureInPictureController *)c failedToStartPictureInPictureWithError:(NSError *)error {
    _transition=NO;
    [self emit:@"error" value:@"PIP_UNAVAILABLE"];
    if (_background) [self background];
}
- (void)pictureInPictureController:(AVPictureInPictureController *)c restoreUserInterfaceForPictureInPictureStopWithCompletionHandler:(void (^)(BOOL))done {
    done(_host.window!=nil);
}
- (void)playerViewControllerWillStartPictureInPicture:(AVPlayerViewController *)c { _transition=YES; }
- (void)playerViewControllerDidStartPictureInPicture:(AVPlayerViewController *)c { [self setActive:YES]; }
- (void)playerViewControllerDidStopPictureInPicture:(AVPlayerViewController *)c { [self setActive:NO]; }
- (void)playerViewController:(AVPlayerViewController *)c failedToStartPictureInPictureWithError:(NSError *)error {
    _transition=NO;
    [self emit:@"error" value:@"PIP_UNAVAILABLE"];
    if (_background) [self background];
}
- (void)playerViewController:(AVPlayerViewController *)c restoreUserInterfaceForPictureInPictureStopWithCompletionHandler:(void (^)(BOOL))done {
    done(_host.window!=nil);
}
- (BOOL)mayPlay {
    return !_interrupted && (!_background || _active || _transition || [_policy[@"background"] boolValue]);
}
- (void)background {
    _background=YES;
    if (!_transition && !_active && [_policy[@"autoPip"] boolValue] && !_paused && _player.rate>0) {
        dispatch_after(dispatch_time(DISPATCH_TIME_NOW,800*NSEC_PER_MSEC),dispatch_get_main_queue(),^{
            if (self->_background && !self->_active && !self->_transition) [self applyBackgroundPolicy];
        });
        return;
    }
    [self applyBackgroundPolicy];
}
- (void)applyBackgroundPolicy {
    if (!self.mayPlay) [_player pause];
    if (!_active && !_transition && [_policy[@"background"] boolValue]) {
        if (_native) _controller.player=nil;
        else _surface.videoLayer.player=nil;
    }
}
- (void)foreground {
    _background=NO;
    if (_native) _controller.player=_player;
    else _surface.videoLayer.player=_player;
    [self applyOrientation];
}
- (void)interruption:(NSNotification *)note {
    NSDictionary *info=note.userInfo;
    dispatch_async(dispatch_get_main_queue(),^{
        if (audioOwner && audioOwner!=self) return;
        if ([info[AVAudioSessionInterruptionTypeKey] unsignedIntegerValue]==AVAudioSessionInterruptionTypeBegan) {
            self->_resumable=!self.paused;
            self->_interrupted=YES;
            [self->_player pause];
        } else if (self->_interrupted) {
            self->_interrupted=NO;
            BOOL resume=([info[AVAudioSessionInterruptionOptionKey] unsignedIntegerValue] & AVAudioSessionInterruptionOptionShouldResume)!=0;
            if (self->_resumable && !self.paused) [self transport:resume];
            self->_resumable=NO;
        }
    });
}
- (void)route:(NSNotification *)note {
    if ([note.userInfo[AVAudioSessionRouteChangeReasonKey] unsignedIntegerValue]==AVAudioSessionRouteChangeReasonOldDeviceUnavailable)
        dispatch_async(dispatch_get_main_queue(),^{ if (!self.paused) [self transport:NO]; });
}
- (void)transport:(BOOL)play {
    if (play && !self.mayPlay) return;
    self.paused=!play;
    if (play) {
        [self acquireAudio];
        [_player playImmediatelyAtRate:self.speed>0?self.speed:1];
    } else [_player pause];
    [self emit:@"transport" value:play?@"play":@"pause"];
    [self updateNowPlaying];
}
- (void)command:(MPRemoteCommand *)command handler:(void (^)(VFPlayback *,MPRemoteCommandEvent *))handler {
    __weak VFPlayback *weakSelf=self;
    id token=[command addTargetWithHandler:^MPRemoteCommandHandlerStatus(MPRemoteCommandEvent *event) {
        if (!weakSelf || weakSelf!=audioOwner) return MPRemoteCommandHandlerStatusNoSuchContent;
        dispatch_async(dispatch_get_main_queue(),^{
            VFPlayback *current=weakSelf;
            if (current && current==audioOwner) handler(current,event);
        });
        return MPRemoteCommandHandlerStatusSuccess;
    }];
    [_targets addObject:@[command,token]];
}
- (void)installRemote {
    if (_targets.count) return;
    MPRemoteCommandCenter *center=MPRemoteCommandCenter.sharedCommandCenter;
    [self command:center.playCommand handler:^(VFPlayback *v, MPRemoteCommandEvent *e){ [v transport:YES]; }];
    [self command:center.pauseCommand handler:^(VFPlayback *v, MPRemoteCommandEvent *e){ [v transport:NO]; }];
    [self command:center.togglePlayPauseCommand handler:^(VFPlayback *v, MPRemoteCommandEvent *e){ [v transport:v.paused]; }];
    [self command:center.changePlaybackPositionCommand handler:^(VFPlayback *v, MPRemoteCommandEvent *e){
        double seconds=((MPChangePlaybackPositionCommandEvent *)e).positionTime;
        [v->_player seekToTime:CMTimeMakeWithSeconds(seconds,600)];
    }];
}
- (void)updateNowPlaying {
    if (audioOwner!=self || ![_policy[@"notification"] boolValue]) return;
    double time=CMTimeGetSeconds(_player.currentTime);
    double duration=CMTimeGetSeconds(_player.currentItem.duration);
    NSMutableDictionary *data=[NSMutableDictionary new];
    data[MPMediaItemPropertyTitle]=[_policy[@"title"] length]?_policy[@"title"]:@"Video";
    if (std::isfinite(time)) data[MPNowPlayingInfoPropertyElapsedPlaybackTime]=@(time);
    if (std::isfinite(duration)) data[MPMediaItemPropertyPlaybackDuration]=@(duration);
    data[MPNowPlayingInfoPropertyPlaybackRate]=@(_player.rate);
    MPNowPlayingInfoCenter.defaultCenter.nowPlayingInfo=data;
}
- (void)clearRemote {
    for (NSArray *entry in _targets) [(MPRemoteCommand *)entry[0] removeTarget:entry[1]];
    if (_targets.count && audioOwner==self) MPNowPlayingInfoCenter.defaultCenter.nowPlayingInfo=nil;
    [_targets removeAllObjects];
}
- (void)acquireAudio {
    if (!_audioEnabled) return;
    if (audioOwner==self) {
        [AVAudioSession.sharedInstance setActive:YES error:nil];
    }
    if (audioOwner!=self) {
        VFPlayback *previous=audioOwner;
        if (previous) { [previous transport:NO]; [previous releaseAudio]; }
        AVAudioSession *session=AVAudioSession.sharedInstance;
        _previousCategory=session.category;
        _previousMode=session.mode;
        _previousOptions=session.categoryOptions;
        NSError *error=nil;
        if (![session setCategory:AVAudioSessionCategoryPlayback mode:AVAudioSessionModeMoviePlayback options:0 error:&error] ||
            ![session setActive:YES error:&error]) {
            [session setCategory:_previousCategory mode:_previousMode options:_previousOptions error:nil];
            [self emit:@"error" value:@"AUDIO_SESSION_UNAVAILABLE"];
            return;
        }
        audioOwner=self;
    }
    if ([_policy[@"notification"] boolValue]) {
        [self installRemote];
        [self updateNowPlaying];
    }
}
- (void)releaseAudio {
    [self clearRemote];
    if (audioOwner!=self) return;
    audioOwner=nil;
    AVAudioSession *session=AVAudioSession.sharedInstance;
    if ([session.category isEqual:AVAudioSessionCategoryPlayback] && [session.mode isEqual:AVAudioSessionModeMoviePlayback]) {
        [session setActive:NO withOptions:AVAudioSessionSetActiveOptionNotifyOthersOnDeactivation error:nil];
        if (_previousCategory) [session setCategory:_previousCategory mode:_previousMode options:_previousOptions error:nil];
    }
}
- (void)reset {
    _pip.delegate=nil;
    [_pip stopPictureInPicture];
    _pip=nil;
    _transition=NO;
    _active=NO;
    _policy=nil;
    if (orientationOwner==self) {
        [self applyOrientation];
        orientationOwner=nil;
    }
    [self releaseAudio];
    _interrupted=NO;
    _resumable=NO;
    _audioEnabled=NO;
}
- (void)dealloc { [NSNotificationCenter.defaultCenter removeObserver:self]; }
@end
