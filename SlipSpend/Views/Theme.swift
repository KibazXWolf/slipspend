import SwiftUI

// MARK: - Colors (each has a light and a dark value, so the app follows the iPhone's setting)

extension Color {
    init(light: UInt32, dark: UInt32) {
        self = Color(UIColor { $0.userInterfaceStyle == .dark ? UIColor(hex: dark) : UIColor(hex: light) })
    }

    init(hex: UInt32) { self = Color(UIColor(hex: hex)) }
}

extension UIColor {
    convenience init(hex: UInt32) {
        self.init(red: CGFloat((hex >> 16) & 0xFF) / 255,
                  green: CGFloat((hex >> 8) & 0xFF) / 255,
                  blue: CGFloat(hex & 0xFF) / 255,
                  alpha: 1)
    }
}

enum Theme {
    /// Text and icon accent.
    static let accent = Color(light: 0x0071E3, dark: 0x409CFF)
    /// Filled button background; darker in dark mode so white text stays readable.
    static let button = Color(light: 0x0071E3, dark: 0x0060DF)

    /// Chart series: the chosen month, and the month it is compared with.
    /// Checked for color-blind separation on both backgrounds.
    static let chartCurrent = Color(light: 0x257DE0, dark: 0x338CED)
    static let chartCompare = Color(light: 0xF47230, dark: 0xE76624)

    /// The budget card: graphite in light mode, a lifted gray in dark mode.
    static let cardTop = Color(light: 0x2C2C2E, dark: 0x3A3A3C)
    static let cardBottom = Color(light: 0x111113, dark: 0x1C1C1E)

    static let warningBackground = Color(light: 0xFFF5E6, dark: 0x3A2A10)
    static let warningInk = Color(light: 0x8A4B00, dark: 0xFFC266)

    static let springy = Animation.spring(response: 0.42, dampingFraction: 0.78)
}

// MARK: - Categories

enum CategoryStyle {
    static func color(for category: String?) -> Color {
        switch category {
        case "Food": Color(hex: 0xFF9500)
        case "Bills": Color(hex: 0x5E5CE6)
        case "Shopping": Color(hex: 0xFF375F)
        case "Transfer": Color(hex: 0x30B158)
        case "Travel": Color(hex: 0x0A84FF)
        case "Other": Color(hex: 0x8E8E93)
        default: Color(hex: 0xAEAEB2)
        }
    }

    static func symbol(for category: String?) -> String {
        switch category {
        case "Food": "fork.knife"
        case "Bills": "bolt.fill"
        case "Shopping": "bag.fill"
        case "Transfer": "arrow.left.arrow.right"
        case "Travel": "airplane"
        case "Other": "ellipsis"
        default: "questionmark"
        }
    }
}

/// A rounded square with a white glyph, like an iOS Settings icon. The category name is always shown next to it.
struct CategoryTile: View {
    let category: String?
    var size: CGFloat = 38

    var body: some View {
        RoundedRectangle(cornerRadius: size * 0.27, style: .continuous)
            .fill(CategoryStyle.color(for: category).gradient)
            .frame(width: size, height: size)
            .overlay {
                Image(systemName: CategoryStyle.symbol(for: category))
                    .font(.system(size: size * 0.44, weight: .semibold))
                    .foregroundStyle(.white)
            }
            .accessibilityHidden(true)
    }
}

/// A row of tappable category chips that scrolls sideways.
struct CategoryChipRow: View {
    @Binding var selection: String?

    var body: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(SpendingCategory.all, id: \.self) { name in
                    let on = selection == name
                    Button {
                        withAnimation(Theme.springy) { selection = name }
                    } label: {
                        HStack(spacing: 8) {
                            CategoryTile(category: name, size: 28)
                                .clipShape(Circle())
                            Text(name).font(.subheadline.weight(.medium))
                        }
                        .padding(.leading, 6).padding(.trailing, 14)
                        .frame(height: 40)
                        .background(Color(.secondarySystemGroupedBackground), in: Capsule())
                        .overlay(Capsule().strokeBorder(on ? Theme.accent : .clear, lineWidth: 1.5))
                    }
                    .buttonStyle(.plain)
                    .accessibilityAddTraits(on ? .isSelected : [])
                }
            }
            .padding(.horizontal)
        }
        .sensoryFeedback(.selection, trigger: selection)
    }
}

// MARK: - Status pill (drops in from the top, near the Dynamic Island)

struct StatusPill: View {
    enum Kind: Equatable { case progress(Double), done }
    let kind: Kind
    let text: String

    var body: some View {
        HStack(spacing: 10) {
            switch kind {
            case .progress(let fraction):
                ZStack {
                    Circle().stroke(.white.opacity(0.2), lineWidth: 2.5)
                    Circle().trim(from: 0, to: fraction)
                        .stroke(Color(hex: 0x30D158), style: StrokeStyle(lineWidth: 2.5, lineCap: .round))
                        .rotationEffect(.degrees(-90))
                }
                .frame(width: 18, height: 18)
            case .done:
                Image(systemName: "checkmark").font(.system(size: 14, weight: .bold)).foregroundStyle(Color(hex: 0x30D158))
            }
            Text(text).font(.subheadline.weight(.semibold)).monospacedDigit()
        }
        .foregroundStyle(.white)
        .padding(.leading, 12).padding(.trailing, 16)
        .frame(minWidth: 126, minHeight: 37)
        .background(.black, in: Capsule())
        .shadow(color: .black.opacity(0.25), radius: 12, y: 6)
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(.updatesFrequently)
    }
}

// MARK: - Money

extension Decimal {
    func baht(_ fractionDigits: Int = 2) -> String {
        formatted(.currency(code: currencyCode).precision(.fractionLength(fractionDigits)))
    }
}

/// Currency used for display. Change once the slip format confirms the currency.
let currencyCode = "THB"

/// Key for the monthly budget in UserDefaults, shared by the card and Settings.
let monthlyBudgetKey = "monthlyBudget"
