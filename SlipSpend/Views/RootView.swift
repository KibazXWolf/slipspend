import SwiftUI

struct RootView: View {
    var body: some View {
        TabView {
            TransactionListView()
                .tabItem { Label("Spending", systemImage: "list.bullet") }
            DashboardView()
                .tabItem { Label("Dashboard", systemImage: "chart.bar.xaxis") }
        }
    }
}
