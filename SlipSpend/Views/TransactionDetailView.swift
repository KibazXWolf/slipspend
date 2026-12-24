import SwiftUI
import SwiftData
import Photos

struct TransactionDetailView: View {
    @Bindable var transaction: Transaction
    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss
    @State private var slipImage: UIImage?
    @State private var confirmingDelete = false

    var body: some View {
        Form {
            Section {
                header
            }
            .listRowBackground(Color.clear)

            if transaction.needsReview {
                Section {
                    VStack(alignment: .leading, spacing: 12) {
                        Text("We couldn't read who this went to. Add the recipient below, then confirm.")
                            .foregroundStyle(Theme.warningInk)
                        Button {
                            withAnimation(Theme.springy) { transaction.needsReview = false }
                        } label: {
                            Text("Looks right").frame(maxWidth: .infinity, minHeight: 44)
                        }
                        .buttonStyle(FilledButtonStyle(fill: Theme.button, ink: .white))
                    }
                    .padding(.vertical, 6)
                }
                .listRowBackground(Theme.warningBackground)
            }

            Section {
                field(transaction.isFromSlip ? "Recipient" : "For") {
                    TextField("Add a name", text: optional($transaction.recipient)).multilineTextAlignment(.trailing)
                }
                field("Amount") {
                    TextField("Amount", value: $transaction.amount, format: .number)
                        .keyboardType(.decimalPad).multilineTextAlignment(.trailing).monospacedDigit()
                }
                DatePicker("Date", selection: $transaction.date, in: ...Date.now)
                if transaction.isFromSlip {
                    LabeledContent("Paid with", value: "Bank transfer")
                    field("Bank") {
                        TextField("Bank", text: optional($transaction.bank)).multilineTextAlignment(.trailing)
                    }
                    LabeledContent("Reference", value: transaction.reference ?? "—").monospacedDigit()
                } else {
                    Picker("Paid with", selection: $transaction.paymentMethod) {
                        ForEach(PaymentMethod.allCases) { Text($0.label).tag($0) }
                    }
                }
                field("Note") {
                    TextField("Add a note", text: optional($transaction.note)).multilineTextAlignment(.trailing)
                }
            }

            Section("Category") {
                CategoryChipRow(selection: $transaction.category)
                    .listRowInsets(EdgeInsets(top: 10, leading: 0, bottom: 10, trailing: 0))
            }
            .listRowBackground(Color.clear)

            if transaction.isFromSlip {
                Section("Original slip") {
                    Group {
                        if let slipImage {
                            Image(uiImage: slipImage).resizable().scaledToFit()
                                .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                                .shadow(color: .black.opacity(0.18), radius: 14, y: 8)
                        } else {
                            Text("Original image not available").foregroundStyle(.secondary)
                        }
                    }
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 8)

                    DisclosureGroup("Text read from the slip") {
                        Text(transaction.rawText)
                            .font(.caption.monospaced()).foregroundStyle(.secondary)
                            .textSelection(.enabled)
                    }
                }
            }

            Section {
                Button("Delete", role: .destructive) { confirmingDelete = true }
                    .frame(maxWidth: .infinity)
            }
        }
        .navigationBarTitleDisplayMode(.inline)
        .confirmationDialog("Delete this spending?", isPresented: $confirmingDelete, titleVisibility: .visible) {
            Button("Delete", role: .destructive) {
                context.delete(transaction)
                dismiss()
            }
        }
        .task { if transaction.isFromSlip { slipImage = await loadSlip() } }
    }

    private var header: some View {
        VStack(spacing: 6) {
            CategoryTile(category: transaction.category, size: 60)
                .shadow(color: CategoryStyle.color(for: transaction.category).opacity(0.45), radius: 12, y: 8)
            Text(transaction.amount.baht())
                .font(.system(size: 40, weight: .bold)).tracking(-1).monospacedDigit()
                .padding(.top, 8)
            Text(transaction.recipient ?? (transaction.isFromSlip ? "Unknown recipient" : "Spending"))
                .font(.headline)
            Text(transaction.date.formatted(.dateTime.day().month(.abbreviated).year().hour().minute()))
                .font(.subheadline).foregroundStyle(.secondary)
        }
        .frame(maxWidth: .infinity)
        .accessibilityElement(children: .combine)
    }

    private func field<Content: View>(_ label: String, @ViewBuilder content: () -> Content) -> some View {
        LabeledContent(label) { content() }
    }

    private func loadSlip() async -> UIImage? {
        guard let asset = PHAsset.fetchAssets(withLocalIdentifiers: [transaction.assetIdentifier], options: nil).firstObject
        else { return nil }
        return await withCheckedContinuation { continuation in
            let options = PHImageRequestOptions()
            options.isNetworkAccessAllowed = true
            options.deliveryMode = .highQualityFormat
            PHImageManager.default().requestImage(
                for: asset, targetSize: CGSize(width: 1200, height: 1200),
                contentMode: .aspectFit, options: options
            ) { image, _ in continuation.resume(returning: image) }
        }
    }

    private func optional(_ binding: Binding<String?>) -> Binding<String> {
        Binding(get: { binding.wrappedValue ?? "" },
                set: { binding.wrappedValue = $0.isEmpty ? nil : $0 })
    }
}
