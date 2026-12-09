package com.lunacommand.hq.data

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.TimeUnit

enum class ConnectionState { DISCONNECTED, CONNECTING, CONNECTED, DEGRADED, ERROR }
enum class TabScreen { TEAMS, CONSOLE, FLEET, SETTINGS }

/**
 * Repository + live link between the Compose UI and a Luna Command agent-core server.
 * The server holds the actual Codex sessions (one CODEX_HOME per account) — this object
 * is the transport: REST for actions, one WebSocket for live frames (rooms + missions).
 */
object AgentCore {

    private val scope = CoroutineScope(Dispatchers.IO + SupervisorJob())
    private val JSON = "application/json; charset=utf-8".toMediaType()
    private val client = OkHttpClient.Builder()
        .connectTimeout(10, TimeUnit.SECONDS)
        .readTimeout(30, TimeUnit.SECONDS)
        .pingInterval(20, TimeUnit.SECONDS)
        .build()

    private fun appContext() = CtxHolder.appContext

    // ── persisted connection settings ─────────────────────────────────────────
    private val prefs by lazy { appContext().getSharedPreferences("luna_core", android.content.Context.MODE_PRIVATE) }

    var serverUrl: String
        get() = prefs.getString("server_url", "http://10.0.2.2:8787")!!
        set(v) = prefs.edit().putString("server_url", v.trim().trimEnd('/')).apply()

    var token: String
        get() = prefs.getString("token", "")!!
        set(v) = prefs.edit().putString("token", v.trim()).apply()

    // ── observable state ──────────────────────────────────────────────────────
    private val _connection = MutableStateFlow(ConnectionState.DISCONNECTED)
    val connection: StateFlow<ConnectionState> = _connection.asStateFlow()

    private val _meta = MutableStateFlow<Meta?>(null)
    val meta: StateFlow<Meta?> = _meta.asStateFlow()

    private val _accounts = MutableStateFlow<List<Account>>(emptyList())
    val accounts: StateFlow<List<Account>> = _accounts.asStateFlow()

    private val _missions = MutableStateFlow<List<Mission>>(emptyList())
    val missions: StateFlow<List<Mission>> = _missions.asStateFlow()

    private val _detail = MutableStateFlow<Mission?>(null)
    val detail: StateFlow<Mission?> = _detail.asStateFlow()

    private val _detailLoading = MutableStateFlow(false)
    val detailLoading: StateFlow<Boolean> = _detailLoading.asStateFlow()

    private val _notice = MutableStateFlow<String?>(null)
    val notice: StateFlow<String?> = _notice.asStateFlow()

    private val _selectedMissionId = MutableStateFlow<String?>(null)
    val selectedMissionId: StateFlow<String?> = _selectedMissionId.asStateFlow()

    // rooms — the primary product surface
    private val _rooms = MutableStateFlow<List<RoomSummary>>(emptyList())
    val rooms: StateFlow<List<RoomSummary>> = _rooms.asStateFlow()

    private val _teamAgents = MutableStateFlow<List<TeamAgent>>(emptyList())
    val teamAgents: StateFlow<List<TeamAgent>> = _teamAgents.asStateFlow()

    private val _selectedRoomId = MutableStateFlow<String?>(null)
    val selectedRoomId: StateFlow<String?> = _selectedRoomId.asStateFlow()

    private val _roomFull = MutableStateFlow<RoomFull?>(null)
    val roomFull: StateFlow<RoomFull?> = _roomFull.asStateFlow()

    private val _roomLoading = MutableStateFlow(false)
    val roomLoading: StateFlow<Boolean> = _roomLoading.asStateFlow()

    private val _typingNames = MutableStateFlow<List<String>>(emptyList())
    val typingNames: StateFlow<List<String>> = _typingNames.asStateFlow()

    fun clearNotice() { _notice.value = null }
    private fun note(text: String) { _notice.value = text }

    private fun base(): String = serverUrl.trim().trimEnd('/')
    private fun bearer() = "Bearer ${token.trim()}"

    // ── REST helpers ──────────────────────────────────────────────────────────
    private suspend fun getJson(path: String): JSONObject = withContext(Dispatchers.IO) {
        val req = Request.Builder().url(base() + path).header("Authorization", bearer()).get().build()
        client.newCall(req).execute().use { resp ->
            val body = resp.body?.string().orEmpty()
            if (!resp.isSuccessful) throw ApiException(resp.code, errorMessage(body, resp.message))
            if (body.isBlank()) JSONObject() else JSONObject(body)
        }
    }

