import SwiftUI

/// The month at a glance: spent against budget, on a dark card that tilts in 3D under your finger.
struct BudgetCard: View {
    let spent: Decimal
    let budget: Decimal
    let daysLeft: Int
    let monthName: String

    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var touch: CGPoint?   // 0...1 in each axis while touching

    private var left: Decimal { budget - spent }
    private var over: Bool { left < 0 }
    private var fraction: Double { budget > 0 ? min(1, (spent / budget).doubleValue) : 0 }
    private var perDay: Decimal { over || daysLeft == 0 ? 0 : left / Decimal(daysLeft) }

    var body: some View {
        GeometryReader { geo in
            content
                .frame(width: geo.size.width, height: geo.size.height)
                .background(background)
                .clipShape(RoundedRectangle(cornerRadius: 26, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 26, style: .continuous).strokeBorder(.white.opacity(0.08)))
                .shadow(color: .black.opacity(0.35), radius: 20, y: 16)
                .rotation3DEffect(.degrees(tiltX), axis: (x: 1, y: 0, z: 0), perspective: 0.5)
                .rotation3DEffect(.degrees(tiltY), axis: (x: 0, y: 1, z: 0), perspective: 0.5)
                .gesture(
                    DragGesture(minimumDistance: 0)
                        .onChanged { value in
                            guard !reduceMotion else { return }
                            withAnimation(.interactiveSpring()) {
                                touch = CGPoint(x: value.location.x / geo.size.width, y: value.location.y / geo.size.height)
                            }
                        }
                        .onEnded { _ in withAnimation(Theme.springy) { touch = nil } }
                )
        }
        .frame(height: 212)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(accessibilityText)
    }

    private var tiltX: Double { touch.map { (0.5 - $0.y) * 12 } ?? 0 }
    private var tiltY: Double { touch.map { ($0.x - 0.5) * 14 } ?? 0 }

    private var background: some View {
        ZStack {
            LinearGradient(colors: [Theme.cardTop, Theme.cardBottom], startPoint: .topLeading, endPoint: .bottomTrailing)
            // Light that follows the finger.
            RadialGradient(colors: [.white.opacity(0.16), .clear],
                           center: UnitPoint(x: touch?.x ?? 0.2, y: touch?.y ?? 0),
                           startRadius: 0, endRadius: 220)
            // Two faint rings for depth.
            Circle().strokeBorder(.white.opacity(0.07)).frame(width: 240).offset(x: 140, y: -110)
            Circle().strokeBorder(.white.opacity(0.07)).frame(width: 160).offset(x: 140, y: -110)
        }
    }

    private var content: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack {
                Text("\(monthName) budget")
                Spacer()
                Text(fraction, format: .percent.precision(.fractionLength(0))).monospacedDigit()
            }
            .font(.subheadline)
            .foregroundStyle(.white.opacity(0.72))

            Text(spent.baht(0))
                .font(.system(size: 44, weight: .bold))
                .tracking(-1.2)
                .monospacedDigit()
                .contentTransition(.numericText())
                .padding(.top, 8)
            Text("of \(budget.baht(0))").font(.subheadline).foregroundStyle(.white.opacity(0.66))

            Spacer(minLength: 12)

            GeometryReader { g in
                ZStack(alignment: .leading) {
                    Capsule().fill(.white.opacity(0.16))
                    Capsule().fill(over ? Color(hex: 0xFF6961) : .white.opacity(0.95))
                        .frame(width: g.size.width * fraction)
                }
            }
            .frame(height: 6)
            .animation(Theme.springy, value: fraction)

            HStack(alignment: .top) {
                stat(abs(left).baht(0), over ? "over budget" : "left")
                stat("\(daysLeft)", "days to go")
                stat(perDay.baht(0), "per day")
            }
            .padding(.top, 14)
        }
        .foregroundStyle(.white)
        .padding(.horizontal, 22)
        .padding(.vertical, 20)
    }

    private func stat(_ value: String, _ label: String) -> some View {
        VStack(alignment: .leading, spacing: 1) {
            Text(value).font(.headline).monospacedDigit()
            Text(label).font(.caption).foregroundStyle(.white.opacity(0.66))
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private var accessibilityText: String {
        "\(monthName): spent \(spent.baht(0)) of \(budget.baht(0)) budget. "
            + (over ? "\(abs(left).baht(0)) over budget. " : "\(left.baht(0)) left. ")
            + "\(daysLeft) days to go."
    }
}
