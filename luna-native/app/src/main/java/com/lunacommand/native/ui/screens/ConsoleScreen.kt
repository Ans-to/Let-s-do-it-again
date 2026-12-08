package com.lunacommand.native.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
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
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.lunacommand.native.data.AgentCore
import com.lunacommand.native.data.Mission
import com.lunacommand.native.ui.ArtifactDialog
import com.lunacommand.native.ui.ArtifactGlyph
import com.lunacommand.native.ui.SectionLabel
import com.lunacommand.native.ui.StatusPill
import com.lunacommand.native.ui.theme.*

@Composable
fun ConsoleScreen() {
    val selectedId by AgentCore.selectedMissionId.collectAsState()
    if (selectedId == null) Composer() else MissionDetail()
}

// ── composer ──────────────────────────────────────────────────────────────────
@Composable
private fun Composer() {
    val accounts by AgentCore.accounts.collectAsState()
    var prompt by remember { mutableStateOf("") }
    var title by remember { mutableStateOf("") }
    var policy by remember { mutableStateOf("plans_only") }
    var accountId by remember(accounts) { mutableStateOf(accounts.firstOrNull { it.configured }?.id ?: accounts.firstOrNull()?.id) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .background(LunaBg)
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Column {
            Text("Mission Console", color = LunaText, fontSize = 22.sp, fontWeight = FontWeight.Bold, letterSpacing = (-0.5).sp)
            Text("Brief the team. Hold the gates. Ship with evidence.", color = LunaText3, fontSize = 11.sp)
        }

        Surface(color = LunaPanel2, shape = RoundedCornerShape(16.dp), border = androidx.compose.foundation.BorderStroke(1.dp, LunaHairline)) {
            Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text("ACCOUNT — WHO PAYS FOR THIS MISSION", color = LunaText3, fontSize = 8.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.5.sp)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                    // horizontal scroll row keeps long account lists from exploding the layout
                    accounts.forEach { a ->
                        FilterChip(
                            selected = accountId == a.id,
                            onClick = { accountId = a.id },
                            label = { Text(a.label, fontSize = 10.sp) },
                            colors = FilterChipDefaults.filterChipColors(
                                selectedContainerColor = LunaViolet.copy(alpha = 0.25f),
                                selectedLabelColor = LunaText,
                                labelColor = LunaText2
                            )
                        )
                    }
                }

                OutlinedTextField(
                    value = title,
                    onValueChange = { title = it },
                    label = { Text("Mission title (optional)") },
                    modifier = Modifier.fillMaxWidth(),
                    singleLine = true,
                    colors = fieldColors()
                )
                OutlinedTextField(
                    value = prompt,
                    onValueChange = { prompt = it },
                    label = { Text("Mission brief") },
                    placeholder = { Text("e.g. Add rate limiting to the public API, with tests, and keep /health unauthenticated") },
                    modifier = Modifier.fillMaxWidth().height(120.dp),
                    colors = fieldColors()
                )

                Text("REVIEW POLICY", color = LunaText3, fontSize = 8.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.5.sp)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    listOf("always_proceed" to "Always Proceed", "plans_only" to "Plans Only", "review_all" to "Review All").forEach { (value, label) ->
                        FilterChip(
                            selected = policy == value,
                            onClick = { policy = value },
                            label = { Text(label, fontSize = 10.sp) },
                            colors = FilterChipDefaults.filterChipColors(
                                selectedContainerColor = LunaAmber.copy(alpha = 0.2f),
                                selectedLabelColor = LunaAmber,
                                labelColor = LunaText2
                            )
                        )
                    }
                }

                Button(
                    onClick = {
                        if (prompt.isNotBlank()) {
                            AgentCore.createMission(accountId, prompt.trim(), title.trim().takeIf { it.isNotBlank() }, policy)
                            prompt = ""; title = ""
                        }
                    },
                    enabled = prompt.isNotBlank(),
                    modifier = Modifier.fillMaxWidth().height(50.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = LunaViolet),
                    shape = RoundedCornerShape(12.dp)
                ) { Text("DISPATCH TO LUNA 6", fontWeight = FontWeight.Bold, letterSpacing = 1.sp) }
                Text("Every agent — Planner, Builder, Reviewer, Verifier — runs Codex Luna 6 under the selected account.", color = LunaText3, fontSize = 9.sp, lineHeight = 13.sp)
            }
        }

        // recent missions quick-open
        val missions by AgentCore.missions.collectAsState()
        if (missions.isNotEmpty()) {
            SectionLabel("Recent missions")
            missions.take(5).forEach { m ->
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(10.dp))
                        .clickable { AgentCore.selectMission(m.id) }
                        .background(LunaPanel)
                        .padding(12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Text(m.title, color = LunaText, fontSize = 12.sp, modifier = Modifier.weight(1f), maxLines = 1)
                    StatusPill(m.status)
                }
            }
        }
    }
}

