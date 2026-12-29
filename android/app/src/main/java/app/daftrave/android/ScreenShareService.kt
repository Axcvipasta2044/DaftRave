package app.daftrave.android

import android.app.Activity
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.media.projection.MediaProjection
import android.os.Build
import android.os.IBinder
import android.util.DisplayMetrics
import android.view.WindowManager
import androidx.core.app.NotificationCompat
import org.json.JSONObject
import org.webrtc.DataChannel
import org.webrtc.DefaultVideoDecoderFactory
import org.webrtc.DefaultVideoEncoderFactory
import org.webrtc.EglBase
import org.webrtc.IceCandidate
import org.webrtc.MediaConstraints
import org.webrtc.MediaStream
import org.webrtc.PeerConnection
import org.webrtc.PeerConnectionFactory
import org.webrtc.RtpReceiver
import org.webrtc.ScreenCapturerAndroid
import org.webrtc.SdpObserver
import org.webrtc.SessionDescription
import org.webrtc.SoftwareVideoDecoderFactory
import org.webrtc.SoftwareVideoEncoderFactory
import org.webrtc.SurfaceTextureHelper
import org.webrtc.VideoCapturer
import org.webrtc.VideoSource
import org.webrtc.VideoTrack
import java.util.concurrent.ConcurrentHashMap

class ScreenShareService : Service() {

    companion object {
        const val ACTION_START = "app.daftrave.android.ACTION_START"
        const val ACTION_STOP = "app.daftrave.android.ACTION_STOP"
        const val EXTRA_RESULT_CODE = "result_code"
        const val EXTRA_DATA = "result_data"

        private const val CHANNEL_ID = "daftrave_screen_share"
        private const val NOTIFICATION_ID = 4102

        @Volatile
        private var webrtcInitialized = false

        @Volatile
        var instance: ScreenShareService? = null
            private set

        @Volatile
        var onEvent: ((JSONObject) -> Unit)? = null

        private fun emit(event: JSONObject) {
            onEvent?.invoke(event)
        }
    }

    private var eglBase: EglBase? = null
    private var peerConnectionFactory: PeerConnectionFactory? = null
    private var surfaceTextureHelper: SurfaceTextureHelper? = null
    private var videoCapturer: VideoCapturer? = null
    private var videoSource: VideoSource? = null
    private var videoTrack: VideoTrack? = null
    private var isCapturing = false
    private var bubbleController: FloatingBubbleController? = null

    private val viewerPeers = ConcurrentHashMap<String, PeerConnection>()
    private val pendingIce = ConcurrentHashMap<String, MutableList<IceCandidate>>()

    private var iceServers: MutableList<PeerConnection.IceServer> = mutableListOf(
        PeerConnection.IceServer.builder("stun:stun.l.google.com:19302").createIceServer(),
        PeerConnection.IceServer.builder("stun:stun1.l.google.com:19302").createIceServer(),
        PeerConnection.IceServer.builder("stun:stun2.l.google.com:19302").createIceServer(),
        PeerConnection.IceServer.builder("stun:stun.cloudflare.com:3478").createIceServer(),
    )

    fun setIceServersFromJson(json: String) {
        try {
            val array = org.json.JSONArray(json)
            val parsed = mutableListOf<PeerConnection.IceServer>()
            for (i in 0 until array.length()) {
                val obj = array.optJSONObject(i) ?: continue
                val urlsRaw = obj.opt("urls")
                val urlList = mutableListOf<String>()
                when (urlsRaw) {
                    is String -> if (urlsRaw.isNotBlank()) urlList.add(urlsRaw)
                    is org.json.JSONArray -> {
                        for (j in 0 until urlsRaw.length()) {
                            val u = urlsRaw.optString(j)
                            if (u.isNotBlank()) urlList.add(u)
                        }
                    }
                }
                if (urlList.isEmpty()) continue
                val builder = PeerConnection.IceServer.builder(urlList)
                val user = obj.optString("username")
                val cred = obj.optString("credential")
                if (user.isNotBlank()) builder.setUsername(user)
                if (cred.isNotBlank()) builder.setPassword(cred)
                parsed.add(builder.createIceServer())
            }
            if (parsed.isNotEmpty()) {
                iceServers = parsed
            }
        } catch (_: Exception) {
            // keep defaults
        }
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        instance = this
        bubbleController = FloatingBubbleController(this)
        createNotificationChannel()
    }

