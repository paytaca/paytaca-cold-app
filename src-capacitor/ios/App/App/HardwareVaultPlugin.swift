import Foundation
import Capacitor
import LocalAuthentication
import Security
import CryptoKit

@objc(HardwareVaultPlugin)
public class HardwareVaultPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "HardwareVaultPlugin"
    public let jsName = "HardwareVault"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "getCapabilities", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "protectVaultKey", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "unlockVaultKey", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "hasProtectedVaultKey", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "deleteProtectedVaultKey", returnType: CAPPluginReturnPromise)
    ]

    private let service = "com.paytaca.cold.hardware-vault"
    private let account = "vault-key"
    private let existsKey = "paytaca-cold.hardware-vault.exists"

    @objc func getCapabilities(_ call: CAPPluginCall) {
        let tier = storageTier()
        call.resolve([
            "platform": "ios",
            "storageTier": tier,
            "biometricAvailable": canEvaluate(.deviceOwnerAuthenticationWithBiometrics),
            "deviceCredentialAvailable": canEvaluate(.deviceOwnerAuthentication),
            "hardwareBacked": tier == "secure_enclave"
        ])
    }

    @objc func protectVaultKey(_ call: CAPPluginCall) {
        guard let encoded = call.getString("vaultKeyBase64"),
              var data = Data(base64Encoded: encoded),
              data.count == 32 else {
            call.reject("Invalid vault key")
            return
        }

        let requireUserAuth = call.getBool("requireUserAuth") ?? true
        let reason = call.getString("reason") ?? "Enable biometric unlock for Paytaca Cold"

        if requireUserAuth && !canEvaluate(.deviceOwnerAuthentication) {
            call.reject("Device authentication is not available")
            return
        }

        let accessControl = requireUserAuth ? makeAccessControl() : nil
        if requireUserAuth && accessControl == nil {
            call.reject("Unable to create device-protected storage")
            return
        }

        let store = { [weak self] in
            defer { data.resetBytes(in: 0..<data.count) }
            guard let self = self else { return }
            do {
                try self.writeKey(data, accessControl: accessControl)
                UserDefaults.standard.set(true, forKey: self.existsKey)
                DispatchQueue.main.async {
                    call.resolve(["storageTier": self.storageTier()])
                }
            } catch {
                DispatchQueue.main.async {
                    call.reject("Unable to protect the vault key")
                }
            }
        }

        if requireUserAuth {
            let context = LAContext()
            context.localizedReason = reason
            context.evaluatePolicy(.deviceOwnerAuthentication, localizedReason: reason) { success, _ in
                if success {
                    store()
                } else {
                    data.resetBytes(in: 0..<data.count)
                    DispatchQueue.main.async {
                        call.reject("Authentication was cancelled")
                    }
                }
            }
        } else {
            store()
        }
    }

    @objc func unlockVaultKey(_ call: CAPPluginCall) {
        guard UserDefaults.standard.bool(forKey: existsKey) else {
            call.reject("Hardware vault key is not available")
            return
        }

        let reason = call.getString("reason") ?? "Unlock Paytaca Cold"
        DispatchQueue.global(qos: .userInitiated).async {
            let context = LAContext()
            context.localizedReason = reason
            let query: [String: Any] = [
                kSecClass as String: kSecClassGenericPassword,
                kSecAttrService as String: self.service,
                kSecAttrAccount as String: self.account,
                kSecReturnData as String: true,
                kSecMatchLimit as String: kSecMatchLimitOne,
                kSecUseAuthenticationContext as String: context
            ]

            var item: CFTypeRef?
            let status = SecItemCopyMatching(query as CFDictionary, &item)

            guard status == errSecSuccess, var data = item as? Data else {
                if status == errSecItemNotFound {
                    UserDefaults.standard.set(false, forKey: self.existsKey)
                } else if status != errSecUserCanceled
                    && status != errSecAuthFailed
                    && status != errSecInteractionNotAllowed {
                    UserDefaults.standard.set(false, forKey: self.existsKey)
                }
                let message =
                    (status == errSecUserCanceled || status == errSecAuthFailed)
                    ? "Authentication was cancelled"
                    : "Unable to unlock the hardware vault key"
                DispatchQueue.main.async {
                    call.reject(message)
                }
                return
            }

            defer { data.resetBytes(in: 0..<data.count) }
            if data.count != 32 {
                UserDefaults.standard.set(false, forKey: self.existsKey)
                DispatchQueue.main.async {
                    call.reject("Hardware vault key is invalid")
                }
                return
            }
            let encoded = data.base64EncodedString()
            DispatchQueue.main.async {
                call.resolve(["vaultKeyBase64": encoded])
            }
        }
    }

    @objc func hasProtectedVaultKey(_ call: CAPPluginCall) {
        guard UserDefaults.standard.bool(forKey: existsKey) else {
            call.resolve(["exists": false])
            return
        }
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
            kSecReturnAttributes as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne,
            kSecUseAuthenticationUI as String: kSecUseAuthenticationUIFail
        ]
        var result: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &result)
        if status == errSecItemNotFound {
            UserDefaults.standard.set(false, forKey: existsKey)
            call.resolve(["exists": false])
            return
        }
        let exists = status == errSecSuccess
            || status == errSecInteractionNotAllowed
            || status == errSecAuthFailed
        call.resolve(["exists": exists])
    }

    @objc func deleteProtectedVaultKey(_ call: CAPPluginCall) {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account
        ]
        let status = SecItemDelete(query as CFDictionary)
        if status == errSecSuccess || status == errSecItemNotFound {
            UserDefaults.standard.set(false, forKey: existsKey)
            call.resolve()
        } else {
            call.reject("Unable to delete the hardware vault key")
        }
    }

    private func canEvaluate(_ policy: LAPolicy) -> Bool {
        let context = LAContext()
        var error: NSError?
        return context.canEvaluatePolicy(policy, error: &error)
    }

    private func storageTier() -> String {
        if #available(iOS 13.0, *), SecureEnclave.isAvailable {
            return "secure_enclave"
        }
        return "software_keystore"
    }

    private func makeAccessControl() -> SecAccessControl? {
        var error: Unmanaged<CFError>?
        return SecAccessControlCreateWithFlags(
            nil,
            kSecAttrAccessibleWhenPasscodeSetThisDeviceOnly,
            .userPresence,
            &error
        )
    }

    private func writeKey(_ data: Data, accessControl: SecAccessControl?) throws {
        let deleteQuery: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account
        ]
        SecItemDelete(deleteQuery as CFDictionary)

        var query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
            kSecValueData as String: data
        ]
        if let accessControl = accessControl {
            query[kSecAttrAccessControl as String] = accessControl
        } else {
            query[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
        }

        let status = SecItemAdd(query as CFDictionary, nil)
        if status != errSecSuccess {
            throw NSError(domain: NSOSStatusErrorDomain, code: Int(status))
        }
    }
}
