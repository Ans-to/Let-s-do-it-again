package com.lunacommand.hq.data

import org.json.JSONArray
import org.json.JSONObject

// ── DTOs mirroring agent-core's wire format (org.json — zero extra deps) ─────

data class Account(
    val id: String,
    val label: String,
    val email: String?,
    val plan: String,
    val color: String,
    val auth: String,
    val configured: Boolean,
    val missions: Int,
    val done: Int,
    val authStatus: String = "unknown"
) {
    companion object {
        fun fromJson(o: JSONObject) = Account(
            id = o.optString("id"),
            label = o.optString("label"),
            email = o.optString("email", "null").takeIf { it != "null" },
            plan = o.optString("plan", "Plan"),
            color = o.optString("color", "#8b5cf6"),
            auth = o.optString("auth", "unconfigured"),
            configured = o.optBoolean("configured", false),
            missions = o.optInt("missions", 0),
            done = o.optInt("done", 0),
            authStatus = o.optString("authStatus", "unknown")
        )
    }
}

/** Result of a per-seat device-auth login action (POST or GET /v1/accounts/:id/login). */
data class SeatLoginResult(
    val ok: Boolean,
    val state: String,
    val verificationUri: String? = null,
    val userCode: String? = null,
    val error: String? = null
) {
    companion object {
        fun fromJson(o: JSONObject, httpOk: Boolean): SeatLoginResult {
            val err = o.optString("error", "").takeIf { it.isNotBlank() }
            return SeatLoginResult(
                ok = httpOk && err == null,
                state = o.optString("state", if (err != null) "failed" else "pending"),
                verificationUri = o.optString("verificationUri", "").takeIf { it.isNotBlank() },
                userCode = o.optString("userCode", "").takeIf { it.isNotBlank() },
                error = err
            )
        }
    }
}

data class Meta(
    val version: String,
    val mode: String,
    val model: String,
    val maxConcurrent: Int,
    val codexAvailable: Boolean,
    val accountCount: Int
) {
    companion object {
        fun fromJson(o: JSONObject) = Meta(
            version = o.optString("version", "?"),
            mode = o.optString("mode", "?"),
            model = o.optString("model", "luna-6"),
            maxConcurrent = o.optInt("maxConcurrent", 1),
            codexAvailable = o.optBoolean("codexAvailable", false),
            accountCount = o.optInt("accountCount", 0)
        )
    }
}

data class RunEvent(
    val id: String,
    val t: Long,
    val role: String?,
    val level: String,
    val text: String
) {
    companion object {
        fun fromJson(o: JSONObject) = RunEvent(
            id = o.optString("id"),
            t = o.optLong("t"),
            role = o.optString("role", "null").takeIf { it != "null" },
            level = o.optString("level", "info"),
            text = o.optString("text")
        )
    }
}

data class ArtifactComment(val id: String, val author: String, val text: String, val at: Long) {
    companion object {
        fun fromJson(o: JSONObject) = ArtifactComment(
            id = o.optString("id"),
            author = o.optString("author"),
            text = o.optString("text"),
            at = o.optLong("at")
        )
    }
}

data class Artifact(
    val id: String,
    val type: String,
    val title: String,
    val body: String,
    val version: Int,
    val status: String,
    val author: String,
    val simulated: Boolean,
    val createdAt: Long,
    val comments: List<ArtifactComment>
) {
    val isGate: Boolean get() = status == "pending" || status == "changes_requested"

    companion object {
        fun fromJson(o: JSONObject) = Artifact(
            id = o.optString("id"),
            type = o.optString("type"),
            title = o.optString("title"),
            body = o.optString("body"),
            version = o.optInt("version", 1),
            status = o.optString("status"),
            author = o.optString("author"),
            simulated = o.optBoolean("simulated", false),
            createdAt = o.optLong("createdAt"),
            comments = o.optJSONArray("comments")?.let { arr -> (0 until arr.length()).map { ArtifactComment.fromJson(arr.getJSONObject(it)) } } ?: emptyList()
        )
    }
}

