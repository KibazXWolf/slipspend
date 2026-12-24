import Foundation

/// Fields pulled from one slip's OCR text.
struct ParsedSlip: Equatable {
    var amount: Decimal?
    var date: Date?
    var recipient: String?
    var bank: String?
    var reference: String?
    var note: String?

    var isComplete: Bool { amount != nil && date != nil }
}

protocol SlipParser {
    /// Returns nil when the text does not look like a transfer slip at all
    /// (an ordinary photo, for example).
    func parse(lines: [String]) -> ParsedSlip?
}

/// Placeholder parser that will be replaced once the real slip layout is known.
/// It only looks for an amount and a date in general formats.
struct GenericSlipParser: SlipParser {

    /// Words that mark a slip. A photo with none of them is skipped.
    var slipKeywords = ["โอนเงินสำเร็จ", "จำนวนเงิน", "รหัสอ้างอิง", "transfer", "successful", "amount", "ref"]

    func parse(lines: [String]) -> ParsedSlip? {
        let joined = lines.joined(separator: "\n").lowercased()
        guard slipKeywords.contains(where: { joined.contains($0.lowercased()) }) else { return nil }

        var slip = ParsedSlip()
        slip.amount = findAmount(in: lines)
        slip.date = findDate(in: lines)
        return slip
    }

    /// Takes the first number with two decimals, e.g. "1,250.00".
    func findAmount(in lines: [String]) -> Decimal? {
        let pattern = #"(\d{1,3}(?:,\d{3})*|\d+)\.\d{2}"#
        for line in lines {
            if let range = line.range(of: pattern, options: .regularExpression) {
                let number = line[range].replacingOccurrences(of: ",", with: "")
                if let value = Decimal(string: number, locale: Locale(identifier: "en_US_POSIX")) {
                    return value
                }
            }
        }
        return nil
    }

    /// Tries a few common date formats. Thai Buddhist-era years are handled once the format is known.
    func findDate(in lines: [String]) -> Date? {
        let formats = ["dd/MM/yyyy HH:mm", "dd/MM/yyyy", "d MMM yyyy HH:mm", "d MMM yyyy"]
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        for line in lines {
            for format in formats {
                formatter.dateFormat = format
                if let date = formatter.date(from: line.trimmingCharacters(in: .whitespaces)) {
                    return date
                }
            }
        }
        return nil
    }
}
