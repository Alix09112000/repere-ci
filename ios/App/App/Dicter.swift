import AVFoundation
import Capacitor
import Speech

// Dictée pour la recherche : la voix devient du texte avec le service vocal
// d'Apple. Le son n'est ni gardé ni envoyé à RepèreMaps ; la page reçoit
// seulement les mots, comme dans Safari. Tout se passe sur le fil principal.
@objc(DicterPlugin)
public class DicterPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "DicterPlugin"
    public let jsName = "Dicter"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "demarrer", returnType: CAPPluginReturnCallback),
        CAPPluginMethod(name: "arreter", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "annuler", returnType: CAPPluginReturnPromise)
    ]

    private let moteur = AVAudioEngine()
    private var demande: SFSpeechAudioBufferRecognitionRequest?
    private var tache: SFSpeechRecognitionTask?
    private var appel: CAPPluginCall?
    private var silence: Timer?
    private var limite: Timer?
    private var entendu = false

    override public func load() {
        // Appel téléphonique, Siri, alarme : on s'arrête proprement.
        NotificationCenter.default.addObserver(forName: AVAudioSession.interruptionNotification, object: nil, queue: .main) { [weak self] _ in
            self?.finir(erreur: "aborted")
        }
    }

    @objc func demarrer(_ call: CAPPluginCall) {
        call.keepAlive = true
        DispatchQueue.main.async {
            self.finir(erreur: "aborted")
            self.appel = call
            SFSpeechRecognizer.requestAuthorization { statut in
                DispatchQueue.main.async {
                    guard self.appel === call else { return }
                    guard statut == .authorized else { self.finir(erreur: "not-allowed"); return }
                    self.demanderMicro { accorde in
                        DispatchQueue.main.async {
                            guard self.appel === call else { return }
                            if accorde { self.ecouter(langue: call.getString("langue") ?? "fr-FR") } else { self.finir(erreur: "not-allowed") }
                        }
                    }
                }
            }
        }
    }

    @objc func arreter(_ call: CAPPluginCall) {
        DispatchQueue.main.async { self.conclure() }
        call.resolve()
    }

    @objc func annuler(_ call: CAPPluginCall) {
        DispatchQueue.main.async { self.finir(erreur: "aborted") }
        call.resolve()
    }

    private func demanderMicro(_ suite: @escaping (Bool) -> Void) {
        if #available(iOS 17.0, *) {
            AVAudioApplication.requestRecordPermission(completionHandler: suite)
        } else {
            AVAudioSession.sharedInstance().requestRecordPermission(suite)
        }
    }

    private func ecouter(langue: String) {
        guard let reco = SFSpeechRecognizer(locale: Locale(identifier: langue)), reco.isAvailable else {
            finir(erreur: "network")
            return
        }
        do {
            let session = AVAudioSession.sharedInstance()
            try session.setCategory(.record, mode: .measurement, options: .duckOthers)
            try session.setActive(true, options: .notifyOthersOnDeactivation)
            let entree = moteur.inputNode
            let format = entree.outputFormat(forBus: 0)
            guard format.sampleRate > 0, format.channelCount > 0 else { finir(erreur: "audio-capture"); return }

            let nouvelle = SFSpeechAudioBufferRecognitionRequest()
            nouvelle.shouldReportPartialResults = true
            nouvelle.taskHint = .search
            demande = nouvelle
            entendu = false
            entree.removeTap(onBus: 0)
            entree.installTap(onBus: 0, bufferSize: 1024, format: format) { tampon, _ in nouvelle.append(tampon) }
            moteur.prepare()
            try moteur.start()

            tache = reco.recognitionTask(with: nouvelle) { [weak self] resultat, erreur in
                let texte = resultat?.bestTranscription.formattedString
                let fini = resultat?.isFinal ?? false
                let echec = erreur != nil
                DispatchQueue.main.async {
                    guard let self, self.demande === nouvelle else { return }
                    if let texte, !texte.isEmpty {
                        self.entendu = true
                        self.appel?.resolve(["texte": texte])
                        if !fini { self.armerSilence(1.8) }
                    }
                    if fini { self.finir(erreur: nil) } else if echec { self.finir(erreur: self.entendu ? nil : "no-speech") }
                }
            }
            armerSilence(7)
            limite = Timer.scheduledTimer(withTimeInterval: 30, repeats: false) { [weak self] _ in self?.conclure() }
        } catch {
            finir(erreur: "audio-capture")
        }
    }

    private func armerSilence(_ secondes: TimeInterval) {
        silence?.invalidate()
        silence = Timer.scheduledTimer(withTimeInterval: secondes, repeats: false) { [weak self] _ in self?.conclure() }
    }

    // La personne a fini de parler : on laisse une seconde au texte définitif.
    private func conclure() {
        guard appel != nil else { return }
        guard let enCours = demande else { finir(erreur: "aborted"); return }
        silence?.invalidate()
        limite?.invalidate()
        couperMicro()
        enCours.endAudio()
        silence = Timer.scheduledTimer(withTimeInterval: 1, repeats: false) { [weak self] _ in
            guard let self, self.demande === enCours else { return }
            self.finir(erreur: self.entendu ? nil : "no-speech")
        }
    }

    private func couperMicro() {
        if moteur.isRunning {
            moteur.stop()
            moteur.inputNode.removeTap(onBus: 0)
        }
    }

    private func finir(erreur: String?) {
        guard let call = appel else { return }
        appel = nil
        silence?.invalidate()
        limite?.invalidate()
        silence = nil
        limite = nil
        let etaitActif = demande != nil
        demande = nil
        couperMicro()
        tache?.cancel()
        tache = nil
        if etaitActif {
            // Rend le son au guidage vocal et à la musique.
            let session = AVAudioSession.sharedInstance()
            try? session.setActive(false, options: .notifyOthersOnDeactivation)
            try? session.setCategory(.playback, mode: .default, options: .mixWithOthers)
        }
        var fin: [String: Any] = ["fin": true]
        if let erreur { fin["erreur"] = erreur }
        call.keepAlive = false
        call.resolve(fin)
        bridge?.releaseCall(call)
    }
}

// L'écran de l'appli, avec nos deux modules en plus.
class RepereViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(DicterPlugin())
        bridge?.registerPluginInstance(TelephonePlugin())
    }
}
