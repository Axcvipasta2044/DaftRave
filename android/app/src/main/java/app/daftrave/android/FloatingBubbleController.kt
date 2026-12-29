package app.daftrave.android

import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.provider.Settings
import android.view.Gravity
import android.view.MotionEvent
import android.view.WindowManager
import android.widget.ImageView
import kotlin.math.abs

class FloatingBubbleController(private val context: Context) {

    private val windowManager = context.getSystemService(Context.WINDOW_SERVICE) as WindowManager
    private var bubbleView: ImageView? = null
    private var params: WindowManager.LayoutParams? = null

    fun canDrawOverlays(): Boolean {
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.M || Settings.canDrawOverlays(context)
    }

    @SuppressLint("ClickableViewAccessibility")
    fun show() {
        if (bubbleView != null || !canDrawOverlays()) return

        val density = context.resources.displayMetrics.density
        val sizePx = (56 * density).toInt()
        val padPx = (12 * density).toInt()

        val bg = GradientDrawable().apply {
            shape = GradientDrawable.OVAL
            setColor(Color.parseColor("#0B1018"))
            setStroke((2 * density).toInt(), Color.parseColor("#299DFF"))
        }

        val view = ImageView(context).apply {
            setImageResource(R.drawable.ic_stat_daftrave)
            setColorFilter(Color.parseColor("#299DFF"))
            background = bg
            setPadding(padPx, padPx, padPx, padPx)
            elevation = 12 * density
            contentDescription = "Abrir chat de daftRave"
        }

        val layoutType = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
        } else {
            @Suppress("DEPRECATION")
            WindowManager.LayoutParams.TYPE_PHONE
        }

        val layoutParams = WindowManager.LayoutParams(
            sizePx,
            sizePx,
            layoutType,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
                WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
            PixelFormat.TRANSLUCENT,
        ).apply {
            gravity = Gravity.TOP or Gravity.START
            x = (context.resources.displayMetrics.widthPixels - sizePx - (14 * density).toInt()).coerceAtLeast(0)
            y = (context.resources.displayMetrics.heightPixels / 3).coerceAtLeast(0)
        }

        var initialX = 0
        var initialY = 0
        var touchX = 0f
        var touchY = 0f
        var moved = false

        view.setOnTouchListener { _, event ->
            when (event.action) {
                MotionEvent.ACTION_DOWN -> {
                    initialX = layoutParams.x
                    initialY = layoutParams.y
                    touchX = event.rawX
                    touchY = event.rawY
                    moved = false
                    true
                }
                MotionEvent.ACTION_MOVE -> {
                    val dx = (event.rawX - touchX).toInt()
                    val dy = (event.rawY - touchY).toInt()
                    if (abs(dx) > 6 || abs(dy) > 6) moved = true
                    layoutParams.x = initialX + dx
                    layoutParams.y = initialY + dy
                    try {
                        windowManager.updateViewLayout(view, layoutParams)
                    } catch (_: Exception) {
                        // ignore
                    }
                    true
                }
                MotionEvent.ACTION_UP -> {
                    if (!moved) {
                        val openIntent = Intent(context, MainActivity::class.java).apply {
                            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
                        }
                        context.startActivity(openIntent)
                    }
                    true
                }
                else -> false
            }
        }

        try {
            windowManager.addView(view, layoutParams)
            bubbleView = view
            params = layoutParams
        } catch (_: Exception) {
            bubbleView = null
            params = null
        }
    }

    fun hide() {
        val view = bubbleView ?: return
        try {
            windowManager.removeView(view)
        } catch (_: Exception) {
            // ignore
        }
        bubbleView = null
        params = null
    }
}
