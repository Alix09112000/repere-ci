import Capacitor
import StoreKit
import UIKit

// Écran allumé pendant le guidage, vibrations, raccourcis de l'icône, note sur l'App Store.
@objc(TelephonePlugin)
public class TelephonePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "TelephonePlugin"
    public let jsName = "Telephone"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "veille", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "vibrer", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "raccourci", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "avis", returnType: CAPPluginReturnPromise)
    ]

    // Le raccourci peut arriver avant la page : il attend qu'elle le demande.
    private static var attente: String?
    private static weak var courant: TelephonePlugin?

    override public func load() {
        TelephonePlugin.courant = self
    }

    // Toujours appelé sur le fil principal.
    static func recevoir(_ raccourci: UIApplicationShortcutItem) {
        attente = raccourci.type
        courant?.notifyListeners("raccourci", data: [:])
    }

    @objc func veille(_ call: CAPPluginCall) {
        let actif = call.getBool("actif") ?? false
        DispatchQueue.main.async {
            UIApplication.shared.isIdleTimerDisabled = actif
            call.resolve()
        }
    }

    @objc func vibrer(_ call: CAPPluginCall) {
        let genre = call.getString("genre") ?? ""
        DispatchQueue.main.async {
            switch genre {
            case "arrivee", "succes": UINotificationFeedbackGenerator().notificationOccurred(.success)
            default: UIImpactFeedbackGenerator(style: .heavy).impactOccurred()
            }
            call.resolve()
        }
    }

    // Apple décide s'il montre la fenêtre (trois fois par an au plus). Rien à faire sinon.
    @objc func avis(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let scene = UIApplication.shared.connectedScenes
                .first { $0.activationState == .foregroundActive } as? UIWindowScene
            if let scene { AppStore.requestReview(in: scene) }
            call.resolve()
        }
    }

    @objc func raccourci(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let nom = TelephonePlugin.attente
            TelephonePlugin.attente = nil
            call.resolve(nom.map { ["nom": $0] } ?? [:])
        }
    }
}
