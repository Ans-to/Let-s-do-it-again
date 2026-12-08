package com.lunacommand.native.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.lunacommand.native.R
import com.lunacommand.native.data.AgentCore
import com.lunacommand.native.ui.SectionLabel
import com.lunacommand.native.ui.StatusPill
import com.lunacommand.native.ui.theme.*

@Composable
fun ControlScreen(onOpenMission: (String) -> Unit, onLaunch: () -> Unit) {
    val accounts by AgentCore.accounts.collectAsState()
    val missions by AgentCore.missions.collectAsState()
    val connection by AgentCore.connection.collectAsState()

    val active = missions.count { it.status != "done" && it.status != "failed" }
    val done = missions.count { it.status == "done" }
    val gates = missions.count { it.needsGate }

    LazyColumn(
        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, bottom = 90.dp, top = 12.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
        modifier = Modifier.fillMaxSize().background(LunaBg)
    ) {
        // ── HERO ─────────────────────────────────────────────────────────────
        item {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(190.dp)
                    .clip(RoundedCornerShape(20.dp))
                    .background(
                        Brush.horizontalGradient(
                            listOf(Color(0xFF231238), Color(0xFF131226), Color(0xFF07080D))
                        )
                    )
                    .border(1.dp, LunaHairline, RoundedCornerShape(20.dp))
            ) {
                Box(
                    modifier = Modifier
                        .align(Alignment.CenterEnd)
                        .padding(end = 18.dp)
                        .size(120.dp)
                        .clip(RoundedCornerShape(60.dp))
                        .background(Brush.radialGradient(listOf(LunaAmber.copy(alpha = 0.35f), Color.Transparent))),
                    contentAlignment = Alignment.Center
                ) {
                    androidx.compose.foundation.Image(
                        painter = painterResource(R.drawable.ic_crescent_fg),
                        contentDescription = null,
                        modifier = Modifier.size(96.dp)
                    )
                }
                Column(
                    modifier = Modifier.align(Alignment.CenterStart).padding(20.dp).widthIn(max = 230.dp)
                ) {
                    Text("AGENT-FIRST · CODEX LUNA 6", color = LunaCyan, fontSize = 8.sp, fontWeight = FontWeight.Bold, letterSpacing = 2.sp)
                    Spacer(Modifier.height(6.dp))
                    Text("Every agent.\nEvery account.\nOne moon.", color = LunaText, fontSize = 25.sp, fontWeight = FontWeight.Bold, lineHeight = 28.sp)
                    Spacer(Modifier.height(10.dp))
                    Button(
                        onClick = onLaunch,
                        colors = ButtonDefaults.buttonColors(containerColor = LunaAmber, contentColor = Color(0xFF241A05)),
                        shape = RoundedCornerShape(10.dp),
                        contentPadding = PaddingValues(horizontal = 14.dp, vertical = 8.dp)
                    ) { Text("Launch a mission", fontWeight = FontWeight.Bold, fontSize = 12.sp) }
                }
            }
        }

        // ── KPI STRIP ─────────────────────────────────────────────────────────
        item {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                KpiCard("ACTIVE", "$active", LunaCyan, Modifier.weight(1f))
                KpiCard("GATES", "$gates", LunaAmber, Modifier.weight(1f))
                KpiCard("DONE", "$done", LunaGreen, Modifier.weight(1f))
                KpiCard("SEATS", "${accounts.size}", LunaViolet2, Modifier.weight(1f))
            }
        }

        if (connection != com.lunacommand.native.data.ConnectionState.CONNECTED) {
            item {
                Surface(color = LunaAmber.copy(alpha = 0.08f), shape = RoundedCornerShape(12.dp), border = androidx.compose.foundation.BorderStroke(1.dp, LunaAmber.copy(alpha = 0.4f))) {
                    Text(
                        "  Not connected to agent-core yet — set your server URL and token in Settings, then Test connection.",
                        color = LunaAmber, fontSize = 10.sp, modifier = Modifier.padding(12.dp), lineHeight = 15.sp
                    )
                }
            }
        }

        // ── MISSION LOG ───────────────────────────────────────────────────────
        item { SectionLabel("Mission log") }
        if (missions.isEmpty()) {
            item {
                Surface(color = LunaPanel, shape = RoundedCornerShape(14.dp), border = androidx.compose.foundation.BorderStroke(1.dp, LunaHairline)) {
                    Text("No missions yet. Launch one from the Console — a Luna 6 team will draft a plan, you hold the gates, it ships with evidence.", color = LunaText3, fontSize = 12.sp, modifier = Modifier.padding(16.dp), lineHeight = 17.sp)
                }
            }
        } else {
            items(missions.take(6).size) { idx ->
                val m = missions[idx]
                val accent = accountColor(accounts.firstOrNull { it.id == m.accountId }?.color)
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(12.dp))
                        .background(LunaPanel)
                        .border(1.dp, LunaHairline, RoundedCornerShape(12.dp))
                        .clickable { onOpenMission(m.id) }
                        .padding(12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Box(
                        modifier = Modifier.size(34.dp).clip(RoundedCornerShape(9.dp)).background(accent),
                        contentAlignment = Alignment.Center
                    ) { Text(m.title.take(1).uppercase(), color = Color(0xFF0B0C14), fontWeight = FontWeight.Bold) }
                    Column(Modifier.weight(1f)) {
                        Text(m.title, color = LunaText, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold, maxLines = 1)
                        Text("policy ${m.policy.replace('_', ' ')} · ${m.artifacts.size} artifacts", color = LunaText3, fontSize = 9.sp)
                    }
                    StatusPill(m.status)
                }
            }
        }

        // ── ACCOUNT MESH ──────────────────────────────────────────────────────
        item { SectionLabel("Account mesh") }
        item {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(14.dp))
                    .background(LunaPanel)
                    .border(1.dp, LunaHairline, RoundedCornerShape(14.dp))
                    .padding(12.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                if (accounts.isEmpty()) {
                    Text("No accounts reported by the server.", color = LunaText3, fontSize = 11.sp)
                }
                accounts.forEach { a ->
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        Box(
                            modifier = Modifier.size(26.dp).clip(RoundedCornerShape(8.dp)).background(accountColor(a.color)),
                            contentAlignment = Alignment.Center
                        ) { Text(a.label.take(1).uppercase(), color = Color(0xFF0B0C14), fontSize = 12.sp, fontWeight = FontWeight.Bold) }
                        Column(Modifier.weight(1f)) {
                            Text(a.label, color = LunaText, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                            Text("${a.plan} · ${a.auth}", color = LunaText3, fontSize = 9.sp)
                        }
                        Surface(color = (if (a.configured) LunaGreen else LunaAmber).copy(alpha = 0.12f), shape = RoundedCornerShape(99.dp)) {
                            Text(
                                if (a.configured) "READY" else "UNCONFIGURED",
                                color = if (a.configured) LunaGreen else LunaAmber,
                                fontSize = 8.sp, fontWeight = FontWeight.Bold,
                                modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp)
                            )
                        }
                    }
                }
                Text("Every agent on every team calls Codex Luna 6 through the bound account.", color = LunaText3, fontSize = 9.sp, lineHeight = 13.sp)
            }
        }
    }
}

@Composable
private fun KpiCard(label: String, value: String, accent: Color, modifier: Modifier = Modifier) {
    Column(
        modifier = modifier
            .clip(RoundedCornerShape(14.dp))
            .background(LunaPanel2)
            .border(1.dp, LunaHairline, RoundedCornerShape(14.dp))
            .padding(10.dp)
    ) {
        Text(label, color = accent, fontSize = 8.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.5.sp)
        Text(value, color = LunaText, fontSize = 26.sp, fontWeight = FontWeight.Bold)
    }
}

fun accountColor(hex: String?): Color = try {
    Color(android.graphics.Color.parseColor(hex ?: "#8b5cf6"))
} catch (_: Exception) { LunaViolet }
