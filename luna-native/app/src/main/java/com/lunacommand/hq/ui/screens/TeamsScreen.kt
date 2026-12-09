package com.lunacommand.hq.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.lunacommand.hq.data.AgentCore
import com.lunacommand.hq.data.RoomSummary
import com.lunacommand.hq.data.TeamAgent
import com.lunacommand.hq.ui.hexColor
import com.lunacommand.hq.ui.relTime
import com.lunacommand.hq.ui.theme.*

private val EMOJIS = listOf("🧭", "🚀", "🦊", "🛠", "🛡", "🔬", "⚡", "🌙", "🐙", "🏗")

/**
 * The WhatsApp-style teams list. Every row is a room; tapping it opens the group thread.
 * The + button creates a new team and picks who's in it — unlimited agents, one seat each.
 */
@Composable
fun TeamsScreen() {
    val rooms by AgentCore.rooms.collectAsState()
    val teamAgents by AgentCore.teamAgents.collectAsState()
    var showCreate by remember { mutableStateOf(false) }
    var deleteTarget by remember { mutableStateOf<RoomSummary?>(null) }

    Box(Modifier.fillMaxSize().background(LunaBg)) {
        Column(Modifier.fillMaxSize()) {
            Column(Modifier.padding(horizontal = 16.dp).padding(top = 14.dp, bottom = 10.dp)) {
                Text("Teams", color = LunaText, fontSize = 24.sp, fontWeight = FontWeight.Bold, letterSpacing = (-0.5).sp)
                Text(
                    "Group chats for your agent fleet. Hand the team a task — they plan, build, review and verify together.",
                    color = LunaText3, fontSize = 11.sp, lineHeight = 15.sp
                )
            }

            if (rooms.isEmpty()) {
                Box(Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.Center) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(12.dp), modifier = Modifier.padding(32.dp)) {
                        Text("🧑‍🚀", fontSize = 44.sp)
                        Text("No teams yet", color = LunaText, fontSize = 17.sp, fontWeight = FontWeight.Bold)
                        Text(
                            "Create your first team. Add as many agents as you have Codex seats — every agent gets the floor in the thread.",
                            color = LunaText2, fontSize = 12.sp, lineHeight = 17.sp
                        )
                        Button(
                            onClick = { showCreate = true },
                            colors = ButtonDefaults.buttonColors(containerColor = LunaAmber)
                        ) { Text("Create a team", color = Color(0xFF241A05), fontWeight = FontWeight.Bold) }
                    }
                }
            } else {
                LazyColumn(
                    modifier = Modifier.weight(1f),
                    contentPadding = PaddingValues(horizontal = 12.dp, vertical = 4.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    items(rooms, key = { it.id }) { room ->
                        RoomRow(
                            room = room,
                            onOpen = { AgentCore.selectRoom(room.id) },
                            onDelete = { deleteTarget = room }
                        )
                    }
                    item { Spacer(Modifier.height(84.dp)) }
                }
            }
        }

        FloatingActionButton(
            onClick = { showCreate = true },
            containerColor = LunaAmber,
            contentColor = Color(0xFF241A05),
            modifier = Modifier.align(Alignment.BottomEnd).padding(18.dp)
        ) { Icon(Icons.Default.Add, contentDescription = "New team") }
    }

    if (showCreate) {
        CreateTeamDialog(
            teamAgents = teamAgents,
            onDismiss = { showCreate = false },
            onCreate = { name, emoji, policy, ids ->
                showCreate = false
                AgentCore.createRoom(name, emoji, policy, ids)
            }
        )
    }

    deleteTarget?.let { room ->
        AlertDialog(
            onDismissRequest = { deleteTarget = null },
            containerColor = LunaPanel2,
            title = { Text("Delete ${room.name}?", color = LunaText) },
            text = { Text("The room and its thread history are deleted from the server. Agents stay in the roster.", color = LunaText2) },
            confirmButton = {
                TextButton(onClick = { AgentCore.deleteRoom(room.id); deleteTarget = null }) { Text("Delete", color = LunaRed, fontWeight = FontWeight.Bold) }
            },
            dismissButton = { TextButton(onClick = { deleteTarget = null }) { Text("Cancel", color = LunaText2) } }
        )
    }
}

