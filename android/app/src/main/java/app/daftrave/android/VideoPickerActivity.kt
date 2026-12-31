package app.daftrave.android

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity

class VideoPickerActivity : AppCompatActivity() {

    companion object {
        const val EXTRA_INITIAL_PLATFORM = "initial_platform"
        const val EXTRA_RESULT_PLATFORM = "result_platform"
        const val EXTRA_RESULT_URL = "result_url"
        const val EXTRA_RESULT_VIDEO_ID = "result_video_id"

        private const val YOUTUBE_HOME = "https://m.youtube.com"
        private const val FACEBOOK_HOME = "https://m.facebook.com"
        private const val TIKTOK_HOME = "https://www.tiktok.com/foryou"
    }

    private lateinit var webView: WebView
    private lateinit var pickButton: Button
    private lateinit var nextTikTokButton: Button
    private lateinit var ytTab: Button
    private lateinit var fbTab: Button
    private lateinit var ttTab: Button

    private var activePlatform = "youtube"
    private var detectedPlatform = ""
    private var detectedUrl = ""
    private var detectedVideoId = ""

    private fun dp(value: Int): Int = TypedValue.applyDimension(
        TypedValue.COMPLEX_UNIT_DIP,
        value.toFloat(),
        resources.displayMetrics,
    ).toInt()

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        activePlatform = when (intent.getStringExtra(EXTRA_INITIAL_PLATFORM)) {
            "facebook" -> "facebook"
            "tiktok" -> "tiktok"
            else -> "youtube"
        }

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.parseColor("#05070B"))
        }

        // Top navigation bar
        val topBar = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setBackgroundColor(Color.parseColor("#0B1018"))
            setPadding(dp(8), dp(8), dp(8), dp(8))
        }

        val backBtn = createBarButton("←") {
            if (webView.canGoBack()) webView.goBack() else finish()
        }
        ytTab = createBarButton("YouTube") { switchPlatform("youtube") }
        fbTab = createBarButton("Facebook") { switchPlatform("facebook") }
        ttTab = createBarButton("TikTok") { switchPlatform("tiktok") }
        val closeBtn = createBarButton("✕") { finish() }

        topBar.addView(backBtn, LinearLayout.LayoutParams(dp(40), dp(36)))
        topBar.addView(ytTab, LinearLayout.LayoutParams(0, dp(36), 1f).apply { marginStart = dp(4) })
        topBar.addView(fbTab, LinearLayout.LayoutParams(0, dp(36), 1f).apply { marginStart = dp(4) })
        topBar.addView(ttTab, LinearLayout.LayoutParams(0, dp(36), 1f).apply { marginStart = dp(4) })
        topBar.addView(closeBtn, LinearLayout.LayoutParams(dp(40), dp(36)).apply { marginStart = dp(4) })

        val hintBar = TextView(this).apply {
            text = "Entra a un video y pulsa «Poner en la sala»"
            textSize = 11f
            setTextColor(Color.parseColor("#9CB1CA"))
            setBackgroundColor(Color.parseColor("#080D14"))
            setPadding(dp(12), dp(5), dp(12), dp(5))
            gravity = Gravity.CENTER
        }

        val contentFrame = FrameLayout(this)
        webView = WebView(this)
        contentFrame.addView(
            webView,
            FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT,
            ),
        )

        pickButton = Button(this).apply {
            text = "Poner en la sala"
            isAllCaps = false
            textSize = 14f
            setTypeface(typeface, Typeface.BOLD)
            setTextColor(Color.WHITE)
            background = GradientDrawable().apply {
                cornerRadius = dp(24).toFloat()
                setColor(Color.parseColor("#1677FF"))
            }
            setPadding(dp(22), dp(12), dp(22), dp(12))
            elevation = dp(8).toFloat()
            visibility = View.GONE
            setOnClickListener { confirmSelection() }
        }

        val fabRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER
        }

        nextTikTokButton = Button(this).apply {
            text = "↓ Siguiente"
            isAllCaps = false
            textSize = 13f
            setTypeface(typeface, Typeface.BOLD)
            setTextColor(Color.WHITE)
            background = GradientDrawable().apply {
                cornerRadius = dp(24).toFloat()
                setColor(Color.parseColor("#1C2838"))
                setStroke(dp(1), Color.parseColor("#FE2C55"))
            }
            setPadding(dp(16), dp(12), dp(16), dp(12))
            elevation = dp(8).toFloat()
            visibility = View.GONE
            setOnClickListener { scrollToNextTikTok() }
        }

        fabRow.addView(
            pickButton,
            LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT),
        )
        fabRow.addView(
            nextTikTokButton,
            LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
                marginStart = dp(10)
            },
        )

        val fabParams = FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT,
            ViewGroup.LayoutParams.WRAP_CONTENT,
            Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL,
        ).apply {
            bottomMargin = dp(20)
        }
        contentFrame.addView(fabRow, fabParams)

        root.addView(topBar, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
        root.addView(hintBar, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
        root.addView(contentFrame, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))
        setContentView(root)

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

        webView.addJavascriptInterface(PickerJsBridge(), "DaftRavePicker")
        webView.webChromeClient = WebChromeClient()
        webView.webViewClient = object : WebViewClient() {
            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                injectDetectorScript()
            }

            override fun doUpdateVisitedHistory(view: WebView?, url: String?, isReload: Boolean) {
                super.doUpdateVisitedHistory(view, url, isReload)
                injectDetectorScript()
            }
        }

        onBackPressedDispatcher.addCallback(
            this,
            object : OnBackPressedCallback(true) {
                override fun handleOnBackPressed() {
                    if (webView.canGoBack()) webView.goBack() else finish()
                }
            },
        )

        updateTabStyles()
        webView.loadUrl(homeUrlFor(activePlatform))
    }

    private fun homeUrlFor(platform: String): String = when (platform) {
        "facebook" -> FACEBOOK_HOME
        "tiktok" -> TIKTOK_HOME
        else -> YOUTUBE_HOME
    }

    private fun scrollToNextTikTok() {
        val js = """
            (function() {
              try {
                window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', code: 'ArrowDown', keyCode: 40, bubbles: true }));
                window.scrollBy({ top: Math.round(window.innerHeight * 0.92), behavior: 'smooth' });
              } catch (e) {}
              setTimeout(function() {
                if (typeof window.__daftraveCheckVideo === 'function') window.__daftraveCheckVideo();
              }, 750);
            })();
        """.trimIndent()
        webView.evaluateJavascript(js, null)
    }

    private fun createBarButton(label: String, onClick: () -> Unit): Button {
        return Button(this).apply {
            text = label
            isAllCaps = false
            textSize = 12f
            setTextColor(Color.parseColor("#DCE4EF"))
            background = GradientDrawable().apply {
                cornerRadius = dp(8).toFloat()
                setColor(Color.parseColor("#131C29"))
                setStroke(dp(1), Color.parseColor("#263448"))
            }
            setPadding(dp(8), 0, dp(8), 0)
            setOnClickListener { onClick() }
        }
    }

    private fun switchPlatform(platform: String) {
        if (activePlatform == platform) return
        activePlatform = platform
        detectedUrl = ""
        detectedVideoId = ""
        pickButton.visibility = View.GONE
        nextTikTokButton.visibility = if (platform == "tiktok") View.VISIBLE else View.GONE
        updateTabStyles()
        webView.loadUrl(homeUrlFor(platform))
    }

    private fun updateTabStyles() {
        val ytActive = activePlatform == "youtube"
        val fbActive = activePlatform == "facebook"
        val ttActive = activePlatform == "tiktok"
        ytTab.background = GradientDrawable().apply {
            cornerRadius = dp(8).toFloat()
            setColor(Color.parseColor(if (ytActive) "#1E3A5F" else "#131C29"))
            setStroke(dp(1), Color.parseColor(if (ytActive) "#299DFF" else "#263448"))
        }
        fbTab.background = GradientDrawable().apply {
            cornerRadius = dp(8).toFloat()
            setColor(Color.parseColor(if (fbActive) "#17325C" else "#131C29"))
            setStroke(dp(1), Color.parseColor(if (fbActive) "#1877F2" else "#263448"))
        }
        ttTab.background = GradientDrawable().apply {
            cornerRadius = dp(8).toFloat()
            setColor(Color.parseColor(if (ttActive) "#4A1525" else "#131C29"))
            setStroke(dp(1), Color.parseColor(if (ttActive) "#FE2C55" else "#263448"))
        }
        nextTikTokButton.visibility = if (ttActive) View.VISIBLE else View.GONE
    }

    private fun injectDetectorScript() {
        val js = """
            (function() {
              if (window.__daftravePickerInjected) {
                if (typeof window.__daftraveCheckVideo === 'function') window.__daftraveCheckVideo();
                return;
              }
              window.__daftravePickerInjected = true;
              var lastSig = '';
              function detect() {
                try {
                  var href = location.href || '';
                  var host = (location.hostname || '').toLowerCase();
                  var platform = '';
                  var videoId = '';
                  if (host.indexOf('youtube.com') !== -1 || host.indexOf('youtu.be') !== -1) {
                    platform = 'youtube';
                    var u = new URL(href);
                    if (u.pathname === '/watch') videoId = u.searchParams.get('v') || '';
                    else if (u.pathname.indexOf('/shorts/') === 0) videoId = u.pathname.split('/')[2] || '';
                    else if (u.pathname.indexOf('/live/') === 0) videoId = u.pathname.split('/')[2] || '';
                    if (/^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
                      var sig = 'yt:' + videoId;
                      if (sig !== lastSig) {
                        lastSig = sig;
                        window.DaftRavePicker.onVideoDetected('youtube', 'https://www.youtube.com/watch?v=' + videoId, videoId);
                      }
                      return;
                    }
                  } else if (host.indexOf('facebook.com') !== -1 || host.indexOf('fb.watch') !== -1) {
                    platform = 'facebook';
                    var p = location.pathname || '';
                    var isFbVideo =
                      /^\/watch\/?$/i.test(p) && /[?&]v=\d+/.test(location.search) ||
                      /^\/reel\/[a-zA-Z0-9_-]{5,}/i.test(p) ||
                      /^\/share\/(?:[vr]\/)?[a-zA-Z0-9_-]{4,}/i.test(p) ||
                      /\/videos\/(?:\d+|[a-zA-Z0-9_-]+)/i.test(p) ||
                      host.indexOf('fb.watch') !== -1;
                    if (isFbVideo) {
                      var fbSig = 'fb:' + href;
                      if (fbSig !== lastSig) {
                        lastSig = fbSig;
                        window.DaftRavePicker.onVideoDetected('facebook', href, '');
                      }
                      return;
                    }
                  } else if (host.indexOf('tiktok.com') !== -1) {
                    var ttMatch = /\/video\/(\d{15,25})/.exec(location.pathname || '');
                    var ttId = ttMatch ? ttMatch[1] : '';
                    if (!ttId) {
                      var anchors = document.querySelectorAll('a[href*="/video/"]');
                      var bestDist = 1e9;
                      var centerY = window.innerHeight / 2;
                      for (var i = 0; i < anchors.length; i++) {
                        var rect = anchors[i].getBoundingClientRect();
                        if (rect.height <= 0) continue;
                        var dist = Math.abs((rect.top + rect.bottom) / 2 - centerY);
                        var m = /\/video\/(\d{15,25})/.exec(anchors[i].getAttribute('href') || '');
                        if (m && dist < bestDist) {
                          bestDist = dist;
                          ttId = m[1];
                        }
                      }
                    }
                    if (ttId) {
                      var ttSig = 'tt:' + ttId;
                      if (ttSig !== lastSig) {
                        lastSig = ttSig;
                        window.DaftRavePicker.onVideoDetected('tiktok', 'https://www.tiktok.com/video/' + ttId, ttId);
                      }
                      return;
                    }
                  }
                  if (lastSig !== '') {
                    lastSig = '';
                    window.DaftRavePicker.onVideoCleared();
                  }
                } catch (e) {}
              }
              window.__daftraveCheckVideo = detect;
              setInterval(detect, 900);
              detect();
            })();
        """.trimIndent()
        webView.evaluateJavascript(js, null)
    }

    private fun confirmSelection() {
        if (detectedUrl.isBlank()) return
        val data = Intent().apply {
            putExtra(EXTRA_RESULT_PLATFORM, detectedPlatform)
            putExtra(EXTRA_RESULT_URL, detectedUrl)
            putExtra(EXTRA_RESULT_VIDEO_ID, detectedVideoId)
        }
        setResult(Activity.RESULT_OK, data)
        finish()
    }

    override fun onDestroy() {
        webView.destroy()
        super.onDestroy()
    }

    inner class PickerJsBridge {
        @JavascriptInterface
        fun onVideoDetected(platform: String, url: String, videoId: String) {
            runOnUiThread {
                detectedPlatform = platform
                detectedUrl = url
                detectedVideoId = videoId
                pickButton.text = when (platform) {
                    "facebook" -> "Poner este video de Facebook"
                    "tiktok" -> "Poner TikTok en sala"
                    else -> "Poner en la sala"
                }
                pickButton.background = GradientDrawable().apply {
                    cornerRadius = dp(24).toFloat()
                    setColor(
                        Color.parseColor(
                            when (platform) {
                                "facebook" -> "#1877F2"
                                "tiktok" -> "#FE2C55"
                                else -> "#1677FF"
                            },
                        ),
                    )
                }
                pickButton.visibility = View.VISIBLE
            }
        }

        @JavascriptInterface
        fun onVideoCleared() {
            runOnUiThread {
                detectedUrl = ""
                detectedVideoId = ""
                pickButton.visibility = View.GONE
            }
        }
    }
}
