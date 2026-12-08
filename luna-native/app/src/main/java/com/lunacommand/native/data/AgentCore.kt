package com.lunacommand.native.data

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
enum class TabScreen { CONTROL, CONSOLE, FLEET, SETTINGS }

/**
 * Repository + live link between the Compose UI and a Luna Command agent-core server.
 * The server holds the actual Codex sessions (one CODEX_HOME per account) — this object
 * is the transport: REST for actions, one WebSocket for live terminal frames.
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

    fun clearNotice() { _notice.value = null }
    private fun note(text: String) { _notice.value = text }

    private fun base(): String = serverUrl.trim().trimEnd('/')
    private fun headers() = mapOf("Authorization" to "Bearer ${token.trim()}")

    // ── REST helpers ──────────────────────────────────────────────────────────
    private suspend fun getJson(path: String): JSONObject = withContext(Dispatchers.IO) {
        val req = Request.Builder().url(base() + path).headers(okhttp3.Headers.of(headers())).get().build()
        client.newCall(req).execute().use { resp ->
            val body = resp.body?.string().orEmpty()
            if (!resp.isSuccessful) throw ApiException(resp.code, errorMessage(body, resp.message))
            if (body.isBlank()) JSONObject() else JSONObject(body)
        }
    }

    private suspend fun getJsonArray(path: String): JSONArray = withContext(Dispatchers.IO) {
        val req = Request.Builder().url(base() + path).headers(okhttp3.Headers.of(headers())).get().build()
        client.newCall(req).execute().use { resp ->
            val body = resp.body?.string().orEmpty()
            if (!resp.isSuccessful) throw ApiException(resp.code, errorMessage(body, resp.message))
            if (body.isBlank()) JSONArray() else JSONArray(body)
        }
    }

    private suspend fun postJson(path: String, body: JSONObject): JSONObject = withContext(Dispatchers.IO) {
        val req = Request.Builder()
            .url(base() + path)
            .headers(okhttp3.Headers.of(headers()))
            .post(body.toString().toRequestBody(JSON))
            .build()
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
                val metaJson = getJson("/v1/meta")
                _meta.value = Meta.fromJson(metaJson)
                _accounts.value = getJsonArray("/v1/accounts").let { arr -> (0 until arr.length()).map { Account.fromJson(arr.getJSONObject(it)) } }
                _missions.value = Mission.listFromJson(getJsonArray("/v1/missions?limit=30"))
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

    // ── WebSocket: live terminal frames ───────────────────────────────────────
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
}

/** Tiny service-locator for the application context (set from MainActivity). */
object CtxHolder {
    lateinit var appContext: android.content.Context
}
