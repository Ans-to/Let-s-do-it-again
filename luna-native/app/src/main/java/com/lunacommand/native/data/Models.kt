package com.lunacommand.native.data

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
    val done: Int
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
            done = o.optInt("done", 0)
        )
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
