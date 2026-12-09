package com.lunacommand.hq.ui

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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.lunacommand.hq.data.Artifact
import com.lunacommand.hq.ui.theme.*

/** Small status pill — mirrors the web console's review-state language. */
@Composable
fun StatusPill(status: String, modifier: Modifier = Modifier) {
    val (fg, bg) = when (status) {
        "done", "approved" -> LunaGreen to LunaGreen.copy(alpha = 0.12f)
        "changes_requested" -> LunaRed to LunaRed.copy(alpha = 0.12f)
        "failed" -> LunaRed to LunaRed.copy(alpha = 0.12f)
        "awaiting_plan_review", "awaiting_artifact_review", "pending", "running" -> LunaAmber to LunaAmber.copy(alpha = 0.14f)
        else -> LunaCyan to LunaCyan.copy(alpha = 0.12f)
    }
    Text(
        text = status.replace('_', ' ').uppercase(),
        modifier = modifier
            .clip(RoundedCornerShape(6.dp))
            .background(bg)
            .border(1.dp, fg.copy(alpha = 0.4f), RoundedCornerShape(6.dp))
            .padding(horizontal = 8.dp, vertical = 4.dp),
        color = fg,
        fontSize = 9.sp,
        fontWeight = FontWeight.Bold,
        letterSpacing = 1.sp
    )
}

@Composable
fun ArtifactGlyph(type: String) = Text(
    when (type) {
        "tasklist" -> "☑"
        "plan" -> "🗺"
        "walkthrough" -> "🛠"
        "verification" -> "🛡"
        else -> "📄"
    },
    fontSize = 20.sp
)

/** Full-screen-ish artifact review dialog — Approve / Request changes, exactly the Antigravity gate. */
@Composable
fun ArtifactDialog(
    artifact: Artifact,
    onDismiss: () -> Unit,
    onApprove: () -> Unit,
    onRequestChanges: (String) -> Unit
) {
    var changesMode by remember { mutableStateOf(false) }
    var feedback by remember { mutableStateOf("") }

    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = LunaPanel2,
        title = {
            Column {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Surface(color = LunaViolet.copy(alpha = 0.18f), shape = RoundedCornerShape(8.dp)) {
                        Text(artifact.type.uppercase(), Modifier.padding(horizontal = 8.dp, vertical = 3.dp), color = LunaViolet2, fontSize = 9.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.sp)
                    }
                    Text(
                        if (artifact.simulated) "SIMULATED" else "LIVE · LUNA-6",
                        color = if (artifact.simulated) LunaViolet2 else LunaGreen,
                        fontSize = 8.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.sp
                    )
                    Text("v${artifact.version}", color = LunaText3, fontSize = 10.sp)
                }
                Spacer(Modifier.height(8.dp))
                Text(artifact.title, color = LunaText, fontSize = 16.sp, fontWeight = FontWeight.Bold, lineHeight = 20.sp)
            }
        },
        text = {
            Column(modifier = Modifier.heightIn(max = 420.dp)) {
                Column(
                    modifier = Modifier
                        .weight(1f, fill = false)
                        .verticalScroll(rememberScrollState())
                ) {
                    Text(artifact.body, color = Color(0xFFD6D8EC), fontSize = 12.sp, lineHeight = 17.sp)
                    if (artifact.comments.isNotEmpty()) {
                        Spacer(Modifier.height(12.dp))
                        Text("NOTES", color = LunaText3, fontSize = 9.sp, letterSpacing = 1.5.sp, fontWeight = FontWeight.Bold)
                        artifact.comments.forEach { c ->
                            Spacer(Modifier.height(6.dp))
                            Surface(color = LunaPanel3, shape = RoundedCornerShape(8.dp)) {
                                Row(Modifier.padding(8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    Text(c.author.uppercase(), color = LunaAmber, fontSize = 8.sp, fontWeight = FontWeight.Bold)
                                    Text(c.text, color = LunaText2, fontSize = 11.sp)
                                }
                            }
                        }
                    }
                }
                if (changesMode) {
                    Spacer(Modifier.height(10.dp))
                    OutlinedTextField(
                        value = feedback,
                        onValueChange = { feedback = it },
                        label = { Text("What should change?") },
                        placeholder = { Text("e.g. Keep system default, but manual override wins until the OS flips") },
                        modifier = Modifier.fillMaxWidth().height(110.dp),
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedBorderColor = LunaAmber,
                            unfocusedBorderColor = LunaHairline,
                            focusedTextColor = LunaText,
                            unfocusedTextColor = LunaText
                        )
                    )
                }
            }
        },
        confirmButton = {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                if (changesMode) {
                    TextButton(onClick = { changesMode = false }) { Text("Cancel", color = LunaText2) }
                    Button(
                        onClick = { if (feedback.isNotBlank()) { onRequestChanges(feedback.trim()); onDismiss() } },
                        colors = ButtonDefaults.buttonColors(containerColor = LunaRed)
                    ) { Text("Send to agent", color = Color(0xFF2A060D), fontWeight = FontWeight.Bold) }
                } else {
                    TextButton(onClick = { changesMode = true }) { Text("Request changes", color = LunaRed) }
                    if (artifact.status != "approved") {
                        Button(
                            onClick = { onApprove(); onDismiss() },
                            colors = ButtonDefaults.buttonColors(containerColor = LunaGreen)
                        ) { Text("Approve", color = Color(0xFF04241A), fontWeight = FontWeight.Bold) }
                    }
                }
            }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Close", color = LunaText2) } }
    )
}

