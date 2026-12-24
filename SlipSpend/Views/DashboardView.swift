import SwiftUI
import SwiftData
import Charts

struct DashboardView: View {
    @Query(sort: \Transaction.date) private var transactions: [Transaction]

    @State private var month = Month(containing: .now)
    @State private var compareOn = false
    @State private var compareMonth: Month?
    @State private var selectedDay: Int?

    /// Chart colors: blue for the chosen month, orange (dashed) for the compared one.
    static let currentColor = Theme.chartCurrent
    static let compareColor = Theme.chartCompare

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 12) {
                    monthPicker
                    totalCard
                    compareCard
                    chartCard
                    categoryCard
                    sourceTiles
                }
                .padding(.horizontal)
                .padding(.bottom, 24)
            }
            .background(Color(.systemGroupedBackground))
            .navigationTitle("Dashboard")
        }
    }

    // MARK: Data

    private var entries: [SpendingStats.Entry] { transactions.map(SpendingStats.Entry.init) }
    private var stats: SpendingStats { SpendingStats(month: month, all: entries) }
    private var compareStats: SpendingStats? {
        guard compareOn, let compareMonth else { return nil }
        return SpendingStats(month: compareMonth, all: entries)
    }

    /// Months that have records, plus the current one.
    private var availableMonths: [Month] {
        var set = Set(transactions.map { Month(containing: $0.date) })
        set.insert(Month(containing: .now))
        return set.sorted()
    }

    // MARK: Sections

    private var monthPicker: some View {
        Picker("Month", selection: Binding(get: { month }, set: { m in withAnimation(Theme.springy) { select(m) } })) {
            ForEach(availableMonths.suffix(3)) { m in
                Text(m.start, format: .dateTime.month(.wide)).tag(m)
            }
        }
        .pickerStyle(.segmented)
    }

    private var totalCard: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(stats.isCurrentMonth ? "Spent so far" : "Spent in \(month.start.formatted(.dateTime.month(.wide)))")
                .font(.footnote).foregroundStyle(.secondary)
            Text(stats.total, format: .currency(code: currencyCode))
                .font(.system(size: 40, weight: .bold)).tracking(-1).monospacedDigit()
                .contentTransition(.numericText())
            Text("\(stats.count) payments · avg \(stats.averagePerDay.formatted(.currency(code: currencyCode).precision(.fractionLength(0)))) a day")
                .font(.footnote).foregroundStyle(.secondary)
            if let compareStats { DeltaBadge(stats: stats, other: compareStats) }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .card()
    }

    private var compareCard: some View {
        VStack(alignment: .leading, spacing: 12) {
            Toggle("Compare with another month", isOn: $compareOn.animation())
                .onChange(of: compareOn) { _, on in
                    if on && (compareMonth == nil || compareMonth == month) { compareMonth = defaultCompare(for: month) }
                }
            if compareOn {
                Picker("Compare with", selection: $compareMonth) {
                    ForEach(availableMonths.filter { $0 != month }) { m in
                        Text(m.start, format: .dateTime.month(.wide).year()).tag(Optional(m))
                    }
                }
            }
        }
        .card()
    }

    private var chartCard: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("Through the month").font(.headline)
            Text(readout).font(.footnote).foregroundStyle(.secondary).monospacedDigit()
                .frame(minHeight: 18, alignment: .leading)

            Chart {
                ForEach(stats.cumulative) { point in
                    LineMark(x: .value("Day", point.day), y: .value("Total", point.total.doubleValue),
                             series: .value("Month", "current"))
                        .foregroundStyle(Self.currentColor)
                        .lineStyle(StrokeStyle(lineWidth: 2))
                }
                if let compareStats {
                    ForEach(compareStats.cumulative) { point in
                        LineMark(x: .value("Day", point.day), y: .value("Total", point.total.doubleValue),
                                 series: .value("Month", "compare"))
                            .foregroundStyle(Self.compareColor)
                            .lineStyle(StrokeStyle(lineWidth: 2, dash: [5, 4]))
                    }
                }
                if let selectedDay {
                    RuleMark(x: .value("Day", selectedDay)).foregroundStyle(.secondary.opacity(0.6))
                }
            }
            .chartXScale(domain: 1...31)
            .chartXAxis { AxisMarks(values: [1, 8, 15, 22, 31]) }
            .chartYAxis {
                AxisMarks(position: .leading) { value in
                    AxisGridLine()
                    AxisValueLabel { if let v = value.as(Double.self) { Text(shortCurrency(v)) } }
                }
            }
            .chartLegend(.hidden)
            .chartXSelection(value: $selectedDay)
            .frame(height: 180)

            legend
        }
        .card()
    }

    private var legend: some View {
        HStack(spacing: 16) {
            LegendSwatch(color: Self.currentColor, dashed: false,
                         label: month.start.formatted(.dateTime.month(.wide)))
            if let compareMonth, compareOn {
                LegendSwatch(color: Self.compareColor, dashed: true,
                             label: compareMonth.start.formatted(.dateTime.month(.wide)))
            }
        }
        .font(.footnote)
    }

    private var categoryCard: some View {
        let current = stats.byCategory
        let previous = Dictionary(uniqueKeysWithValues: (compareStats?.byCategory ?? []).map { ($0.category, $0.total) })
        let peak = max(current.map(\.total).max() ?? 0, previous.values.max() ?? 0)

        return VStack(alignment: .leading, spacing: 14) {
            Text("By category").font(.headline)
            if current.isEmpty && previous.isEmpty {
                Text("Nothing recorded this month.").font(.footnote).foregroundStyle(.secondary)
            }
            ForEach(categoryNames(current: current, previous: previous), id: \.self) { name in
                let value = current.first { $0.category == name }?.total ?? 0
                VStack(alignment: .leading, spacing: 5) {
                    HStack(spacing: 12) {
                        CategoryTile(category: name == SpendingCategory.uncategorized ? nil : name, size: 32)
                        Text(name).fontWeight(.medium)
                        Spacer()
                        Text(value, format: .currency(code: currencyCode).precision(.fractionLength(0)))
                            .fontWeight(.semibold).monospacedDigit()
                    }
                    .font(.subheadline)
                    Bar(fraction: fraction(value, of: peak), color: Self.currentColor, height: 8)
                    if compareStats != nil, let compareMonth {
                        let old = previous[name] ?? 0
                        HStack(spacing: 8) {
                            Bar(fraction: fraction(old, of: peak), color: Self.compareColor, height: 6)
                            Text("\(compareMonth.start.formatted(.dateTime.month(.abbreviated))) \(old.formatted(.currency(code: currencyCode).precision(.fractionLength(0))))")
                                .font(.caption).foregroundStyle(.secondary).monospacedDigit()
                        }
                        .accessibilityElement(children: .combine)
                    }
                }
            }
        }
        .card()
    }

    private var sourceTiles: some View {
        HStack(spacing: 12) {
            StatTile(title: "From bank slips", value: stats.total(from: .slip), count: stats.count(from: .slip))
            StatTile(title: "Added by hand", value: stats.total(from: .manual), count: stats.count(from: .manual))
        }
    }

    // MARK: Helpers

    private var readout: String {
        guard let day = selectedDay else { return "Touch and drag on the chart to see a day." }
        var parts: [String] = []
        let fmt = Decimal.FormatStyle.Currency(code: currencyCode).precision(.fractionLength(0))
        if let p = stats.cumulative.first(where: { $0.day == day }) {
            parts.append("\(day) \(month.start.formatted(.dateTime.month(.abbreviated))): \(p.total.formatted(fmt))")
        }
        if let compareStats, let compareMonth, let p = compareStats.cumulative.first(where: { $0.day == day }) {
            parts.append("\(day) \(compareMonth.start.formatted(.dateTime.month(.abbreviated))): \(p.total.formatted(fmt))")
        }
        return parts.joined(separator: "  ·  ")
    }

    private func select(_ m: Month) {
        month = m
        selectedDay = nil
        if compareMonth == nil || compareMonth == m { compareMonth = defaultCompare(for: m) }
    }

    private func defaultCompare(for m: Month) -> Month? {
        let previous = m.adding(-1)
        let others = availableMonths.filter { $0 != m }
        return others.contains(previous) ? previous : others.last
    }

    private func categoryNames(current: [CategoryTotal], previous: [String: Decimal]) -> [String] {
        var names = current.map(\.category)
        for key in previous.keys.sorted(by: { previous[$0]! > previous[$1]! }) where !names.contains(key) {
            names.append(key)
        }
        return names
    }

    private func fraction(_ value: Decimal, of peak: Decimal) -> Double {
        peak > 0 ? NSDecimalNumber(decimal: value / peak).doubleValue : 0
    }

    private func shortCurrency(_ v: Double) -> String {
        v >= 1000 ? "฿\((v / 1000).formatted(.number.precision(.fractionLength(0...1))))k" : "฿\(Int(v))"
    }
}

