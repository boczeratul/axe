// Simulator-only helper. simctl boot starts without a physical keyboard.
// Limit the setting to the disposable iPad created by test-simulator.sh.
#import <Foundation/Foundation.h>
#import <dlfcn.h>
#import <unistd.h>

@interface NSObject (SimulatorKeyboard)
+ (id)sharedServiceContextForDeveloperDir:(NSString *)dir error:(NSError **)error;
- (id)defaultDeviceSetWithError:(NSError **)error;
- (NSDictionary *)devicesByUDID;
- (BOOL)setHardwareKeyboardEnabled:(BOOL)enabled keyboardType:(unsigned char)type error:(NSError **)error;
- (instancetype)initWithDevice:(id)device error:(NSError **)error;
- (void)sendWithMessage:(void *)message freeWhenDone:(BOOL)free completionQueue:(dispatch_queue_t)queue
             completion:(void (^)(NSError *))completion;
@end

int main(int argc, char **argv) {
  @autoreleasepool {
    if (argc != 3 || !dlopen("/Library/Developer/PrivateFrameworks/CoreSimulator.framework/CoreSimulator", RTLD_NOW)) return 1;
    NSError *error = nil;
    NSString *dir = NSProcessInfo.processInfo.environment[@"DEVELOPER_DIR"];
    id context = [NSClassFromString(@"SimServiceContext") sharedServiceContextForDeveloperDir:dir error:&error];
    id set = [context defaultDeviceSetWithError:&error];
    NSUUID *uuid = [[NSUUID alloc] initWithUUIDString:@(argv[1])];
    id device = [set devicesByUDID][uuid];
    if (![[device valueForKey:@"name"] hasPrefix:@"axe-ios-test-"] ||
        ![device setHardwareKeyboardEnabled:YES keyboardType:0 error:&error]) {
      NSLog(@"Could not connect simulator keyboard: %@", error);
      return 1;
    }
    NSString *path = [dir stringByAppendingPathComponent:@"../SharedFrameworks/SimulatorKit.framework/SimulatorKit"];
    void *kit = dlopen(path.fileSystemRepresentation, RTLD_NOW);
    if (!kit) return 1;
    void *(*message)(uint32_t, uint32_t) = dlsym(kit, "IndigoHIDMessageForKeyboardArbitrary");
    id client = [[NSClassFromString(@"SimulatorKit.SimDeviceLegacyHIDClient") alloc] initWithDevice:device error:&error];
    if (!message || !client) return 1;
    void (^key)(uint32_t, BOOL) = ^(uint32_t usage, BOOL down) {
      dispatch_semaphore_t sent = dispatch_semaphore_create(0);
      [client sendWithMessage:message(usage, down ? 1 : 2) freeWhenDone:YES
              completionQueue:dispatch_get_global_queue(QOS_CLASS_DEFAULT, 0)
                   completion:^(NSError *failure) {
        if (failure) exit(1);
        dispatch_semaphore_signal(sent);
      }];
      if (dispatch_semaphore_wait(sent, dispatch_time(DISPATCH_TIME_NOW, 2 * NSEC_PER_SEC))) exit(1);
    };
    // USB HID keyboard usages for Left GUI (Command) and Return.
    BOOL command = !strcmp(argv[2], "send");
    if (command) key(0xe3, YES);
    key(0x28, YES);
    usleep(command ? 750000 : 50000);
    key(0x28, NO);
    if (command) key(0xe3, NO);
    return 0;
  }
}
