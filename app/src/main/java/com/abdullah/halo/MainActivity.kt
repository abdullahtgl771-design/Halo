package com.abdullah.halo
import android.app.*
import android.content.*
import android.os.*
import android.service.notification.*
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.*
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.draw.*
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.*
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.platform.*
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.*
import androidx.core.view.WindowCompat
import kotlinx.coroutines.*
import java.io.File
import kotlin.math.*

val SOS = "10101" + "000" + "11101110111" + "000" + "10101" + "0000000"
val MODES = listOf("Solid", "Breath", "Heartbeat", "Blink", "Strobe", "SOS", "Candle")
val CY = Color(0xFF7CF4FF); val VI = Color(0xFFB58CFF); val PK = Color(0xFFFF6BB5)

object H {
    lateinit var p: SharedPreferences
    var node by mutableStateOf(""); var max by mutableIntStateOf(1); var mode by mutableIntStateOf(0)
    var speed by mutableFloatStateOf(1f); var lo by mutableFloatStateOf(0f); var hi by mutableFloatStateOf(1f)
    var off by mutableIntStateOf(0); var notif by mutableStateOf(false); var boot by mutableStateOf(false)
    var blurOn by mutableStateOf(true); var on by mutableStateOf(false); var root by mutableStateOf("checking…")
    fun load(c: Context) {
        p = c.getSharedPreferences("h", 0); node = p.getString("n", "") ?: ""; max = p.getInt("m", 1); mode = p.getInt("md", 0)
        speed = p.getFloat("sp", 1f); lo = p.getFloat("lo", 0f); hi = p.getFloat("hi", 1f); off = p.getInt("off", 0)
        notif = p.getBoolean("nt", false); boot = p.getBoolean("bt", false); blurOn = p.getBoolean("bl", true)
    }
    fun save() { p.edit().putString("n", node).putInt("m", max).putInt("md", mode).putFloat("sp", speed).putFloat("lo", lo)
        .putFloat("hi", hi).putInt("off", off).putBoolean("nt", notif).putBoolean("bt", boot).putBoolean("bl", blurOn).apply() }
    private val sh by lazy { Runtime.getRuntime().exec("su") }
    fun run(c: String) = try { sh.outputStream.apply { write((c + "\n").toByteArray()); flush() } } catch (e: Exception) {}
    fun sh1(c: String) = try { val q = Runtime.getRuntime().exec(arrayOf("su", "-c", c)); q.inputStream.bufferedReader().readText().also { q.waitFor() } } catch (e: Exception) { "" }
    fun scan(): List<String> {
        var l = sh1("ls -d /sys/class/leds/*").lines().filter { it.startsWith("/sys") }
        if (l.isEmpty()) l = File("/sys/class/leds").list()?.map { "/sys/class/leds/$it" } ?: listOf()
        return l
    }
    fun deep() = sh1("find /sys/class /sys/devices -maxdepth 5 \\( -iname '*halo*' -o -iname '*breath*' -o -iname '*aw2*' -o -iname '*led*' \\) 2>/dev/null | head -60").lines().filter { it.startsWith("/sys") }
    fun pick(x: String) { val d = x.removeSuffix("/brightness"); node = d; max = sh1("cat $d/max_brightness").trim().toIntOrNull() ?: 1; lo = 0f; hi = 1f; save() }
    fun blink() { repeat(3) { run("echo $max > $node/brightness"); Thread.sleep(200); run("echo 0 > $node/brightness"); Thread.sleep(200) } }
    fun toggle(c: Context) { val i = Intent(c, HaloService::class.java); if (!on) { on = true; c.startForegroundService(i) } else { on = false; c.stopService(i) } }
    fun frame(t: Long): Float {
        val s = speed; val x = t / 1000f * s
        return when (mode) {
            1 -> (sin(x * 3f - 1.57f) + 1f) / 2f
            2 -> { val q = x % 1f; (exp(-((q - .1f) * 18f).pow(2)) + .7f * exp(-((q - .3f) * 18f).pow(2))).coerceAtMost(1f) }
            3 -> if ((x * 2).toInt() % 2 == 0) 1f else 0f
            4 -> if ((x * 10).toInt() % 2 == 0) 1f else 0f
            5 -> if (SOS[((t * s / 150f).toInt()) % SOS.length] == '1') 1f else 0f
            6 -> ((sin(x * 7f) + sin(x * 13f + 1f) + sin(x * 29f)) / 6f + .5f).coerceIn(0f, 1f)
            else -> 1f
        }
    }
}

