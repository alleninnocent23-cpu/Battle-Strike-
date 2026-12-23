package com.example.data

import android.content.Context
import com.example.R
import com.google.firebase.Firebase
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.auth
import com.google.firebase.firestore.DocumentSnapshot
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.FirebaseFirestoreException
import com.google.firebase.firestore.snapshots
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.emitAll
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.tasks.await
import kotlin.random.Random

class BattleStrikeRepository(
    private val db: FirebaseFirestore,
    private val auth: FirebaseAuth = Firebase.auth,
) {
    constructor(context: Context) : this(
        FirebaseFirestore.getInstance(
            context.applicationContext.getString(R.string.firestore_database_id)
        )
    )

    private fun requireUserId(): String =
        auth.currentUser?.uid
            ?: throw IllegalStateException("User must be signed in with Google before accessing Firestore.")

    private fun sanitizeCallsign(raw: String): String {
        val cleaned = raw.trim().replace(Regex("[^a-zA-Z0-9_\\- ]"), "").take(16).trim()
        return if (cleaned.length >= 2) cleaned.uppercase() else "STRIKER"
    }

    private fun generateRoomCode(): String {
        val chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
        return buildString {
            repeat(6) { append(chars[Random.nextInt(chars.length)]) }
        }
    }

    // ---- Profiles ----

    fun observeProfile(userId: String): Flow<PlayerProfile?> = flow {
        require(userId.isNotBlank()) { "User ID must not be blank" }
        val path = "profiles/$userId"
        emitAll(
            db.collection("profiles").document(userId)
                .snapshots()
                .map { snapshot ->
                    if (!snapshot.exists()) null
                    else snapshot.toObject(
                        PlayerProfile::class.java,
                        DocumentSnapshot.ServerTimestampBehavior.ESTIMATE
                    )
                }
                .catch { error ->
                    val firestoreError = generateSequence(error) { it.cause }
                        .filterIsInstance<FirebaseFirestoreException>()
                        .firstOrNull()
                    if (firestoreError == null && error is CancellationException) throw error
                    if (auth.currentUser?.uid == userId) {
                        handleFirestoreError(firestoreError ?: error, OperationType.GET, path)
                    }
                    throw error
                }
        )
    }

    suspend fun ensureProfile(userId: String, displayNameHint: String?): Result<Unit> {
        val path = "profiles/$userId"
        return try {
            val uid = requireUserId()
            check(uid == userId) { "Signed-in user mismatch." }
            val ref = db.collection("profiles").document(uid)
            val snap = ref.get().await()
            if (!snap.exists()) {
                val defaultCallsign = sanitizeCallsign(
                    displayNameHint?.substringBefore(" ") ?: "GHOST${(10..99).random()}"
                )
                val payload = mapOf(
                    "userId" to uid,
                    "callsign" to defaultCallsign,
                    "totalKills" to 0L,
                    "totalDeaths" to 0L,
                    "matchesPlayed" to 0L,
                    "wins" to 0L,
                    "xp" to 0L,
                    "lookSens" to 1.0,
                    "ctrlScale" to 1.0,
                    "ctrlOpacity" to 0.92,
                    "gfxLevel" to 1L,
                    "createdAt" to FieldValue.serverTimestamp(),
                    "updatedAt" to FieldValue.serverTimestamp(),
                )
                ref.set(payload).await()
            }
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.WRITE, path)
            Result.failure(e)
        }
    }

    suspend fun updateCallsign(userId: String, newCallsign: String): Result<String> {
        val path = "profiles/$userId"
        return try {
            val uid = requireUserId()
            check(uid == userId) { "Signed-in user mismatch." }
            val clean = sanitizeCallsign(newCallsign)
            db.collection("profiles").document(uid).update(
                mapOf(
                    "callsign" to clean,
                    "updatedAt" to FieldValue.serverTimestamp(),
                )
            ).await()
            Result.success(clean)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.UPDATE, path)
            Result.failure(e)
        }
    }

    suspend fun updatePrefs(
        userId: String,
        lookSens: Double,
        ctrlScale: Double,
        ctrlOpacity: Double,
        gfxLevel: Long,
    ): Result<Unit> {
        val path = "profiles/$userId"
        return try {
            val uid = requireUserId()
            check(uid == userId) { "Signed-in user mismatch." }
            db.collection("profiles").document(uid).update(
                mapOf(
                    "lookSens" to lookSens.coerceIn(0.4, 2.0),
                    "ctrlScale" to ctrlScale.coerceIn(0.7, 1.4),
                    "ctrlOpacity" to ctrlOpacity.coerceIn(0.3, 1.0),
                    "gfxLevel" to gfxLevel.coerceIn(0L, 3L),
                    "updatedAt" to FieldValue.serverTimestamp(),
                )
            ).await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.UPDATE, path)
            Result.failure(e)
        }
    }

    suspend fun recordMatchSummary(
        userId: String,
        killsDelta: Long,
        deathsDelta: Long,
    ): Result<Unit> {
        val path = "profiles/$userId"
        return try {
            val uid = requireUserId()
            check(uid == userId) { "Signed-in user mismatch." }
            val safeKills = killsDelta.coerceIn(0L, 500L)
            val safeDeaths = deathsDelta.coerceIn(0L, 500L)
            val xpGain = safeKills * 100L + 75L
            db.collection("profiles").document(uid).update(
                mapOf(
                    "totalKills" to FieldValue.increment(safeKills),
                    "totalDeaths" to FieldValue.increment(safeDeaths),
                    "matchesPlayed" to FieldValue.increment(1L),
                    "xp" to FieldValue.increment(xpGain),
                    "updatedAt" to FieldValue.serverTimestamp(),
                )
            ).await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.UPDATE, path)
            Result.failure(e)
        }
    }

    // ---- Rooms ----

    fun observeRooms(userId: String): Flow<List<GameRoom>> = flow {
        require(userId.isNotBlank()) { "User ID must not be blank" }
        val path = "rooms"
        emitAll(
            db.collection(path)
                .whereIn("status", listOf(RoomStatus.WAITING.wire, RoomStatus.ACTIVE.wire))
                .snapshots()
                .map { snapshot ->
                    snapshot.toObjects(
                        GameRoom::class.java,
                        DocumentSnapshot.ServerTimestampBehavior.ESTIMATE
                    ).sortedByDescending { it.updatedAt?.toDate()?.time ?: 0L }
                }
                .catch { error ->
                    val firestoreError = generateSequence(error) { it.cause }
                        .filterIsInstance<FirebaseFirestoreException>()
                        .firstOrNull()
                    if (firestoreError == null && error is CancellationException) throw error
                    if (auth.currentUser?.uid == userId) {
                        handleFirestoreError(firestoreError ?: error, OperationType.LIST, path)
                    }
                    throw error
                }
        )
    }

    suspend fun createRoom(
        name: String,
        stage: Int,
        maxPlayers: Int,
        botFill: Boolean,
    ): Result<GameRoom> {
        var docPath = "rooms"
        return try {
            val uid = requireUserId()
            val ref = db.collection("rooms").document()
            docPath = ref.path
            val cleanName = name.trim().take(32).let { if (it.length >= 3) it else "Strike Squad" }
            val safeStage = stage.coerceIn(0, 2).toLong()
            val safeMax = maxPlayers.coerceIn(2, 8).toLong()
            val code = generateRoomCode()
            val payload = mapOf(
                "hostId" to uid,
                "name" to cleanName,
                "code" to code,
                "stage" to safeStage,
                "status" to RoomStatus.ACTIVE.wire,
                "maxPlayers" to safeMax,
                "playerCount" to 1L,
                "botFill" to botFill,
                "memberUids" to listOf(uid),
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp(),
            )
            ref.set(payload).await()
            Result.success(
                GameRoom(
                    id = ref.id,
                    hostId = uid,
                    name = cleanName,
                    code = code,
                    stage = safeStage,
                    status = RoomStatus.ACTIVE.wire,
                    maxPlayers = safeMax,
                    playerCount = 1L,
                    botFill = botFill,
                    memberUids = listOf(uid),
                )
            )
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.CREATE, docPath)
            Result.failure(e)
        }
    }

    suspend fun joinRoom(roomId: String): Result<GameRoom> {
        val path = "rooms/$roomId"
        return try {
            val uid = requireUserId()
            require(roomId.isNotBlank()) { "Room ID required" }
            val ref = db.collection("rooms").document(roomId)
            val snap = ref.get().await()
            if (!snap.exists()) return Result.failure(IllegalStateException("Room not found."))
            val room = snap.toObject(
                GameRoom::class.java,
                DocumentSnapshot.ServerTimestampBehavior.ESTIMATE
            ) ?: return Result.failure(IllegalStateException("Invalid room data."))
            if (room.roomStatus == RoomStatus.ENDED) {
                return Result.failure(IllegalStateException("This match has ended."))
            }
            if (uid !in room.memberUids) {
                if (room.memberUids.size >= room.maxPlayers.toInt()) {
                    return Result.failure(IllegalStateException("Room is full."))
                }
                val newMembers = (room.memberUids + uid).distinct()
                ref.update(
                    mapOf(
                        "memberUids" to newMembers,
                        "playerCount" to newMembers.size.toLong(),
                        "updatedAt" to FieldValue.serverTimestamp(),
                    )
                ).await()
                Result.success(room.copy(memberUids = newMembers, playerCount = newMembers.size.toLong()))
            } else {
                Result.success(room)
            }
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.UPDATE, path)
            Result.failure(e)
        }
    }

    suspend fun joinRoomByCode(codeRaw: String): Result<GameRoom> {
        val code = codeRaw.trim().uppercase().replace(Regex("[^A-Z0-9]"), "")
        if (code.length < 4) return Result.failure(IllegalArgumentException("Enter a valid room code."))
        return try {
            requireUserId()
            val snap = db.collection("rooms")
                .whereIn("status", listOf(RoomStatus.WAITING.wire, RoomStatus.ACTIVE.wire))
                .get()
                .await()
            val match = snap.toObjects(
                GameRoom::class.java,
                DocumentSnapshot.ServerTimestampBehavior.ESTIMATE
            ).firstOrNull { it.code.equals(code, ignoreCase = true) }
                ?: return Result.failure(IllegalStateException("No live room found for code $code."))
            joinRoom(match.id)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.LIST, "rooms")
            Result.failure(e)
        }
    }

    suspend fun leaveRoom(roomId: String): Result<Unit> {
        val path = "rooms/$roomId"
        return try {
            val uid = requireUserId()
            val playerRef = db.collection("rooms").document(roomId).collection("players").document(uid)
            try {
                playerRef.delete().await()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                handleFirestoreError(e, OperationType.DELETE, playerRef.path)
            }

            val ref = db.collection("rooms").document(roomId)
            val snap = ref.get().await()
            if (snap.exists()) {
                val room = snap.toObject(GameRoom::class.java)
                if (room != null && room.roomStatus != RoomStatus.ENDED) {
                    val remaining = room.memberUids.filter { it != uid }
                    if (remaining.isEmpty() && room.hostId == uid) {
                        ref.update(
                            mapOf(
                                "status" to RoomStatus.ENDED.wire,
                                "memberUids" to emptyList<String>(),
                                "playerCount" to 0L,
                                "updatedAt" to FieldValue.serverTimestamp(),
                            )
                        ).await()
                    } else if (uid in room.memberUids) {
                        ref.update(
                            mapOf(
                                "memberUids" to remaining,
                                "playerCount" to remaining.size.toLong(),
                                "updatedAt" to FieldValue.serverTimestamp(),
                            )
                        ).await()
                    }
                }
            }
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.UPDATE, path)
            Result.failure(e)
        }
    }

    // ---- Real-Time Room Players ----

    fun observePlayers(roomId: String, userId: String): Flow<List<RoomPlayer>> = flow {
        require(roomId.isNotBlank() && userId.isNotBlank())
        val path = "rooms/$roomId/players"
        emitAll(
            db.collection("rooms").document(roomId).collection("players")
                .whereEqualTo("active", true)
                .snapshots()
                .map { snapshot ->
                    snapshot.toObjects(
                        RoomPlayer::class.java,
                        DocumentSnapshot.ServerTimestampBehavior.ESTIMATE
                    )
                }
                .catch { error ->
                    val firestoreError = generateSequence(error) { it.cause }
                        .filterIsInstance<FirebaseFirestoreException>()
                        .firstOrNull()
                    if (firestoreError == null && error is CancellationException) throw error
                    if (auth.currentUser?.uid == userId) {
                        handleFirestoreError(firestoreError ?: error, OperationType.LIST, path)
                    }
                    throw error
                }
        )
    }

    suspend fun upsertMyPlayerState(
        roomId: String,
        callsign: String,
        x: Double,
        y: Double,
        z: Double,
        ry: Double,
        pitch: Double,
        weapon: String,
        alive: Boolean,
        hp: Long,
        kills: Long,
        deaths: Long,
        isInitialCreate: Boolean,
    ): Result<Unit> {
        val uid = auth.currentUser?.uid ?: return Result.failure(IllegalStateException("Unauthenticated"))
        val path = "rooms/$roomId/players/$uid"
        return try {
            val ref = db.collection("rooms").document(roomId).collection("players").document(uid)
            val safeWeapon = if (weapon == "pistol") "pistol" else "rifle"
            val clampedX = x.coerceIn(-190.0, 190.0)
            val clampedY = y.coerceIn(-40.0, 90.0)
            val clampedZ = z.coerceIn(-190.0, 190.0)
            val clampedRy = ry.coerceIn(-99.0, 99.0)
            val clampedPitch = pitch.coerceIn(-3.1, 3.1)
            val safeHp = hp.coerceIn(0L, 100L)
            val safeKills = kills.coerceIn(0L, 10000L)
            val safeDeaths = deaths.coerceIn(0L, 10000L)
            val safeCallsign = sanitizeCallsign(callsign)

            if (isInitialCreate) {
                val payload = mapOf(
                    "userId" to uid,
                    "roomId" to roomId,
                    "callsign" to safeCallsign,
                    "x" to clampedX,
                    "y" to clampedY,
                    "z" to clampedZ,
                    "ry" to clampedRy,
                    "pitch" to clampedPitch,
                    "hp" to safeHp,
                    "kills" to safeKills,
                    "deaths" to safeDeaths,
                    "weapon" to safeWeapon,
                    "alive" to alive,
                    "active" to true,
                    "createdAt" to FieldValue.serverTimestamp(),
                    "updatedAt" to FieldValue.serverTimestamp(),
                )
                ref.set(payload).await()
            } else {
                ref.update(
                    mapOf(
                        "callsign" to safeCallsign,
                        "x" to clampedX,
                        "y" to clampedY,
                        "z" to clampedZ,
                        "ry" to clampedRy,
                        "pitch" to clampedPitch,
                        "hp" to safeHp,
                        "kills" to safeKills,
                        "deaths" to safeDeaths,
                        "weapon" to safeWeapon,
                        "alive" to alive,
                        "active" to true,
                        "updatedAt" to FieldValue.serverTimestamp(),
                    )
                ).await()
            }
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, if (isInitialCreate) OperationType.CREATE else OperationType.UPDATE, path)
            Result.failure(e)
        }
    }

    // ---- Real-Time Combat Event Stream ----

    fun observeCombatEvents(roomId: String, userId: String): Flow<List<CombatEvent>> = flow {
        require(roomId.isNotBlank() && userId.isNotBlank())
        val path = "rooms/$roomId/events"
        emitAll(
            db.collection("rooms").document(roomId).collection("events")
                .whereEqualTo("roomId", roomId)
                .snapshots()
                .map { snapshot ->
                    snapshot.toObjects(
                        CombatEvent::class.java,
                        DocumentSnapshot.ServerTimestampBehavior.ESTIMATE
                    )
                }
                .catch { error ->
                    val firestoreError = generateSequence(error) { it.cause }
                        .filterIsInstance<FirebaseFirestoreException>()
                        .firstOrNull()
                    if (firestoreError == null && error is CancellationException) throw error
                    if (auth.currentUser?.uid == userId) {
                        handleFirestoreError(firestoreError ?: error, OperationType.LIST, path)
                    }
                    throw error
                }
        )
    }

    suspend fun sendCombatEvent(
        roomId: String,
        senderName: String,
        eventType: CombatEventType,
        targetId: String? = null,
        targetName: String? = null,
        weapon: String = "rifle",
        headshot: Boolean = false,
        damage: Long = 0L,
        ox: Double = 0.0,
        oy: Double = 0.0,
        oz: Double = 0.0,
        dx: Double = 0.0,
        dy: Double = 0.0,
        dz: Double = -1.0,
    ): Result<Unit> {
        val uid = auth.currentUser?.uid ?: return Result.failure(IllegalStateException("Unauthenticated"))
        var path = "rooms/$roomId/events"
        return try {
            val ref = db.collection("rooms").document(roomId).collection("events").document()
            path = ref.path
            val safeWeapon = if (weapon == "pistol") "pistol" else "rifle"
            val payload = mutableMapOf<String, Any?>(
                "roomId" to roomId,
                "senderId" to uid,
                "senderName" to sanitizeCallsign(senderName).take(16),
                "eventType" to eventType.wire,
                "targetId" to targetId?.take(128)?.takeIf { it.isNotBlank() },
                "targetName" to targetName?.take(16)?.takeIf { it.isNotBlank() },
                "weapon" to safeWeapon,
                "headshot" to headshot,
                "damage" to damage.coerceIn(0L, 100L),
                "ox" to ox.coerceIn(-200.0, 200.0),
                "oy" to oy.coerceIn(-100.0, 100.0),
                "oz" to oz.coerceIn(-200.0, 200.0),
                "dx" to dx.coerceIn(-2.0, 2.0),
                "dy" to dy.coerceIn(-2.0, 2.0),
                "dz" to dz.coerceIn(-2.0, 2.0),
                "createdAt" to FieldValue.serverTimestamp(),
            ).filterValues { it != null } as Map<String, Any>
            ref.set(payload).await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.CREATE, path)
            Result.failure(e)
        }
    }
}
