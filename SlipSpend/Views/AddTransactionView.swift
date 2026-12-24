import SwiftUI
import SwiftData

/// Spending that has no slip: cash, card, or anything else.
/// Typed on a built-in keypad, like sending money with Apple Cash.
struct AddTransactionView: View {
    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss

    @State private var amountText = ""
    @State private var method: PaymentMethod = .cash
    @State private var recipient = ""
    @State private var date = Date.now
    @State private var category: String? = SpendingCategory.all.first

    private var amount: Decimal? { Decimal(string: amountText, locale: Locale(identifier: "en_US_POSIX")) }
    private var canSave: Bool { (amount ?? 0) > 0 }

    var body: some View {
        NavigationStack {
            VStack(spacing: 14) {
                amountDisplay

                Picker("Paid with", selection: $method) {
                    ForEach(PaymentMethod.allCases) { Text($0 == .transfer ? "Transfer" : $0.label).tag($0) }
                }
                .pickerStyle(.segmented)
                .padding(.horizontal)

                details

                CategoryChipRow(selection: $category)

                Spacer(minLength: 0)

                Keypad(text: $amountText).padding(.horizontal)

                Button(action: save) {
                    Text(canSave ? "Add \(amount!.baht())" : "Enter an amount")
                        .frame(maxWidth: .infinity, minHeight: 52)
                }
                .buttonStyle(FilledButtonStyle(fill: canSave ? Theme.button : Color(.tertiarySystemFill),
                                               ink: canSave ? .white : .secondary))
                .disabled(!canSave)
                .padding(.horizontal)
                .sensoryFeedback(.success, trigger: canSave) { old, new in !old && new }
            }
            .padding(.bottom, 8)
            .background(Color(.systemGroupedBackground))
            .navigationTitle("Add Spending")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
            }
        }
        .presentationDragIndicator(.visible)
    }

    private var amountDisplay: some View {
        let text = displayAmount
        return VStack(spacing: 4) {
            Text(text)
                .font(.system(size: text.count <= 8 ? 56 : text.count <= 11 ? 44 : 36, weight: .bold))
                .tracking(-1.5)
                .monospacedDigit()
                .foregroundStyle(canSave ? .primary : .secondary)
                .contentTransition(.numericText())
                .animation(.snappy, value: amountText)
                .accessibilityLabel("Amount \(text)")
            Text("\(method.label) · \(dateWord) · \(category ?? SpendingCategory.uncategorized)")
                .font(.subheadline).foregroundStyle(.secondary)
        }
        .padding(.top, 12)
    }

    private var details: some View {
        VStack(spacing: 0) {
            HStack(spacing: 12) {
                Text("For").foregroundStyle(.secondary).frame(width: 44, alignment: .leading)
                TextField("Street food, taxi…", text: $recipient)
            }
            .frame(minHeight: 46)
            .padding(.horizontal, 16)

            Divider().padding(.leading, 16)

            HStack(spacing: 8) {
                Text("Date").foregroundStyle(.secondary).frame(width: 44, alignment: .leading)
                dateChip("Today", Date.now)
                dateChip("Yesterday", Calendar.current.date(byAdding: .day, value: -1, to: .now)!)
                Spacer(minLength: 0)
                DatePicker("Date", selection: $date, in: ...Date.now, displayedComponents: .date)
                    .labelsHidden()
            }
            .frame(minHeight: 46)
            .padding(.horizontal, 16)
        }
        .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
        .padding(.horizontal)
    }

    private func dateChip(_ label: String, _ day: Date) -> some View {
        let on = Calendar.current.isDate(date, inSameDayAs: day)
        return Button(label) { withAnimation(Theme.springy) { date = day } }
            .font(.subheadline.weight(.semibold))
            .padding(.horizontal, 11).frame(height: 30)
            .foregroundStyle(on ? Theme.accent : .primary)
            .background(on ? Theme.accent.opacity(0.12) : Color(.tertiarySystemFill), in: Capsule())
            .buttonStyle(.plain)
            .accessibilityAddTraits(on ? .isSelected : [])
    }

    private var dateWord: String {
        if Calendar.current.isDateInToday(date) { return "Today" }
        if Calendar.current.isDateInYesterday(date) { return "Yesterday" }
        return date.formatted(.dateTime.day().month(.abbreviated))
    }

    /// "1250.5" shown as "฿1,250.5", keeping what has been typed after the point.
    private var displayAmount: String {
        let parts = amountText.split(separator: ".", omittingEmptySubsequences: false)
        let whole = Int(parts.first ?? "0") ?? 0
        let grouped = whole.formatted(.number.grouping(.automatic).locale(Locale(identifier: "en_US")))
        return "฿" + grouped + (parts.count > 1 ? "." + parts[1] : "")
    }

    private func save() {
        guard let amount, amount > 0 else { return }
        context.insert(Transaction.manual(
            amount: amount,
            date: date,
            method: method,
            recipient: recipient.trimmed,
            category: category,
            note: nil
        ))
        try? context.save()
        dismiss()
    }
}

/// A calculator-style number pad that edits an amount string (at most 7 digits and 2 decimals).
struct Keypad: View {
    @Binding var text: String
    private let keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "⌫"]

    var body: some View {
        LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 0), count: 3), spacing: 0) {
            ForEach(keys, id: \.self) { key in
                Button { press(key) } label: {
                    Group {
                        if key == "⌫" { Image(systemName: "delete.left") } else { Text(key) }
                    }
                    .font(.system(size: 28, weight: .medium))
                    .frame(maxWidth: .infinity, minHeight: 54)
                    .contentShape(Rectangle())
                }
                .buttonStyle(PressableStyle())
                .foregroundStyle(.primary)
                .accessibilityLabel(key == "⌫" ? "Delete digit" : key == "." ? "Decimal point" : key)
            }
        }
        .sensoryFeedback(.impact(weight: .light), trigger: text)
    }

    private func press(_ key: String) {
        switch key {
        case "⌫":
            if !text.isEmpty { text.removeLast() }
        case ".":
            if !text.contains(".") { text = (text.isEmpty ? "0" : text) + "." }
        default:
            let parts = text.split(separator: ".", omittingEmptySubsequences: false)
            if parts.count > 1, parts[1].count >= 2 { return }
            if parts.count == 1, (parts.first?.count ?? 0) >= 7 { return }
            text = text == "0" ? key : text + key
        }
    }
}

extension String {
    /// nil when empty after trimming, so blank fields aren't stored as "".
    var trimmed: String? {
        let t = trimmingCharacters(in: .whitespacesAndNewlines)
        return t.isEmpty ? nil : t
    }
}
