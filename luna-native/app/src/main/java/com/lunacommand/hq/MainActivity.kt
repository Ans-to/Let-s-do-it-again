package com.lunacommand.hq

import android.os.Bundle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.List
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Group
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.lunacommand.hq.data.AgentCore
import com.lunacommand.hq.data.ConnectionState
import com.lunacommand.hq.data.CtxHolder
import com.lunacommand.hq.data.TabScreen
import com.lunacommand.hq.ui.screens.ConsoleScreen
import com.lunacommand.hq.ui.screens.FleetScreen
import com.lunacommand.hq.ui.screens.RoomThreadScreen
import com.lunacommand.hq.ui.screens.SettingsScreen
import com.lunacommand.hq.ui.screens.TeamsScreen
import com.lunacommand.hq.ui.theme.*
import kotlinx.coroutines.delay

class MainActivity : androidx.activity.ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        CtxHolder.appContext = applicationContext
        enableEdgeToEdge()
        setContent { LunaCommandTheme { LunaCommandApp() } }
    }
}

@Composable
private fun LunaCommandApp() {
    var tab by remember { mutableStateOf(TabScreen.TEAMS) }
    var showReset by remember { mutableStateOf(false) }
    val snackbar = remember { SnackbarHostState() }
    val context = LocalContext.current

    // poll server state every 6s while the app is foregrounded
    LaunchedEffect(Unit) {
        while (true) {
            AgentCore.refreshAll()
            delay(6_000)
        }
    }

    val notice by AgentCore.notice.collectAsState()
    LaunchedEffect(notice) {
        notice?.let {
            snackbar.showSnackbar(it)
            AgentCore.clearNotice()
        }
    }

    val missions by AgentCore.missions.collectAsState()
    val rooms by AgentCore.rooms.collectAsState()
    val connection by AgentCore.connection.collectAsState()
    val selectedRoomId by AgentCore.selectedRoomId.collectAsState()
    val gates = missions.count { it.needsGate } + rooms.count { it.gatePending }

    // ── a team thread takes over the screen, WhatsApp-style ───────────────────
    val openRoom = selectedRoomId
    if (openRoom != null) {
        Box(Modifier.fillMaxSize().background(LunaBg)) {
            RoomThreadScreen(openRoom)
            SnackbarHost(snackbar, modifier = Modifier.align(Alignment.BottomCenter))
        }
        return
    }

    Scaffold(
        containerColor = LunaBg,
        snackbarHost = { SnackbarHost(snackbar) },
        topBar = {
            Surface(color = LunaBg.copy(alpha = 0.92f)) {
                Row(
                    Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Image(painter = painterResource(R.drawable.ic_crescent_fg), contentDescription = "Luna Command", modifier = Modifier.size(30.dp))
                    Spacer(Modifier.width(10.dp))
                    Column {
                        Text("LUNA COMMAND", color = LunaText, fontSize = 12.sp, fontWeight = FontWeight.Bold, letterSpacing = 3.sp)
                        Text("teams of luna-6 agents", color = LunaText3, fontSize = 7.sp, letterSpacing = 1.5.sp)
                    }
                    Spacer(Modifier.weight(1f))
                    val dotColor = when (connection) {
                        ConnectionState.CONNECTED -> LunaGreen
                        ConnectionState.CONNECTING -> LunaAmber
                        ConnectionState.DEGRADED -> LunaAmber
                        ConnectionState.ERROR -> LunaRed
                        ConnectionState.DISCONNECTED -> LunaText3
                    }
                    Box(Modifier.size(9.dp).clip(CircleShape).background(dotColor))
                    Spacer(Modifier.width(10.dp))
                    if (gates > 0) {
                        Surface(color = LunaAmber, shape = RoundedCornerShape(99.dp)) {
                            Text("$gates gate${if (gates > 1) "s" else ""}", color = Color(0xFF241A05), fontSize = 9.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp))
                        }
                    }
                }
            }
        },
        bottomBar = {
            NavigationBar(containerColor = LunaPanel, tonalElevation = 0.dp) {
                navEntries().forEach { entry ->
                    NavigationBarItem(
                        selected = tab == entry.screen,
                        onClick = { tab = entry.screen },
                        icon = { Icon(entry.icon, contentDescription = entry.label) },
                        label = { Text(entry.label, fontSize = 9.sp) },
                        colors = NavigationBarItemDefaults.colors(
                            selectedIconColor = LunaAmber,
                            selectedTextColor = LunaAmber,
                            indicatorColor = LunaViolet.copy(alpha = 0.22f),
                            unselectedIconColor = LunaText3,
                            unselectedTextColor = LunaText3
                        )
                    )
                }
            }
        }
    ) { inner ->
        Box(Modifier.fillMaxSize().padding(inner)) {
            when (tab) {
                TabScreen.TEAMS -> TeamsScreen()
                TabScreen.FLEET -> FleetScreen()
                TabScreen.CONSOLE -> ConsoleScreen()
                TabScreen.SETTINGS -> SettingsScreen(onResetApp = { showReset = true })
            }
        }
    }

    if (showReset) {
        AlertDialog(
            onDismissRequest = { showReset = false },
            containerColor = LunaPanel2,
            title = { Text("Reset app data?", color = LunaText) },
            text = { Text("Clears the server URL and bearer token stored on this device. Teams and agents on the server are untouched.", color = LunaText2) },
            confirmButton = {
                TextButton(onClick = {
                    AgentCore.serverUrl = ""
                    AgentCore.token = ""
                    showReset = false
                    (context as? android.app.Activity)?.recreate()
                }) { Text("Reset", color = LunaRed, fontWeight = FontWeight.Bold) }
            },
            dismissButton = { TextButton(onClick = { showReset = false }) { Text("Cancel", color = LunaText2) } }
        )
    }
}

private data class NavEntry(val screen: TabScreen, val label: String, val icon: ImageVector)
private fun navEntries() = listOf(
    NavEntry(TabScreen.TEAMS, "Teams", Icons.Default.Group),
    NavEntry(TabScreen.FLEET, "Fleet", Icons.Default.Person),
    NavEntry(TabScreen.CONSOLE, "Console", Icons.Default.List),
    NavEntry(TabScreen.SETTINGS, "Settings", Icons.Default.Settings)
)