// ── mission detail (live) ─────────────────────────────────────────────────────
@Composable
private fun MissionDetail() {
    val mission by AgentCore.detail.collectAsState()
    val loading by AgentCore.detailLoading.collectAsState()
    var openArtifact by remember { mutableStateOf<String?>(null) }

    if (mission == null) {
        Box(Modifier.fillMaxSize().background(LunaBg), contentAlignment = Alignment.Center) {
            if (loading) CircularProgressIndicator(color = LunaViolet)
            else Column(horizontalAlignment = Alignment.CenterHorizontally) {
                Text("Mission unavailable", color = LunaText2)
                TextButton(onClick = { AgentCore.selectMission(null) }) { Text("Back to composer") }
            }
        }
        return
    }

    val m = mission!!
    val scroll = rememberScrollState()
    val logScroll = rememberScrollState()

    // auto-scroll the terminal as frames land
    LaunchedEffect(m.events.size) {
        if (m.events.isNotEmpty()) logScroll.scrollTo(logScroll.maxValue)
    }

    Column(
        modifier = Modifier.fillMaxSize().background(LunaBg).verticalScroll(scroll).padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            TextButton(onClick = { AgentCore.selectMission(null) }, contentPadding = PaddingValues(0.dp)) {
                Text("← Console", color = LunaText2)
            }
            Spacer(Modifier.weight(1f))
            StatusPill(m.status)
        }
        Text(m.title, color = LunaText, fontSize = 19.sp, fontWeight = FontWeight.Bold, lineHeight = 23.sp)
        Text("${m.policy.replace('_', ' ')} · policy · model ${m.model}", color = LunaText3, fontSize = 9.sp, letterSpacing = 0.5.sp)
        LinearProgressIndicator(
            progress = { m.progress / 100f },
            modifier = Modifier.fillMaxWidth().height(4.dp).clip(RoundedCornerShape(99.dp)),
            color = LunaViolet,
            trackColor = LunaPanel3
        )
        if (m.error != null) {
            Surface(color = LunaRed.copy(alpha = 0.1f), shape = RoundedCornerShape(10.dp)) {
                Text("⚠ ${m.error}", color = LunaRed, fontSize = 11.sp, modifier = Modifier.padding(10.dp))
            }
        }

        // ── gate banner ──
        val gate = m.pendingArtifact
        if (m.needsGate && gate != null) {
            Surface(
                color = LunaAmber.copy(alpha = 0.09f),
                shape = RoundedCornerShape(12.dp),
                border = androidx.compose.foundation.BorderStroke(1.dp, LunaAmber.copy(alpha = 0.45f))
            ) {
                Row(Modifier.padding(12.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text("◆", color = LunaAmber, fontSize = 18.sp)
                    Column(Modifier.weight(1f)) {
                        Text("Operator review — ${m.waitingOn}", color = LunaAmber, fontWeight = FontWeight.Bold, fontSize = 12.sp)
                        Text("Luna 6 is holding at the gate.", color = LunaText2, fontSize = 9.sp)
                    }
                    Button(
                        onClick = { openArtifact = gate.id },
                        colors = ButtonDefaults.buttonColors(containerColor = LunaAmber),
                        shape = RoundedCornerShape(8.dp),
                        contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp)
                    ) { Text("REVIEW", fontWeight = FontWeight.Bold, color = Color(0xFF241A05), fontSize = 11.sp) }
                }
            }
        }

        // ── terminal ──
        SectionLabel("Agent terminal — live")
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .height(300.dp)
                .clip(RoundedCornerShape(12.dp))
                .background(Color(0xFF05060B))
                .border(1.dp, LunaHairline, RoundedCornerShape(12.dp))
        ) {
            Row(
                Modifier.fillMaxWidth().background(Color(0xFF0A0B13)).padding(horizontal = 12.dp, vertical = 7.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Box(Modifier.size(8.dp).clip(RoundedCornerShape(99.dp)).background(LunaRed)); Spacer(Modifier.width(5.dp))
                Box(Modifier.size(8.dp).clip(RoundedCornerShape(99.dp)).background(LunaAmber)); Spacer(Modifier.width(5.dp))
                Box(Modifier.size(8.dp).clip(RoundedCornerShape(99.dp)).background(LunaGreen)); Spacer(Modifier.width(10.dp))
                Text("agent-core · luna-6", color = LunaText3, fontSize = 8.sp, fontFamily = FontFamily.Monospace)
            }
            Column(
                modifier = Modifier
                    .weight(1f)
                    .verticalScroll(logScroll)
                    .padding(12.dp)
            ) {
                if (m.events.isEmpty()) Text("waiting for frames…", color = LunaText3, fontFamily = FontFamily.Monospace, fontSize = 11.sp)
                m.events.forEach { ev ->
                    val levelColor = when (ev.level) {
                        "ok" -> LunaGreen; "warn" -> LunaAmber; "error" -> LunaRed; "tool" -> Color(0xFF7DD3FC); else -> Color(0xFFC8CBE4)
                    }
                    Row(Modifier.padding(vertical = 2.dp)) {
                        ev.role?.let { Text("${it.take(7).padEnd(7)} ", color = LunaViolet2, fontFamily = FontFamily.Monospace, fontSize = 10.sp) }
                        Text(ev.text, color = levelColor, fontFamily = FontFamily.Monospace, fontSize = 10.sp, lineHeight = 14.sp)
                    }
                }
                if (m.isRunning) Text("▍", color = LunaCyan, fontFamily = FontFamily.Monospace, fontSize = 12.sp)
            }
        }

        // ── artifacts ──
        SectionLabel("Artifacts · ${m.artifacts.size}")
        m.artifacts.forEach { a ->
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(12.dp))
                    .background(LunaPanel2)
                    .border(1.dp, if (a.isGate) LunaAmber.copy(alpha = 0.5f) else LunaHairline, RoundedCornerShape(12.dp))
                    .clickable { openArtifact = a.id }
                    .padding(12.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                ArtifactGlyph(a.type)
                Column(Modifier.weight(1f)) {
                    Text(a.title, color = LunaText, fontSize = 12.sp, fontWeight = FontWeight.Medium, maxLines = 2, lineHeight = 15.sp)
                    Text(
                        "${a.author} · v${a.version} · ${if (a.simulated) "simulated" else "live luna-6"}",
                        color = LunaText3, fontSize = 9.sp
                    )
                }
                StatusPill(a.status)
            }
        }

        Text("tokens used: ${"%,d".format(m.tokensUsed)}", color = LunaText3, fontSize = 9.sp, fontFamily = FontFamily.Monospace)
        Spacer(Modifier.height(48.dp))
    }

    val artifactId = openArtifact
    if (artifactId != null) {
        m.artifacts.firstOrNull { it.id == artifactId }?.let { a ->
            ArtifactDialog(
                artifact = a,
                onDismiss = { openArtifact = null },
                onApprove = { AgentCore.decide(a.id, "approve") },
                onRequestChanges = { AgentCore.decide(a.id, "changes", it) }
            )
        }
    }
}

@Composable
private fun fieldColors() = OutlinedTextFieldDefaults.colors(
    focusedBorderColor = LunaViolet,
    unfocusedBorderColor = LunaHairline,
    focusedTextColor = LunaText,
    unfocusedTextColor = LunaText,
    focusedLabelColor = LunaViolet2,
    unfocusedLabelColor = LunaText3,
    cursorColor = LunaViolet2
)
