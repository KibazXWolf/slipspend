import Vision

/// On-device OCR using Apple's Vision framework. Nothing is uploaded.
struct SlipTextRecognizer {
    /// Languages to recognize. Adjust once the slip format is known.
    var languages = ["th-TH", "en-US"]

    /// Returns recognized lines, top to bottom.
    func recognizeLines(in image: CGImage) async throws -> [String] {
        try await withCheckedThrowingContinuation { continuation in
            let request = VNRecognizeTextRequest { request, error in
                if let error {
                    continuation.resume(throwing: error)
                    return
                }
                let observations = (request.results as? [VNRecognizedTextObservation]) ?? []
                let lines = observations
                    .sorted { $0.boundingBox.maxY > $1.boundingBox.maxY } // Vision's origin is bottom-left
                    .compactMap { $0.topCandidates(1).first?.string }
                continuation.resume(returning: lines)
            }
            request.recognitionLevel = .accurate
            request.recognitionLanguages = languages
            request.usesLanguageCorrection = false // keeps numbers and account IDs intact

            do {
                try VNImageRequestHandler(cgImage: image).perform([request])
            } catch {
                continuation.resume(throwing: error)
            }
        }
    }
}
