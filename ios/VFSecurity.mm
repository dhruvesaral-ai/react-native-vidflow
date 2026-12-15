#import "VFSecurity.h"

static int VFSecurityExternalContext;

@implementation VFSecurity {
    __weak UIView *_host;
    __weak AVPlayer *_player;
    UIView *_shieldView;

    BOOL _preventScreenshots;
    BOOL _preventScreenRecording;
    BOOL _protectAppSwitcher;
    BOOL _allowExternalDisplay;
    BOOL _allowAirPlay;
    NSString *_captureAction;

    BOOL _captured;
    BOOL _externalDisplay;
    BOOL _airPlayActive;
    BOOL _resigned;
    BOOL _licenseExpired;
    BOOL _drmViolation;
    BOOL _observingPlayer;
}

- (instancetype)initWithHost:(UIView *)host player:(AVPlayer *)player {
    if ((self = [super init])) {
        _host = host;
        _player = player;
        _allowExternalDisplay = YES;
        _allowAirPlay = YES;
        _captureAction = @"pause";

        _shieldView = [UIView new];
        _shieldView.backgroundColor = UIColor.blackColor;
        _shieldView.autoresizingMask = UIViewAutoresizingFlexibleWidth | UIViewAutoresizingFlexibleHeight;
        _shieldView.userInteractionEnabled = NO;

        NSNotificationCenter *nc = NSNotificationCenter.defaultCenter;
        [nc addObserver:self selector:@selector(captureChanged:) name:UIScreenCapturedDidChangeNotification object:nil];
        [nc addObserver:self selector:@selector(screenshotTaken:) name:UIApplicationUserDidTakeScreenshotNotification object:nil];
        [nc addObserver:self selector:@selector(screenChanged:) name:UIScreenDidConnectNotification object:nil];
        [nc addObserver:self selector:@selector(screenChanged:) name:UIScreenDidDisconnectNotification object:nil];
        [nc addObserver:self selector:@selector(willResignActive:) name:UIApplicationWillResignActiveNotification object:nil];
        [nc addObserver:self selector:@selector(didBecomeActive:) name:UIApplicationDidBecomeActiveNotification object:nil];

        if (_player) {
            [_player addObserver:self forKeyPath:@"externalPlaybackActive" options:NSKeyValueObservingOptionNew context:&VFSecurityExternalContext];
            _observingPlayer = YES;
        }
    }
    return self;
}

- (void)emit:(NSString *)kind value:(NSString *)value {
    if (self.event) self.event(kind, value);
}

- (void)emitJson:(NSString *)kind payload:(NSDictionary *)payload {
    NSData *data = [NSJSONSerialization dataWithJSONObject:payload options:0 error:nil];
    if (!data) return;
    NSString *json = [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding];
    if (json) [self emit:kind value:json];
}

- (UIScreen *)currentScreen {
    if (@available(iOS 13.0, *)) {
        UIScreen *sceneScreen = _host.window.windowScene.screen;
        if (sceneScreen) return sceneScreen;
    }
    return UIScreen.mainScreen;
}

- (void)configure:(NSDictionary *)policy {
    _preventScreenshots = [policy[@"preventScreenshots"] boolValue];
    _preventScreenRecording = [policy[@"preventScreenRecording"] boolValue];
    _protectAppSwitcher = [policy[@"protectAppSwitcher"] boolValue];
    _allowExternalDisplay = policy[@"allowExternalDisplay"] ? [policy[@"allowExternalDisplay"] boolValue] : YES;
    _allowAirPlay = policy[@"allowAirPlay"] ? [policy[@"allowAirPlay"] boolValue] : YES;
    _captureAction = [policy[@"captureAction"] isKindOfClass:NSString.class] ? policy[@"captureAction"] : @"pause";

    if (_player) {
        _player.allowsExternalPlayback = _allowAirPlay;
        _player.usesExternalPlaybackWhileExternalScreenIsActive = _allowAirPlay && _allowExternalDisplay;
    }

    [self checkCaptureState:NO];
    [self checkExternalDisplayState:NO];
    [self checkAirPlayState:NO];
    [self applyShield];
}

- (void)clearSessionViolations {
    _licenseExpired = NO;
    _drmViolation = NO;
    [self applyShield];
}

- (BOOL)mayPlay {
    if (_licenseExpired || _drmViolation) return NO;
    if (_preventScreenRecording && _captured && [_captureAction isEqual:@"pause"]) return NO;
    if (!_allowExternalDisplay && _externalDisplay && [_captureAction isEqual:@"pause"]) return NO;
    if (!_allowAirPlay && _airPlayActive && [_captureAction isEqual:@"pause"]) return NO;
    return YES;
}

