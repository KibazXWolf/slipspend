import Foundation

/// A month, identified by its first day. Pure value type so the dashboard math is easy to test.
struct Month: Hashable, Comparable, Identifiable {
    let start: Date
    var id: Date { start }

    init(containing date: Date, calendar: Calendar = .current) {
        start = calendar.dateInterval(of: .month, for: date)!.start
    }

    func adding(_ months: Int, calendar: Calendar = .current) -> Month {
        Month(containing: calendar.date(byAdding: .month, value: months, to: start)!, calendar: calendar)
    }

    func contains(_ date: Date, calendar: Calendar = .current) -> Bool {
        calendar.isDate(date, equalTo: start, toGranularity: .month)
    }

    func dayCount(calendar: Calendar = .current) -> Int {
        calendar.range(of: .day, in: .month, for: start)!.count
    }

    static func < (a: Month, b: Month) -> Bool { a.start < b.start }
}

/// One point on the running-total chart.
struct DailyTotal: Identifiable, Equatable {
    let day: Int
    let total: Decimal
    var id: Int { day }
}

struct CategoryTotal: Identifiable, Equatable {
    let category: String
    let total: Decimal
    var id: String { category }
}

/// Dashboard numbers for one month, computed from plain values.
struct SpendingStats {
    struct Entry {
        let amount: Decimal
        let date: Date
        let category: String?
        let source: TransactionSource
    }

    let month: Month
    let entries: [Entry]        // only this month's
    let today: Date
    let calendar: Calendar

    init(month: Month, all: [Entry], today: Date = .now, calendar: Calendar = .current) {
        self.month = month
        self.entries = all.filter { month.contains($0.date, calendar: calendar) }
        self.today = today
        self.calendar = calendar
    }

    var total: Decimal { entries.reduce(0) { $0 + $1.amount } }
    var count: Int { entries.count }

    var isCurrentMonth: Bool { month.contains(today, calendar: calendar) }

    /// Days that have passed: today's day for the current month, every day for a past one.
    var elapsedDays: Int {
        isCurrentMonth ? calendar.component(.day, from: today) : month.dayCount(calendar: calendar)
    }

    var averagePerDay: Decimal { elapsedDays > 0 ? total / Decimal(elapsedDays) : 0 }

    /// Running total for each day, up to today for the current month.
    var cumulative: [DailyTotal] {
        var perDay = [Int: Decimal]()
        for e in entries { perDay[calendar.component(.day, from: e.date), default: 0] += e.amount }
        var running: Decimal = 0
        return (1...max(elapsedDays, 1)).map { day in
            running += perDay[day] ?? 0
            return DailyTotal(day: day, total: running)
        }
    }

    /// Spending up to and including `day` of the month.
    func total(throughDay day: Int) -> Decimal {
        entries.filter { calendar.component(.day, from: $0.date) <= day }.reduce(0) { $0 + $1.amount }
    }

    var byCategory: [CategoryTotal] {
        var sums = [String: Decimal]()
        for e in entries { sums[e.category ?? SpendingCategory.uncategorized, default: 0] += e.amount }
        return sums.map { CategoryTotal(category: $0.key, total: $0.value) }
            .sorted { $0.total > $1.total }
    }

    func total(from source: TransactionSource) -> Decimal {
        entries.filter { $0.source == source }.reduce(0) { $0 + $1.amount }
    }

    func count(from source: TransactionSource) -> Int {
        entries.filter { $0.source == source }.count
    }

    /// Difference against another month at the same point. A month still in progress is
    /// compared with the same number of days of the other month, so the comparison is fair.
    func difference(comparedWith other: SpendingStats) -> (amount: Decimal, percent: Double?) {
        let base = other.total(throughDay: elapsedDays)
        let diff = total - base
        let percent = base == 0 ? nil : (NSDecimalNumber(decimal: diff).doubleValue / NSDecimalNumber(decimal: base).doubleValue) * 100
        return (diff, percent)
    }
}

extension SpendingStats.Entry {
    init(_ t: Transaction) {
        self.init(amount: t.amount, date: t.date, category: t.category, source: t.source)
    }
}

extension Decimal {
    /// For Swift Charts, which plots Double but not Decimal.
    var doubleValue: Double { NSDecimalNumber(decimal: self).doubleValue }
}