class HaloService : Service() {
    private var job: Job? = null
    override fun onBind(i: Intent?) = null
    override fun onStartCommand(i: Intent?, f: Int, s: Int): Int {
        getSystemService(NotificationManager::class.java).createNotificationChannel(NotificationChannel("h", "Halo", NotificationManager.IMPORTANCE_LOW))
        startForeground(1, Notification.Builder(this, "h").setSmallIcon(android.R.drawable.ic_dialog_info).setContentTitle("Halo active").build())
        job?.cancel()
        job = CoroutineScope(Dispatchers.IO).launch {
            H.run("echo none > ${H.node}/trigger 2>/dev/null")
            val t0 = SystemClock.elapsedRealtime(); var last = -1; var lt = 0L
            while (isActive) {
                val t = SystemClock.elapsedRealtime() - t0
                if (H.off > 0 && t > H.off * 60000L) { H.on = false; stopSelf(); break }
                val v = ((H.lo + H.frame(t) * (H.hi - H.lo)) * H.max).roundToInt().coerceIn(0, H.max)
                if (v != last || t - lt > 300) { H.run("echo $v > ${H.node}/brightness"); last = v; lt = t }
                delay(if (H.mode == 0) 100L else 25L)
            }
        }
        return START_STICKY
    }
    override fun onDestroy() { job?.cancel(); H.run("echo 0 > ${H.node}/brightness"); H.on = false; super.onDestroy() }
}

class NL : NotificationListenerService() {
    override fun onCreate() { super.onCreate(); H.load(this) }
    override fun onNotificationPosted(s: StatusBarNotification) {
        if (!H.notif || H.on || H.node.isEmpty() || s.isOngoing || s.packageName == packageName) return
        CoroutineScope(Dispatchers.IO).launch { H.blink() }
    }
}

class BootRcv : BroadcastReceiver() {
    override fun onReceive(c: Context, i: Intent) { H.load(c); if (H.boot && H.node.isNotEmpty()) { H.on = true; c.startForegroundService(Intent(c, HaloService::class.java)) } }
}

class MainActivity : ComponentActivity() {
    override fun onCreate(b: Bundle?) {
        super.onCreate(b); WindowCompat.setDecorFitsSystemWindows(window, false); H.load(this)
        if (Build.VERSION.SDK_INT >= 33) requestPermissions(arrayOf("android.permission.POST_NOTIFICATIONS"), 1)
        setContent { MaterialTheme(darkColorScheme()) { App() } }
    }
}

val LT = staticCompositionLocalOf<MutableFloatState> { error("T") }

@Composable fun Aurora() {
    val cfg = LocalConfiguration.current; val T = LT.current
    Box(Modifier.wrapContentSize(Alignment.TopStart, true)) {
        Canvas(Modifier.size(cfg.screenWidthDp.dp, cfg.screenHeightDp.dp)) {
            drawRect(Color(0xFF04050D)); val w = size.width; val h = size.height; val t = T.floatValue * .25f
            fun b(x: Float, y: Float, r: Float, c: Color) = drawCircle(Brush.radialGradient(listOf(c, Color.Transparent), Offset(x, y), r), r, Offset(x, y))
            b(w * (.2f + .15f * sin(t)), h * (.2f + .1f * cos(t * 1.3f)), w * .75f, Color(0xAA6A5CFF))
            b(w * (.85f + .1f * cos(t * .8f)), h * (.45f + .12f * sin(t)), w * .7f, Color(0x9900E5FF))
            b(w * (.3f + .2f * sin(t * .7f)), h * (.85f + .08f * cos(t)), w * .8f, Color(0x99FF3DA5))
        }
    }
}

