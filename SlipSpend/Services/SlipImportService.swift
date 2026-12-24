import Foundation
import Photos
import SwiftData

/// Scans new photos, reads slips with OCR and saves them as transactions.
@MainActor
@Observable
final class SlipImportService {
    var isImporting = false
    var progress: (done: Int, total: Int) = (0, 0)
    var lastResult: String?

    private let scanner = PhotoLibraryScanner()
    private let recognizer = SlipTextRecognizer()
    private let parser: SlipParser

    init(parser: SlipParser = GenericSlipParser()) {
        self.parser = parser
    }

    func importNewSlips(context: ModelContext, albumName: String?) async {
        guard !isImporting else { return }
        isImporting = true
        defer { isImporting = false }

        guard await scanner.requestAccess() else {
            lastResult = "Photo access was denied. Allow it in Settings."
            return
        }

        let state = (try? context.fetch(FetchDescriptor<ScanState>()).first) ?? {
            let s = ScanState()
            context.insert(s)
            return s
        }()

        let assets = scanner.fetchImages(since: state.lastScannedPhotoDate, albumName: albumName)
        progress = (0, assets.count)
        var imported = 0

        for asset in assets {
            defer {
                progress.done += 1
                // Move the bookmark past every photo looked at, slip or not,
                // so ordinary photos are not OCR'd again next time.
                if let created = asset.creationDate { state.lastScannedPhotoDate = created }
            }
            if alreadyImported(asset.localIdentifier, context: context) { continue }
            guard let image = await scanner.loadImage(asset),
                  let lines = try? await recognizer.recognizeLines(in: image),
                  let slip = parser.parse(lines: lines) else { continue }

            context.insert(Transaction(
                assetIdentifier: asset.localIdentifier,
                amount: slip.amount ?? 0,
                date: slip.date ?? asset.creationDate ?? .now,
                recipient: slip.recipient,
                bank: slip.bank,
                reference: slip.reference,
                note: slip.note,
                rawText: lines.joined(separator: "\n"),
                needsReview: !slip.isComplete
            ))
            imported += 1
        }

        try? context.save()
        lastResult = "Imported \(imported) new slip\(imported == 1 ? "" : "s")."
    }

    private func alreadyImported(_ id: String, context: ModelContext) -> Bool {
        let descriptor = FetchDescriptor<Transaction>(predicate: #Predicate { $0.assetIdentifier == id })
        return ((try? context.fetchCount(descriptor)) ?? 0) > 0
    }
}