    private suspend fun getJsonArray(path: String): JSONArray = withContext(Dispatchers.IO) {
        val req = Request.Builder().url(base() + path).header("Authorization", bearer()).get().build()
        client.newCall(req).execute().use { resp ->
            val body = resp.body?.string().orEmpty()
            if (!resp.isSuccessful) throw ApiException(resp.code, errorMessage(body, resp.message))
            if (body.isBlank()) JSONArray() else JSONArray(body)
        }
    }

    private suspend fun postJson(path: String, body: JSONObject): JSONObject = withContext(Dispatchers.IO) {
        val req = Request.Builder()
            .url(base() + path)
            .header("Authorization", bearer())
            .post(body.toString().toRequestBody(JSON))
            .build()
        client.newCall(req).execute().use { resp ->
            val text = resp.body?.string().orEmpty()
            if (!resp.isSuccessful) throw ApiException(resp.code, errorMessage(text, resp.message))
            if (text.isBlank()) JSONObject() else JSONObject(text)
        }
    }

    private suspend fun deleteJson(path: String): JSONObject = withContext(Dispatchers.IO) {
        val req = Request.Builder().url(base() + path).header("Authorization", bearer()).delete().build()
        client.newCall(req).execute().use { resp ->
            val text = resp.body?.string().orEmpty()
            if (!resp.isSuccessful) throw ApiException(resp.code, errorMessage(text, resp.message))
            if (text.isBlank()) JSONObject() else JSONObject(text)
        }
    }

    private fun errorMessage(body: String, fallback: String): String =
        try { JSONObject(body).optString("error", fallback) } catch (_: Exception) { fallback }

    class ApiException(val code: Int, message: String) : Exception("HTTP $code — $message")

    // ── actions ───────────────────────────────────────────────────────────────
    fun refreshAll() {
        scope.launch {
            if (token.isBlank()) { _connection.value = ConnectionState.DISCONNECTED; return@launch }
            _connection.value = ConnectionState.CONNECTING
            try {
                _meta.value = Meta.fromJson(getJson("/v1/meta"))
                try {
                    _accounts.value = getJsonArray("/v1/accounts").let { arr -> (0 until arr.length()).map { Account.fromJson(arr.getJSONObject(it)) } }
                } catch (_: Exception) { }
                try {
                    _missions.value = Mission.listFromJson(getJsonArray("/v1/missions?limit=30"))
                } catch (_: Exception) { }
                try {
                    _rooms.value = RoomSummary.listFromJson(getJsonArray("/v1/rooms"))
                } catch (_: Exception) { }
                try {
                    _teamAgents.value = TeamAgent.listFromJson(getJsonArray("/v1/agents"))
                } catch (_: Exception) { }
                _connection.value = ConnectionState.CONNECTED
            } catch (e: Exception) {
                _connection.value = if (e is ApiException && e.code == 401) ConnectionState.ERROR else ConnectionState.DEGRADED
                note("Server unreachable — ${e.message}")
            }
        }
    }

    fun testConnection(onDone: (Boolean, String) -> Unit) {
        scope.launch {
            try {
                val healthReq = Request.Builder().url(base() + "/health").get().build()
                client.newCall(healthReq).execute().use { resp ->
                    if (!resp.isSuccessful) throw ApiException(resp.code, "health check failed")
                }
                val metaJson = getJson("/v1/meta")
                _meta.value = Meta.fromJson(metaJson)
                _connection.value = ConnectionState.CONNECTED
                onDone(true, "agent-core ${metaJson.optString("version")} · ${metaJson.optString("mode")} mode · model ${metaJson.optString("model")}")
            } catch (e: Exception) {
                _connection.value = ConnectionState.ERROR
                onDone(false, e.message ?: "unreachable")
            }
        }
    }

    fun selectMission(id: String?) {
        _selectedMissionId.value = id
        closeSocket()
        if (id == null) { _detail.value = null; return }
        _detailLoading.value = true
        scope.launch {
            try {
                _detail.value = Mission.fromJson(getJson("/v1/missions/$id"))
            } catch (e: Exception) {
                note("Couldn't load mission — ${e.message}")
            } finally {
                _detailLoading.value = false
            }
            openSocket(id)
        }
    }