- (BOOL)shouldObscure {
    if (_licenseExpired || _drmViolation) return YES;
    if (_preventScreenRecording && _captured && ![_captureAction isEqual:@"none"]) return YES;
    if (!_allowExternalDisplay && _externalDisplay && ![_captureAction isEqual:@"none"]) return YES;
    if (!_allowAirPlay && _airPlayActive && ![_captureAction isEqual:@"none"]) return YES;
    return NO;
}

- (void)applyShield {
    UIView *host = _host;
    if (!host) return;
    BOOL show = self.shouldObscure || (_protectAppSwitcher && _resigned);
    if (show) {
        _shieldView.frame = host.bounds;
        if (_shieldView.superview != host) {
            [host addSubview:_shieldView];
        }
        [host bringSubviewToFront:_shieldView];
    } else if (_shieldView.superview) {
        [_shieldView removeFromSuperview];
    }
}

- (void)checkCaptureState:(BOOL)alwaysEmit {
    BOOL nowCaptured = [self currentScreen].isCaptured;
    if (nowCaptured != _captured || (alwaysEmit && nowCaptured)) {
        _captured = nowCaptured;
        [self applyShield];
        [self emitJson:@"capture" payload:@{@"captured": @(nowCaptured)}];
    }
}

- (void)checkExternalDisplayState:(BOOL)alwaysEmit {
    BOOL hasExternal = UIScreen.screens.count > 1 || UIScreen.mainScreen.mirroredScreen != nil;
    if (hasExternal != _externalDisplay || (alwaysEmit && hasExternal)) {
        _externalDisplay = hasExternal;
        [self applyShield];
        [self emitJson:@"external_display" payload:@{@"connected": @(hasExternal), @"type": @"external"}];
    }
}

- (void)checkAirPlayState:(BOOL)alwaysEmit {
    BOOL active = _player.externalPlaybackActive;
    if (active != _airPlayActive || (alwaysEmit && active)) {
        _airPlayActive = active;
        [self applyShield];
        [self emitJson:@"external_display" payload:@{@"connected": @(active), @"type": @"airplay"}];
    }
}

- (void)captureChanged:(NSNotification *)note {
    dispatch_async(dispatch_get_main_queue(), ^{
        [self checkCaptureState:NO];
    });
}

- (void)screenshotTaken:(NSNotification *)note {
    dispatch_async(dispatch_get_main_queue(), ^{
        [self emit:@"screenshot" value:@"detected"];
    });
}

- (void)screenChanged:(NSNotification *)note {
    dispatch_async(dispatch_get_main_queue(), ^{
        [self checkExternalDisplayState:NO];
    });
}

- (void)willResignActive:(NSNotification *)note {
    _resigned = YES;
    [self applyShield];
}

- (void)didBecomeActive:(NSNotification *)note {
    _resigned = NO;
    [self applyShield];
    [self checkCaptureState:NO];
    [self checkExternalDisplayState:NO];
}

- (void)observeValueForKeyPath:(NSString *)keyPath ofObject:(id)object change:(NSDictionary *)change context:(void *)context {
    if (context != &VFSecurityExternalContext) {
        [super observeValueForKeyPath:keyPath ofObject:object change:change context:context];
        return;
    }
    dispatch_async(dispatch_get_main_queue(), ^{
        [self checkAirPlayState:NO];
    });
}

- (void)handlePlaybackError:(NSError *)error drmConfigured:(BOOL)drmConfigured {
    if (!error || !drmConfigured) return;
    if ([error.domain isEqual:AVFoundationErrorDomain]) {
        if (error.code == AVErrorContentIsNotAuthorized || error.code == AVErrorApplicationIsNotAuthorized) {
            _licenseExpired = YES;
            [self applyShield];
            [self emitJson:@"license_expired" payload:@{@"remainingSeconds": @0}];
        } else if (error.code == AVErrorContentIsProtected || error.code == AVErrorExternalPlaybackNotSupportedForAsset) {
            _drmViolation = YES;
            [self applyShield];
            [self emit:@"drm_output_protection" value:@"true"];
        }
    }
}

- (void)reset {
    _preventScreenshots = NO;
    _preventScreenRecording = NO;
    _protectAppSwitcher = NO;
    _allowExternalDisplay = YES;
    _allowAirPlay = YES;
    _captureAction = @"pause";
    _captured = NO;
    _externalDisplay = NO;
    _airPlayActive = NO;
    _resigned = NO;
    _licenseExpired = NO;
    _drmViolation = NO;
    if (_player) {
        _player.allowsExternalPlayback = YES;
        _player.usesExternalPlaybackWhileExternalScreenIsActive = YES;
    }
    [_shieldView removeFromSuperview];
}

- (void)dispose {
    [[NSNotificationCenter defaultCenter] removeObserver:self];
    if (_observingPlayer && _player) {
        [_player removeObserver:self forKeyPath:@"externalPlaybackActive" context:&VFSecurityExternalContext];
        _observingPlayer = NO;
    }
    [self reset];
}

- (void)dealloc {
    [self dispose];
}
@end
