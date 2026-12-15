#import "VFNetwork.h"
#import <AVFoundation/AVFoundation.h>
#import <Network/Network.h>

@implementation VFNetwork {
    nw_path_monitor_t _monitor;
    NSString *_lastNetworkKey;
    NSString *_lastRouteKey;
    BOOL _started;
}

- (void)start {
    if (_started) return;
    _started = YES;
    __weak VFNetwork *weakSelf = self;
    _monitor = nw_path_monitor_create();
    nw_path_monitor_set_update_handler(_monitor, ^(nw_path_t path) {
        BOOL connected = nw_path_get_status(path) == nw_path_status_satisfied;
        NSString *type = @"none";
        if (connected) {
            if (nw_path_uses_interface_type(path, nw_interface_type_wifi)) type = @"wifi";
            else if (nw_path_uses_interface_type(path, nw_interface_type_cellular)) type = @"cellular";
            else if (nw_path_uses_interface_type(path, nw_interface_type_wired)) type = @"ethernet";
            else type = @"unknown";
        }
        BOOL metered = nw_path_is_expensive(path) || nw_path_is_constrained(path);
        dispatch_async(dispatch_get_main_queue(), ^{
            VFNetwork *strong = weakSelf;
            if (!strong) return;
            NSString *key = [NSString stringWithFormat:@"%d:%@:%d", connected, type, metered];
            if ([key isEqual:strong->_lastNetworkKey]) return;
            strong->_lastNetworkKey = key;
            [strong emitJson:@"network" payload:@{
                @"connected": @(connected),
                @"type": type,
                @"metered": @(metered),
            }];
        });
    });
    nw_path_monitor_set_queue(_monitor, dispatch_get_global_queue(QOS_CLASS_UTILITY, 0));
    nw_path_monitor_start(_monitor);

    [NSNotificationCenter.defaultCenter addObserver:self
                                           selector:@selector(routeChanged:)
                                               name:AVAudioSessionRouteChangeNotification
                                             object:nil];
    [self emitRoute];
}

- (void)routeChanged:(NSNotification *)note {
    dispatch_async(dispatch_get_main_queue(), ^{
        [self emitRoute];
    });
}

- (void)emitRoute {
    NSString *routeType = @"speaker";
    NSString *routeName = @"";
    for (AVAudioSessionPortDescription *out in AVAudioSession.sharedInstance.currentRoute.outputs) {
        routeName = out.portName ?: @"";
        if ([out.portType isEqual:AVAudioSessionPortAirPlay]) {
            routeType = @"airplay"; break;
        }
        if ([out.portType isEqual:AVAudioSessionPortBluetoothA2DP] ||
            [out.portType isEqual:AVAudioSessionPortBluetoothHFP] ||
            [out.portType isEqual:AVAudioSessionPortBluetoothLE]) {
            routeType = @"bluetooth"; break;
        }
        if ([out.portType isEqual:AVAudioSessionPortHeadphones] ||
            [out.portType isEqual:AVAudioSessionPortLineOut] ||
            [out.portType isEqual:AVAudioSessionPortUSBAudio]) {
            routeType = @"wired"; break;
        }
    }
    NSString *key = [NSString stringWithFormat:@"%@:%@", routeType, routeName];
    if ([key isEqual:_lastRouteKey]) return;
    _lastRouteKey = key;
    [self emitJson:@"audio_route" payload:@{@"type": routeType, @"name": routeName}];
}

- (void)emitJson:(NSString *)event payload:(NSDictionary *)payload {
    if (!self.onEvent) return;
    NSData *data = [NSJSONSerialization dataWithJSONObject:payload options:0 error:nil];
    if (!data) return;
    NSString *json = [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding];
    if (json) self.onEvent(event, json);
}

- (void)stop {
    if (!_started) return;
    _started = NO;
    [NSNotificationCenter.defaultCenter removeObserver:self];
    if (_monitor) {
        nw_path_monitor_cancel(_monitor);
        _monitor = nil;
    }
}

- (void)dealloc {
    [self stop];
}
@end