@Composable fun Glass(m: Modifier = Modifier, c: @Composable ColumnScope.() -> Unit) {
    val s = RoundedCornerShape(32.dp); var pos by remember { mutableStateOf(IntOffset.Zero) }
    Box(m.clip(s).onGloballyPositioned { val o = it.positionInRoot(); pos = IntOffset(o.x.toInt(), o.y.toInt()) }) {
        if (H.blurOn) Box(Modifier.matchParentSize().clipToBounds()) {
            Box(Modifier.wrapContentSize(Alignment.TopStart, true).offset { IntOffset(-pos.x, -pos.y) }.blur(30.dp)) { Aurora() }
        }
        Box(Modifier.matchParentSize().background(Brush.linearGradient(listOf(Color(0x38FFFFFF), Color(0x0AFFFFFF), Color(0x1EFFFFFF))))
            .border(1.dp, Brush.linearGradient(listOf(Color(0xCCFFFFFF), Color(0x10FFFFFF), Color(0x66FFFFFF))), s))
        Column(Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(10.dp), content = c)
    }
}

@Composable fun L(s: String) = Text(s, color = Color(0xB3FFFFFF), fontSize = 13.sp)
@Composable fun Chip(s: String, sel: Boolean, f: () -> Unit) {
    val sh = RoundedCornerShape(50)
    Text(s, color = if (sel) Color.Black else Color.White, fontSize = 14.sp, modifier = Modifier.clip(sh)
        .background(if (sel) Brush.linearGradient(listOf(CY, VI)) else SolidColor(Color(0x22FFFFFF))).border(1.dp, Color(0x33FFFFFF), sh)
        .clickable(onClick = f).padding(horizontal = 16.dp, vertical = 9.dp))
}
@Composable fun Sw(t: String, v: Boolean, f: (Boolean) -> Unit) = Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
    Text(t, color = Color.White, modifier = Modifier.weight(1f))
    Switch(v, { f(it); H.save() }, colors = SwitchDefaults.colors(checkedTrackColor = CY, checkedThumbColor = Color.White,
        uncheckedTrackColor = Color(0x22FFFFFF), uncheckedThumbColor = Color(0x99FFFFFF), uncheckedBorderColor = Color(0x33FFFFFF)))
}
@Composable fun Sl(v: Float, r: ClosedFloatingPointRange<Float>, f: (Float) -> Unit) = Slider(v, { f(it); H.save() }, valueRange = r,
    colors = SliderDefaults.colors(thumbColor = Color.White, activeTrackColor = CY, inactiveTrackColor = Color(0x33FFFFFF)))

