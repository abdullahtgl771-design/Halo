package com.abdullah.halo
import android.app.*
import android.content.*
import android.os.*
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.*
import androidx.compose.foundation.shape.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.draw.*
import androidx.compose.ui.graphics.*
import androidx.compose.ui.unit.*
import kotlinx.coroutines.*

object H {
    var node = ""; var lvl = 1; var max = 1
    private val sh by lazy { Runtime.getRuntime().exec("su") }
    fun run(c: String) = try { sh.outputStream.apply { write((c + "\n").toByteArray()); flush() } } catch (e: Exception) {}
    fun write(v: Int = lvl) { if (node.isNotEmpty()) run("echo none > /sys/class/leds/$node/trigger 2>/dev/null; echo $v > /sys/class/leds/$node/brightness") }
    fun sh1(c: String) = try { val p = Runtime.getRuntime().exec(arrayOf("su", "-c", c)); p.inputStream.bufferedReader().readText().also { p.waitFor() } } catch (e: Exception) { "" }
    fun scan() = sh1("ls /sys/class/leds").lines().filter { it.isNotBlank() }
    fun maxOf(n: String) = sh1("cat /sys/class/leds/$n/max_brightness").trim().toIntOrNull() ?: 1
}

class HaloService : Service() {
    private var job: Job? = null
    override fun onBind(i: Intent?) = null
    override fun onStartCommand(i: Intent?, f: Int, s: Int): Int {
        val nm = getSystemService(NotificationManager::class.java)
        nm.createNotificationChannel(NotificationChannel("h", "Halo", NotificationManager.IMPORTANCE_LOW))
        startForeground(1, Notification.Builder(this, "h").setSmallIcon(android.R.drawable.ic_dialog_info).setContentTitle("Halo active").build())
        job?.cancel()
        job = CoroutineScope(Dispatchers.IO).launch { while (isActive) { H.write(); delay(300) } }
        return START_STICKY
    }
    override fun onDestroy() { job?.cancel(); H.write(0); super.onDestroy() }
}

class MainActivity : ComponentActivity() {
    override fun onCreate(b: Bundle?) {
        super.onCreate(b)
        val p = getSharedPreferences("h", 0)
        H.node = p.getString("n", "") ?: ""; H.lvl = p.getInt("l", 1); H.max = p.getInt("m", 1)
        if (Build.VERSION.SDK_INT >= 33) requestPermissions(arrayOf("android.permission.POST_NOTIFICATIONS"), 1)
        setContent { MaterialTheme(darkColorScheme()) { App(this, p) } }
    }
}

@Composable fun Glass(m: Modifier = Modifier, c: @Composable ColumnScope.() -> Unit) {
    val s = RoundedCornerShape(28.dp)
    Column(m.clip(s).background(Brush.verticalGradient(listOf(Color(0x33FFFFFF), Color(0x0FFFFFFF))))
        .border(1.dp, Brush.verticalGradient(listOf(Color(0x99FFFFFF), Color(0x10FFFFFF))), s).padding(20.dp), content = c)
}

@Composable fun App(ctx: Context, p: SharedPreferences) {
    val sc = rememberCoroutineScope()
    var nodes by remember { mutableStateOf(listOf<String>()) }
    var sel by remember { mutableStateOf(H.node) }
    var on by remember { mutableStateOf(false) }
    var lvl by remember { mutableStateOf(H.lvl.toFloat()) }
    var max by remember { mutableStateOf(H.max) }
    LaunchedEffect(Unit) { nodes = withContext(Dispatchers.IO) { H.scan() } }
    Box(Modifier.fillMaxSize().background(Brush.linearGradient(listOf(Color(0xFF0F0C29), Color(0xFF302B63), Color(0xFF24243E))))) {
        Box(Modifier.offset((-60).dp, 80.dp).size(260.dp).blur(80.dp).background(Color(0x886A5CFF), CircleShape))
        Box(Modifier.align(Alignment.BottomEnd).offset(60.dp, (-120).dp).size(280.dp).blur(90.dp).background(Color(0x88FF4FA3), CircleShape))
        Column(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding().padding(20.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
            Text("HALO CTRL", fontSize = 26.sp, color = Color.White)
            Glass(Modifier.fillMaxWidth()) {
                Box(Modifier.align(Alignment.CenterHorizontally).size(120.dp).clip(CircleShape)
                    .background(if (on) Color(0xAAFFFFFF) else Color(0x22FFFFFF))
                    .border(1.dp, Color(0x88FFFFFF), CircleShape)
                    .clickable(enabled = sel.isNotEmpty()) {
                        on = !on; H.node = sel
                        val i = Intent(ctx, HaloService::class.java)
                        if (on) ctx.startForegroundService(i) else ctx.stopService(i)
                    }, contentAlignment = Alignment.Center) { Text(if (on) "ON" else "OFF", color = if (on) Color.Black else Color.White, fontSize = 22.sp) }
                Spacer(Modifier.height(16.dp))
                Text("Brightness: ${lvl.toInt()} / $max", color = Color.White)
                Slider(lvl, { lvl = it; H.lvl = it.toInt(); p.edit().putInt("l", H.lvl).apply() }, valueRange = 0f..max.toFloat().coerceAtLeast(1f))
            }
            Glass(Modifier.fillMaxWidth().weight(1f)) {
                Text("LED nodes (tap kore test kor)", color = Color(0xCCFFFFFF))
                Spacer(Modifier.height(8.dp))
                LazyColumn {
                    items(nodes) { n ->
                        Text(n, color = Color.White, modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp).clip(RoundedCornerShape(14.dp))
                            .background(if (n == sel) Color(0x44FFFFFF) else Color.Transparent)
                            .clickable {
                                sel = n; H.node = n
                                sc.launch(Dispatchers.IO) { val m = H.maxOf(n); H.max = m; max = m; lvl = m.toFloat(); H.lvl = m
                                    p.edit().putString("n", n).putInt("m", m).putInt("l", m).apply() }
                            }.padding(12.dp))
                    }
                }
            }
        }
    }
}