    fun createMission(accountId: String?, prompt: String, title: String?, policy: String) {
        scope.launch {
            try {
                val body = JSONObject()
                    .put("accountId", accountId as Any? ?: JSONObject.NULL)
                    .put("prompt", prompt)
                    .put("policy", policy)
                if (!title.isNullOrBlank()) body.put("title", title)
                val created = postJson("/v1/missions", body)
                note("Mission dispatched — Luna 6 is on it")
                refreshAll()
                selectMission(created.getString("id"))
            } catch (e: Exception) {
                note("Couldn't dispatch — ${e.message}")
            }
        }
    }

    fun decide(artifactId: String, action: String, text: String? = null) {
        val id = _selectedMissionId.value ?: return
        scope.launch {
            try {
                val body = JSONObject().put("artifactId", artifactId).put("action", action)
                if (text != null) body.put("text", text)
                postJson("/v1/missions/$id/decision", body)
                note(
                    when (action) {
                        "approve" -> "Approved — mission proceeding"
                        "changes" -> "Changes sent — the agent will revise"
                        else -> "Saved"
                    }
                )
                refreshDetail()
            } catch (e: Exception) {
                note("Decision failed — ${e.message}")
            }
        }
    }

    fun refreshDetail() {
        val id = _selectedMissionId.value ?: return
        scope.launch {
            try { _detail.value = Mission.fromJson(getJson("/v1/missions/$id")) } catch (_: Exception) { }
        }
    }

    // ── per-seat ChatGPT login (device-auth, Antigravity-mobile style) ──────────
    // The server spawns `codex login --device-auth` with this seat's CODEX_HOME;
    // the one-time URL + user code come back here; the operator authorizes that
    // account in a browser; codex writes auth.json on the server. No tokens touch the phone.
    suspend fun startSeatLogin(seatId: String): SeatLoginResult = withContext(Dispatchers.IO) {
        try {
            val req = Request.Builder()
                .url(base() + "/v1/accounts/" + java.net.URLEncoder.encode(seatId, "UTF-8") + "/login")
                .header("Authorization", bearer())
                .post("{}".toRequestBody(JSON))
                .build()
            client.newCall(req).execute().use { resp ->
                val body = resp.body?.string().orEmpty()
                val o = try { JSONObject(body) } catch (_: Exception) { JSONObject() }
                SeatLoginResult.fromJson(o, resp.isSuccessful)
            }
        } catch (e: Exception) {
            SeatLoginResult(ok = false, state = "failed", error = e.message ?: "unreachable")
        }
    }

    suspend fun pollSeatLogin(seatId: String): SeatLoginResult = withContext(Dispatchers.IO) {
        try {
            val o = getJson("/v1/accounts/" + java.net.URLEncoder.encode(seatId, "UTF-8") + "/login")
            SeatLoginResult.fromJson(o, httpOk = true)
        } catch (e: Exception) {
            SeatLoginResult(ok = false, state = "failed", error = e.message ?: "unreachable")
        }
    }

    suspend fun cancelSeatLogin(seatId: String) {
        try { deleteJson("/v1/accounts/" + java.net.URLEncoder.encode(seatId, "UTF-8") + "/login") } catch (_: Exception) { }
    }

    fun cancelSeatLoginAsync(seatId: String) { scope.launch { cancelSeatLogin(seatId) } }

    // ── rooms ─────────────────────────────────────────────────────────────────
    fun selectRoom(id: String?) {
        _selectedRoomId.value = id
        closeRoomSocket()
        _typingNames.value = emptyList()
        if (id == null) { _roomFull.value = null; return }
        _roomLoading.value = true
        scope.launch {
            refreshRoomDetail()
            _roomLoading.value = false
            openRoomSocket(id)
        }
    }

    fun refreshRoomDetail() {
        val id = _selectedRoomId.value ?: return
        scope.launch {
            try {
                val o = getJson("/v1/rooms/$id")
                val roomJson = o.optJSONObject("room")
                _roomFull.value = RoomFull(
                    room = roomJson?.let { RoomSummary.fromJson(it) }
                        ?: RoomSummary.fromJson(JSONObject().put("id", id).put("name", "room")),
                    messages = o.optJSONArray("messages")?.let { RoomMessage.listFromJson(it) } ?: emptyList(),
                    task = o.optJSONObject("task")?.takeIf { it.length() > 0 }?.let { RoomTask.fromJson(it) }
                )
            } catch (e: Exception) {
                note("Couldn't load the team — ${e.message}")
            }
        }
    }

    fun refreshRooms() {
        scope.launch {
            try { _rooms.value = RoomSummary.listFromJson(getJsonArray("/v1/rooms")) } catch (_: Exception) { }
            try { _teamAgents.value = TeamAgent.listFromJson(getJsonArray("/v1/agents")) } catch (_: Exception) { }
        }
    }