// MARK: - Small pieces

private struct DeltaBadge: View {
    let stats: SpendingStats
    let other: SpendingStats

    var body: some View {
        let result = stats.difference(comparedWith: other)
        let diff = result.amount
        let percent = result.percent
        let otherName = other.month.start.formatted(.dateTime.month(.wide))
        let amount = abs(diff).formatted(.currency(code: currencyCode).precision(.fractionLength(0)))
        let pct = percent.map { " (\(Int(abs($0).rounded()))%)" } ?? ""
        let when = stats.isCurrentMonth ? " than \(otherName) by day \(stats.elapsedDays)" : " than \(otherName)"
        let more = diff > 0

        Label {
            Text(diff == 0 ? "Same as \(otherName)" : "\(amount)\(pct) \(more ? "more" : "less")\(when)")
        } icon: {
            Image(systemName: diff == 0 ? "equal" : more ? "arrow.up" : "arrow.down")
        }
        .font(.subheadline.weight(.medium))
        .padding(.horizontal, 10).padding(.vertical, 6)
        .foregroundStyle(diff == 0 ? Color.primary : more ? Color(red: 0.55, green: 0.11, blue: 0.09) : Color(red: 0.04, green: 0.42, blue: 0.25))
        .background(diff == 0 ? Color(.systemGray5) : more ? Color(red: 0.99, green: 0.93, blue: 0.92) : Color(red: 0.89, green: 0.96, blue: 0.93),
                    in: RoundedRectangle(cornerRadius: 10))
    }
}

