package com.lunacommand.hq.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.PersonAdd
import androidx.compose.material.icons.filled.Send
import androidx.compose.material.icons.filled.Tune
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.lunacommand.hq.data.AgentCore
import com.lunacommand.hq.data.Artifact
import com.lunacommand.hq.data.RoomMessage
import com.lunacommand.hq.ui.AgentAvatar
import com.lunacommand.hq.ui.ArtifactDialog
import com.lunacommand.hq.ui.ArtifactGlyph
import com.lunacommand.hq.ui.StatusPill
import com.lunacommand.hq.ui.hexColor
import com.lunacommand.hq.ui.relTime
import com.lunacommand.hq.ui.theme.*

/**
 * The group thread — a WhatsApp-style chat room where every team member is an agent on its own
 * Codex account. The operator posts a task; the team converses, plans, builds, reviews, verifies.
 * Artifacts land inline as reviewable cards; gates are decided right in the chat.
 */
@Composable
fun RoomThreadScreen(roomId: String) {
    val full by AgentCore.roomFull.collectAsState()
    val loading by AgentCore.roomLoading.collectAsState()
    val typing by AgentCore.typingNames.collectAsState()
    val teamAgents by AgentCore.teamAgents.collectAsState()
    val accounts by AgentCore.accounts.collectAsState()

    var input by remember { mutableStateOf("") }
    var artifactMessage by remember { mutableStateOf<RoomMessage?>(null) }
    var changesTarget by remember { mutableStateOf<RoomMessage?>(null) }
    var changesText by remember { mutableStateOf("") }
    var showMembers by remember { mutableStateOf(false) }
    var showAddAgent by remember { mutableStateOf(false) }
    var confirmDelete by remember { mutableStateOf(false) }
    var policyMenu by remember { mutableStateOf(false) }

    val listState = rememberLazyListState()
    val messages = full?.messages.orEmpty()
    val room = full?.room
    val task = full?.task

    LaunchedEffect(messages.size, typing.size) {
        if (messages.isNotEmpty()) {
            runCatching { listState.animateScrollToItem(listState.layoutInfo.totalItemsCount.coerceAtLeast(1) - 1) }
        }
    }

    val pendingGate = messages.lastOrNull { it.artifact?.isGate == true }

    Column(Modifier.fillMaxSize().background(LunaBg)) {
        // ── header ──────────────────────────────────────────────────────────
        Surface(color = LunaPanel) {
            Column {
                Row(
                    Modifier.fillMaxWidth().padding(horizontal = 6.dp, vertical = 6.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    IconButton(onClick = { AgentCore.selectRoom(null) }) {
                        Icon(Icons.Default.ArrowBack, contentDescription = "Back to teams", tint = LunaText2)
                    }
                    Box(
                        modifier = Modifier.size(40.dp).clip(RoundedCornerShape(12.dp)).background(hexColor(room?.color).copy(alpha = 0.25f)),
                        contentAlignment = Alignment.Center
                    ) { Text(room?.emoji ?: "🧭", fontSize = 19.sp) }
                    Spacer(Modifier.width(8.dp))
                    Column(Modifier.weight(1f)) {
                        Text(room?.name ?: "Team", color = LunaText, fontWeight = FontWeight.Bold, fontSize = 15.sp, maxLines = 1)
                        val memberLine = room?.memberLine.orEmpty().ifEmpty { "no agents yet" }
                        Text(
                            if (task?.isRunning == true && task.phase.isNotBlank()) "$memberLine · phase: ${task.phase}" else memberLine,
                            color = LunaText3, fontSize = 9.sp, maxLines = 1
                        )
                    }
                    Box {
                        IconButton(onClick = { policyMenu = true }) {
                            Icon(Icons.Default.Tune, contentDescription = "Review policy", tint = LunaText2)
                        }
                        DropdownMenu(expanded = policyMenu, onDismissRequest = { policyMenu = false }, containerColor = LunaPanel2) {
                            listOf(
                                Triple("always_proceed", "Always Proceed", "no gates — full auto"),
                                Triple("plans_only", "Plan Approval Only", "approve the plan, rest auto-runs"),
                                Triple("review_all", "Review Everything", "you sign off every artifact")
                            ).forEach { (key, label, desc) ->
                                DropdownMenuItem(
                                    text = {
                                        Column {
                                            Text(label, color = if (room?.policy == key) LunaAmber else LunaText, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                                            Text(desc, color = LunaText3, fontSize = 9.sp)
                                        }
                                    },
                                    onClick = { policyMenu = false; AgentCore.setRoomPolicy(roomId, key) }
                                )
                            }
                        }
                    }
                    IconButton(onClick = { showMembers = true }) {
                        Icon(Icons.Default.PersonAdd, contentDescription = "Members", tint = LunaText2)
                    }
                    IconButton(onClick = { confirmDelete = true }) {
                        Icon(Icons.Default.Delete, contentDescription = "Delete team", tint = LunaText3)
                    }
                }
                if (room?.busy == true) {
                    LinearProgressIndicator(
                        modifier = Modifier.fillMaxWidth().height(2.dp),
                        color = LunaCyan,
                        trackColor = LunaPanel3
                    )
                }
            }
        }

        // ── gate callout ─────────────────────────────────────────────────────
        if (task?.needsGate == true && pendingGate?.artifact != null) {
            Surface(color = LunaAmber.copy(alpha = 0.12f)) {
                Row(
                    Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Icon(Icons.Default.Warning, contentDescription = null, tint = LunaAmber, modifier = Modifier.size(16.dp))
                    Text(
                        "The team is holding the ${pendingGate.artifact!!.type} for your approval.",
                        color = LunaAmber, fontSize = 11.sp, modifier = Modifier.weight(1f), lineHeight = 14.sp
                    )
                    TextButton(onClick = { artifactMessage = pendingGate }) { Text("REVIEW", color = LunaAmber, fontWeight = FontWeight.Bold, fontSize = 11.sp) }
                }
            }
        }

        // ── messages ─────────────────────────────────────────────────────────
        if (loading && messages.isEmpty()) {
            Box(Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.Center) {
                CircularProgressIndicator(color = LunaViolet2)
            }
        } else {
            LazyColumn(
                state = listState,
                modifier = Modifier.weight(1f).fillMaxWidth(),
                contentPadding = PaddingValues(horizontal = 12.dp, vertical = 10.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                items(messages.size, key = { messages[it].id }) { i ->
                    MessageRow(
                        msg = messages[i],
                        onOpenArtifact = { artifactMessage = it },
                        onApprove = { AgentCore.roomDecide(it.id, "approve") },
                        onRequestChanges = { changesTarget = it; changesText = "" }
                    )
                }
                if (typing.isNotEmpty()) {
                    item(key = "typing") {
                        Text(
                            "${typing.joinToString(", ")} ${if (typing.size > 1) "are" else "is"} typing…",
                            color = LunaText3, fontSize = 10.sp, fontStyle = androidx.compose.ui.text.font.FontStyle.Italic,
                            modifier = Modifier.padding(start = 8.dp, top = 2.dp)
                        )
                    }
                }
            }
        }

        // ── composer ─────────────────────────────────────────────────────────
        Surface(color = LunaPanel) {
            Column(Modifier.fillMaxWidth().padding(horizontal = 10.dp, vertical = 8.dp)) {
                if (task?.isRunning == true || room?.busy == true) {
                    Text(
                        "Team is working · phase ${task?.phase ?: "…"} · ${task?.tokensUsed?.let { "%,d".format(it) } ?: "0"} tokens",
                        color = LunaCyan, fontSize = 9.sp, letterSpacing = 0.5.sp, modifier = Modifier.padding(bottom = 6.dp)
                    )
                }
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = input,
                        onValueChange = { input = it },
                        placeholder = { Text(if (room?.busy == true) "the team is on a task — hold on…" else "Give the team a task…", fontSize = 12.sp) },
                        enabled = room?.busy != true,
                        maxLines = 4,
                        modifier = Modifier.weight(1f),
                        shape = RoundedCornerShape(18.dp),
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedBorderColor = LunaAmber, unfocusedBorderColor = LunaHairline,
                            focusedTextColor = LunaText, unfocusedTextColor = LunaText, disabledTextColor = LunaText3
                        )
                    )
                    FilledIconButton(
                        onClick = {
                            val t = input.trim()
                            if (t.isNotEmpty() && room?.busy != true) { AgentCore.dispatchTask(t); input = "" }
                        },
                        enabled = input.isNotBlank() && room?.busy != true,
                        modifier = Modifier.size(46.dp),
                        colors = IconButtonDefaults.filledIconButtonColors(containerColor = LunaAmber, disabledContainerColor = LunaPanel3)
                    ) {
                        Icon(Icons.Default.Send, contentDescription = "Send task", tint = Color(0xFF241A05))
                    }
                }
            }
        }
    }

    // ── artifact review dialog (full body + comments + gate actions) ──────────
    artifactMessage?.let { msg ->
        msg.artifact?.let { art ->
            ArtifactDialog(
                artifact = art,
                onDismiss = { artifactMessage = null },
                onApprove = { AgentCore.roomDecide(msg.id, "approve"); artifactMessage = null },
                onRequestChanges = { text -> AgentCore.roomDecide(msg.id, "changes", text); artifactMessage = null }
            )
        }
    }

    // ── quick "request changes" dialog from the card ─────────────────────────
    changesTarget?.let { msg ->
        AlertDialog(
            onDismissRequest = { changesTarget = null },
            containerColor = LunaPanel2,
            title = { Text("Send changes to the team", color = LunaText) },
            text = {
                OutlinedTextField(
                    value = changesText,
                    onValueChange = { changesText = it },
                    label = { Text("What should change?") },
                    modifier = Modifier.fillMaxWidth().height(120.dp),
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = LunaAmber, unfocusedBorderColor = LunaHairline,
                        focusedTextColor = LunaText, unfocusedTextColor = LunaText
                    )
                )
            },
            confirmButton = {
                Button(
                    onClick = { AgentCore.roomDecide(msg.id, "changes", changesText.trim()); changesTarget = null },
                    enabled = changesText.isNotBlank(),
                    colors = ButtonDefaults.buttonColors(containerColor = LunaRed)
                ) { Text("Send", color = Color(0xFF2A060D), fontWeight = FontWeight.Bold) }
            },
            dismissButton = { TextButton(onClick = { changesTarget = null }) { Text("Cancel", color = LunaText2) } }
        )
    }

    // ── members manager (unlimited seats) ─────────────────────────────────────
    if (showMembers) {
        AlertDialog(
            onDismissRequest = { showMembers = false },
            containerColor = LunaPanel2,
            title = {
                Column {
                    Text("Team members", color = LunaText, fontWeight = FontWeight.Bold)
                    Text("${room?.memberCount ?: 0} agents · every one on its own Codex seat — no cap", color = LunaText3, fontSize = 10.sp)
                }
            },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    androidx.compose.foundation.lazy.LazyColumn(
                        modifier = Modifier.heightIn(max = 320.dp),
                        verticalArrangement = Arrangement.spacedBy(4.dp)
                    ) {
                        items(teamAgents.size, key = { teamAgents[it].id }) { i ->
                            val agent = teamAgents[i]
                            val memberIds = room?.memberAgentIds.orEmpty()
                            val checked = agent.id in memberIds
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(10.dp))
                                    .clickable {
                                        AgentCore.setRoomMembers(roomId, if (checked) memberIds - agent.id else memberIds + agent.id)
                                    }
                                    .padding(8.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp)
                            ) {
                                AgentAvatar(agent.name, agent.color, size = 30, fontSize = 10)
                                Column(Modifier.weight(1f)) {
                                    Text(agent.name, color = LunaText, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                                    Text("${agent.roleHint} · ${agent.accountLabel}", color = LunaText3, fontSize = 9.sp)
                                }
                                Switch(
                                    checked = checked,
                                    onCheckedChange = { c ->
                                        AgentCore.setRoomMembers(roomId, if (c) memberIds + agent.id else memberIds - agent.id)
                                    },
                                    colors = SwitchDefaults.colors(checkedTrackColor = LunaViolet, uncheckedTrackColor = LunaPanel3, uncheckedBorderColor = LunaHairline)
                                )
                            }
                        }
                        if (teamAgents.isEmpty()) {
                            item { Text("Roster is empty — add your first agent below.", color = LunaAmber, fontSize = 11.sp, modifier = Modifier.padding(8.dp)) }
                        }
                    }
                    TextButton(onClick = { showMembers = false; showAddAgent = true }) {
                        Icon(Icons.Default.Add, contentDescription = null, tint = LunaAmber, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(6.dp))
                        Text("New agent on its own seat…", color = LunaAmber, fontWeight = FontWeight.SemiBold, fontSize = 12.sp)
                    }
                }
            },
            confirmButton = { TextButton(onClick = { showMembers = false }) { Text("Done", color = LunaAmber, fontWeight = FontWeight.Bold) } }
        )
    }

    if (showAddAgent) {
        AddAgentSheet(
            accounts = accounts,
            teamName = room?.name,
            onDismiss = { showAddAgent = false },
            onAdd = { name, role, seat, persona ->
                AgentCore.addAgent(name, role, seat, persona.takeIf { it.isNotBlank() }, joinRoomId = roomId)
                showAddAgent = false
            }
        )
    }

    if (confirmDelete) {
        AlertDialog(
            onDismissRequest = { confirmDelete = false },
            containerColor = LunaPanel2,
            title = { Text("Delete ${room?.name ?: "team"}?", color = LunaText) },
            text = { Text("The room and its thread are deleted. Agents stay in the roster.", color = LunaText2) },
            confirmButton = {
                TextButton(onClick = { confirmDelete = false; room?.let { AgentCore.deleteRoom(it.id) } }) {
                    Text("Delete", color = LunaRed, fontWeight = FontWeight.Bold)
                }
            },
            dismissButton = { TextButton(onClick = { confirmDelete = false }) { Text("Cancel", color = LunaText2) } }
        )
    }
}

