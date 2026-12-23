package com.example.ui

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Context
import android.os.Build
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.webkit.ConsoleMessage
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import com.example.data.ActiveMatch
import com.example.data.BattleStrikeRepository
import com.example.data.CombatEventType
import com.example.data.PlayerProfile
import com.example.ui.theme.ObsidianBg
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject
import java.util.zip.GZIPInputStream
import android.util.Log

private const val GAME_HOST = "battlestrike.local"
private const val GAME_ENTRY_URL = "https://$GAME_HOST/index.html?direct=1"

@SuppressLint("SetJavaScriptEnabled")
@Composable
fun GameWebViewScreen(
    match: ActiveMatch,
    userId: String,
    profile: PlayerProfile,
    repository: BattleStrikeRepository?,
    onExit: (killsDelta: Long, deathsDelta: Long) -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var webViewRef by remember { mutableStateOf<WebView?>(null) }
    var isGameReady by remember { mutableStateOf(false) }
    var hasCreatedPlayerDoc by remember { mutableStateOf(false) }
    var sessionKills by remember { mutableLongStateOf(0L) }
    var sessionDeaths by remember { mutableLongStateOf(0L) }
    val matchStartMillis = remember { System.currentTimeMillis() - 1000L }
    val seenEventIds = remember { mutableSetOf<String>() }

    // Keep immersive full-screen system bars during FPS combat
    DisposableEffect(context) {
        val activity = context.findActivity()
        val window = activity?.window
        val controller = window?.let { WindowCompat.getInsetsController(it, it.decorView) }
        controller?.systemBarsBehavior =
            WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        controller?.hide(WindowInsetsCompat.Type.systemBars())
        onDispose {
            controller?.show(WindowInsetsCompat.Type.systemBars())
        }
    }

    fun sendToJs(payload: JSONObject) {
        val wv = webViewRef ?: return
        val script = "window.__mpReceive && window.__mpReceive(${payload});"
        wv.post { wv.evaluateJavascript(script, null) }
    }

    // Launch match straight into WebView engine once assets finish streaming
    LaunchedEffect(isGameReady, match) {
        if (!isGameReady) return@LaunchedEffect
        val wv = webViewRef ?: return@LaunchedEffect
        val cfg = JSONObject().apply {
            put("lookSens", profile.lookSens)
            put("ctrlScale", profile.ctrlScale)
            put("ctrlOpacity", profile.ctrlOpacity)
            put("gfxLevel", profile.gfxLevel.toInt())
            when (match) {
                is ActiveMatch.Online -> {
                    put("mode", "online")
                    put("id", userId)
                    put("name", profile.callsign)
                    put("roomCode", match.room.code)
                    put("stage", match.room.stage.toInt())
                    put("botFill", match.botFill)
                }
                is ActiveMatch.Solo -> {
                    put("mode", "solo")
                    put("stage", match.stage)
                }
            }
        }
        val jsCall = when (match) {
            is ActiveMatch.Online -> "window.__bsStartOnline && window.__bsStartOnline($cfg);"
            is ActiveMatch.Solo -> "window.__bsStartSolo && window.__bsStartSolo($cfg);"
        }
        wv.post { wv.evaluateJavascript(jsCall, null) }
    }

    // Real-time Firestore PLAYERS listener -> push smooth updates to Three.js engine
    LaunchedEffect(isGameReady, match) {
        val repo = repository ?: return@LaunchedEffect
        if (!isGameReady || match !is ActiveMatch.Online) return@LaunchedEffect
        val roomId = match.room.id
        repo.observePlayers(roomId, userId)
            .catch { error ->
                if (error is CancellationException) throw error
                Log.w("GameMP", "Player stream error", error)
            }
            .collect { players ->
                val arr = JSONArray()
                for (p in players) {
                    val obj = JSONObject().apply {
                        put("id", p.userId)
                        put("name", p.callsign)
                        put("x", p.x)
                        put("y", p.y)
                        put("z", p.z)
                        put("ry", p.ry)
                        put("pitch", p.pitch)
                        put("hp", p.hp.toInt())
                        put("kills", p.kills.toInt())
                        put("deaths", p.deaths.toInt())
                        put("weapon", p.weapon)
                        put("alive", p.alive)
                    }
                    arr.put(obj)
                }
                sendToJs(
                    JSONObject().apply {
                        put("t", "state")
                        put("players", arr)
                    }
                )
            }
    }

    // Real-time Firestore COMBAT EVENTS listener -> tracers, hits, kills
    LaunchedEffect(isGameReady, match) {
        val repo = repository ?: return@LaunchedEffect
        if (!isGameReady || match !is ActiveMatch.Online) return@LaunchedEffect
        val roomId = match.room.id
        repo.observeCombatEvents(roomId, userId)
            .catch { error ->
                if (error is CancellationException) throw error
                Log.w("GameMP", "Event stream error", error)
            }
            .collect { events ->
                val fresh = events
                    .filter { ev ->
                        val t = ev.createdAt?.toDate()?.time ?: System.currentTimeMillis()
                        ev.id.isNotBlank() && t >= matchStartMillis && seenEventIds.add(ev.id)
                    }
                    .sortedBy { it.createdAt?.toDate()?.time ?: 0L }

                for (ev in fresh) {
                    when (CombatEventType.fromWire(ev.eventType)) {
                        CombatEventType.SHOT -> {
                            if (ev.senderId != userId) {
                                sendToJs(
                                    JSONObject().apply {
                                        put("t", "shot")
                                        put("id", ev.senderId)
                                        put("ox", ev.ox)
                                        put("oy", ev.oy)
                                        put("oz", ev.oz)
                                        put("dx", ev.dx)
                                        put("dy", ev.dy)
                                        put("dz", ev.dz)
                                        put("weapon", ev.weapon)
                                    }
                                )
                            }
                        }
                        CombatEventType.HIT -> {
                            sendToJs(
                                JSONObject().apply {
                                    put("t", "hit")
                                    put("by", ev.senderId)
                                    put("byName", ev.senderName)
                                    put("target", ev.targetId.orEmpty())
                                    put("damage", ev.damage.toInt())
                                    put("head", ev.headshot)
                                    put("weapon", ev.weapon)
                                }
                            )
                        }
                        CombatEventType.KILL -> {
                            sendToJs(
                                JSONObject().apply {
                                    put("t", "kill")
                                    put("killerName", ev.targetName ?: ev.senderName)
                                    put("victimName", ev.senderName)
                                    put("head", ev.headshot)
                                }
                            )
                        }
                    }
                }
            }
    }

    // Intercept system back button -> pause match cleanly instead of killing WebView abruptly
    BackHandler {
        val wv = webViewRef
        if (wv != null && isGameReady) {
            wv.post { wv.evaluateJavascript("window.__bsPauseGame && window.__bsPauseGame();", null) }
        } else {
            onExit(sessionKills, sessionDeaths)
        }
    }

    val bridge = remember(match, userId, profile.callsign) {
        BattleStrikeJsBridge(
            context = context.applicationContext,
            scope = scope,
            match = match,
            profile = profile,
            repository = repository,
            onReady = { scope.launch { isGameReady = true } },
            onLeave = {
                scope.launch { onExit(sessionKills, sessionDeaths) }
            },
            onStateUpdate = { x, y, z, ry, pitch, weapon, alive, hp, kills, deaths ->
                sessionKills = kills.toLong()
                sessionDeaths = deaths.toLong()
                val repo = repository
                if (repo != null && match is ActiveMatch.Online) {
                    val isFirst = !hasCreatedPlayerDoc
                    hasCreatedPlayerDoc = true
                    scope.launch {
                        repo.upsertMyPlayerState(
                            roomId = match.room.id,
                            callsign = profile.callsign,
                            x = x,
                            y = y,
                            z = z,
                            ry = ry,
                            pitch = pitch,
                            weapon = weapon,
                            alive = alive,
                            hp = hp.toLong(),
                            kills = kills.toLong(),
                            deaths = deaths.toLong(),
                            isInitialCreate = isFirst,
                        )
                    }
                }
            },
            onPrefChanged = { sens, scale, opacity ->
                val repo = repository
                if (repo != null) {
                    scope.launch {
                        repo.updatePrefs(userId, sens, scale, opacity, profile.gfxLevel)
                    }
                }
            },
        )
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(ObsidianBg)
    ) {
        AndroidView(
            modifier = Modifier.fillMaxSize(),
            factory = { ctx ->
                WebView(ctx).apply {
                    setBackgroundColor(android.graphics.Color.parseColor("#0B0E12"))
                    settings.apply {
                        javaScriptEnabled = true
                        domStorageEnabled = true
                        databaseEnabled = true
                        mediaPlaybackRequiresUserGesture = false
                        cacheMode = WebSettings.LOAD_DEFAULT
                        useWideViewPort = true
                        loadWithOverviewMode = true
                        builtInZoomControls = false
                        displayZoomControls = false
                        setSupportZoom(false)
                        allowFileAccess = false
                        allowContentAccess = false
                    }
                    addJavascriptInterface(bridge, "AndroidMP")
                    webChromeClient = object : WebChromeClient() {
                        override fun onConsoleMessage(msg: ConsoleMessage): Boolean {
                            Log.d("BattleStrikeJS", "${msg.messageLevel()}: ${msg.message()}")
                            return true
                        }
                    }
                    webViewClient = object : WebViewClient() {
                        override fun shouldInterceptRequest(
                            view: WebView?,
                            request: WebResourceRequest?
                        ): WebResourceResponse? {
                            val url = request?.url ?: return null
                            if (url.host != GAME_HOST) return null
                            val relPath = (url.path ?: "/index.html").removePrefix("/").ifEmpty { "index.html" }
                            if (relPath.contains("..")) return null
                            return try {
                                val (stream, mime) = if (relPath.endsWith(".json")) {
                                    val gzStream = try {
                                        GZIPInputStream(ctx.assets.open("game/$relPath.gz"))
                                    } catch (_: Exception) {
                                        ctx.assets.open("game/$relPath")
                                    }
                                    gzStream to "application/json"
                                } else {
                                    val rawStream = ctx.assets.open("game/$relPath")
                                    val m = when {
                                        relPath.endsWith(".html") -> "text/html"
                                        relPath.endsWith(".js") -> "application/javascript"
                                        relPath.endsWith(".css") -> "text/css"
                                        relPath.endsWith(".png") -> "image/png"
                                        relPath.endsWith(".jpg") -> "image/jpeg"
                                        else -> "application/octet-stream"
                                    }
                                    rawStream to m
                                }
                                WebResourceResponse(mime, "UTF-8", stream)
                            } catch (e: Exception) {
                                Log.w("BattleStrikeAsset", "Missing asset: game/$relPath", e)
                                null
                            }
                        }
                    }
                    webViewRef = this
                    loadUrl(GAME_ENTRY_URL)
                }
            },
            onRelease = { wv ->
                wv.removeJavascriptInterface("AndroidMP")
                wv.stopLoading()
                wv.destroy()
                webViewRef = null
            }
        )
    }
}

