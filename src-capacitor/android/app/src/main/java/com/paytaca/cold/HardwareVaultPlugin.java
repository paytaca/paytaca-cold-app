package com.paytaca.cold;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.KeyguardManager;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyInfo;
import android.security.keystore.KeyPermanentlyInvalidatedException;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import androidx.annotation.NonNull;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import androidx.fragment.app.FragmentActivity;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.security.Key;
import java.security.KeyFactory;
import java.security.KeyStore;
import java.security.ProviderException;
import java.security.UnrecoverableKeyException;
import java.util.Arrays;

import javax.crypto.AEADBadTagException;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

@SuppressLint("RestrictedApi")
@CapacitorPlugin(name = "HardwareVault")
public class HardwareVaultPlugin extends Plugin {

    private static final String ANDROID_KEYSTORE = "AndroidKeyStore";
    private static final String KEY_ALIAS = "paytaca-cold.hardware-vault.v1";
    private static final String PROBE_ALIAS = "paytaca-cold.hardware-vault.probe";
    private static final String PREFS_NAME = "paytaca-cold.hardware-vault";
    private static final String PREF_WRAPPED_KEY = "wrapped-key";
    private static final String PREF_IV = "iv";
    private static final String PREF_REQUIRE_AUTH = "require-user-auth";
    private static final String PREF_TIER = "tier";
    private static final int KEY_BYTES = 32;
    private static final int GCM_TAG_BITS = 128;

    private volatile PluginCall pendingCall;
    private Cipher pendingCipher;
    private byte[] pendingInput;
    private boolean pendingEncrypt;

    @PluginMethod
    public void getCapabilities(PluginCall call) {
        JSObject result = new JSObject();
        result.put("platform", "android");
        String tier = detectStorageTier();
        result.put("storageTier", tier);
        result.put("biometricAvailable", canUseBiometrics());
        result.put("deviceCredentialAvailable", isDeviceSecure());
        result.put("hardwareBacked", "strongbox".equals(tier) || "tee".equals(tier));
        call.resolve(result);
    }

