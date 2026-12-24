import SwiftUI
import SwiftData

@main
struct SlipSpendApp: App {
    var body: some Scene {
        WindowGroup {
            RootView()
        }
        .modelContainer(for: [Transaction.self, ScanState.self])
    }
}
