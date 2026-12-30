package app.daftrave.android

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import org.json.JSONObject

class SyncedVideoOverlay(
    private val context: Context,
    private val onEvent: (JSONObject) -> Unit,
) {
    val container: FrameLayout
    private val webView: WebView
    private val streamBadge: TextView

    private var active = false
    private var currentPlatform = ""
    private var lastInterceptedStream = ""
    private var pendingInitialTime = 0.0
    private var pendingInitialPlay = false

    private fun dp(value: Int): Int = TypedValue.applyDimension(
        TypedValue.COMPLEX_UNIT_DIP,
        value.toFloat(),
        context.resources.displayMetrics,
    ).toInt()

    init {
        container = FrameLayout(context).apply {
            setBackgroundColor(Color.BLACK)
            visibility = View.GONE
            elevation = dp(6).toFloat()
            clipChildren = true
            clipToPadding = true
        }

        streamBadge = TextView(context).apply {
            text = "STREAM"
            textSize = 9f
            setTypeface(typeface, Typeface.BOLD)
            setTextColor(Color.parseColor("#67E8F9"))
            background = GradientDrawable().apply {
                cornerRadius = dp(6).toFloat()
                setColor(Color.parseColor("#CC08141A"))
            }
            setPadding(dp(6), dp(2), dp(6), dp(2))
            visibility = View.GONE
        }

        val closeBtn = Button(context).apply {
            text = "✕"
            isAllCaps = false
            textSize = 12f
            setTextColor(Color.WHITE)
            background = GradientDrawable().apply {
                cornerRadius = dp(14).toFloat()
                setColor(Color.parseColor("#B30B1018"))
                setStroke(dp(1), Color.parseColor("#44FFFFFF"))
            }
            setPadding(0, 0, 0, 0)
            setOnClickListener {
                close()
                onEvent(JSONObject().put("type", "playerClosed"))
            }
        }

        webView = WebView(context)
        configureWebView()

        webView.setBackgroundColor(Color.BLACK)
        webView.isVerticalScrollBarEnabled = false
        webView.isHorizontalScrollBarEnabled = false

        container.addView(
            webView,
            FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT,
            ),
        )
        container.addView(
            streamBadge,
            FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT,
                Gravity.TOP or Gravity.START,
            ).apply {
                leftMargin = dp(8)
                topMargin = dp(8)
            },
        )
        container.addView(
            closeBtn,
            FrameLayout.LayoutParams(
                dp(28),
                dp(28),
                Gravity.TOP or Gravity.END,
            ).apply {
                rightMargin = dp(8)
                topMargin = dp(8)
            },
        )
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun configureWebView() {
        val cookieManager = CookieManager.getInstance()
        cookieManager.setAcceptCookie(true)
        cookieManager.setAcceptThirdPartyCookies(webView, true)

        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            mediaPlaybackRequiresUserGesture = false
            mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
            useWideViewPort = true
            loadWithOverviewMode = true
        }

        webView.addJavascriptInterface(PlayerJsBridge(), "DaftRaveSyncedPlayer")
        webView.webChromeClient = WebChromeClient()
        webView.webViewClient = object : WebViewClient() {
            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                injectPlayerHelpers()
                if (pendingInitialTime > 0 || pendingInitialPlay) {
                    val action = if (pendingInitialPlay) "play" else "pause"
                    sync(action, pendingInitialTime)
                    pendingInitialTime = 0.0
                    pendingInitialPlay = false
                }
            }

            override fun shouldInterceptRequest(
                view: WebView?,
                request: WebResourceRequest?,
            ): WebResourceResponse? {
                val url = request?.url?.toString() ?: return null
                checkDirectStream(url)
                return super.shouldInterceptRequest(view, request)
            }

            override fun onLoadResource(view: WebView?, url: String?) {
                super.onLoadResource(view, url)
                if (url != null) checkDirectStream(url)
            }
        }
    }

    private fun checkDirectStream(url: String) {
        val lower = url.lowercase()
        val kind = when {
            lower.contains(".m3u8") -> "m3u8"
            lower.contains(".mp4") -> "mp4"
            else -> return
        }
        if (url == lastInterceptedStream) return
        lastInterceptedStream = url
        streamBadge.post {
            streamBadge.text = kind.uppercase()
            streamBadge.visibility = View.VISIBLE
        }
        onEvent(
            JSONObject()
                .put("type", "streamDetected")
                .put("kind", kind)
                .put("url", url),
        )
    }

    private fun injectPlayerHelpers() {
        val js = """
            (function() {
              if (!window.__daftraveSyncStyle) {
                var style = document.createElement('style');
                style.id = 'daftrave-clean-style';
                style.textContent = [
                  'html, body { margin: 0 !important; padding: 0 !important; width: 100vw !important; height: 100vh !important; overflow: hidden !important; background: #000 !important; }',
                  'ytm-mobile-topbar-renderer, ytm-item-section-renderer, ytm-engagement-panel-section-list-renderer, .mobile-topbar-header, ytm-slim-video-metadata-section-renderer, ytm-single-column-watch-next-results-renderer > :not(:first-child), [role="banner"], header, footer { display: none !important; }',
                  '#player, #player-container-id, .player-container, .player-size, .html5-video-player, .html5-video-container { position: fixed !important; inset: 0 !important; width: 100vw !important; height: 100vh !important; max-width: 100vw !important; max-height: 100vh !important; margin: 0 !important; padding: 0 !important; background: #000 !important; z-index: 999999 !important; }',
                  'video { position: fixed !important; top: 0 !important; left: 0 !important; width: 100vw !important; height: 100vh !important; max-width: 100vw !important; max-height: 100vh !important; object-fit: contain !important; background: #000 !important; }',
                ].join('\n');
                (document.head || document.documentElement).appendChild(style);
                window.__daftraveSyncStyle = true;
              }
              window.__daftraveSuppressUntil = 0;
              window.__daftraveApplySync = function(action, targetTime) {
                var v = document.querySelector('video');
                if (!v) return;
                window.__daftraveSuppressUntil = Date.now() + 1200;
                if (typeof targetTime === 'number' && !isNaN(targetTime) && targetTime >= 0) {
                  if (Math.abs((v.currentTime || 0) - targetTime) > 1.8) {
                    try { v.currentTime = targetTime; } catch (e) {}
                  }
                }
                if (action === 'play') {
                  var p = v.play();
                  if (p && p.catch) p.catch(function() {});
                } else if (action === 'pause') {
                  v.pause();
                } else if (action === 'seek') {
                  if (typeof targetTime === 'number' && !isNaN(targetTime)) {
                    try { v.currentTime = targetTime; } catch (e) {}
                  }
                }
              };

              if (!window.__daftraveHooked) {
                window.__daftraveHooked = true;
                setInterval(function() {
                  var v = document.querySelector('video');
                  if (!v || v.__drBound) return;
                  v.__drBound = true;
                  v.addEventListener('play', function() {
                    if (Date.now() < (window.__daftraveSuppressUntil || 0)) return;
                    window.DaftRaveSyncedPlayer.onPlaybackEvent('play', v.currentTime || 0);
                  });
                  v.addEventListener('pause', function() {
                    if (Date.now() < (window.__daftraveSuppressUntil || 0)) return;
                    window.DaftRaveSyncedPlayer.onPlaybackEvent('pause', v.currentTime || 0);
                  });
                }, 700);
              }
            })();
        """.trimIndent()
        webView.evaluateJavascript(js, null)
    }

    fun isOpen(): Boolean = active

    fun open(platform: String, url: String, initialTime: Double, isPlaying: Boolean) {
        currentPlatform = platform
        lastInterceptedStream = ""
        pendingInitialTime = initialTime
        pendingInitialPlay = isPlaying
        active = true

        streamBadge.visibility = View.GONE
        container.visibility = View.VISIBLE
        webView.loadUrl(url)
    }

    fun updateBounds(left: Int, top: Int, width: Int, height: Int, visible: Boolean) {
        if (!active || !visible || width <= 10 || height <= 10) {
            container.visibility = View.GONE
            return
        }
        val lp = (container.layoutParams as? FrameLayout.LayoutParams)
            ?: FrameLayout.LayoutParams(width, height, Gravity.TOP or Gravity.START)
        if (lp.width != width || lp.height != height) {
            lp.width = width
            lp.height = height
            container.layoutParams = lp
        }
        container.translationX = left.toFloat()
        container.translationY = top.toFloat()
        if (container.visibility != View.VISIBLE) {
            container.visibility = View.VISIBLE
        }
    }

    fun sync(action: String, currentTime: Double) {
        if (!active) return
        val safeAction = when (action) {
            "play", "pause", "seek" -> action
            else -> return
        }
        webView.evaluateJavascript(
            "window.__daftraveApplySync && window.__daftraveApplySync('$safeAction', $currentTime);",
            null,
        )
    }

    fun close() {
        active = false
        container.visibility = View.GONE
        webView.loadUrl("about:blank")
    }

    fun destroy() {
        webView.destroy()
    }

    inner class PlayerJsBridge {
        @JavascriptInterface
        fun onPlaybackEvent(action: String, currentTime: Double) {
            onEvent(
                JSONObject()
                    .put("type", "playback")
                    .put("action", action)
                    .put("currentTime", currentTime),
            )
        }
    }
}