    fun showBubble() {
        if (isCapturing) {
            bubbleController?.show()
        }
    }

    fun hideBubble() {
        bubbleController?.hide()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_STOP -> {
                stopCaptureAndFinish()
                return START_NOT_STICKY
            }
            ACTION_START -> {
                val resultCode = intent.getIntExtra(EXTRA_RESULT_CODE, Activity.RESULT_CANCELED)
                @Suppress("DEPRECATION")
                val data = intent.getParcelableExtra<Intent>(EXTRA_DATA)
                if (resultCode != Activity.RESULT_OK || data == null) {
                    emit(JSONObject().put("type", "error").put("message", "Permiso de pantalla cancelado."))
                    stopSelf()
                    return START_NOT_STICKY
                }
                startForegroundCompat()
                startScreenCapture(data)
            }
        }
        return START_NOT_STICKY
    }

    private fun startForegroundCompat() {
        val stopIntent = Intent(this, ScreenShareService::class.java).apply { action = ACTION_STOP }
        val stopPending = PendingIntent.getService(
            this,
            0,
            stopIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

        val openIntent = Intent(this, MainActivity::class.java)
        val openPending = PendingIntent.getActivity(
            this,
            1,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

        val notification: Notification = NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle("daftRave está compartiendo pantalla")
            .setContentText("Tus amigos están viendo tu pantalla en vivo.")
            .setSmallIcon(R.drawable.ic_stat_daftrave)
            .setOngoing(true)
            .setContentIntent(openPending)
            .addAction(android.R.drawable.ic_menu_close_clear_cancel, "Detener", stopPending)
            .build()

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(
                NOTIFICATION_ID,
                notification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION,
            )
        } else {
            startForeground(NOTIFICATION_ID, notification)
        }
    }

    private fun startScreenCapture(projectionData: Intent) {
        if (isCapturing) return
        try {
            val egl = EglBase.create()
            eglBase = egl

            if (!webrtcInitialized) {
                PeerConnectionFactory.initialize(
                    PeerConnectionFactory.InitializationOptions.builder(applicationContext)
                        .setEnableInternalTracer(false)
                        .createInitializationOptions(),
                )
                webrtcInitialized = true
            }

            // Use software VP8 encoder directly for guaranteed non-black frames across Android chipsets & browsers.
            val factory = PeerConnectionFactory.builder()
                .setVideoEncoderFactory(SoftwareVideoEncoderFactory())
                .setVideoDecoderFactory(SoftwareVideoDecoderFactory())
                .createPeerConnectionFactory()
            peerConnectionFactory = factory

            val capturer = ScreenCapturerAndroid(
                projectionData,
                object : MediaProjection.Callback() {
                    override fun onStop() {
                        stopCaptureAndFinish()
                    }
                },
            )
            videoCapturer = capturer

            val source = factory.createVideoSource(true)
            videoSource = source

            val helper = SurfaceTextureHelper.create("DaftRaveScreenThread", egl.eglBaseContext)
            surfaceTextureHelper = helper
            capturer.initialize(helper, applicationContext, source.capturerObserver)

            val (width, height) = getScaledCaptureSize()
            source.adaptOutputFormat(width, height, 30)
            capturer.startCapture(width, height, 30)

            val track = factory.createVideoTrack("daftrave_screen_v0", source)
            track.setEnabled(true)
            videoTrack = track

            isCapturing = true
            emit(JSONObject().put("type", "started"))
        } catch (e: Exception) {
            emit(
                JSONObject()
                    .put("type", "error")
                    .put("message", e.message ?: "No se pudo iniciar la captura de pantalla."),
            )
            stopCaptureAndFinish()
        }
    }

    private fun getScaledCaptureSize(): Pair<Int, Int> {
        val wm = getSystemService(Context.WINDOW_SERVICE) as WindowManager
        val metrics = DisplayMetrics()
        @Suppress("DEPRECATION")
        wm.defaultDisplay.getRealMetrics(metrics)
        val rawW = metrics.widthPixels.coerceAtLeast(720)
        val rawH = metrics.heightPixels.coerceAtLeast(720)
        val maxSide = 1280.0
        val scale = (maxSide / maxOf(rawW, rawH)).coerceAtMost(1.0)
        val w = ((rawW * scale).toInt() / 2) * 2
        val h = ((rawH * scale).toInt() / 2) * 2
        return Pair(w.coerceAtLeast(360), h.coerceAtLeast(360))
    }

    fun addViewer(viewerId: String) {
        val factory = peerConnectionFactory ?: return
        val track = videoTrack ?: return
        if (!isCapturing || viewerId.isBlank()) return

        removeViewer(viewerId)

        val rtcConfig = PeerConnection.RTCConfiguration(iceServers).apply {
            sdpSemantics = PeerConnection.SdpSemantics.UNIFIED_PLAN
        }

        val pc = factory.createPeerConnection(
            rtcConfig,
            object : PeerConnection.Observer {
                override fun onIceCandidate(candidate: IceCandidate?) {
                    if (candidate == null) return
                    val payload = JSONObject()
                        .put("candidate", candidate.sdp)
                        .put("sdpMid", candidate.sdpMid)
                        .put("sdpMLineIndex", candidate.sdpMLineIndex)
                    emit(
                        JSONObject()
                            .put("type", "ice")
                            .put("targetId", viewerId)
                            .put("candidate", payload),
                    )
                }

                override fun onConnectionChange(newState: PeerConnection.PeerConnectionState?) {
                    if (newState == PeerConnection.PeerConnectionState.FAILED) {
                        // Try ICE restart before dropping viewer (helps on 4G handoffs).
                        try {
                            viewerPeers[viewerId]?.restartIce()
                        } catch (_: Exception) {
                            // ignore
                        }
                        emit(
                            JSONObject()
                                .put("type", "error")
                                .put(
                                    "message",
                                    "La red móvil está inestable; reintentando video… (agrega TURN en Vercel para 4G/5G estable).",
                                ),
                        )
                    } else if (newState == PeerConnection.PeerConnectionState.CLOSED) {
                        removeViewer(viewerId)
                    }
                }

                override fun onSignalingChange(p0: PeerConnection.SignalingState?) {}
                override fun onIceConnectionChange(p0: PeerConnection.IceConnectionState?) {}
                override fun onIceConnectionReceivingChange(p0: Boolean) {}
                override fun onIceGatheringChange(p0: PeerConnection.IceGatheringState?) {}
                override fun onIceCandidatesRemoved(p0: Array<out IceCandidate>?) {}
                override fun onAddStream(p0: MediaStream?) {}
                override fun onRemoveStream(p0: MediaStream?) {}
                override fun onDataChannel(p0: DataChannel?) {}
                override fun onRenegotiationNeeded() {}
                override fun onAddTrack(p0: RtpReceiver?, p1: Array<out MediaStream>?) {}
            },
        ) ?: return

        pc.addTrack(track, listOf("daftrave_screen_stream"))
        viewerPeers[viewerId] = pc
        emitViewerCount()

        val constraints = MediaConstraints().apply {
            mandatory.add(MediaConstraints.KeyValuePair("OfferToReceiveAudio", "false"))
            mandatory.add(MediaConstraints.KeyValuePair("OfferToReceiveVideo", "false"))
        }

        pc.createOffer(
            object : SdpObserver {
                override fun onCreateSuccess(sdp: SessionDescription?) {
                    if (sdp == null) return
                    pc.setLocalDescription(
                        object : SdpObserver {
                            override fun onSetSuccess() {
                                val sdpJson = JSONObject()
                                    .put("type", "offer")
                                    .put("sdp", sdp.description)
                                emit(
                                    JSONObject()
                                        .put("type", "offer")
                                        .put("targetId", viewerId)
                                        .put("sdp", sdpJson),
                                )
                            }

                            override fun onCreateSuccess(p0: SessionDescription?) {}
                            override fun onCreateFailure(p0: String?) {}
                            override fun onSetFailure(p0: String?) {}
                        },
                        sdp,
                    )
                }

                override fun onSetSuccess() {}
                override fun onCreateFailure(p0: String?) {
                    removeViewer(viewerId)
                }

                override fun onSetFailure(p0: String?) {}
            },
            constraints,
        )
    }

    fun handleAnswer(viewerId: String, sdpJson: String) {
        val pc = viewerPeers[viewerId] ?: return
        try {
            val obj = JSONObject(sdpJson)
            val sdpText = obj.optString("sdp")
            if (sdpText.isBlank()) return
            val answer = SessionDescription(SessionDescription.Type.ANSWER, sdpText)
            pc.setRemoteDescription(
                object : SdpObserver {
                    override fun onSetSuccess() {
                        val queued = pendingIce.remove(viewerId) ?: return
                        for (candidate in queued) {
                            pc.addIceCandidate(candidate)
                        }
                    }

                    override fun onCreateSuccess(p0: SessionDescription?) {}
                    override fun onCreateFailure(p0: String?) {}
                    override fun onSetFailure(p0: String?) {}
                },
                answer,
            )
        } catch (_: Exception) {
            // ignore malformed SDP
        }
    }

    fun handleIce(viewerId: String, candidateJson: String) {
        val pc = viewerPeers[viewerId] ?: return
        try {
            val obj = JSONObject(candidateJson)
            val candidate = IceCandidate(
                obj.optString("sdpMid"),
                obj.optInt("sdpMLineIndex", 0),
                obj.optString("candidate"),
            )
            if (pc.remoteDescription != null) {
                pc.addIceCandidate(candidate)
            } else {
                val list = pendingIce.getOrPut(viewerId) { mutableListOf() }
                if (list.size < 40) list.add(candidate)
            }
        } catch (_: Exception) {
            // ignore malformed ICE
        }
    }

    fun removeViewer(viewerId: String) {
        pendingIce.remove(viewerId)
        val pc = viewerPeers.remove(viewerId)
        if (pc != null) {
            try {
                pc.close()
            } catch (_: Exception) {
                // ignore
            }
            emitViewerCount()
        }
    }

    private fun emitViewerCount() {
        emit(JSONObject().put("type", "viewerCount").put("count", viewerPeers.size))
    }

    private fun stopCaptureAndFinish() {
        if (!isCapturing && peerConnectionFactory == null) {
            stopSelf()
            return
        }
        isCapturing = false

        for (pc in viewerPeers.values) {
            try {
                pc.close()
            } catch (_: Exception) {
                // ignore
            }
        }
        viewerPeers.clear()
        pendingIce.clear()

        try {
            videoCapturer?.stopCapture()
        } catch (_: Exception) {
            // ignore
        }
        try {
            videoCapturer?.dispose()
        } catch (_: Exception) {
            // ignore
        }
        videoCapturer = null

        try {
            videoTrack?.dispose()
        } catch (_: Exception) {
            // ignore
        }
        videoTrack = null

        try {
            videoSource?.dispose()
        } catch (_: Exception) {
            // ignore
        }
        videoSource = null

        try {
            surfaceTextureHelper?.dispose()
        } catch (_: Exception) {
            // ignore
        }
        surfaceTextureHelper = null

        try {
            peerConnectionFactory?.dispose()
        } catch (_: Exception) {
            // ignore
        }
        peerConnectionFactory = null

        try {
            eglBase?.release()
        } catch (_: Exception) {
            // ignore
        }
        eglBase = null

        emit(JSONObject().put("type", "stopped"))
        bubbleController?.hide()
        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    override fun onDestroy() {
        if (isCapturing) {
            stopCaptureAndFinish()
        }
        if (instance === this) {
            instance = null
        }
        super.onDestroy()
    }

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                CHANNEL_ID,
                "Pantalla compartida",
                NotificationManager.IMPORTANCE_LOW,
            )
            val manager = getSystemService(NotificationManager::class.java)
            manager.createNotificationChannel(channel)
        }
    }
}
