import SwiftUI

struct SettingsView: View {
    @Binding var albumName: String
    @AppStorage(monthlyBudgetKey) private var budget: Double = 20000
    @Environment(\.dismiss) private var dismiss
    @State private var albums: [String] = []

    private let budgetOptions: [Double] = [15000, 20000, 30000]

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Picker("Monthly budget", selection: $budget) {
                        ForEach(budgetOptions, id: \.self) { value in
                            Text(Decimal(value).baht(0)).tag(value)
                        }
                    }
                    .pickerStyle(.segmented)
                    .listRowBackground(Color.clear)
                    .listRowInsets(EdgeInsets())
                } header: {
                    Text("Monthly budget")
                } footer: {
                    Text("The card on the Spending tab shows how much of this is left.")
                }

                Section {
                    Picker("Slip album", selection: $albumName) {
                        Text("All photos").tag("")
                        ForEach(albums, id: \.self) { Text($0).tag($0) }
                    }
                    .pickerStyle(.inline)
                    .labelsHidden()
                } header: {
                    Text("Slip album")
                } footer: {
                    Text("Most bank apps save slips to their own album. Choosing it makes scanning faster and leaves your other photos alone.")
                }
            }
            .navigationTitle("Settings")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { Button("Done") { dismiss() }.fontWeight(.semibold) }
            .task {
                let scanner = PhotoLibraryScanner()
                if await scanner.requestAccess() { albums = scanner.albumNames() }
            }
        }
    }
}