    @PluginMethod
    public void protectVaultKey(PluginCall call) {
        if (pendingCall != null) {
            call.reject("Another authentication is already in progress");
            return;
        }

        String encodedKey = call.getString("vaultKeyBase64");
        boolean requireUserAuth = Boolean.TRUE.equals(call.getBoolean("requireUserAuth", true));
        String reason = call.getString("reason", "Enable biometric unlock for Paytaca Cold");

        if (encodedKey == null) {
            call.reject("Missing vault key");
            return;
        }

        byte[] plaintext;
        try {
            plaintext = Base64.decode(encodedKey, Base64.NO_WRAP);
        } catch (IllegalArgumentException exception) {
            call.reject("Invalid vault key");
            return;
        }
        if (plaintext.length != KEY_BYTES) {
            Arrays.fill(plaintext, (byte) 0);
            call.reject("Invalid vault key");
            return;
        }

        try {
            SecretKey key = ensureKey(requireUserAuth);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, key);

            if (requireUserAuth) {
                authenticateAndRun(call, cipher, plaintext, true, reason);
                return;
            }

            byte[] ciphertext = cipher.doFinal(plaintext);
            boolean stored = storeWrappedKey(cipher.getIV(), ciphertext);
            Arrays.fill(plaintext, (byte) 0);
            Arrays.fill(ciphertext, (byte) 0);
            if (!stored) {
                deleteProtectedVaultKeyInternal();
                call.reject("Unable to store the hardware vault key");
                return;
            }

            JSObject result = new JSObject();
            result.put("storageTier", getPrefs().getString(PREF_TIER, securityLevel(key)));
            call.resolve(result);
        } catch (KeyPermanentlyInvalidatedException exception) {
            deleteProtectedVaultKeyInternal();
            Arrays.fill(plaintext, (byte) 0);
            call.reject("Hardware vault key was invalidated. Unlock with your PIN.");
        } catch (Exception exception) {
            Arrays.fill(plaintext, (byte) 0);
            call.reject("Unable to protect the vault key");
        }
    }

    @PluginMethod
    public void unlockVaultKey(PluginCall call) {
        if (pendingCall != null) {
            call.reject("Another authentication is already in progress");
            return;
        }

        SharedPreferences prefs = getPrefs();
        String wrappedKey = prefs.getString(PREF_WRAPPED_KEY, null);
        String encodedIv = prefs.getString(PREF_IV, null);
        if (wrappedKey == null || encodedIv == null) {
            call.reject("Hardware vault key is not available");
            return;
        }

        String reason = call.getString("reason", "Unlock with Fingerprint");
        boolean requireUserAuth = prefs.getBoolean(PREF_REQUIRE_AUTH, true);

        byte[] ciphertext;
        byte[] iv;
        try {
            ciphertext = Base64.decode(wrappedKey, Base64.NO_WRAP);
            iv = Base64.decode(encodedIv, Base64.NO_WRAP);
        } catch (IllegalArgumentException exception) {
            call.reject("Hardware vault key is corrupted");
            return;
        }

        try {
            SecretKey key = loadKey();
            if (key == null) {
                Arrays.fill(ciphertext, (byte) 0);
                Arrays.fill(iv, (byte) 0);
                call.reject("Hardware vault key is not available");
                return;
            }

            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(GCM_TAG_BITS, iv));
            Arrays.fill(iv, (byte) 0);

            if (requireUserAuth) {
                authenticateAndRun(call, cipher, ciphertext, false, reason);
                return;
            }

            byte[] plaintext = cipher.doFinal(ciphertext);
            Arrays.fill(ciphertext, (byte) 0);
            resolveVaultKey(call, plaintext);
            Arrays.fill(plaintext, (byte) 0);
        } catch (KeyPermanentlyInvalidatedException exception) {
            Arrays.fill(ciphertext, (byte) 0);
            Arrays.fill(iv, (byte) 0);
            deleteProtectedVaultKeyInternal();
            call.reject("Hardware vault key was invalidated. Unlock with your PIN.");
        } catch (UnrecoverableKeyException exception) {
            Arrays.fill(ciphertext, (byte) 0);
            Arrays.fill(iv, (byte) 0);
            deleteProtectedVaultKeyInternal();
            call.reject("Hardware vault key was invalidated. Unlock with your PIN.");
        } catch (AEADBadTagException exception) {
            Arrays.fill(ciphertext, (byte) 0);
            Arrays.fill(iv, (byte) 0);
            deleteProtectedVaultKeyInternal();
            call.reject("Hardware vault key was invalidated. Unlock with your PIN.");
        } catch (Exception exception) {
            Arrays.fill(ciphertext, (byte) 0);
            Arrays.fill(iv, (byte) 0);
            call.reject("Unable to unlock the hardware vault key");
        }
    }

    @PluginMethod
    public void hasProtectedVaultKey(PluginCall call) {
        SharedPreferences prefs = getPrefs();
        boolean exists = prefs.contains(PREF_WRAPPED_KEY) && prefs.contains(PREF_IV);
        if (exists) {
            try {
                SecretKey key = loadKey();
                if (key == null) {
                    exists = false;
                } else {
                    Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
                    cipher.init(Cipher.ENCRYPT_MODE, key);
                }
            } catch (KeyPermanentlyInvalidatedException exception) {
                exists = false;
                deleteProtectedVaultKeyInternal();
            } catch (UnrecoverableKeyException exception) {
                exists = false;
                deleteProtectedVaultKeyInternal();
            } catch (Exception exception) {
                exists = false;
            }
        }
        JSObject result = new JSObject();
        result.put("exists", exists);
        call.resolve(result);
    }

    @PluginMethod
    public void deleteProtectedVaultKey(PluginCall call) {
        deleteProtectedVaultKeyInternal();
        call.resolve();
    }

    private SharedPreferences getPrefs() {
        return getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    private boolean hasStrongBox() {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
            && getContext().getPackageManager().hasSystemFeature(PackageManager.FEATURE_STRONGBOX_KEYSTORE);
    }

    private boolean canUseBiometrics() {
        try {
            BiometricManager manager = BiometricManager.from(getContext());
            return manager.canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_STRONG)
                == BiometricManager.BIOMETRIC_SUCCESS;
        } catch (Exception exception) {
            return false;
        }
    }

    private boolean isDeviceSecure() {
        KeyguardManager keyguardManager =
            (KeyguardManager) getContext().getSystemService(Context.KEYGUARD_SERVICE);
        return keyguardManager != null && keyguardManager.isDeviceSecure();
    }

    private boolean isDeviceCredentialAllowed() {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.R && isDeviceSecure();
    }

    private String detectStorageTier() {
        try {
            SecretKey existing = loadKey();
            if (existing != null) {
                if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
                    String stored = getPrefs().getString(PREF_TIER, null);
                    if ("strongbox".equals(stored) || "tee".equals(stored)) return stored;
                }
                return securityLevel(existing);
            }
        } catch (Exception exception) {
            deleteKey(KEY_ALIAS);
        }
        String probed = probeStorageTier();
        return probed != null ? probed : "software_keystore";
    }

    private String probeStorageTier() {
        deleteKey(PROBE_ALIAS);
        if (hasStrongBox()) {
            try {
                SecretKey strongBoxKey = generateKey(PROBE_ALIAS, false, true);
                String tier = securityLevel(strongBoxKey);
                deleteKey(PROBE_ALIAS);
                if ("strongbox".equals(tier) || Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
                    return "strongbox";
                }
            } catch (ProviderException exception) {
                deleteKey(PROBE_ALIAS);
            } catch (Exception exception) {
                deleteKey(PROBE_ALIAS);
            }
        }
        try {
            SecretKey key = generateKey(PROBE_ALIAS, false, false);
            String tier = securityLevel(key);
            deleteKey(PROBE_ALIAS);
            return tier;
        } catch (Exception exception) {
            deleteKey(PROBE_ALIAS);
            return null;
        }
    }

    private SecretKey loadKey() throws Exception {
        KeyStore keyStore = KeyStore.getInstance(ANDROID_KEYSTORE);
        keyStore.load(null);
        Key key = keyStore.getKey(KEY_ALIAS, null);
        return key instanceof SecretKey ? (SecretKey) key : null;
    }

    private SecretKey ensureKey(boolean requireUserAuth) throws Exception {
        SharedPreferences prefs = getPrefs();
        boolean storedRequireAuth = prefs.getBoolean(PREF_REQUIRE_AUTH, true);
        SecretKey existing = null;
        try {
            existing = loadKey();
        } catch (Exception exception) {
            deleteKey(KEY_ALIAS);
        }
        if (existing != null && storedRequireAuth == requireUserAuth) {
            return existing;
        }

        deleteProtectedVaultKeyInternal();

        SecretKey key = null;
        boolean usedStrongBox = false;
        if (hasStrongBox()) {
            try {
                key = generateKey(KEY_ALIAS, requireUserAuth, true);
                usedStrongBox = true;
            } catch (ProviderException exception) {
                deleteKey(KEY_ALIAS);
            } catch (Exception exception) {
                deleteKey(KEY_ALIAS);
            }
        }
        if (key == null) {
            key = generateKey(KEY_ALIAS, requireUserAuth, false);
        }

        String tier = securityLevel(key);
        if (usedStrongBox && Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
            tier = "strongbox";
        }
        boolean stored = prefs.edit()
            .putBoolean(PREF_REQUIRE_AUTH, requireUserAuth)
            .putString(PREF_TIER, tier)
            .commit();
        if (!stored) {
            deleteProtectedVaultKeyInternal();
            throw new IllegalStateException("Unable to store hardware vault state");
        }
        return key;
    }

    private SecretKey generateKey(String alias, boolean requireUserAuth, boolean strongBox) throws Exception {
        KeyGenerator keyGenerator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, ANDROID_KEYSTORE);
        KeyGenParameterSpec.Builder builder = new KeyGenParameterSpec.Builder(
            alias,
            KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT
        )
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .setRandomizedEncryptionRequired(true);

        if (requireUserAuth) {
            builder.setUserAuthenticationRequired(true);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                builder.setUserAuthenticationParameters(
                    0,
                    KeyProperties.AUTH_BIOMETRIC_STRONG | KeyProperties.AUTH_DEVICE_CREDENTIAL
                );
            } else {
                builder.setUserAuthenticationValidityDurationSeconds(-1);
            }
            builder.setInvalidatedByBiometricEnrollment(true);
        }

        if (strongBox && Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            builder.setIsStrongBoxBacked(true);
        }

        keyGenerator.init(builder.build());
        return keyGenerator.generateKey();
    }

    private String securityLevel(SecretKey key) {
        try {
            KeyFactory keyFactory = KeyFactory.getInstance(key.getAlgorithm(), ANDROID_KEYSTORE);
            KeyInfo keyInfo = keyFactory.getKeySpec(key, KeyInfo.class);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                int level = keyInfo.getSecurityLevel();
                if (level == KeyProperties.SECURITY_LEVEL_STRONGBOX) return "strongbox";
                if (level == KeyProperties.SECURITY_LEVEL_TRUSTED_ENVIRONMENT) return "tee";
                return "software_keystore";
            }
            return keyInfo.isInsideSecureHardware() ? "tee" : "software_keystore";
        } catch (Exception exception) {
            return "software_keystore";
        }
    }

    private boolean storeWrappedKey(byte[] iv, byte[] ciphertext) {
        return getPrefs().edit()
            .putString(PREF_IV, Base64.encodeToString(iv, Base64.NO_WRAP))
            .putString(PREF_WRAPPED_KEY, Base64.encodeToString(ciphertext, Base64.NO_WRAP))
            .commit();
    }

    private void resolveVaultKey(PluginCall call, byte[] plaintext) {
        if (plaintext.length != KEY_BYTES) {
            call.reject("Hardware vault key is invalid");
            return;
        }
        JSObject result = new JSObject();
        result.put("vaultKeyBase64", Base64.encodeToString(plaintext, Base64.NO_WRAP));
        call.resolve(result);
    }

    private void deleteProtectedVaultKeyInternal() {
        getPrefs().edit().clear().commit();
        deleteKey(KEY_ALIAS);
        deleteKey(PROBE_ALIAS);
    }

    private void deleteKey(String alias) {
        try {
            KeyStore keyStore = KeyStore.getInstance(ANDROID_KEYSTORE);
            keyStore.load(null);
            if (keyStore.containsAlias(alias)) keyStore.deleteEntry(alias);
        } catch (Exception exception) {
            // best effort
        }
    }

    private void authenticateAndRun(
        PluginCall call,
        Cipher cipher,
        byte[] input,
        boolean encrypt,
        String reason
    ) {
        Activity activity = getActivity();
        if (!(activity instanceof FragmentActivity)) {
            Arrays.fill(input, (byte) 0);
            call.reject("Activity is not available");
            return;
        }
        FragmentActivity fragmentActivity = (FragmentActivity) activity;

        pendingCall = call;
        pendingCipher = cipher;
        pendingInput = input;
        pendingEncrypt = encrypt;
        call.setKeepAlive(true);

        boolean allowDeviceCredential = isDeviceCredentialAllowed();
        BiometricPrompt.PromptInfo.Builder promptBuilder = new BiometricPrompt.PromptInfo.Builder()
            .setTitle("Unlock with Fingerprint")
            // .setSubtitle(reason)
            .setConfirmationRequired(false);

        if (allowDeviceCredential) {
            promptBuilder.setAllowedAuthenticators(
                BiometricManager.Authenticators.BIOMETRIC_STRONG
                    | BiometricManager.Authenticators.DEVICE_CREDENTIAL
            );
        } else {
            promptBuilder
                .setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG)
                .setNegativeButtonText("Use PIN");
        }

        BiometricPrompt.AuthenticationCallback authenticationCallback =
            new BiometricPrompt.AuthenticationCallback() {
                @Override
                public void onAuthenticationSucceeded(@NonNull BiometricPrompt.AuthenticationResult result) {
                    PluginCall activeCall = pendingCall;
                    Cipher authorizedCipher = pendingCipher;
                    byte[] activeInput = pendingInput;
                    if (result.getCryptoObject() != null && result.getCryptoObject().getCipher() != null) {
                        authorizedCipher = result.getCryptoObject().getCipher();
                    }

                    if (activeCall == null || authorizedCipher == null || activeInput == null) {
                        clearPending();
                        return;
                    }

                    try {
                        byte[] output = authorizedCipher.doFinal(activeInput);
                        try {
                            if (pendingEncrypt) {
                                boolean stored = storeWrappedKey(authorizedCipher.getIV(), output);
                                if (!stored) {
                                    deleteProtectedVaultKeyInternal();
                                    activeCall.reject("Unable to store the hardware vault key");
                                    return;
                                }
                                JSObject response = new JSObject();
                                response.put(
                                    "storageTier",
                                    getPrefs().getString(PREF_TIER, "software_keystore")
                                );
                                activeCall.resolve(response);
                            } else {
                                resolveVaultKey(activeCall, output);
                            }
                        } finally {
                            Arrays.fill(output, (byte) 0);
                        }
                    } catch (Exception exception) {
                        if (exception instanceof AEADBadTagException
                            || exception instanceof KeyPermanentlyInvalidatedException) {
                            deleteProtectedVaultKeyInternal();
                        }
                        activeCall.reject("Unable to complete hardware vault operation");
                    } finally {
                        clearPending();
                    }
                }

                @Override
                public void onAuthenticationError(int errorCode, @NonNull CharSequence errString) {
                    PluginCall activeCall = pendingCall;
                    clearPending();
                    if (activeCall == null) return;
                    String message;
                    switch (errorCode) {
                        case BiometricPrompt.ERROR_NEGATIVE_BUTTON:
                        case BiometricPrompt.ERROR_USER_CANCELED:
                        case BiometricPrompt.ERROR_CANCELED:
                            message = "Authentication was cancelled";
                            break;
                        case BiometricPrompt.ERROR_LOCKOUT:
                        case BiometricPrompt.ERROR_LOCKOUT_PERMANENT:
                            message = "Too many attempts. Try again later.";
                            break;
                        case BiometricPrompt.ERROR_NO_BIOMETRICS:
                            message = "Biometrics are not enrolled";
                            break;
                        case BiometricPrompt.ERROR_HW_NOT_PRESENT:
                        case BiometricPrompt.ERROR_HW_UNAVAILABLE:
                            message = "Biometric hardware is unavailable";
                            break;
                        default:
                            message = "Authentication failed";
                    }
                    activeCall.reject(message);
                }

                @Override
                public void onAuthenticationFailed() {
                    // Keep the prompt open so the user can retry.
                }
            };

        fragmentActivity.runOnUiThread(() -> {
            try {
                BiometricPrompt prompt = new BiometricPrompt(
                    fragmentActivity,
                    ContextCompat.getMainExecutor(getContext()),
                    authenticationCallback
                );
                prompt.authenticate(promptBuilder.build(), new BiometricPrompt.CryptoObject(cipher));
            } catch (Exception exception) {
                clearPending();
                call.reject("Unable to start authentication");
            }
        });
    }

    private void clearPending() {
        if (pendingCall != null) pendingCall.setKeepAlive(false);
        if (pendingInput != null) Arrays.fill(pendingInput, (byte) 0);
        pendingCall = null;
        pendingCipher = null;
        pendingInput = null;
        pendingEncrypt = false;
    }
}
