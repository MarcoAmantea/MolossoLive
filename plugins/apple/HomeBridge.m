#import <React/RCTBridgeModule.h>

@interface RCT_EXTERN_MODULE(MolossoWidget, NSObject)
RCT_EXTERN_METHOD(sync:(NSString *)games)
RCT_EXTERN_METHOD(standings:(NSString *)teams)
RCT_EXTERN_METHOD(setTheme:(nonnull NSNumber *)theme resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(getTheme:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
@end
