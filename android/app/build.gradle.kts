import java.util.Base64

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.myguard.app"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.myguard.app"
        minSdk = 26
        targetSdk = 35
        versionCode = 3
        versionName = "1.2"
    }

    signingConfigs {
        // Same key on every build (local and CI), so a new APK installs over the
        // old one and keeps the PIN, server URL and history. The key is a test
        // key stored as text in android/keystore.b64 (not a secret).
        val keyText = rootProject.file("keystore.b64")
        if (keyText.exists()) {
            val keyFile = layout.buildDirectory.file("myguard-debug.jks").get().asFile
            keyFile.parentFile.mkdirs()
            keyFile.writeBytes(Base64.getMimeDecoder().decode(keyText.readText()))
            getByName("debug").apply {
                storeFile = keyFile
                storePassword = "android"
                keyAlias = "myguard"
                keyPassword = "android"
            }
        }
    }

    buildTypes {
        debug {
            isMinifyEnabled = false
        }
        release {
            // The private build uses the debug APK. Release is kept minimal.
            isMinifyEnabled = false
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }

    lint {
        abortOnError = false
    }
}

// The app uses only the Android framework and the Kotlin standard library.
// No third-party libraries, to keep the APK small and RAM use low.
dependencies {
}
