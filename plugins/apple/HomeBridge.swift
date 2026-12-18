import Foundation
import WidgetKit
import React

@objc(MolossoWidget)
final class MolossoWidget: NSObject {
    private let store = UserDefaults(suiteName: "group.it.molossolive.app")
    @objc static func requiresMainQueueSetup() -> Bool { false }

    private func update(_ key: String, _ value: String) {
        guard let store, store.string(forKey: key) != value else { return }
        store.set(value, forKey: key)
        store.set(Date(), forKey: key + "Date")
        if key == "teams" {
            WidgetCenter.shared.reloadTimelines(ofKind: "MolossoTable")
        } else {
            WidgetCenter.shared.reloadAllTimelines()
        }
    }

    @objc func sync(_ games: String) { update("games", games) }
    @objc func standings(_ teams: String) { update("teams", teams) }
    @objc func getTheme(_ resolve: RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) {
        resolve(store?.integer(forKey: "theme") ?? 0)
    }
    @objc func setTheme(_ theme: NSNumber, resolver resolve: RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) {
        guard let store, (0...2).contains(theme.intValue) else { resolve(false); return }
        store.set(theme.intValue, forKey: "theme")
        WidgetCenter.shared.reloadAllTimelines()
        resolve(true)
    }
}
