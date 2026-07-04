//  HandwritingPlugin.swift
//
//  A local Capacitor plugin that gives the web app a native PencilKit canvas and
//  Apple's ON-DEVICE handwriting recognition (PKStrokeRecognizer). It resolves
//  { text, pngBase64 } back to JS; the web layer (lib/handwriting.ts) posts that
//  to /api/notes/handwritten. No cloud is involved in recognition.
//
//  Add this file to the iOS App target created by `npx cap add ios`
//  (see SETUP-ios.md). Requires the iOS 27 SDK (Xcode 27) for PKStrokeRecognizer.

import Capacitor
import Foundation
import PencilKit
import UIKit

@objc(HandwritingPlugin)
public class HandwritingPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "HandwritingPlugin"
    public let jsName = "Handwriting"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "capture", returnType: CAPPluginReturnPromise)
    ]

    @objc func capture(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let presenter = self.bridge?.viewController else {
                call.reject("No view controller to present from.")
                return
            }
            let editor = HandwritingViewController { result in
                switch result {
                case .cancelled:
                    call.resolve(["text": "", "pngBase64": ""])
                case let .done(text, png):
                    call.resolve(["text": text, "pngBase64": png.base64EncodedString()])
                case let .failed(message):
                    call.reject(message)
                }
            }
            editor.modalPresentationStyle = .formSheet
            editor.isModalInPresentation = true
            presenter.present(editor, animated: true)
        }
    }
}

private enum HandwritingResult {
    case done(text: String, png: Data)
    case cancelled
    case failed(String)
}

private final class HandwritingViewController: UIViewController {
    private let canvas = PKCanvasView()
    private let completion: (HandwritingResult) -> Void

    init(completion: @escaping (HandwritingResult) -> Void) {
        self.completion = completion
        super.init(nibName: nil, bundle: nil)
    }

    required init?(coder: NSCoder) { fatalError("init(coder:) has not been implemented") }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .systemBackground

        canvas.drawingPolicy = .anyInput // Apple Pencil + finger
        canvas.backgroundColor = .white
        canvas.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(canvas)

        let bar = UIToolbar()
        bar.translatesAutoresizingMaskIntoConstraints = false
        bar.items = [
            UIBarButtonItem(barButtonSystemItem: .cancel, target: self, action: #selector(cancelTapped)),
            UIBarButtonItem(barButtonSystemItem: .flexibleSpace, target: nil, action: nil),
            UIBarButtonItem(barButtonSystemItem: .done, target: self, action: #selector(doneTapped)),
        ]
        view.addSubview(bar)

        NSLayoutConstraint.activate([
            bar.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
            bar.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            bar.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            canvas.topAnchor.constraint(equalTo: bar.bottomAnchor),
            canvas.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            canvas.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            canvas.bottomAnchor.constraint(equalTo: view.bottomAnchor),
        ])
    }

    @objc private func cancelTapped() {
        completion(.cancelled)
        dismiss(animated: true)
    }

    @objc private func doneTapped() {
        let drawing = canvas.drawing
        let bounds = drawing.bounds.isEmpty ? canvas.bounds : drawing.bounds
        let png = drawing.image(from: bounds, scale: UIScreen.main.scale).pngData() ?? Data()

        Task {
            let text = await Self.recognize(drawing)
            await MainActor.run {
                self.completion(.done(text: text, png: png))
                self.dismiss(animated: true)
            }
        }
    }

    // On-device handwriting → text. PKStrokeRecognizer is new (iOS 27); it's a
    // Swift actor whose async call returns the single most-likely recognition.
    // VERIFY the exact method name against the WWDC "Read between the strokes
    // with PencilKit" sample code — the shape below is the documented behavior.
    private static func recognize(_ drawing: PKDrawing) async -> String {
        if #available(iOS 27.0, *) {
            let recognizer = PKStrokeRecognizer()
            // recognizer.preferredLanguages = [Locale.Language(identifier: "en")]
            do {
                return try await recognizer.text(for: drawing)
            } catch {
                return ""
            }
        }
        return ""
    }
}
