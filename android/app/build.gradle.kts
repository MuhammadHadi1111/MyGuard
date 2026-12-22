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
        versionCode = 2
        versionName = "1.1"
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