@Composable
private fun RoomRow(room: RoomSummary, onOpen: () -> Unit, onDelete: () -> Unit) {
    var menuOpen by remember { mutableStateOf(false) }
    Surface(
        color = LunaPanel2,
        shape = RoundedCornerShape(18.dp),
        border = androidx.compose.foundation.BorderStroke(1.dp, LunaHairline),
        modifier = Modifier.fillMaxWidth().clickable(onClick = onOpen)
    ) {
        Row(
            Modifier.padding(12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Box(
                modifier = Modifier.size(52.dp).clip(RoundedCornerShape(15.dp)).background(hexColor(room.color).copy(alpha = 0.22f)),
                contentAlignment = Alignment.Center
            ) { Text(room.emoji, fontSize = 24.sp) }

            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(room.name, color = LunaText, fontWeight = FontWeight.Bold, fontSize = 15.sp, modifier = Modifier.weight(1f), maxLines = 1)
                    Text(relTime(room.lastMessageAt), color = LunaText3, fontSize = 10.sp)
                }
                Text(room.memberLine.ifEmpty { "No agents yet" }, color = LunaText3, fontSize = 10.sp, maxLines = 1)
                val last = room.lastMessage
                Text(
                    if (last != null) "${last.author}: ${last.text.replace('\n', ' ')}" else "No messages yet — say hi or give them a task",
                    color = LunaText2, fontSize = 11.sp, maxLines = 1,
                    overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis
                )
            }

            Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(6.dp)) {
                when {
                    room.gatePending -> Surface(color = LunaAmber.copy(alpha = 0.16f), shape = RoundedCornerShape(99.dp)) {
                        Text("REVIEW", color = LunaAmber, fontSize = 8.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.sp, modifier = Modifier.padding(horizontal = 7.dp, vertical = 3.dp))
                    }
                    room.busy -> Surface(color = LunaCyan.copy(alpha = 0.12f), shape = RoundedCornerShape(99.dp)) {
                        Text("WORKING", color = LunaCyan, fontSize = 8.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.sp, modifier = Modifier.padding(horizontal = 7.dp, vertical = 3.dp))
                    }
                }
                Box {
                    IconButton(onClick = { menuOpen = true }, modifier = Modifier.size(32.dp)) {
                        Icon(Icons.Default.MoreVert, contentDescription = "More", tint = LunaText3)
                    }
                    DropdownMenu(expanded = menuOpen, onDismissRequest = { menuOpen = false }, containerColor = LunaPanel2) {
                        DropdownMenuItem(
                            text = { Text("Delete team", color = LunaRed, fontSize = 12.sp) },
                            onClick = { menuOpen = false; onDelete() }
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun CreateTeamDialog(
    teamAgents: List<TeamAgent>,
    onDismiss: () -> Unit,
    onCreate: (name: String, emoji: String, policy: String, memberIds: List<String>) -> Unit
) {
    var name by remember { mutableStateOf("") }
    var emoji by remember { mutableStateOf(EMOJIS.first()) }
    var policy by remember { mutableStateOf("plans_only") }
    var selected by remember { mutableStateOf(teamAgents.map { it.id }.toSet()) }

    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = LunaPanel2,
        title = { Text("New team", color = LunaText, fontWeight = FontWeight.Bold) },
        text = {
            Column(
                modifier = Modifier.heightIn(max = 480.dp).verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                OutlinedTextField(
                    value = name,
                    onValueChange = { name = it },
                    label = { Text("Team name") },
                    placeholder = { Text("e.g. Release Squad") },
                    singleLine = true,
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = LunaAmber, unfocusedBorderColor = LunaHairline,
                        focusedTextColor = LunaText, unfocusedTextColor = LunaText
                    )
                )

                Text("ICON", color = LunaText3, fontSize = 9.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.5.sp)
                androidx.compose.foundation.lazy.LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    items(EMOJIS.size) { i ->
                        val e = EMOJIS[i]
                        Box(
                            modifier = Modifier
                                .size(38.dp)
                                .clip(RoundedCornerShape(10.dp))
                                .background(if (emoji == e) LunaViolet.copy(alpha = 0.4f) else LunaPanel3)
                                .clickable { emoji = e },
                            contentAlignment = Alignment.Center
                        ) { Text(e, fontSize = 19.sp) }
                    }
                }

                Text("REVIEW POLICY", color = LunaText3, fontSize = 9.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.5.sp)
                listOf(
                    Triple("always_proceed", "Always Proceed", "No gates — the team ships end-to-end"),
                    Triple("plans_only", "Plan Approval Only", "You approve the plan; the rest auto-runs"),
                    Triple("review_all", "Review Everything", "You sign off plan, walkthrough and verification")
                ).forEach { (key, label, desc) ->
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(10.dp))
                            .background(if (policy == key) LunaViolet.copy(alpha = 0.18f) else LunaPanel3)
                            .clickable { policy = key }
                            .padding(10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        RadioButton(
                            selected = policy == key,
                            onClick = { policy = key },
                            colors = RadioButtonDefaults.colors(selectedColor = LunaViolet2, unselectedColor = LunaText3)
                        )
                        Column {
                            Text(label, color = LunaText, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                            Text(desc, color = LunaText3, fontSize = 9.sp)
                        }
                    }
                }

                Text("AGENTS — ${selected.size} selected · unlimited, one seat each", color = LunaText3, fontSize = 9.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.5.sp)
                if (teamAgents.isEmpty()) {
                    Text("No agents in the roster yet — the team will be created empty; add agents after.", color = LunaAmber, fontSize = 10.sp)
                }
                teamAgents.forEach { agent ->
                    val checked = agent.id in selected
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(10.dp))
                            .clickable { selected = if (checked) selected - agent.id else selected + agent.id }
                            .padding(8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        com.lunacommand.hq.ui.AgentAvatar(agent.name, agent.color, size = 30, fontSize = 10)
                        Column(Modifier.weight(1f)) {
                            Text(agent.name, color = LunaText, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                            Text("${agent.roleHint} · seat: ${agent.accountLabel}", color = LunaText3, fontSize = 9.sp)
                        }
                        Checkbox(
                            checked = checked,
                            onCheckedChange = { c -> selected = if (c) selected + agent.id else selected - agent.id },
                            colors = CheckboxDefaults.colors(checkedColor = LunaViolet2, checkmarkColor = Color(0xFF0D0B16))
                        )
                    }
                }
            }
        },
        confirmButton = {
            Button(
                onClick = { if (name.isNotBlank()) onCreate(name.trim(), emoji, policy, selected.toList()) },
                enabled = name.isNotBlank(),
                colors = ButtonDefaults.buttonColors(containerColor = LunaAmber, disabledContainerColor = LunaPanel3)
            ) { Text("Create team", color = Color(0xFF241A05), fontWeight = FontWeight.Bold) }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel", color = LunaText2) } }
    )
}
