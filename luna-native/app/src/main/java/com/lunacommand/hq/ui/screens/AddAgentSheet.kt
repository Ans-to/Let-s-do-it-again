package com.lunacommand.hq.ui.screens

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.lunacommand.hq.data.Account
import com.lunacommand.hq.ui.theme.*

private val ROLES = listOf("Planner", "Builder", "Reviewer", "Verifier", "Specialist")

/**
 * Add an unlimited number of agents — every agent is bound to exactly one Codex account seat.
 * Seats are the only limit; the code imposes none.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AddAgentSheet(
    accounts: List<Account>,
    teamName: String?,
    onDismiss: () -> Unit,
    onAdd: (name: String, roleHint: String, accountId: String, persona: String) -> Unit
) {
    var name by remember { mutableStateOf("") }
    var role by remember { mutableStateOf("Specialist") }
    var persona by remember { mutableStateOf("") }
    var seatId by remember { mutableStateOf(accounts.firstOrNull()?.id ?: "") }
    var seatExpanded by remember { mutableStateOf(false) }
    val selectedSeat = accounts.firstOrNull { it.id == seatId }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        containerColor = LunaPanel2,
        dragHandle = { BottomSheetDefaults.DragHandle(color = LunaText3) }
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp)
                .padding(bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            Text(
                if (teamName != null) "Add an agent to $teamName" else "Add an agent to the roster",
                color = LunaText, fontSize = 18.sp, fontWeight = FontWeight.Bold
            )
            Text(
                "Every agent runs on its own Codex account — add as many as you have seats. No roster cap.",
                color = LunaText3, fontSize = 11.sp, lineHeight = 15.sp
            )

            OutlinedTextField(
                value = name,
                onValueChange = { name = it },
                label = { Text("Agent name") },
                placeholder = { Text("e.g. Nova") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
                colors = OutlinedTextFieldDefaults.colors(
                    focusedBorderColor = LunaAmber, unfocusedBorderColor = LunaHairline,
                    focusedTextColor = LunaText, unfocusedTextColor = LunaText
                )
            )

            Text("ROLE", color = LunaText3, fontSize = 9.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.5.sp)
            androidx.compose.foundation.lazy.LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                items(ROLES.size) { i ->
                    val r = ROLES[i]
                    FilterChip(
                        selected = role == r,
                        onClick = { role = r },
                        label = { Text(r, fontSize = 11.sp) },
                        colors = FilterChipDefaults.filterChipColors(
                            selectedContainerColor = LunaViolet.copy(alpha = 0.35f),
                            selectedLabelColor = LunaViolet2,
                            labelColor = LunaText2,
                            containerColor = LunaPanel3
                        )
                    )
                }
            }

            Text("ACCOUNT SEAT — this agent's exclusive Codex login", color = LunaText3, fontSize = 9.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.5.sp)
            if (accounts.isEmpty()) {
                Surface(color = LunaPanel, shape = androidx.compose.foundation.shape.RoundedCornerShape(10.dp)) {
                    Text(
                        "No seats configured on agent-core. Define LUNA_ACCOUNTS and restart the server (see agent-core/.env.example).",
                        color = LunaAmber, fontSize = 11.sp, lineHeight = 15.sp, modifier = Modifier.padding(12.dp)
                    )
                }
            } else {
                Box {
                    Surface(
                        color = LunaPanel3,
                        shape = androidx.compose.foundation.shape.RoundedCornerShape(12.dp),
                        border = androidx.compose.foundation.BorderStroke(1.dp, LunaHairline),
                        modifier = Modifier.fillMaxWidth().clickable { seatExpanded = true }
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 14.dp, vertical = 12.dp).fillMaxWidth(),
                            verticalAlignment = androidx.compose.ui.Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            Column(Modifier.weight(1f)) {
                                Text(
                                    selectedSeat?.let { "${it.label} · ${it.plan}" } ?: "Pick a seat",
                                    color = LunaText, fontSize = 13.sp, fontWeight = FontWeight.SemiBold
                                )
                                selectedSeat?.let {
                                    Text(
                                        if (it.configured) "ready on the server" else "needs login on the server",
                                        color = if (it.configured) LunaGreen else LunaAmber, fontSize = 9.sp
                                    )
                                }
                            }
                            Text("▾", color = LunaText2, fontSize = 14.sp)
                        }
                    }
                    DropdownMenu(expanded = seatExpanded, onDismissRequest = { seatExpanded = false }, containerColor = LunaPanel2) {
                        accounts.forEach { a ->
                            DropdownMenuItem(
                                text = {
                                    Column {
                                        Text("${a.label} · ${a.plan}", color = LunaText, fontSize = 12.sp)
                                        Text(if (a.configured) "ready" else "needs login on the server", color = if (a.configured) LunaGreen else LunaAmber, fontSize = 9.sp)
                                    }
                                },
                                trailingIcon = { if (a.id == seatId) Icon(Icons.Default.Check, contentDescription = null, tint = LunaGreen) },
                                onClick = { seatId = a.id; seatExpanded = false }
                            )
                        }
                    }
                }
            }

            OutlinedTextField(
                value = persona,
                onValueChange = { persona = it },
                label = { Text("Persona / standing instructions (optional)") },
                placeholder = { Text("e.g. Allergic to scope creep. Prefer small, tested diffs.") },
                minLines = 2,
                maxLines = 4,
                modifier = Modifier.fillMaxWidth(),
                colors = OutlinedTextFieldDefaults.colors(
                    focusedBorderColor = LunaAmber, unfocusedBorderColor = LunaHairline,
                    focusedTextColor = LunaText, unfocusedTextColor = LunaText
                )
            )

            Button(
                onClick = { onAdd(name.trim(), role, seatId, persona.trim()) },
                enabled = name.isNotBlank() && seatId.isNotBlank(),
                modifier = Modifier.fillMaxWidth(),
                colors = ButtonDefaults.buttonColors(containerColor = LunaAmber, disabledContainerColor = LunaPanel3)
            ) {
                Text(
                    "Add to team",
                    color = if (name.isNotBlank() && seatId.isNotBlank()) Color(0xFF241A05) else LunaText3,
                    fontWeight = FontWeight.Bold
                )
            }
        }
    }
}
