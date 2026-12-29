# Keep WebRTC and JS bridge intact
-keepclassmembers class app.daftrave.android.MainActivity$DaftRaveJsBridge {
    @android.webkit.JavascriptInterface <methods>;
}
-keep class org.webrtc.** { *; }