@androidx.compose.runtime.Composable
private fun MessageRow(
    msg: RoomMessage,
    onOpenArtifact: (RoomMessage) -> Unit,
    onApprove: (RoomMessage) -> Unit,
    onRequestChanges: (RoomMessage) -> Unit
) {
    when (msg.authorKind) {
        "system" -> {
            if (msg.kind == "log") {
                Text(
                    "· ${msg.text}",
                    color = LunaText3, fontSize = 9.sp, fontFamily = FontFamily.Monospace,
                    maxLines = 1, overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.padding(horizontal = 6.dp)
                )
            } else {
                Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
                    Surface(color = LunaPanel3, shape = RoundedCornerShape(99.dp)) {
                        Text(
                            msg.text,
                            color = LunaText2, fontSize = 9.sp, lineHeight = 13.sp,
                            modifier = Modifier.padding(horizontal = 12.dp, vertical = 5.dp)
                        )
                    }
                }
            }
        }
        "operator" -> {
            Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.CenterEnd) {
                Surface(
                    color = LunaAmber.copy(alpha = 0.16f),
                    shape = RoundedCornerShape(topStart = 14.dp, topEnd = 14.dp, bottomStart = 14.dp, bottomEnd = 4.dp),
                    border = androidx.compose.foundation.BorderStroke(1.dp, LunaAmber.copy(alpha = 0.3f))
                ) {
                    Column(Modifier.padding(horizontal = 12.dp, vertical = 8.dp).widthIn(max = 280.dp)) {
                        Text("YOU", color = LunaAmber, fontSize = 8.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.5.sp)
                        Text(msg.text, color = LunaText, fontSize = 12.sp, lineHeight = 17.sp)
                        Text(relTime(msg.createdAt), color = LunaText3, fontSize = 8.sp, modifier = Modifier.padding(top = 3.dp))
                    }
                }
            }
        }
        else -> {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                AgentAvatar(msg.authorName, msg.color, size = 32, fontSize = 11)
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text(msg.authorName, color = hexColor(msg.color), fontSize = 10.sp, fontWeight = FontWeight.Bold)
                        msg.role?.let { Text(it.uppercase(), color = LunaText3, fontSize = 8.sp, letterSpacing = 1.2.sp) }
                        Text(relTime(msg.createdAt), color = LunaText3, fontSize = 8.sp)
                    }
                    val art = msg.artifact
                    if (art != null) {
                        ArtifactCard(art, onOpen = { onOpenArtifact(msg) }, onApprove = { onApprove(msg) }, onRequestChanges = { onRequestChanges(msg) })
                    } else {
                        Surface(
                            color = LunaPanel2,
                            shape = RoundedCornerShape(topStart = 4.dp, topEnd = 14.dp, bottomStart = 14.dp, bottomEnd = 14.dp),
                            border = androidx.compose.foundation.BorderStroke(1.dp, LunaHairline)
                        ) {
                            Text(
                                msg.text,
                                color = Color(0xFFD6D8EC), fontSize = 12.sp, lineHeight = 17.sp,
                                modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp).widthIn(max = 280.dp)
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun ArtifactCard(
    artifact: Artifact,
    onOpen: () -> Unit,
    onApprove: () -> Unit,
    onRequestChanges: () -> Unit
) {
    Surface(
        color = LunaPanel3,
        shape = RoundedCornerShape(topStart = 4.dp, topEnd = 14.dp, bottomStart = 14.dp, bottomEnd = 14.dp),
        border = androidx.compose.foundation.BorderStroke(1.dp, if (artifact.isGate) LunaAmber.copy(alpha = 0.5f) else LunaHairline),
        modifier = Modifier.widthIn(max = 300.dp).clickable(onClick = onOpen)
    ) {
        Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                ArtifactGlyph(artifact.type)
                Text(artifact.type.uppercase(), color = LunaViolet2, fontSize = 9.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.5.sp, modifier = Modifier.weight(1f))
                Text("v${artifact.version}", color = LunaText3, fontSize = 9.sp)
                StatusPill(artifact.status)
            }
            Text(artifact.title, color = LunaText, fontSize = 12.sp, fontWeight = FontWeight.Bold, lineHeight = 16.sp)
            Text(artifact.body, color = LunaText2, fontSize = 10.sp, lineHeight = 14.sp, maxLines = 6, overflow = TextOverflow.Ellipsis)
            if (artifact.comments.isNotEmpty()) {
                Text("${artifact.comments.size} note${if (artifact.comments.size > 1) "s" else ""}", color = LunaText3, fontSize = 9.sp)
            }
            if (artifact.isGate) {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Button(
                        onClick = onApprove,
                        colors = ButtonDefaults.buttonColors(containerColor = LunaGreen),
                        contentPadding = PaddingValues(horizontal = 12.dp, vertical = 4.dp),
                        modifier = Modifier.height(32.dp)
                    ) { Text("Approve", color = Color(0xFF04241A), fontSize = 11.sp, fontWeight = FontWeight.Bold) }
                    OutlinedButton(
                        onClick = onRequestChanges,
                        colors = ButtonDefaults.outlinedButtonColors(contentColor = LunaRed),
                        border = androidx.compose.foundation.BorderStroke(1.dp, LunaRed.copy(alpha = 0.6f)),
                        contentPadding = PaddingValues(horizontal = 12.dp, vertical = 4.dp),
                        modifier = Modifier.height(32.dp)
                    ) { Text("Changes…", fontSize = 11.sp, fontWeight = FontWeight.Bold) }
                }
            }
            Text("Tap to expand", color = LunaText3, fontSize = 8.sp)
        }
    }
}
