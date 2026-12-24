import XCTest
@testable import SlipSpend

final class SpendingStatsTests: XCTestCase {
    var calendar: Calendar = {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = TimeZone(identifier: "Asia/Bangkok")!
        return c
    }()

    func date(_ y: Int, _ m: Int, _ d: Int, _ h: Int = 12) -> Date {
        calendar.date(from: DateComponents(year: y, month: m, day: d, hour: h))!
    }

    func entry(_ amount: Decimal, _ d: Date, _ category: String? = "Food", _ source: TransactionSource = .slip) -> SpendingStats.Entry {
        .init(amount: amount, date: d, category: category, source: source)
    }

    lazy var sample: [SpendingStats.Entry] = [
        entry(8500, date(2026, 11, 1), "Bills"),
        entry(100, date(2026, 11, 10), "Food", .manual),
        entry(900, date(2026, 11, 28), "Shopping"),
        entry(8500, date(2026, 12, 1), "Bills"),
        entry(200, date(2026, 12, 5), "Food", .manual),
        entry(50, date(2026, 12, 5), nil),
        entry(999, date(2027, 1, 2), "Food"),   // another month: ignored
    ]

    func stats(_ y: Int, _ m: Int, today: Date) -> SpendingStats {
        SpendingStats(month: Month(containing: date(y, m, 1), calendar: calendar), all: sample, today: today, calendar: calendar)
    }

    func testTotalsOnlyCountTheMonth() {
        let dec = stats(2026, 12, today: date(2026, 12, 24))
        XCTAssertEqual(dec.total, 8750)
        XCTAssertEqual(dec.count, 3)
    }

    func testCumulativeStopsAtTodayForCurrentMonth() {
        let dec = stats(2026, 12, today: date(2026, 12, 24))
        XCTAssertEqual(dec.cumulative.count, 24)
        XCTAssertEqual(dec.cumulative[0].total, 8500)
        XCTAssertEqual(dec.cumulative[4].total, 8750)
        XCTAssertEqual(dec.cumulative.last?.total, 8750)
    }

    func testCumulativeCoversWholePastMonth() {
        let nov = stats(2026, 11, today: date(2026, 12, 24))
        XCTAssertEqual(nov.cumulative.count, 30)
        XCTAssertEqual(nov.cumulative.last?.total, 9500)
    }

    func testCompareUsesSameDayOfOtherMonth() {
        let today = date(2026, 12, 24)
        let dec = stats(2026, 12, today: today)
        let nov = stats(2026, 11, today: today)
        // By day 24, November had spent 8,600 (the 900 on the 28th doesn't count yet).
        let result = dec.difference(comparedWith: nov)
        XCTAssertEqual(result.amount, 150)
        XCTAssertEqual(result.percent!, 150.0 / 8600.0 * 100, accuracy: 0.001)
    }

    func testCategoriesSortedAndUncategorizedNamed() {
        let dec = stats(2026, 12, today: date(2026, 12, 24))
        XCTAssertEqual(dec.byCategory.map(\.category), ["Bills", "Food", SpendingCategory.uncategorized])
    }

    func testSplitBySource() {
        let dec = stats(2026, 12, today: date(2026, 12, 24))
        XCTAssertEqual(dec.total(from: .manual), 200)
        XCTAssertEqual(dec.total(from: .slip), 8550)
        XCTAssertEqual(dec.count(from: .manual), 1)
    }

    func testManualTransactionHasUniqueIdentifierAndNoReview() {
        let a = Transaction.manual(amount: 60, date: .now, method: .cash, recipient: "Taxi", category: "Travel", note: nil)
        let b = Transaction.manual(amount: 60, date: .now, method: .cash, recipient: "Taxi", category: "Travel", note: nil)
        XCTAssertNotEqual(a.assetIdentifier, b.assetIdentifier)
        XCTAssertEqual(a.source, .manual)
        XCTAssertEqual(a.paymentMethod, .cash)
        XCTAssertFalse(a.needsReview)
    }
}