    fun createRoom(name: String, emoji: String, policy: String, memberIds: List<String>) {
        scope.launch {
            try {
                val body = JSONObject()
                    .put("name", name)
                    .put("emoji", emoji)
                    .put("policy", policy)
                    .put("memberIds", JSONArray(memberIds))
                val created = postJson("/v1/rooms", body)
                note("Team created — give them a task")
                refreshRooms()
                selectRoom(created.optString("id").takeIf { it.isNotBlank() })
            } catch (e: Exception) {
                note("Couldn't create team — ${e.message}")
            }
        }
    }

    fun deleteRoom(id: String) {
        scope.launch {
            try {
                deleteJson("/v1/rooms/$id")
                note("Team deleted")
                if (_selectedRoomId.value == id) selectRoom(null)
                refreshRooms()
            } catch (e: Exception) {
                note("Couldn't delete — ${e.message}")
            }
        }
    }

    fun setRoomPolicy(roomId: String, policy: String) {
        scope.launch {
            try {
                postJson("/v1/rooms/$roomId/policy", JSONObject().put("policy", policy))
                note("Review policy updated")
                refreshRoomDetail()
                refreshRooms()
            } catch (e: Exception) {
                note("Policy update failed — ${e.message}")
            }
        }
    }

    fun setRoomMembers(roomId: String, memberIds: List<String>) {
        scope.launch {
            try {
                postJson("/v1/rooms/$roomId/members", JSONObject().put("memberIds", JSONArray(memberIds.distinct())))
                refreshRoomDetail()
                refreshRooms()
            } catch (e: Exception) {
                note("Members update failed — ${e.message}")
            }
        }
    }

    fun addAgent(name: String, roleHint: String, accountId: String, persona: String? = null, joinRoomId: String? = null) {
        scope.launch {
            try {
                val body = JSONObject()
                    .put("name", name)
                    .put("roleHint", roleHint)
                    .put("accountId", accountId)
                if (!persona.isNullOrBlank()) body.put("persona", persona)
                val created = postJson("/v1/agents", body)
                val newId = created.optString("id")
                note("$name joined the roster — one seat, one agent")
                if (joinRoomId != null && newId.isNotBlank()) {
                    try {
                        val currentIds = _roomFull.value?.room?.memberAgentIds.orEmpty()
                        postJson("/v1/rooms/$joinRoomId/members", JSONObject().put("memberIds", JSONArray((currentIds + newId).distinct())))
                    } catch (_: Exception) { /* roster add succeeded; membership can be fixed in the members sheet */ }
                }
                refreshRooms()
                refreshRoomDetail()
            } catch (e: Exception) {
                note("Couldn't add agent — ${e.message}")
            }
        }
    }

    fun deleteAgent(id: String) {
        scope.launch {
            try {
                deleteJson("/v1/agents/$id")
                note("Agent removed from the roster")
                refreshRooms()
                refreshRoomDetail()
            } catch (e: Exception) {
                note("Couldn't remove agent — ${e.message}")
            }
        }
    }

    fun dispatchTask(prompt: String) {
        val id = _selectedRoomId.value ?: return
        scope.launch {
            try {
                postJson("/v1/rooms/$id/tasks", JSONObject().put("prompt", prompt))
                note("Task handed to the team — they'll plan, build, review, verify")
                refreshRoomDetail()
            } catch (e: Exception) {
                note("Couldn't dispatch — ${e.message}")
            }
        }
    }

    fun roomDecide(messageId: String, action: String, text: String? = null) {
        val id = _selectedRoomId.value ?: return
        scope.launch {
            try {
                val body = JSONObject().put("messageId", messageId).put("action", action)
                if (text != null) body.put("text", text)
                postJson("/v1/rooms/$id/decisions", body)
                note(
                    when (action) {
                        "approve" -> "Approved — the team is moving"
                        "changes" -> "Changes sent — the team will revise"
                        else -> "Saved"
                    }
                )
                refreshRoomDetail()
            } catch (e: Exception) {
                note("Decision failed — ${e.message}")
            }
        }
    }

    // ── WebSocket: live terminal frames for missions ──────────────────────────
    private var socket: WebSocket? = null

    private fun closeSocket() {
        socket?.close(1000, "switch")
        socket = null
    }

