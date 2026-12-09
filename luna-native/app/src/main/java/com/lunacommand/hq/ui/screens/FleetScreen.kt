package com.lunacommand.hq.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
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
import com.lunacommand.hq.data.Account
import com.lunacommand.hq.data.AgentCore
import com.lunacommand.hq.data.TeamAgent
import com.lunacommand.hq.ui.AgentAvatar
import com.lunacommand.hq.ui.SectionLabel
import com.lunacommand.hq.ui.theme.*

@Composable
fun FleetScreen() {
    val accounts by AgentCore.accounts.collectAsState()
    val teamAgents by AgentCore.teamAgents.collectAsState()
    var showAdd by remember { mutableStateOf(false) }
    var deleteTarget by remember { mutableStateOf<TeamAgent?>(null) }
    var loginSeat by remember { mutableStateOf<Account?>(null) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .background(LunaBg)
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Column {
            Text("Account Fleet", color = LunaText, fontSize = 22.sp, fontWeight = FontWeight.Bold, letterSpacing = (-0.5).sp)
            Text("One Codex seat per account. Teams are pinned to a seat — agents never share credentials.", color = LunaText3, fontSize = 11.sp, lineHeight = 15.sp)
        }

        // ── team agents (unlimited) ──
        Row(verticalAlignment = Alignment.CenterVertically) {
            SectionLabel("Team agents · ${teamAgents.size} — unlimited", modifier = Modifier.weight(1f))
            TextButton(onClick = { showAdd = true }) { Text("+ Add agent", color = LunaAmber, fontWeight = FontWeight.Bold, fontSize = 12.sp) }
        }
        if (teamAgents.isEmpty()) {
            Surface(color = LunaPanel, shape = RoundedCornerShape(12.dp)) {
                Text("No agents yet. Every agent binds to exactly one Codex seat — add one per account.", color = LunaText3, fontSize = 11.sp, modifier = Modifier.padding(12.dp), lineHeight = 15.sp)
            }
        }
        teamAgents.forEach { agent ->
            Row(
                modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(LunaPanel2).border(1.dp, LunaHairline, RoundedCornerShape(12.dp)).padding(10.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                AgentAvatar(agent.name, agent.color, size = 38, fontSize = 13)
                Column(Modifier.weight(1f)) {
                    Text(agent.name, color = LunaText, fontWeight = FontWeight.Bold, fontSize = 13.sp)
                    Text("${agent.roleHint} · seat: ${agent.accountLabel}", color = LunaText3, fontSize = 9.sp)
                }
                Surface(color = LunaViolet.copy(alpha = 0.15f), shape = RoundedCornerShape(99.dp)) {
                    Text(agent.roleHint.take(4).uppercase(), color = LunaViolet2, fontSize = 8.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.sp, modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp))
                }
                IconButton(onClick = { deleteTarget = agent }, modifier = Modifier.size(34.dp)) {
                    Text("✕", color = LunaText3, fontSize = 14.sp)
                }
            }
        }

        SectionLabel("Seats on your server · ${accounts.size}")
        accounts.forEach { a ->
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(16.dp))
                    .background(LunaPanel2)
                    .border(1.dp, LunaHairline, RoundedCornerShape(16.dp))
                    .padding(14.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    Box(
                        modifier = Modifier.size(46.dp).clip(RoundedCornerShape(13.dp)).background(accountColor(a.color)),
                        contentAlignment = Alignment.Center
                    ) { Text(a.label.take(1).uppercase(), color = Color(0xFF0B0C14), fontWeight = FontWeight.Bold, fontSize = 18.sp) }
                    Column(Modifier.weight(1f)) {
                        Text(a.label, color = LunaText, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                        a.email?.let { Text(it, color = LunaText3, fontSize = 10.sp, fontFamily = FontFamily.Monospace) }
                    }
                    val (authLabel, authColor) = when (a.authStatus) {
                        "authenticated" -> "SIGNED IN" to LunaGreen
                        "api_key" -> "API KEY" to LunaCyan
                        "awaiting_login" -> "SIGNING IN…" to LunaCyan
                        "needs_login" -> "NEEDS LOGIN" to LunaAmber
                        "unconfigured" -> "NO AUTH" to LunaText3
                        else -> (if (a.configured) "READY" else "NEEDS LOGIN") to (if (a.configured) LunaGreen else LunaAmber)
                    }
                    Surface(
                        color = authColor.copy(alpha = 0.12f),
                        shape = RoundedCornerShape(99.dp)
                    ) {
                        Text(
                            authLabel,
                            color = authColor,
                            fontSize = 8.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.sp,
                            modifier = Modifier.padding(horizontal = 9.dp, vertical = 4.dp)
                        )
                    }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Chip(a.plan); Chip(a.auth.uppercase()); Chip("luna-6")
                }
                if (a.auth == "codex-cli") {
                    if (a.authStatus == "authenticated") {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            Text("✓", color = LunaGreen, fontSize = 12.sp)
                            Text("ChatGPT account linked — agents on this seat can run Codex", color = LunaText3, fontSize = 10.sp)
                        }
                    } else {
                        Button(
                            onClick = { loginSeat = a },
                            colors = ButtonDefaults.buttonColors(containerColor = LunaAmber),
                            contentPadding = PaddingValues(horizontal = 14.dp, vertical = 6.dp)
                        ) {
                            Text(
                                if (a.authStatus == "awaiting_login") "Show sign-in code" else "Log in with ChatGPT",
                                color = Color(0xFF241A05), fontWeight = FontWeight.Bold, fontSize = 11.sp
                            )
                        }
                    }
                } else if (a.auth == "unconfigured") {
                    Text("Give this seat a codexHome (device sign-in) or an apiKey in LUNA_ACCOUNTS, then restart agent-core.", color = LunaText3, fontSize = 10.sp, lineHeight = 14.sp)
                }
                Row(horizontalArrangement = Arrangement.spacedBy(18.dp)) {
                    Stat("${a.missions}", "MISSIONS")
                    Stat("${a.done}", "DONE")
                }
            }
        }
        if (accounts.isEmpty()) {
            Surface(color = LunaPanel, shape = RoundedCornerShape(14.dp)) {
                Text("No seats reported. Define LUNA_ACCOUNTS on agent-core and restart — see agent-core/.env.example.", color = LunaText3, fontSize = 11.sp, modifier = Modifier.padding(14.dp), lineHeight = 16.sp)
            }
        }

        // ── how to wire a seat ──
        SectionLabel("Wire a seat — three commands on your server")
        Surface(color = Color(0xFF05060B), shape = RoundedCornerShape(12.dp), border = androidx.compose.foundation.BorderStroke(1.dp, LunaHairline)) {
            Text(
                """
                # 1 · create an isolated Codex home per account
                export CODEX_HOME=/data/codex/personal && mkdir -p ${'$'}CODEX_HOME
                codex login               # sign in with THAT account

                # 2 · register the seat on agent-core (.env)
                LUNA_ACCOUNTS=[{"id":"personal","label":"Primary",
                  "codexHome":"/data/codex/personal","plan":"ChatGPT Pro"}]

                # 3 · open the app → Fleet → this seat → "Log in with ChatGPT"
                #     authorize that account once — done. Agents share the seat login.
                """.trimIndent(),
                color = Color(0xFF7DD3FC),
                fontFamily = FontFamily.Monospace,
                fontSize = 10.sp,
                lineHeight = 15.sp,
                modifier = Modifier.padding(14.dp)
            )
        }
        Text(
            "Tokens and auth.json never leave the server. The Android app only sees labels, plans, readiness and counters — never keys or credentials.",
            color = LunaText3, fontSize = 10.sp, lineHeight = 14.sp
        )

        // ── the fixed roster ──
        SectionLabel("Roster — every seat, every role, one model")
        listOf(
            Triple("Planner", "task lists · implementation plans · risk calls", LunaViolet2),
            Triple("Builder", "implements the approved plan · keeps diffs tight", LunaCyan),
            Triple("Reviewer", "adversarial audit before anything lands", LunaAmber),
            Triple("Verifier", "build · tests · diff inspection · evidence table", LunaGreen)
        ).forEach { (role, does, tint) ->
            Row(
                modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(LunaPanel).padding(12.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Box(Modifier.size(9.dp).clip(RoundedCornerShape(99.dp)).background(tint))
                Column(Modifier.weight(1f)) {
                    Text(role, color = LunaText, fontWeight = FontWeight.SemiBold, fontSize = 12.sp)
                    Text(does, color = LunaText3, fontSize = 9.sp)
                }
                Surface(color = LunaAmber.copy(alpha = 0.08f), shape = RoundedCornerShape(99.dp), border = androidx.compose.foundation.BorderStroke(1.dp, LunaAmber.copy(alpha = 0.35f))) {
                    Text("luna-6", color = LunaAmber, fontSize = 8.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp))
                }
            }
        }
        Spacer(Modifier.height(40.dp))
    }

    if (showAdd) {
        AddAgentSheet(
            accounts = accounts,
            teamName = null,
            onDismiss = { showAdd = false },
            onAdd = { name, role, seat, persona ->
                AgentCore.addAgent(name, role, seat, persona.takeIf { it.isNotBlank() })
                showAdd = false
            }
        )
    }
    loginSeat?.let { seat ->
        SeatLoginDialog(seat = seat, onDismiss = { loginSeat = null; AgentCore.refreshAll() })
    }
    deleteTarget?.let { agent ->
        AlertDialog(
            onDismissRequest = { deleteTarget = null },
            containerColor = LunaPanel2,
            title = { Text("Remove ${agent.name}?", color = LunaText) },
            text = { Text("The agent is removed from every team. Its Codex seat stays configured on the server.", color = LunaText2) },
            confirmButton = {
                TextButton(onClick = { AgentCore.deleteAgent(agent.id); deleteTarget = null }) { Text("Remove", color = LunaRed, fontWeight = FontWeight.Bold) }
            },
            dismissButton = { TextButton(onClick = { deleteTarget = null }) { Text("Cancel", color = LunaText2) } }
        )
    }
}

@Composable
private fun Chip(text: String) {
    Surface(color = LunaPanel3, shape = RoundedCornerShape(6.dp)) {
        Text(text, color = LunaText2, fontSize = 8.sp, fontWeight = FontWeight.SemiBold, letterSpacing = 1.sp, modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp))
    }
}

@Composable
private fun Stat(value: String, label: String) {
    Row(verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.spacedBy(5.dp)) {
        Text(value, color = LunaText, fontWeight = FontWeight.Bold, fontSize = 17.sp)
        Text(label, color = LunaText3, fontSize = 8.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.sp, modifier = Modifier.padding(bottom = 2.dp))
    }
}
