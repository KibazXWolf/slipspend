import Foundation
import SwiftData

/// Where a record came from.
enum TransactionSource: String, Codable, CaseIterable {
    /// Read from a bank transfer slip in the photo library.
    case slip
    /// Typed in by the user (cash, card, or anything without a slip).
    case manual
}

/// How the money was paid.
enum PaymentMethod: String, Codable, CaseIterable, Identifiable {
    case cash, card, transfer
    var id: String { rawValue }

    var label: String {
        switch self {
        case .cash: "Cash"
        case .card: "Card"
        case .transfer: "Bank transfer"
        }
    }
}

/// The categories offered in the app. Stored as plain strings, so the list can grow later.
enum SpendingCategory {
    static let all = ["Food", "Bills", "Shopping", "Transfer", "Travel", "Other"]
    static let uncategorized = "Uncategorized"
}

/// One spending record: read from a slip, or added by hand.
@Model
final class Transaction {
    /// For a slip: PHAsset.localIdentifier, so a slip is never imported twice.
    /// For a manual entry: "manual-<UUID>", so the unique constraint still holds.
    @Attribute(.unique) var assetIdentifier: String

    var amount: Decimal
    var date: Date
    var recipient: String?
    var bank: String?
    var reference: String?
    var note: String?
    var category: String?

    /// Stored as raw strings because SwiftData predicates can't filter on enums.
    var sourceRaw: String = TransactionSource.slip.rawValue
    var paymentMethodRaw: String = PaymentMethod.transfer.rawValue

    /// Raw OCR text, kept so slips can be re-parsed when the parser improves. Empty for manual entries.
    var rawText: String
    /// True when the parser could not find every required field and the user should check it.
    var needsReview: Bool
    var createdAt: Date

    var source: TransactionSource {
        get { TransactionSource(rawValue: sourceRaw) ?? .slip }
        set { sourceRaw = newValue.rawValue }
    }

    var paymentMethod: PaymentMethod {
        get { PaymentMethod(rawValue: paymentMethodRaw) ?? .transfer }
        set { paymentMethodRaw = newValue.rawValue }
    }

    var isFromSlip: Bool { source == .slip }

    init(
        assetIdentifier: String,
        amount: Decimal,
        date: Date,
        recipient: String? = nil,
        bank: String? = nil,
        reference: String? = nil,
        note: String? = nil,
        category: String? = nil,
        source: TransactionSource = .slip,
        paymentMethod: PaymentMethod = .transfer,
        rawText: String,
        needsReview: Bool
    ) {
        self.assetIdentifier = assetIdentifier
        self.amount = amount
        self.date = date
        self.recipient = recipient
        self.bank = bank
        self.reference = reference
        self.note = note
        self.category = category
        self.sourceRaw = source.rawValue
        self.paymentMethodRaw = paymentMethod.rawValue
        self.rawText = rawText
        self.needsReview = needsReview
        self.createdAt = .now
    }

    /// A record the user typed in themselves.
    static func manual(
        amount: Decimal,
        date: Date,
        method: PaymentMethod,
        recipient: String?,
        category: String?,
        note: String?
    ) -> Transaction {
        Transaction(
            assetIdentifier: "manual-\(UUID().uuidString)",
            amount: amount,
            date: date,
            recipient: recipient,
            note: note,
            category: category,
            source: .manual,
            paymentMethod: method,
            rawText: "",
            needsReview: false
        )
    }
}

/// Remembers how far the photo library has been scanned, so each import only looks at new photos.
@Model
final class ScanState {
    var lastScannedPhotoDate: Date?

    init(lastScannedPhotoDate: Date? = nil) {
        self.lastScannedPhotoDate = lastScannedPhotoDate
    }
}
