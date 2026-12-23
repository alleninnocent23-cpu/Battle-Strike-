package com.example.data

import android.util.Log
import androidx.annotation.Keep
import com.google.firebase.Timestamp
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.firestore.DocumentId
import com.google.firebase.firestore.FirebaseFirestoreException
import com.google.firebase.firestore.IgnoreExtraProperties
import com.google.firebase.firestore.ServerTimestamp
import kotlinx.coroutines.CancellationException
import org.json.JSONArray
import org.json.JSONObject

enum class OperationType(val value: String) {
    CREATE("create"),
    UPDATE("update"),
    DELETE("delete"),
    LIST("list"),
    GET("get"),
    WRITE("write"),
}

fun handleFirestoreError(
    exception: Throwable,
    operationType: OperationType,
    path: String?
): String {
    val causes = generateSequence(exception) { it.cause }
    val rootError = causes.firstOrNull { it is FirebaseFirestoreException }
        ?: causes.firstOrNull { it !is CancellationException }
        ?: exception

    val currentUser = try {
        FirebaseAuth.getInstance().currentUser
    } catch (_: Exception) {
        null
    }

    val providerInfoList = currentUser?.providerData?.map { provider ->
        JSONObject().apply {
            put("providerId", provider.providerId)
            put("email", provider.email)
        }
    } ?: emptyList()

    val authInfoJson = JSONObject().apply {
        put("userId", currentUser?.uid)
        put("email", currentUser?.email)
        put("emailVerified", currentUser?.isEmailVerified)
        put("tenantId", currentUser?.tenantId)
        put("providerInfo", JSONArray(providerInfoList))
    }

    val errorInfoJson = JSONObject().apply {
        put("error", rootError.message ?: rootError.toString())
        put("operationType", operationType.value)
        put("path", path)
        put("authInfo", authInfoJson)
    }

    val jsonString = errorInfoJson.toString()
    Log.e("FirestoreError", "Firestore Error: $jsonString")
    return jsonString
}

sealed interface UiState<out T> {
    data object Loading : UiState<Nothing>
    data class Success<T>(val data: T) : UiState<T>
    data class Error(val message: String) : UiState<Nothing>
}

enum class RoomStatus(val wire: String) {
    WAITING("WAITING"),
    ACTIVE("ACTIVE"),
    ENDED("ENDED");

    companion object {
        fun fromWire(raw: String?): RoomStatus =
            entries.firstOrNull { it.wire == raw } ?: WAITING
    }
}

enum class CombatEventType(val wire: String) {
    SHOT("SHOT"),
    HIT("HIT"),
    KILL("KILL");

    companion object {
        fun fromWire(raw: String?): CombatEventType =
            entries.firstOrNull { it.wire == raw } ?: SHOT
    }
}

data class StageMeta(
    val index: Int,
    val name: String,
    val tag: String,
    val description: String,
)

val BATTLE_STAGES = listOf(
    StageMeta(0, "Warehouse Siege", "NORMAL", "Daylight cuts through ash & smoke"),
    StageMeta(1, "Midnight Raid", "HARD", "Blackout ops with tactical flashlight"),
    StageMeta(2, "Last Stand", "EXTREME", "Burning dusk & heavy crossfire"),
)

@Keep
@IgnoreExtraProperties
data class PlayerProfile(
    @DocumentId val id: String = "",
    val userId: String = "",
    val callsign: String = "GHOST",
    val totalKills: Long = 0L,
    val totalDeaths: Long = 0L,
    val matchesPlayed: Long = 0L,
    val wins: Long = 0L,
    val xp: Long = 0L,
    val lookSens: Double = 1.0,
    val ctrlScale: Double = 1.0,
    val ctrlOpacity: Double = 0.92,
    val gfxLevel: Long = 1L,
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null,
) {
    val level: Int get() = ((xp / 500L) + 1L).toInt()
    val kdRatio: String
        get() {
            val d = if (totalDeaths <= 0L) 1.0 else totalDeaths.toDouble()
            return String.format("%.2f", totalKills.toDouble() / d)
        }
}

@Keep
@IgnoreExtraProperties
data class GameRoom(
    @DocumentId val id: String = "",
    val hostId: String = "",
    val name: String = "Match Room",
    val code: String = "STRIKE",
    val stage: Long = 0L,
    val status: String = RoomStatus.ACTIVE.wire,
    val maxPlayers: Long = 6L,
    val playerCount: Long = 1L,
    val botFill: Boolean = true,
    val memberUids: List<String> = emptyList(),
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null,
) {
    val stageMeta: StageMeta
        get() = BATTLE_STAGES.getOrElse(stage.toInt()) { BATTLE_STAGES.first() }
    val roomStatus: RoomStatus
        get() = RoomStatus.fromWire(status)
}

@Keep
@IgnoreExtraProperties
data class RoomPlayer(
    @DocumentId val id: String = "",
    val userId: String = "",
    val roomId: String = "",
    val callsign: String = "Player",
    val x: Double = 0.0,
    val y: Double = 0.0,
    val z: Double = 0.0,
    val ry: Double = 0.0,
    val pitch: Double = 0.0,
    val hp: Long = 100L,
    val kills: Long = 0L,
    val deaths: Long = 0L,
    val weapon: String = "rifle",
    val alive: Boolean = true,
    val active: Boolean = true,
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null,
)

@Keep
@IgnoreExtraProperties
data class CombatEvent(
    @DocumentId val id: String = "",
    val roomId: String = "",
    val senderId: String = "",
    val senderName: String = "Player",
    val eventType: String = CombatEventType.SHOT.wire,
    val targetId: String? = null,
    val targetName: String? = null,
    val weapon: String = "rifle",
    val headshot: Boolean = false,
    val damage: Long = 0L,
    val ox: Double = 0.0,
    val oy: Double = 0.0,
    val oz: Double = 0.0,
    val dx: Double = 0.0,
    val dy: Double = 0.0,
    val dz: Double = -1.0,
    @ServerTimestamp val createdAt: Timestamp? = null,
)

sealed interface ActiveMatch {
    data class Online(
        val room: GameRoom,
        val botFill: Boolean,
    ) : ActiveMatch

    data class Solo(
        val stage: Int,
    ) : ActiveMatch
}