private class BattleStrikeJsBridge(
    private val context: Context,
    private val scope: CoroutineScope,
    private val match: ActiveMatch,
    private val profile: PlayerProfile,
    private val repository: BattleStrikeRepository?,
    private val onReady: () -> Unit,
    private val onLeave: () -> Unit,
    private val onStateUpdate: (Double, Double, Double, Double, Double, String, Boolean, Int, Int, Int) -> Unit,
    private val onPrefChanged: (Double, Double, Double) -> Unit,
) {
    @JavascriptInterface
    fun onGameReady() {
        onReady()
    }

    @JavascriptInterface
    fun onLeaveMatch() {
        onLeave()
    }

    @JavascriptInterface
    fun sendState(
        x: Double,
        y: Double,
        z: Double,
        ry: Double,
        pitch: Double,
        weapon: String,
        alive: Boolean,
        hp: Int,
        kills: Int,
        deaths: Int,
    ) {
        onStateUpdate(x, y, z, ry, pitch, weapon, alive, hp, kills, deaths)
    }

    @JavascriptInterface
    fun sendShot(
        ox: Double,
        oy: Double,
        oz: Double,
        dx: Double,
        dy: Double,
        dz: Double,
        weapon: String,
    ) {
        val repo = repository ?: return
        if (match !is ActiveMatch.Online) return
        scope.launch {
            repo.sendCombatEvent(
                roomId = match.room.id,
                senderName = profile.callsign,
                eventType = CombatEventType.SHOT,
                weapon = weapon,
                ox = ox, oy = oy, oz = oz,
                dx = dx, dy = dy, dz = dz,
            )
        }
    }

    @JavascriptInterface
    fun sendHit(
        targetId: String,
        damage: Int,
        head: Boolean,
        weapon: String,
    ) {
        val repo = repository ?: return
        if (match !is ActiveMatch.Online || targetId.isBlank()) return
        scope.launch {
            repo.sendCombatEvent(
                roomId = match.room.id,
                senderName = profile.callsign,
                eventType = CombatEventType.HIT,
                targetId = targetId,
                weapon = weapon,
                headshot = head,
                damage = damage.toLong().coerceIn(0L, 100L),
            )
        }
    }

    @JavascriptInterface
    fun sendKill(
        killerId: String,
        killerName: String,
        head: Boolean,
    ) {
        val repo = repository ?: return
        if (match !is ActiveMatch.Online) return
        scope.launch {
            repo.sendCombatEvent(
                roomId = match.room.id,
                senderName = profile.callsign,
                eventType = CombatEventType.KILL,
                targetId = killerId.takeIf { it.isNotBlank() },
                targetName = killerName.takeIf { it.isNotBlank() },
                headshot = head,
            )
        }
    }

    @JavascriptInterface
    fun onPrefChange(lookSens: Double, ctrlScale: Double, ctrlOpacity: Double) {
        onPrefChanged(lookSens, ctrlScale, ctrlOpacity)
    }

    @JavascriptInterface
    fun vibrate(durationMs: Int) {
        try {
            val ms = durationMs.coerceIn(5, 300).toLong()
            val vibrator = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                val vm = context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager
                vm?.defaultVibrator
            } else {
                @Suppress("DEPRECATION")
                context.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                vibrator?.vibrate(VibrationEffect.createOneShot(ms, VibrationEffect.DEFAULT_AMPLITUDE))
            } else {
                @Suppress("DEPRECATION")
                vibrator?.vibrate(ms)
            }
        } catch (_: Exception) {
        }
    }
}
