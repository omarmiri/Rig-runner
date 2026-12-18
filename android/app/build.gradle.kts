import java.util.Properties
import javax.inject.Inject

plugins {
    id("com.android.application")
}

/* The game itself is NOT copied into this project by hand. Every build syncs ../web (the
 * website version, the single source of truth) into a generated assets folder, so the app
 * always ships exactly what the web folder has. Development-only files stay out of the APK. */
abstract class SyncWebGame : DefaultTask() {
    @get:InputDirectory
    @get:PathSensitive(PathSensitivity.RELATIVE)
    abstract val webDir: DirectoryProperty

    @get:OutputDirectory
    abstract val outputDir: DirectoryProperty

    @get:Inject
    abstract val fs: FileSystemOperations

    @TaskAction
    fun sync() {
        fs.sync {
            from(webDir) {
                exclude(
                    "tests/**", "tools/**", "dist/**", "node_modules/**",
                    "package.json", "package-lock.json", "README.md",
                    // The service worker is for the website; the app already has every file.
                    "sw.js"
                )
            }
            into(outputDir.dir("game"))
        }
    }
}

/* Ad switches, read from local.properties (untracked), so testing ads never means editing source:
 *   bb.adsEnabled=false  build WITHOUT ads: no Ads SDK, no ad permissions, no network use at all
 *                        (ads are ON by default: AdMob, with Unity Ads bidding through mediation)
 *   bb.adForceTest=true  use Google's test ads in a release build too (debug builds always do) */
val localProps = Properties().apply {
    val f = rootProject.file("local.properties")
    if (f.exists()) f.inputStream().use { load(it) }
}
val adsEnabled = (localProps.getProperty("bb.adsEnabled") ?: "true").trim().toBoolean()
val adForceTest = (localProps.getProperty("bb.adForceTest") ?: "false").trim().toBoolean()

val syncWebGame = tasks.register<SyncWebGame>("syncWebGame") {
    webDir.set(rootProject.layout.projectDirectory.dir("../web"))
}

android {
    namespace = "com.opalgames.boltbeat"
    compileSdk = 36

    buildFeatures {
        buildConfig = true
    }

    defaultConfig {
        applicationId = "com.opalgames.boltbeat"
        minSdk = 24
        targetSdk = 36
        versionCode = 1
        versionName = "0.1.0"

        buildConfigField("boolean", "ADS_ENABLED", adsEnabled.toString())
        buildConfigField("boolean", "AD_FORCE_TEST", adForceTest.toString())
    }

    buildTypes {
        release {
            // Sideload builds are signed with the debug key. Wire in a real upload
            // keystore here before publishing to Google Play.
            signingConfig = signingConfigs.getByName("debug")
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
        debug {
            applicationIdSuffix = ".debug"
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    androidResources {
        // Images and audio are already compressed; store them raw so the WebView reads them straight from the APK.
        noCompress += listOf("png", "jpg", "jpeg", "webp", "mp3", "ogg", "wav")
    }
}

androidComponents {
    onVariants { variant ->
        variant.sources.assets?.addGeneratedSourceDirectory(syncWebGame, SyncWebGame::outputDir)
        // The ad layer, or its no-op stand-in with the same AdManager API.
        variant.sources.java?.addStaticSourceDirectory(if (adsEnabled) "src/ads/java" else "src/noads/java")
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.webkit:webkit:1.11.0")
    // AdMob (interstitial + rewarded interstitial) and UMP consent. Left out of a build made with
    // bb.adsEnabled=false (see above).
    if (adsEnabled) {
        // 25.5.0: the version the Unity adapter below is built against (it would pull this in anyway).
        implementation("com.google.android.gms:play-services-ads:25.5.0")
        // AdMob mediation, as in Dino Chess and Track Race: Unity Ads bids for the app's ad requests
        // once it's added to a mediation group in the AdMob console, and stays idle until then. No app
        // code needed. The adapter doesn't bring the Unity Ads SDK itself: it's added here at the
        // version it pairs with. Keep the three versions paired when updating.
        implementation("com.google.ads.mediation:unity:4.22.0.0")
        implementation("com.unity3d.ads:unity-ads:4.22.0")
        implementation("com.google.android.ump:user-messaging-platform:4.0.0")
    }
}
