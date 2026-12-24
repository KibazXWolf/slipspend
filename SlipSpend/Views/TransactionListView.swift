import SwiftUI
import SwiftData

struct TransactionListView: View {
    @Environment(\.modelContext) private var context
    @Query(sort: \Transaction.date, order: .reverse) private var transactions: [Transaction]
    @State private var importer = SlipImportService()
    @AppStorage("slipAlbumName") private var albumName = ""
    @AppStorage(monthlyBudgetKey) private var budget: Double = 20000
    @State private var showingSettings = false
    @State private var showingAdd = false
    @State private var pillMessage: String?
    @State private var path: [Transaction] = []

    var body: some View {
        NavigationStack(path: $path) {
            List {
                Section {
                    header
                }
                .listRowInsets(EdgeInsets())
                .listRowBackground(Color.clear)
                .listRowSeparator(.hidden)

                ForEach(groupedByDay, id: \.day) { group in
                    Section {
                        ForEach(group.items) { tx in
                            NavigationLink(value: tx) { TransactionRow(transaction: tx) }
                        }
                        .onDelete { offsets in
                            withAnimation { offsets.forEach { context.delete(group.items[$0]) } }
                        }
                    } header: {
                        HStack(alignment: .firstTextBaseline) {
                            Text(dayTitle(group.day)).font(.title3.bold()).foregroundStyle(.primary)
                            Spacer()
                            Text(group.items.reduce(Decimal(0)) { $0 + $1.amount }.baht())
                                .font(.subheadline).foregroundStyle(.secondary).monospacedDigit()
                        }
                        .textCase(nil)
                        .padding(.top, 8)
                    }
                }

                if transactions.isEmpty && !importer.isImporting {
                    ContentUnavailableView(
                        "No spending yet",
                        systemImage: "doc.text.viewfinder",
                        description: Text("Scan your photos for transfer slips, or add a cash payment.")
                    )
                    .listRowBackground(Color.clear)
                }
            }
            .listStyle(.insetGrouped)
            .navigationTitle("Spending")
            .navigationDestination(for: Transaction.self) { TransactionDetailView(transaction: $0) }
            .toolbar {
                ToolbarItemGroup(placement: .topBarTrailing) {
                    Button { showingSettings = true } label: { Image(systemName: "slider.horizontal.3") }
                        .accessibilityLabel("Settings")
                    Button { showingAdd = true } label: { Image(systemName: "plus") }
                        .accessibilityLabel("Add spending")
                }
            }
            .refreshable { await runImport() }
            .sheet(isPresented: $showingAdd) { AddTransactionView() }
            .sheet(isPresented: $showingSettings) { SettingsView(albumName: $albumName) }
            .overlay(alignment: .top) { pill }
            .onChange(of: importer.lastResult) { _, message in flash(message) }
        }
    }

    // MARK: Header: budget card, actions, review notice