private struct Bar: View {
    let fraction: Double
    let color: Color
    let height: CGFloat

    var body: some View {
        GeometryReader { geo in
            Capsule().fill(color).frame(width: max(geo.size.width * fraction, fraction > 0 ? height : 0))
        }
        .frame(height: height)
        .accessibilityHidden(true)
    }
}

private struct LegendSwatch: View {
    let color: Color
    let dashed: Bool
    let label: String

    var body: some View {
        HStack(spacing: 6) {
            Path { p in p.move(to: CGPoint(x: 0, y: 2)); p.addLine(to: CGPoint(x: 18, y: 2)) }
                .stroke(color, style: StrokeStyle(lineWidth: 2.5, lineCap: .round, dash: dashed ? [4, 3] : []))
                .frame(width: 18, height: 4)
            Text(label)
        }
    }
}

private struct StatTile: View {
    let title: String
    let value: Decimal
    let count: Int

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(title).font(.footnote).foregroundStyle(.secondary)
            Text(value, format: .currency(code: currencyCode).precision(.fractionLength(0)))
                .font(.title3.bold()).monospacedDigit()
            Text("\(count) payment\(count == 1 ? "" : "s")").font(.caption).foregroundStyle(.secondary)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .card()
    }
}

private extension View {
    func card() -> some View {
        padding(18).background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 20, style: .continuous))
    }
}