data class Mission(
    val id: String,
    val title: String,
    val prompt: String,
    val accountId: String?,
    val policy: String,
    val model: String,
    val status: String,
    val progress: Int,
    val tokensUsed: Long,
    val createdAt: Long,
    val waitingOn: String?,
    val error: String?,
    val artifacts: List<Artifact>,
    val events: List<RunEvent>,
    val eventCount: Int
) {
    val isRunning: Boolean
        get() = status !in setOf("done", "failed", "awaiting_plan_review", "awaiting_artifact_review")
    val needsGate: Boolean
        get() = status == "awaiting_plan_review" || status == "awaiting_artifact_review"
    val pendingArtifact: Artifact?
        get() = artifacts.firstOrNull { it.isGate }

    companion object {
        fun fromJson(o: JSONObject): Mission {
            val artifacts = o.optJSONArray("artifacts")?.let { arr -> (0 until arr.length()).map { Artifact.fromJson(arr.getJSONObject(it)) } } ?: emptyList()
            val events = o.optJSONArray("events")?.let { arr -> (0 until arr.length()).map { RunEvent.fromJson(arr.getJSONObject(it)) } } ?: emptyList()
            return Mission(
                id = o.optString("id"),
                title = o.optString("title"),
                prompt = o.optString("prompt"),
                accountId = o.optString("accountId", "null").takeIf { it != "null" },
                policy = o.optString("policy", "plans_only"),
                model = o.optString("model", "luna-6"),
                status = o.optString("status"),
                progress = o.optInt("progress", 0),
                tokensUsed = o.optLong("tokensUsed", 0),
                createdAt = o.optLong("createdAt"),
                waitingOn = o.optString("waitingOn", "null").takeIf { it != "null" },
                error = o.optString("error", "null").takeIf { it != "null" },
                artifacts = artifacts,
                events = events,
                eventCount = o.optInt("eventCount", events.size)
            )
        }

        fun listFromJson(arr: JSONArray): List<Mission> = (0 until arr.length()).map { fromJson(arr.getJSONObject(it)) }
    }
}

// ── rooms · WhatsApp-style team threads (Luna 6, one seat per agent) ─────────

data class TeamAgent(
    val id: String,
    val name: String,
    val roleHint: String,
    val accountId: String,
    val accountLabel: String,
    val persona: String,
    val color: String,
    val createdAt: Long
) {
    companion object {
        fun fromJson(o: JSONObject) = TeamAgent(
            id = o.optString("id"),
            name = o.optString("name"),
            roleHint = o.optString("roleHint", "Specialist"),
            accountId = o.optString("accountId"),
            accountLabel = o.optString("accountLabel", "seat"),
            persona = o.optString("persona"),
            color = o.optString("color", "#8b5cf6"),
            createdAt = o.optLong("createdAt")
        )
        fun listFromJson(arr: JSONArray): List<TeamAgent> = (0 until arr.length()).map { fromJson(arr.getJSONObject(it)) }
    }
}

data class RoomMember(val id: String, val name: String, val color: String, val roleHint: String) {
    companion object {
        fun fromJson(o: JSONObject) = RoomMember(
            o.optString("id"), o.optString("name"),
            o.optString("color", "#8b5cf6"), o.optString("roleHint", "Specialist")
        )
    }
}

data class RoomLastMessage(val author: String, val text: String, val at: Long, val kind: String)