    private var header: some View {
        VStack(spacing: 14) {
            BudgetCard(spent: monthSpent, budget: Decimal(budget), daysLeft: daysLeftInMonth,
                       monthName: Date.now.formatted(.dateTime.month(.wide)))

            HStack(spacing: 10) {
                Button { Task { await runImport() } } label: {
                    Label(importer.isImporting ? "Scanning…" : "Scan slips", systemImage: "viewfinder")
                        .frame(maxWidth: .infinity, minHeight: 50)
                }
                .buttonStyle(FilledButtonStyle(fill: Theme.button, ink: .white))
                .disabled(importer.isImporting)

                Button { showingAdd = true } label: {
                    Label("Add cash", systemImage: "banknote")
                        .frame(maxWidth: .infinity, minHeight: 50)
                }
                .buttonStyle(FilledButtonStyle(fill: Color(.secondarySystemGroupedBackground), ink: Theme.accent))
            }

            if let first = transactions.first(where: \.needsReview) {
                let count = transactions.filter(\.needsReview).count
                Button { path.append(first) } label: {
                    HStack(spacing: 12) {
                        Image(systemName: "exclamationmark.triangle")
                        Text("\(count) slip\(count == 1 ? " needs" : "s need") a quick check").fontWeight(.medium)
                        Spacer()
                        Image(systemName: "chevron.right").font(.footnote.weight(.semibold))
                    }
                    .padding(.horizontal, 14)
                    .frame(minHeight: 52)
                    .foregroundStyle(Theme.warningInk)
                    .background(Theme.warningBackground, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                }
                .buttonStyle(PressableStyle())
            }
        }
        .padding(.top, 4)
        .padding(.bottom, 8)
    }

    @ViewBuilder private var pill: some View {
        Group {
            if importer.isImporting {
                let p = importer.progress
                StatusPill(kind: .progress(p.total == 0 ? 0 : Double(p.done) / Double(p.total)),
                           text: "Scanning \(p.done) of \(p.total)")
            } else if let pillMessage {
                StatusPill(kind: .done, text: pillMessage)
            }
        }
        .transition(.scale(scale: 0.6, anchor: .top).combined(with: .opacity))
        .animation(.spring(response: 0.4, dampingFraction: 0.7), value: importer.isImporting)
        .animation(.spring(response: 0.4, dampingFraction: 0.7), value: pillMessage)
        .padding(.top, 2)
    }

    // MARK: Helpers

    private func runImport() async {
        await importer.importNewSlips(context: context, albumName: albumName.isEmpty ? nil : albumName)
    }

    private func flash(_ message: String?) {
        guard let message else { return }
        pillMessage = message
        Task {
            try? await Task.sleep(for: .seconds(2.4))
            if pillMessage == message { pillMessage = nil }
        }
    }

    private var monthSpent: Decimal {
        let month = Month(containing: .now)
        return transactions.filter { month.contains($0.date) }.reduce(0) { $0 + $1.amount }
    }

    private var daysLeftInMonth: Int {
        let month = Month(containing: .now)
        return month.dayCount() - Calendar.current.component(.day, from: .now)
    }

    private func dayTitle(_ day: Date) -> String {
        if Calendar.current.isDateInToday(day) { return "Today" }
        if Calendar.current.isDateInYesterday(day) { return "Yesterday" }
        return day.formatted(.dateTime.day().month(.wide))
    }

    private var groupedByDay: [(day: Date, items: [Transaction])] {
        let groups = Dictionary(grouping: transactions) { Calendar.current.startOfDay(for: $0.date) }
        return groups.map { ($0.key, $0.value) }.sorted { $0.day > $1.day }
    }
}

struct TransactionRow: View {
    let transaction: Transaction

    var body: some View {
        HStack(spacing: 12) {
            CategoryTile(category: transaction.category)
            VStack(alignment: .leading, spacing: 2) {
                Text(transaction.recipient ?? (transaction.isFromSlip ? "Unknown recipient" : "Spending"))
                    .font(.body.weight(.medium)).lineLimit(1)
                HStack(spacing: 6) {
                    Text(subtitle)
                    if transaction.needsReview {
                        Text("Check").font(.caption.weight(.semibold))
                            .padding(.horizontal, 7).padding(.vertical, 1)
                            .foregroundStyle(Theme.warningInk)
                            .background(Theme.warningBackground, in: RoundedRectangle(cornerRadius: 6))
                    }
                }
                .font(.footnote).foregroundStyle(.secondary)
            }
            Spacer(minLength: 8)
            Text(transaction.amount.baht()).font(.body.weight(.semibold)).monospacedDigit()
        }
        .padding(.vertical, 4)
    }

    private var subtitle: String {
        var parts = [transaction.date.formatted(date: .omitted, time: .shortened),
                     transaction.category ?? SpendingCategory.uncategorized]
        if !transaction.isFromSlip { parts.append(transaction.paymentMethod.label) }
        return parts.joined(separator: " · ")
    }
}

// MARK: - Button styles

/// A filled rounded button that shrinks slightly when pressed.
struct FilledButtonStyle: ButtonStyle {
    let fill: Color
    let ink: Color

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.body.weight(.semibold))
            .foregroundStyle(ink)
            .background(fill, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
            .scaleEffect(configuration.isPressed ? 0.97 : 1)
            .animation(.spring(response: 0.25, dampingFraction: 0.7), value: configuration.isPressed)
    }
}

struct PressableStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .scaleEffect(configuration.isPressed ? 0.98 : 1)
            .animation(.spring(response: 0.25, dampingFraction: 0.7), value: configuration.isPressed)
    }
}