@Composable
fun SectionLabel(text: String, modifier: Modifier = Modifier) {
    Text(
        text.uppercase(),
        color = LunaText3,
        fontSize = 9.sp,
        fontWeight = FontWeight.Bold,
        letterSpacing = 1.6.sp,
        modifier = modifier.padding(vertical = 4.dp)
    )
}

// ── rooms · shared chat composables ───────────────────────────────────────────

/** Parse "#rrggbb" (or "#aarrggbb") to a Compose Color — theme-independent per agent. */
fun hexColor(hex: String?, fallback: Color = LunaViolet): Color {
    return try {
        val h = hex?.removePrefix("#")?.trim() ?: return fallback
        when (h.length) {
            6 -> Color(android.graphics.Color.parseColor("#$h"))
            8 -> Color(android.graphics.Color.parseColor("#$h"))
            else -> fallback
        }
    } catch (_: Exception) { fallback }
}

/** Round avatar with 1–2 initials, tinted per agent. */
@Composable
fun AgentAvatar(name: String, colorHex: String, size: Int = 36, fontSize: Int = 13) {
    val initials = name.trim().split(Regex("\\s+")).filter { it.isNotEmpty() }.take(2).joinToString("") { it.take(1).uppercase() }.ifEmpty { "?" }
    Box(
        modifier = Modifier
            .size(size.dp)
            .clip(RoundedCornerShape(if (size > 44) 14.dp else 99.dp))
            .background(hexColor(colorHex)),
        contentAlignment = Alignment.Center
    ) {
        Text(initials, color = Color(0xFF0B0C14), fontWeight = FontWeight.Bold, fontSize = fontSize.sp)
    }
}

/** Compact relative timestamp for chat rows (14:02 today, otherwise 12 Aug 14:02). */
fun relTime(at: Long): String {
    val then = java.util.Calendar.getInstance().apply { timeInMillis = at }
    val nowCal = java.util.Calendar.getInstance()
    val sameDay = then.get(java.util.Calendar.YEAR) == nowCal.get(java.util.Calendar.YEAR) &&
        then.get(java.util.Calendar.DAY_OF_YEAR) == nowCal.get(java.util.Calendar.DAY_OF_YEAR)
    val fmt = if (sameDay) java.text.SimpleDateFormat("HH:mm", java.util.Locale.US)
              else java.text.SimpleDateFormat("d MMM HH:mm", java.util.Locale.US)
    return fmt.format(java.util.Date(at))
}

/** Human label for a review policy. */
fun policyLabel(policy: String): String = when (policy) {
    "always_proceed" -> "Always Proceed"
    "review_all" -> "Review Everything"
    else -> "Plan Approval Only"
}
