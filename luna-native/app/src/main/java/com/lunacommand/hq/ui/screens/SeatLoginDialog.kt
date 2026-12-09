package com.lunacommand.hq.ui.screens

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.ContentCopy
import androidx.compose.material.icons.filled.OpenInBrowser
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.lunacommand.hq.data.Account
import com.lunacommand.hq.data.AgentCore
import com.lunacommand.hq.ui.theme.*
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

private const val STATE_STARTING = "starting"
private const val STATE_CODE = "code"
private const val STATE_AUTHENTICATED = "authenticated"
private const val STATE_FAILED = "failed"

/**
 * "Log in with ChatGPT" for one agent seat — the device-auth flow, Antigravity-mobile style.
 * The server spawns `codex login --device-auth` with the seat's CODEX_HOME and returns the
 * one-time verification URL + user code. The operator authorizes THAT account in the browser;
 * the codex CLI polls OpenAI and writes auth.json on the server. No tokens reach the phone.
 */
@Composable
fun SeatLoginDialog(seat: Account, onDismiss: () -> Unit) {
    var state by remember { mutableStateOf(STATE_STARTING) }
    var uri by remember { mutableStateOf<String?>(null) }
    var code by remember { mutableStateOf<String?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var checking by remember { mutableStateOf(false) }
    var copied by remember { mutableStateOf(false) }
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    // kick off the flow once
    LaunchedEffect(seat.id) {
        val res = AgentCore.startSeatLogin(seat.id)
        when {
            res.state == STATE_AUTHENTICATED -> state = STATE_AUTHENTICATED
            res.verificationUri != null && res.userCode != null -> {
                uri = res.verificationUri; code = res.userCode; state = STATE_CODE
            }
            res.verificationUri != null && res.userCode == null -> { // URL without code yet — keep polling
                uri = res.verificationUri; state = STATE_CODE
            }
            else -> { error = res.error ?: "the server did not return a device code — is the codex CLI installed there (`npm i -g @openai/codex`) and this seat given a codexHome?"; state = STATE_FAILED }
        }
    }

    // poll until the operator authorizes (or it fails)
    LaunchedEffect(state) {
        if (state == STATE_CODE) {
            while (state == STATE_CODE) {
                delay(2_500)
                val res = AgentCore.pollSeatLogin(seat.id)
                when (res.state) {
                    STATE_AUTHENTICATED -> { state = STATE_AUTHENTICATED; AgentCore.refreshAll() }
                    "failed" -> { error = res.error ?: "authorization did not complete"; state = STATE_FAILED }
                    else -> if (res.verificationUri != null && uri == null) uri = res.verificationUri
                        else if (res.userCode != null && code == null) code = res.userCode
                }
            }
        }
    }

    AlertDialog(
        onDismissRequest = { if (state == STATE_CODE) AgentCore.cancelSeatLoginAsync(seat.id); onDismiss() },
        containerColor = LunaPanel2,
        title = { Text("Log in — ${seat.label}", color = LunaText, fontWeight = FontWeight.Bold) },
        text = {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                when (state) {
                    STATE_STARTING -> {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                            CircularProgressIndicator(color = LunaViolet2, modifier = Modifier.size(22.dp), strokeWidth = 2.dp)
                            Text("Asking the server for a device code…", color = LunaText2, fontSize = 12.sp)
                        }
                    }
                    STATE_CODE -> {
                        Text(
                            "Sign in as the ChatGPT account for this agent seat (${seat.label} · ${seat.plan}). The code is one-time and expires in ~15 minutes.",
                            color = LunaText2, fontSize = 11.sp, lineHeight = 15.sp
                        )
                        Surface(
                            color = Color(0xFF05060B),
                            shape = RoundedCornerShape(12.dp),
                            border = androidx.compose.foundation.BorderStroke(1.dp, LunaAmber.copy(alpha = 0.45f)),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Column(Modifier.padding(16.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                Text("DEVICE CODE", color = LunaText3, fontSize = 8.sp, letterSpacing = 2.sp, fontWeight = FontWeight.Bold)
                                Text(
                                    code ?: "waiting for code…",
                                    color = LunaAmber, fontSize = 28.sp, fontWeight = FontWeight.Bold,
                                    fontFamily = FontFamily.Monospace, letterSpacing = 4.sp, textAlign = TextAlign.Center
                                )
                                if (code != null) {
                                    TextButton(onClick = {
                                        val clip = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                                        clip.setPrimaryClip(ClipData.newPlainText("device code", code))
                                        copied = true
                                    }) {
                                        Icon(Icons.Default.ContentCopy, contentDescription = null, tint = LunaText2, modifier = Modifier.size(14.dp))
                                        Spacer(Modifier.width(6.dp))
                                        Text(if (copied) "Copied" else "Copy code", color = LunaText2, fontSize = 11.sp)
                                    }
                                }
                            }
                        }
                        uri?.let { u ->
                            Text(u, color = LunaCyan, fontSize = 10.sp, fontFamily = FontFamily.Monospace)
                            Button(
                                onClick = {
                                    try {
                                        context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(u)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                                    } catch (_: Exception) { /* no browser — user can open the URL from the copy */ }
                                },
                                modifier = Modifier.fillMaxWidth(),
                                colors = ButtonDefaults.buttonColors(containerColor = LunaAmber)
                            ) {
                                Icon(Icons.Default.OpenInBrowser, contentDescription = null, tint = Color(0xFF241A05))
                                Spacer(Modifier.width(8.dp))
                                Text("Open sign-in page", color = Color(0xFF241A05), fontWeight = FontWeight.Bold)
                            }
                        }
                        TextButton(
                            onClick = { checking = true; scope.launch { val r = AgentCore.pollSeatLogin(seat.id); checking = false; when (r.state) { STATE_AUTHENTICATED -> { state = STATE_AUTHENTICATED; AgentCore.refreshAll() } STATE_FAILED -> { error = r.error ?: "authorization did not complete"; state = STATE_FAILED } else -> {} } } },
                            enabled = !checking
                        ) {
                            Text(if (checking) "Checking…" else "I've authorized — check now", color = LunaCyan, fontSize = 12.sp)
                        }
                        Text("Tokens never leave your server — this dialog only shows the one-time code.", color = LunaText3, fontSize = 9.sp)
                    }
                    STATE_AUTHENTICATED -> {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                            Box(
                                modifier = Modifier.size(38.dp).clip(RoundedCornerShape(99.dp)).background(LunaGreen.copy(alpha = 0.18f)),
                                contentAlignment = Alignment.Center
                            ) { Icon(Icons.Default.Check, contentDescription = null, tint = LunaGreen) }
                            Column {
                                Text("Seat is signed in", color = LunaGreen, fontWeight = FontWeight.Bold, fontSize = 13.sp)
                                Text("Agents on ${seat.label} can run Codex now.", color = LunaText2, fontSize = 10.sp)
                            }
                        }
                    }
                    else -> {
                        Text(error ?: "sign-in failed", color = LunaRed, fontSize = 11.sp, lineHeight = 15.sp)
                    }
                }
            }
        },
        confirmButton = {
            when (state) {
                STATE_AUTHENTICATED -> TextButton(onClick = onDismiss) { Text("Done", color = LunaGreen, fontWeight = FontWeight.Bold) }
                STATE_FAILED -> TextButton(onClick = onDismiss) { Text("Close", color = LunaText2) }
                STATE_CODE -> TextButton(onClick = { AgentCore.cancelSeatLoginAsync(seat.id); onDismiss() }) { Text("Cancel sign-in", color = LunaRed) }
                else -> TextButton(onClick = onDismiss) { Text("Close", color = LunaText2) }
            }
        },
        dismissButton = {}
    )
}
