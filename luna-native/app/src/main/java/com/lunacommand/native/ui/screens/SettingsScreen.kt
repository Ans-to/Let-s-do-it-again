package com.lunacommand.native.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.lunacommand.native.data.AgentCore
import com.lunacommand.native.data.ConnectionState
import com.lunacommand.native.ui.SectionLabel
import com.lunacommand.native.ui.theme.*

@Composable
fun SettingsScreen(onResetApp: () -> Unit) {
    var url by remember { mutableStateOf(AgentCore.serverUrl) }
    var token by remember { mutableStateOf(AgentCore.token) }
    var testResult by remember { mutableStateOf<Pair<Boolean, String>?>(null) }
    var testing by remember { mutableStateOf(false) }
    val meta by AgentCore.meta.collectAsState()
    val connection by AgentCore.connection.collectAsState()

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .background(LunaBg)
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
        horizontalAlignment = Alignment.Start
    ) {
        Column {
            Text("Settings", color = LunaText, fontSize = 22.sp, fontWeight = FontWeight.Bold, letterSpacing = (-0.5).sp)
            Text("Bind this command center to your agent-core server.", color = LunaText3, fontSize = 11.sp)
        }

        SectionLabel("agent-core server")
        Surface(color = LunaPanel2, shape = RoundedCornerShape(16.dp), border = androidx.compose.foundation.BorderStroke(1.dp, LunaHairline)) {
            Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                OutlinedTextField(
                    value = url,
                    onValueChange = { url = it; AgentCore.serverUrl = it },
                    label = { Text("Server URL") },
                    placeholder = { Text("https://agents.example.com or http://192.168.1.50:8787") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                    colors = fieldColors(LunaViolet)
                )
                OutlinedTextField(
                    value = token,
                    onValueChange = { token = it; AgentCore.token = it },
                    label = { Text("Bearer token (LUNA_TOKEN on the server)") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                    visualTransformation = androidx.compose.ui.text.input.PasswordVisualTransformation(),
                    colors = fieldColors(LunaViolet)
                )
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Button(
                        onClick = {
                            testing = true
                            testResult = null
                            AgentCore.testConnection { ok, message ->
                                testResult = ok to message
                                testing = false
                            }
                        },
                        enabled = !testing && url.isNotBlank(),
                        colors = ButtonDefaults.buttonColors(containerColor = LunaViolet)
                    ) { Text(if (testing) "Pinging…" else "Test connection", fontWeight = FontWeight.SemiBold) }
                    ConnectionChip(connection)
                }
                testResult?.let { (ok, message) ->
                    Text(
                        (if (ok) "✓ " else "✗ ") + message,
                        color = if (ok) LunaGreen else LunaRed,
                        fontSize = 11.sp,
                        lineHeight = 15.sp
                    )
                }
                meta?.let {
                    Text(
                        "agent-core v${it.version} · mode ${it.mode} · model ${it.model} · concurrency ${it.maxConcurrent} · codex CLI ${if (it.codexAvailable) "found" else "not found (simulation/API mode)"}",
                        color = LunaText3, fontSize = 9.sp, lineHeight = 13.sp
                    )
                }
                Text(
                    "Tip: emulator reaches the host at http://10.0.2.2:8787. A physical phone needs the server's LAN IP, or better, an HTTPS tunnel/domain.",
                    color = LunaText3, fontSize = 9.sp, lineHeight = 13.sp
                )
            }
        }

        // ── MODEL LOCK ──
        SectionLabel("model lockdown")
        Surface(color = LunaPanel2, shape = RoundedCornerShape(16.dp), border = androidx.compose.foundation.BorderStroke(1.dp, LunaAmber.copy(alpha = 0.35f))) {
            Row(Modifier.padding(14.dp), horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
                Text("◐", color = LunaAmber, fontSize = 26.sp)
                Column {
                    Text("luna-6 — Codex Luna 6", color = LunaAmber, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                    Text(
                        "Every agent on every seat runs luna-6. The server enforces it (LUNA_MODEL); the app can't override it. Change it in agent-core's environment — by design, not by accident.",
                        color = LunaText2, fontSize = 10.sp, lineHeight = 14.sp
                    )
                }
            }
        }

        // ── DANGER ZONE ──
        SectionLabel("housekeeping")
        OutlinedButton(
            onClick = onResetApp,
            colors = ButtonDefaults.outlinedButtonColors(contentColor = LunaRed),
            border = androidx.compose.foundation.BorderStroke(1.dp, LunaRed.copy(alpha = 0.5f))
        ) { Text("Reset app data (URL, token)") }

        // ── ABOUT ──
        SectionLabel("about")
        Surface(color = LunaPanel, shape = RoundedCornerShape(16.dp), border = androidx.compose.foundation.BorderStroke(1.dp, LunaHairline)) {
            Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text("Luna Command · v1.0.0 (native)", color = LunaText, fontWeight = FontWeight.Bold, fontSize = 13.sp)
                Text(
                    "An agent-first command center in the spirit of Google Antigravity — rebuilt for multi-account operations on Codex Luna 6. The phone orchestrates; your server does the thinking.",
                    color = LunaText2, fontSize = 10.sp, lineHeight = 14.sp
                )
                Text(
                    "agent-core · Kotlin + Jetpack Compose · WebSocket live terminal · per-seat Codex CLI sessions",
                    color = LunaText3, fontSize = 8.sp, letterSpacing = 0.5.sp
                )
            }
        }
        Spacer(Modifier.height(40.dp))
    }
}

@Composable
private fun ConnectionChip(state: ConnectionState) {
    val (label, color) = when (state) {
        ConnectionState.CONNECTED -> "CONNECTED" to LunaGreen
        ConnectionState.CONNECTING -> "CONNECTING…" to LunaAmber
        ConnectionState.DEGRADED -> "DEGRADED" to LunaAmber
        ConnectionState.ERROR -> "AUTH/ERROR" to LunaRed
        ConnectionState.DISCONNECTED -> "DISCONNECTED" to LunaText3
    }
    Surface(color = color.copy(alpha = 0.12f), shape = RoundedCornerShape(99.dp)) {
        Text(label, color = color, fontSize = 9.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp), letterSpacing = 1.sp)
    }
}

@Composable
private fun fieldColors(accent: androidx.compose.ui.graphics.Color) = OutlinedTextFieldDefaults.colors(
    focusedBorderColor = accent,
    unfocusedBorderColor = LunaHairline,
    focusedTextColor = LunaText,
    unfocusedTextColor = LunaText,
    focusedLabelColor = accent,
    unfocusedLabelColor = LunaText3,
    cursorColor = LunaViolet2
)