data class RoomSummary(
    val id: String,
    val name: String,
    val emoji: String,
    val color: String,
    val policy: String,
    val busy: Boolean,
    val memberAgentIds: List<String>,
    val memberCount: Int,
    val members: List<RoomMember>,
    val lastMessage: RoomLastMessage?,
    val messageCount: Int,
    val createdAt: Long,
    val lastMessageAt: Long,
    val gatePending: Boolean = false
) {
    val memberLine: String
        get() = members.take(3).joinToString(" · ") { it.name } + if (members.size > 3) " +${members.size - 3}" else ""

    companion object {
        fun fromJson(o: JSONObject): RoomSummary {
            val memberAgentIds = o.optJSONArray("memberAgentIds")?.let { arr -> (0 until arr.length()).map { arr.getString(it) } } ?: emptyList()
            val members = o.optJSONArray("members")?.let { arr -> (0 until arr.length()).map { RoomMember.fromJson(arr.getJSONObject(it)) } } ?: emptyList()
            val lastJson = o.optJSONObject("lastMessage")
            return RoomSummary(
                id = o.optString("id"),
                name = o.optString("name"),
                emoji = o.optString("emoji", "🧭"),
                color = o.optString("color", "#8b5cf6"),
                policy = o.optString("policy", "plans_only"),
                busy = o.optBoolean("busy", false),
                memberAgentIds = memberAgentIds,
                memberCount = o.optInt("memberCount", memberAgentIds.size),
                members = members,
                lastMessage = lastJson?.let { RoomLastMessage(it.optString("author"), it.optString("text"), it.optLong("at"), it.optString("kind")) },
                messageCount = o.optInt("messageCount", 0),
                createdAt = o.optLong("createdAt"),
                lastMessageAt = o.optLong("lastMessageAt"),
                gatePending = o.optBoolean("gatePending", false)
            )
        }
        fun listFromJson(arr: JSONArray): List<RoomSummary> = (0 until arr.length()).map { fromJson(arr.getJSONObject(it)) }
    }
}

data class RoomMessage(
    val id: String,
    val roomId: String,
    val authorKind: String,
    val authorAgentId: String?,
    val authorName: String,
    val role: String?,
    val color: String,
    val kind: String,
    val text: String,
    val artifact: Artifact?,
    val createdAt: Long
) {
    companion object {
        fun fromJson(o: JSONObject): RoomMessage {
            val artifactJson = o.optJSONObject("artifact")
            return RoomMessage(
                id = o.optString("id"),
                roomId = o.optString("roomId"),
                authorKind = o.optString("authorKind", "system"),
                authorAgentId = o.optString("authorAgentId", "null").takeIf { it != "null" },
                authorName = o.optString("authorName", "Luna"),
                role = o.optString("role", "null").takeIf { it != "null" },
                color = o.optString("color", "#f5c86e"),
                kind = o.optString("kind", "chat"),
                text = o.optString("text"),
                artifact = artifactJson?.let { Artifact.fromJson(it) },
                createdAt = o.optLong("createdAt")
            )
        }
        fun listFromJson(arr: JSONArray): List<RoomMessage> = (0 until arr.length()).map { fromJson(arr.getJSONObject(it)) }
    }
}

data class RoomTask(
    val id: String,
    val prompt: String,
    val title: String,
    val status: String,
    val phase: String,
    val reviewRound: Int,
    val tokensUsed: Long,
    val createdAt: Long,
    val error: String?
) {
    val needsGate: Boolean get() = status == "awaiting_plan_review" || status == "awaiting_artifact_review"
    val isRunning: Boolean
        get() = status !in setOf("done", "failed", "awaiting_plan_review", "awaiting_artifact_review")

    companion object {
        fun fromJson(o: JSONObject) = RoomTask(
            id = o.optString("id"),
            prompt = o.optString("prompt"),
            title = o.optString("title", ""),
            status = o.optString("status", "running"),
            phase = o.optString("phase", "plan"),
            reviewRound = o.optInt("reviewRound", 0),
            tokensUsed = o.optLong("tokensUsed", 0),
            createdAt = o.optLong("createdAt"),
            error = o.optString("error", "null").takeIf { it != "null" }
        )
    }
}

data class RoomFull(val room: RoomSummary, val messages: List<RoomMessage>, val task: RoomTask?)
