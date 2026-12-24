import XCTest
@testable import SlipSpend

/// Replace these sample lines with real OCR output once the slip format is known.
final class SlipParserTests: XCTestCase {
    let parser = GenericSlipParser()

    func testIgnoresNonSlipPhoto() {
        XCTAssertNil(parser.parse(lines: ["Happy birthday!", "Beach 2026"]))
    }

    func testReadsAmountWithThousandsSeparator() {
        let slip = parser.parse(lines: ["Transfer successful", "Amount", "1,250.00 THB"])
        XCTAssertEqual(slip?.amount, Decimal(string: "1250.00"))
    }

    func testReadsDate() {
        let slip = parser.parse(lines: ["Transfer successful", "24/12/2026 14:30", "99.50"])
        XCTAssertNotNil(slip?.date)
        XCTAssertEqual(slip?.isComplete, true)
    }

    func testMissingDateNeedsReview() {
        let slip = parser.parse(lines: ["Transfer successful", "99.50"])
        XCTAssertEqual(slip?.isComplete, false)
    }
}
