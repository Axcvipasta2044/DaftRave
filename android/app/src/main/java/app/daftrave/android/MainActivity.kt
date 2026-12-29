package app.daftrave.android

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.media.projection.MediaProjectionManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.view.View
import android.view.ViewGroup
import android.webkit.JavascriptInterface
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import org.json.JSONObject

class MainActivity : AppCompatActivity() {

    companion object {
        private const val APP_URL = "https://daftrave.vercel.app"
    }

    private lateinit var webView: WebView
    private lateinit var rootLayout: FrameLayout
    private var customView: View? = null
    private var customViewCallback: WebChromeClient.CustomViewCallback? = null
    private var filePathCallback: ValueCallback<Array<Uri>>? = null

    private val fileChooserLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult(),
    ) { result ->
        val callback = filePathCallback ?: return@registerForActivityResult
        filePathCallback = null
        val uris = WebChromeClient.FileChooserParams.parseResult(result.resultCode, result.data)
        callback.onReceiveValue(uris)
    }

    private val overlayPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult(),
    ) {
        val manager = getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
        screenCaptureLauncher.launch(manager.createScreenCaptureIntent())
    }

    private val notificationPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission(),
    ) {
        launchScreenProjectionPrompt()
    }

    private val screenCaptureLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult(),
    ) { result ->
        if (result.resultCode != Activity.RESULT_OK || result.data == null) {
            dispatchNativeEvent(
                JSONObject().put("type", "error").put("message", "Cancelaste compartir pantalla."),
            )
            return@registerForActivityResult
        }
        val serviceIntent = Intent(this, ScreenShareService::class.java).apply {
            action = ScreenShareService.ACTION_START
            putExtra(ScreenShareService.EXTRA_RESULT_CODE, result.resultCode)
            putExtra(ScreenShareService.EXTRA_DATA, result.data)
        }
        ContextCompat.startForegroundService(this, serviceIntent)
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        rootLayout = FrameLayout(this)
        webView = WebView(this)
        rootLayout.addView(
            webView,
            FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT,
            ),
        )
        setContentView(rootLayout)

        ScreenShareService.onEvent = { event ->
            dispatchNativeEvent(event)
        }

        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            mediaPlaybackRequiresUserGesture = false
            mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
            setSupportMultipleWindows(false)
            allowFileAccess = true
            useWideViewPort = true
            loadWithOverviewMode = true
            cacheMode = WebSettings.LOAD_NO_CACHE
            userAgentString = "$userAgentString daftRaveAndroid/1.1"
        }

        webView.clearCache(true)
        webView.addJavascriptInterface(DaftRaveJsBridge(), "DaftRaveAndroid")
        webView.webViewClient = object : WebViewClient() {
            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                view?.evaluateJavascript(
                    "window.__DAFTRIVE_ANDROID = true; window.dispatchEvent(new Event('daftrave-android-ready'));",
                    null,
                )
            }
        }
        webView.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(
                view: WebView?,
                callback: ValueCallback<Array<Uri>>?,
                params: FileChooserParams?,
            ): Boolean {
                filePathCallback?.onReceiveValue(null)
                filePathCallback = callback
                return try {
                    val intent = params?.createIntent() ?: return false
                    fileChooserLauncher.launch(intent)
                    true
                } catch (_: Exception) {
                    filePathCallback = null
                    false
                }
            }

            override fun onShowCustomView(view: View?, callback: CustomViewCallback?) {
                if (customView != null) {
                    callback?.onCustomViewHidden()
                    return
                }
                customView = view
                customViewCallback = callback
                webView.visibility = View.GONE
                rootLayout.addView(
                    view,
                    FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT,
                    ),
                )
            }

            override fun onHideCustomView() {
                val view = customView ?: return
                rootLayout.removeView(view)
                customView = null
                customViewCallback?.onCustomViewHidden()
                customViewCallback = null
                webView.visibility = View.VISIBLE
            }
        }

        onBackPressedDispatcher.addCallback(
            this,
            object : OnBackPressedCallback(true) {
                override fun handleOnBackPressed() {
                    if (customView != null) {
                        webView.webChromeClient?.onHideCustomView()
                    } else if (webView.canGoBack()) {
                        webView.goBack()
                    } else {
                        isEnabled = false
                        onBackPressedDispatcher.onBackPressed()
                    }
                }
            },
        )

        webView.loadUrl(APP_URL)
    }

    private fun requestScreenShare() {
        runOnUiThread {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
                ContextCompat.checkSelfPermission(
                    this,
                    Manifest.permission.POST_NOTIFICATIONS,
                ) != PackageManager.PERMISSION_GRANTED
            ) {
                notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
                return@runOnUiThread
            }
            launchScreenProjectionPrompt()
        }
    }

    override fun onResume() {
        super.onResume()
        ScreenShareService.instance?.hideBubble()
    }

    override fun onStop() {
        super.onStop()
        ScreenShareService.instance?.showBubble()
    }

    private fun launchScreenProjectionPrompt() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && !Settings.canDrawOverlays(this)) {
            try {
                val overlayIntent = Intent(
                    Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                    Uri.parse("package:$packageName"),
                )
                overlayPermissionLauncher.launch(overlayIntent)
                return
            } catch (_: Exception) {
                // continue directly to screen capture prompt
            }
        }
        val manager = getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
        screenCaptureLauncher.launch(manager.createScreenCaptureIntent())
    }

    private fun dispatchNativeEvent(event: JSONObject) {
        val script = "window.__daftraveNativeScreenCallback && window.__daftraveNativeScreenCallback(${event});"
        runOnUiThread {
            webView.evaluateJavascript(script, null)
        }
    }

    override fun onDestroy() {
        ScreenShareService.onEvent = null
        super.onDestroy()
    }

    inner class DaftRaveJsBridge {
        @JavascriptInterface
        fun isScreenShareSupported(): Boolean = true

        @JavascriptInterface
        fun startScreenShare() {
            requestScreenShare()
        }

        @JavascriptInterface
        fun stopScreenShare() {
            val stopIntent = Intent(this@MainActivity, ScreenShareService::class.java).apply {
                action = ScreenShareService.ACTION_STOP
            }
            startService(stopIntent)
        }

        @JavascriptInterface
        fun addViewer(viewerId: String) {
            ScreenShareService.instance?.addViewer(viewerId)
        }

        @JavascriptInterface
        fun removeViewer(viewerId: String) {
            ScreenShareService.instance?.removeViewer(viewerId)
        }

        @JavascriptInterface
        fun handleAnswer(viewerId: String, sdpJson: String) {
            ScreenShareService.instance?.handleAnswer(viewerId, sdpJson)
        }

        @JavascriptInterface
        fun handleIce(viewerId: String, candidateJson: String) {
            ScreenShareService.instance?.handleIce(viewerId, candidateJson)
        }

        @JavascriptInterface
        fun setIceServers(iceServersJson: String) {
            ScreenShareService.instance?.setIceServersFromJson(iceServersJson)
        }
    }
}