@Composable fun App() {
    val ctx = LocalContext.current; val sc = rememberCoroutineScope(); val T = remember { mutableFloatStateOf(0f) }
    var nodes by remember { mutableStateOf(listOf<String>()) }; var custom by remember { mutableStateOf("") }
    LaunchedEffect(Unit) { while (true) withFrameNanos { T.floatValue = (it / 1_000_000L) / 1000f } }
    fun rescan() = sc.launch(Dispatchers.IO) { H.root = if (H.sh1("id").contains("uid=0")) "ROOT OK" else "NO ROOT"; nodes = H.scan() }
    LaunchedEffect(Unit) { rescan() }
    CompositionLocalProvider(LT provides T) {
        Box(Modifier.fillMaxSize().clipToBounds()) {
            Aurora()
            Column(Modifier.fillMaxSize().statusBarsPadding().verticalScroll(rememberScrollState()).padding(horizontal = 18.dp, vertical = 12.dp),
                verticalArrangement = Arrangement.spacedBy(14.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("HALO", color = Color.White, fontSize = 32.sp, fontWeight = FontWeight.Thin, letterSpacing = 8.sp, modifier = Modifier.weight(1f))
                    Chip(H.root, H.root == "ROOT OK") { rescan() }
                }
                Glass(Modifier.fillMaxWidth()) {
                    Box(Modifier.align(Alignment.CenterHorizontally).size(180.dp).clip(CircleShape).clickable(enabled = H.node.isNotEmpty()) { H.toggle(ctx) }, contentAlignment = Alignment.Center) {
                        Canvas(Modifier.fillMaxSize()) {
                            val r = size.minDimension / 2; val g = if (H.on) .55f + .25f * sin(T.floatValue * 3f) else .12f
                            drawCircle(Brush.radialGradient(listOf(CY.copy(alpha = g), Color.Transparent), center, r), r)
                            drawCircle(Brush.sweepGradient(listOf(CY, VI, PK, CY), center), r * .72f, alpha = if (H.on) 1f else .3f, style = Stroke(10f))
                        }
                        Text(if (H.node.isEmpty()) "PICK\nNODE" else if (H.on) "ON" else "OFF", color = Color.White, fontSize = 20.sp, fontWeight = FontWeight.Light)
                    }
                    L("Max level  ${(H.hi * H.max).roundToInt()} / ${H.max}"); Sl(H.hi, 0f..1f) { H.hi = it; if (H.lo > it) H.lo = it }
                    L("Min level  ${(H.lo * H.max).roundToInt()} / ${H.max}"); Sl(H.lo, 0f..1f) { H.lo = it; if (H.hi < it) H.hi = it }
                }
                Glass(Modifier.fillMaxWidth()) {
                    L("EFFECT")
                    Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) { MODES.forEachIndexed { i, n -> Chip(n, H.mode == i) { H.mode = i; H.save() } } }
                    L("Speed  ${"%.1f".format(H.speed)}x"); Sl(H.speed, .2f..4f) { H.speed = it }
                }
                Glass(Modifier.fillMaxWidth()) {
                    L("OPTIONS")
                    Sw("Notification blink", H.notif) { H.notif = it; if (it) ctx.startActivity(Intent("android.settings.ACTION_NOTIFICATION_LISTENER_SETTINGS").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
                    Sw("Start on boot", H.boot) { H.boot = it }
                    Sw("Glass backdrop blur", H.blurOn) { H.blurOn = it }
                    L("AUTO OFF")
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.horizontalScroll(rememberScrollState())) {
                        listOf(0, 5, 15, 30, 60).forEach { m -> Chip(if (m == 0) "Never" else "${m}m", H.off == m) { H.off = m; H.save() } }
                    }
                }
                Glass(Modifier.fillMaxWidth()) {
                    L("DEVICE  •  ${if (H.node.isEmpty()) "no node" else H.node}")
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Chip("Scan", false) { rescan() }
                        Chip("Deep scan", false) { sc.launch(Dispatchers.IO) { nodes = H.deep() } }
                        Chip("Test", false) { sc.launch(Dispatchers.IO) { H.blink() } }
                    }
                    Column(Modifier.heightIn(max = 240.dp).verticalScroll(rememberScrollState())) {
                        if (nodes.isEmpty()) L("Kisu paini. Root grant kor, tarpor Scan/Deep scan.")
                        nodes.forEach { n ->
                            Text(n, color = Color.White, fontSize = 12.sp, modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp))
                                .background(if (n.removeSuffix("/brightness") == H.node) Color(0x44FFFFFF) else Color.Transparent)
                                .clickable { sc.launch(Dispatchers.IO) { H.pick(n) } }.padding(10.dp))
                        }
                    }
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        BasicTextField(custom, { custom = it }, textStyle = TextStyle(color = Color.White, fontSize = 13.sp), cursorBrush = SolidColor(Color.White),
                            modifier = Modifier.weight(1f).clip(RoundedCornerShape(14.dp)).background(Color(0x22FFFFFF)).padding(12.dp),
                            decorationBox = { inner -> Box { if (custom.isEmpty()) Text("/sys/class/leds/xxx", color = Color(0x66FFFFFF), fontSize = 13.sp); inner() } })
                        Chip("Use", false) { if (custom.isNotBlank()) sc.launch(Dispatchers.IO) { H.pick(custom.trim()) } }
                    }
                }
                Spacer(Modifier.navigationBarsPadding().height(16.dp))
            }
        }
    }
}
