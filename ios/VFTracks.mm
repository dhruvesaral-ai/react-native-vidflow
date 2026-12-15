#import "VFTracks.h"
#import <CoreMedia/CoreMedia.h>

@implementation VFTracks

+ (NSString *)applyPreferences:(NSDictionary *)prefs
                      player:(AVPlayer *)player
                        item:(AVPlayerItem *)item {
    if (player) {
        BOOL muted = [prefs[@"muted"] boolValue];
        float vol = prefs[@"volume"] ? [prefs[@"volume"] floatValue] : 1.0f;
        player.muted = muted;
        player.volume = MAX(0.0f, MIN(1.0f, vol));
    }
    if (!item || item.status != AVPlayerItemStatusReadyToPlay) return nil;

    CGFloat height = [prefs[@"quality"] doubleValue];
    item.preferredMaximumResolution = height > 0 ? CGSizeMake(8192, height) : CGSizeZero;
    double maxBitrate = [prefs[@"maxBitrate"] doubleValue];
    item.preferredPeakBitRate = maxBitrate > 0 ? maxBitrate : 0;

    NSMutableDictionary *menu = [NSMutableDictionary new];
    NSMutableSet *heights = [NSMutableSet new];
    if ([item.asset isKindOfClass:AVURLAsset.class]) {
        for (AVAssetVariant *variant in ((AVURLAsset *)item.asset).variants) {
            CGFloat h = variant.videoAttributes.presentationSize.height;
            if (h > 0) [heights addObject:@(lround(h))];
        }
    }
    menu[@"heights"] = heights.allObjects;

    NSString *preferredLang = [prefs[@"preferredAudioLanguage"] isKindOfClass:NSString.class]
        ? prefs[@"preferredAudioLanguage"]
        : @"";

    for (NSString *name in @[@"audio", @"subtitles"]) {
        BOOL isAudio = [name isEqual:@"audio"];
        AVMediaSelectionGroup *group = [item.asset mediaSelectionGroupForMediaCharacteristic:
            isAudio ? AVMediaCharacteristicAudible : AVMediaCharacteristicLegible];
        NSMutableArray *tracks = [NSMutableArray new];
        NSString *selection = prefs[name];
        AVMediaSelectionOption *selectedOption = [item.currentMediaSelection selectedMediaOptionInMediaSelectionGroup:group];
        AVMediaSelectionOption *langFallback = nil;

        for (AVMediaSelectionOption *option in group.options) {
            NSString *identifier = @(tracks.count).stringValue;
            NSMutableDictionary *entry = [@{
                @"id": identifier,
                @"label": option.displayName ?: identifier,
                @"selected": @(option == selectedOption),
                @"isDefault": @(option == group.defaultOption),
            } mutableCopy];
            if (option.extendedLanguageTag.length) {
                entry[@"language"] = option.extendedLanguageTag;
                if (isAudio && [selection isEqual:@"auto"] && preferredLang.length &&
                    [option.extendedLanguageTag.lowercaseString hasPrefix:preferredLang.lowercaseString] && !langFallback) {
                    langFallback = option;
                }
            }
            if ([option hasMediaCharacteristic:AVMediaCharacteristicDescribesVideoForAccessibility]) {
                entry[@"role"] = @"description";
            } else {
                entry[@"role"] = @"main";
            }
            [tracks addObject:entry];
            if ([identifier isEqual:selection]) {
                [item selectMediaOption:option inMediaSelectionGroup:group];
            }
        }
        if (group && [selection isEqual:@"auto"]) {
            if (langFallback) [item selectMediaOption:langFallback inMediaSelectionGroup:group];
            else [item selectMediaOptionAutomaticallyInMediaSelectionGroup:group];
        }
        if (group && [selection isEqual:@"off"] && group.allowsEmptySelection) {
            [item selectMediaOption:nil inMediaSelectionGroup:group];
        }
        menu[name] = tracks;
    }

    NSData *jsonData = [NSJSONSerialization dataWithJSONObject:menu options:0 error:nil];
    return jsonData ? [[NSString alloc] initWithData:jsonData encoding:NSUTF8StringEncoding] : @"";
}
@end