    private fun openSocket(missionId: String) {
        if (token.isBlank()) return
        scope.launch {
            try {
                val wsUrl = base().replaceFirst(Regex("^http"), "ws") + "/v1/ws?token=" + java.net.URLEncoder.encode(token.trim(), "UTF-8")
                val req = Request.Builder().url(wsUrl).build()
                client.newWebSocket(req, object : WebSocketListener() {
                    override fun onOpen(webSocket: WebSocket, response: okhttp3.Response) {
                        webSocket.send(JSONObject().put("type", "subscribe").put("missionId", missionId).toString())
                    }
                    override fun onMessage(webSocket: WebSocket, text: String) {
                        try {
                            val msg = JSONObject(text)
                            when (msg.optString("type")) {
                                "event" -> mergeEvent(missionId, RunEvent.fromJson(msg.getJSONObject("event")))
                                "state" -> refreshDetail()
                            }
                        } catch (_: Exception) { /* ignore malformed frames */ }
                    }
                    override fun onFailure(webSocket: WebSocket, t: Throwable, response: okhttp3.Response?) {
                        note("Live link dropped — ${t.message}")
                    }
                }).also { socket = it }
            } catch (e: Exception) {
                note("Live link failed — ${e.message}")
            }
        }
    }

    private fun mergeEvent(missionId: String, event: RunEvent) {
        scope.launch {
            val current = _detail.value
            if (current == null || current.id != missionId) return@launch
            if (current.events.any { it.id == event.id }) return@launch
            _detail.value = current.copy(events = current.events + event, eventCount = current.eventCount + 1)
        }
    }

    // ── WebSocket: room frames (all teams, wildcard subscription) ─────────────
    private var roomSocket: WebSocket? = null
    private var roomsRefreshAt = 0L

    private fun closeRoomSocket() {
        roomSocket?.close(1000, "switch")
        roomSocket = null
    }

    private fun openRoomSocket(roomId: String) {
        if (token.isBlank()) return
        scope.launch {
            try {
                val wsUrl = base().replaceFirst(Regex("^http"), "ws") + "/v1/ws?token=" + java.net.URLEncoder.encode(token.trim(), "UTF-8")
                val req = Request.Builder().url(wsUrl).build()
                client.newWebSocket(req, object : WebSocketListener() {
                    override fun onOpen(webSocket: WebSocket, response: okhttp3.Response) {
                        webSocket.send(JSONObject().put("type", "subscribe").put("roomId", "*").toString())
                    }
                    override fun onMessage(webSocket: WebSocket, text: String) {
                        try {
                            val msg = JSONObject(text)
                            when (msg.optString("type")) {
                                "room:message" -> onRoomMessage(msg.optString("roomId"), msg.optJSONObject("message"))
                                "room:state" -> { refreshRoomDetail(); throttledRefreshRooms() }
                                "room:typing" -> {
                                    val name = msg.optString("name"); val on = msg.optBoolean("on")
                                    val rid = msg.optString("roomId")
                                    if (rid == _selectedRoomId.value) {
                                        val cur = _typingNames.value.toMutableList()
                                        if (on) { if (name !in cur) cur.add(name) } else cur.remove(name)
                                        _typingNames.value = cur
                                    }
                                    if (!on) throttledRefreshRooms()
                                }
                            }
                        } catch (_: Exception) { /* ignore malformed frames */ }
                    }
                    override fun onFailure(webSocket: WebSocket, t: Throwable, response: okhttp3.Response?) {
                        note("Team live link dropped — ${t.message}")
                    }
                }).also { roomSocket = it }
            } catch (e: Exception) {
                note("Team live link failed — ${e.message}")
            }
        }
    }

    private fun onRoomMessage(roomId: String, messageJson: JSONObject?) {
        if (messageJson == null) return
        val message = runCatching { RoomMessage.fromJson(messageJson) }.getOrNull() ?: return
        // append to the open thread
        if (roomId == _selectedRoomId.value) {
            val current = _roomFull.value
            if (current != null && current.messages.none { it.id == message.id }) {
                val msgs = current.messages + message
                _roomFull.value = current.copy(messages = msgs, room = current.room.copy(lastMessageAt = message.createdAt))
            }
            // a message from that agent clears their typing flag
            message.authorAgentId?.let { _typingNames.value = _typingNames.value - message.authorName }
        }
        throttledRefreshRooms()
    }

    private fun throttledRefreshRooms() {
        val nowMs = System.currentTimeMillis()
        if (nowMs - roomsRefreshAt < 1_500) return
        roomsRefreshAt = nowMs
        refreshRooms()
    }
}

/** Tiny service-locator for the application context (set from MainActivity). */
object CtxHolder {
    lateinit var appContext: android.content.Context
}
